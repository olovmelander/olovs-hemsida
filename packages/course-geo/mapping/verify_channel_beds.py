"""Verify the mapped extent and classification of photographed drainage against registered native flights."""
import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
from scipy.ndimage import map_coordinates
from shapely.geometry import LineString


def read(path):
    return json.loads(path.read_bytes())


def direction(line, distance):
    a, b = line.interpolate(max(0, distance - 2)), line.interpolate(min(line.length, distance + 2))
    vec = np.array([b.x-a.x, b.y-a.y])
    return vec / np.linalg.norm(vec)


def banks(values, across, predicted, threshold):
    near = np.where(np.abs(across-predicted) <= 1.4)[0]
    middle = near[np.argmin(values[near])]
    if values[middle] >= threshold:
        return None
    left = right = middle
    while left > 0 and values[left-1] < threshold:
        left -= 1
    while right < len(values)-1 and values[right+1] < threshold:
        right += 1
    if left == 0 or right == len(values)-1:
        return None

    def edge(a, b):
        return round(float(across[a] + (across[b]-across[a])*(threshold-values[a])/(values[b]-values[a])), 2)
    return [edge(left-1, left), edge(right, right+1)]


def native_band(dataset, east, north, band):
    from rasterio.windows import Window
    columns = (east - dataset.bounds.left) / dataset.res[0] - .5
    rows = (dataset.bounds.top - north) / dataset.res[1] - .5
    c, r = int(np.floor(columns.min())), int(np.floor(rows.min()))
    window = Window(c, r, int(columns.max()) - c + 2, int(rows.max()) - r + 2)
    if c < 0 or r < 0 or c + window.width > dataset.width or r + window.height > dataset.height:
        raise ValueError(f"{dataset.name}: a section falls outside the flight")
    return map_coordinates(dataset.read(band, window=window).astype(float), [rows-r, columns-c], order=1)


def measured_channel(line, reach, flights):
    distances = np.linspace(reach["fromMetres"], reach["toMetres"], reach["sections"])
    centres = np.array([line.interpolate(d).coords[0] for d in distances])
    tangents = np.array([direction(line, d) for d in distances])
    normals = np.column_stack([-tangents[:, 1], tangents[:, 0]])
    across = np.arange(-14, 14.01, .125)
    points = centres[:, None, :] + normals[:, None, :] * across[None, :, None]
    tie = np.array(reach["searchCentres"])
    seeds = np.interp(distances, tie[:,0], tie[:,1])
    surface = reach.get("exposedSurface")
    if (reach["type"] == "observed-open-water") != bool(surface):
        raise ValueError(f"{reach['id']}: open water requires a dated surface observation")

    def dated_edges(profiles, seed, surface_score=None):
        readings = []
        for profile in profiles:
            floor = np.median(profile[np.abs(across-seed) < .7])
            outside = np.median(profile[(np.abs(across-seed) > 5) & (np.abs(across-seed) < 8)])
            if outside - floor < 18:
                continue
            pair = banks(profile, across, seed, (outside + floor) / 2)
            if pair and .4 <= pair[1]-pair[0] <= 9:
                readings.append(pair)
        if len(readings) < 2:
            return None
        bed = np.median(readings, axis=0)
        if surface_score is None:
            return bed
        # A shaded bank can have low NIR too. Trace only the visible surface
        # from the identified flight, bounded by the corroborated channel bed.
        wet = banks(surface_score, across, seed, 0)
        if wet:
            left, right = max(wet[0], bed[0]), min(wet[1], bed[1])
            if right - left >= .4:
                return [left, right]
        return None

    def sections(points, seeds):
        east, north = points[:,:,0], points[:,:,1]
        nir = [native_band(dataset, east, north, 4) for dataset in flights]
        scores = [None] * len(seeds)
        if surface:
            index = reach["flights"].index(surface["flight"])
            dataset = flights[index]
            red, blue = (native_band(dataset, east, north, band) for band in (1, 3))
            scores = np.maximum(nir[index] - surface["maximumNir"], blue - red - surface["maximumBlueMinusRed"])
        return [dated_edges((rows[i] for rows in nir), seed, scores[i]) for i, seed in enumerate(seeds)]

    edges = sections(points, seeds)
    pairs = []
    for i, (centre, normal) in enumerate(zip(centres, normals)):
        adjacent = [e for e in edges[max(0,i-2):i+3] if e is not None]
        if not adjacent:
            raise ValueError(f"{reach['id']} at {distances[i]:.1f} m has no corroborated bank nearby")
        pairs.append(np.round(centre + np.median(adjacent, axis=0)[:,None]*normal, 2).tolist())
    # A mapped corner can turn ahead of the actual bed. Read locally registered
    # photo transects directly, keeping neighbouring sections in their original frames.
    specified = set()
    for section in reach.get("photoTransects", []):
        i = section["index"]
        if not isinstance(i, int) or not 0 <= i < len(pairs) or i in specified:
            raise ValueError(f"{reach['id']}: invalid photo transect index {i}")
        specified.add(i)
        centre = np.asarray(section["centre"], dtype=float)
        normal = np.asarray(section["normal"], dtype=float)
        if centre.shape != (2,) or normal.shape != (2,) or not np.isfinite([centre, normal]).all() or normal @ normals[i] <= 0:
            raise ValueError(f"{reach['id']}: invalid or reversed photo transect {i}")
        normal /= np.linalg.norm(normal)
        points = centre + across[:,None] * normal
        measured = sections(points[None,:,:], [0])[0]
        if measured is None:
            raise ValueError(f"{reach['id']}: fewer than two dated banks at photo transect {i}")
        pairs[i] = np.round(centre + measured[:,None]*normal, 2).tolist()
    return pairs, sum(pair is None for pair in edges)


def approach_controls(config_path, write):
    from contextlib import ExitStack
    import rasterio
    from shapely.ops import substring
    config = read(config_path)
    root = config_path.parent
    spec = config["channelBedSurvey"]
    controls = read(root / spec["controls"])
    cache = root / spec["rasterDirectory"]
    sources = {f["id"]: LineString(f["geometry"]["coordinates"]) for f in read(root / config["context"])["features"]
               if f["geometry"]["type"] == "LineString"}
    destination = root / config["reviewedStreams"]
    collection = read(destination)
    authored = []
    with ExitStack() as stack:
        datasets = {}
        for key, source in controls["rasters"].items():
            path = cache / source["file"]
            with path.open("rb") as native:
                if hashlib.file_digest(native, "sha256").hexdigest() != source["sha256"]:
                    raise ValueError(f"{path.name}: source digest changed")
            datasets[key] = stack.enter_context(rasterio.open(path))
        for reach in controls["reaches"]:
            line = sources[reach["sourceWayId"]]
            if reach["type"] in ("vegetated-channel", "observed-open-water"):
                if len({controls["rasters"][key]["date"] for key in reach["flights"]}) != len(reach["flights"]):
                    raise ValueError(f"{reach['id']}: repeated flight date")
                coords, missed = measured_channel(line, reach, [datasets[key] for key in reach["flights"]])
                kind = "MultiLineString"
                print(f"{reach['id']}: {len(coords)} bank pairs, {missed} sections use adjacent observations")
            elif reach["type"] == "no-distinct-open-water":
                coords = np.round(list(substring(line, reach["fromMetres"], reach["toMetres"]).coords), 2).tolist()
                kind = "LineString"
            else:
                raise ValueError(f"{reach['id']}: unsupported observation {reach['type']}")
            props = {k:reach[k] for k in ("sourceWayId","sourceLineSha256","fromMetres","toMetres")}
            props["observation"] = {"type":reach["type"], "source":controls["source"],
                                    "evidence":controls["evidenceId"], "note":reach["note"]}
            authored.append({"type":"Feature","id":reach["id"],"properties":props,"geometry":{"type":kind,"coordinates":coords}})
    ids = {feature["id"] for feature in authored}
    if len(ids) != len(authored):
        raise ValueError("the channel survey repeats a reach ID")
    owned, other = [], []
    for feature in collection["features"]:
        evidence = feature["properties"].get("observation", {}).get("evidence")
        if evidence == controls["evidenceId"]:
            owned.append(feature)
        else:
            if feature["id"] in ids:
                raise ValueError(f"{feature['id']}: already owned by another channel survey")
            other.append(feature)
    if write:
        collection["features"] = other + authored
        destination.write_bytes((json.dumps(collection, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8"))
    elif owned != authored:
        raise ValueError("published approach bank or dry-reach controls differ from the dated measurements")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--config", type=Path, required=True, help="The routing mapping/course-input.json")
    parser.add_argument("--write", action="store_true", help="Update the reviewed observations from the source flights")
    args = parser.parse_args()
    approach_controls(args.config.resolve(), args.write)
