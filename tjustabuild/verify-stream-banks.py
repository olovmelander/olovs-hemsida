"""Remeasure the dated Tjusta water banks and check the EPSG:3006 production input."""
import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
from scipy.ndimage import map_coordinates
from shapely.geometry import LineString

BUILD = Path(__file__).resolve().parent
REFERENCE = BUILD.parent / "geo_data/course-v2/tjusta/water/review-2026-12-06"
# Approximate seeds read on the two banks of the same channel, in signed metres
# from the OSM way. Only select the local dark region. Its edges are measured.
STATIONS = [-500,-460,-420,-380,-340,-300,-260,-240,-220,-200,-180,-160,-140,-120,-100,-80,-60,-40,-20,0,20,40,60,80,100,120,140,160,180,200]
CENTRES = [-.25,-.6,-1.4,-2.3,-2.7,-3.1,-2.8,-2.1,-4.8,-6.5,-6.9,-5.7,-5.2,-5.2,-5.9,-7,-5.4,-4.4,-3.4,-2.25,-1.44,-1.72,-3.71,-.99,-1.16,-1.8,-3.15,-2.7,-2.1,-5.1]


def read(path):
    return json.loads(path.read_bytes())


def direction(line, distance):
    a, b = line.interpolate(distance - 2), line.interpolate(distance + 2)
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


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mosaic", type=Path, required=True, help="Registered 2025 0.32 m RGBI mosaic JSON, with adjacent .rgbi")
    args = parser.parse_args()
    meta = read(args.mosaic)
    raw = args.mosaic.with_suffix(".rgbi")
    if meta["sha256"] != "38b11794cc059fce1219b607faff9520251082b823915d817712c453f161300a":
        raise ValueError("review requires the registered June 2025 mosaic")
    with raw.open("rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != meta["sha256"]:
            raise ValueError("mosaic bytes do not match review")
    nir = np.memmap(raw, mode="r", dtype=np.uint8, shape=(meta["height"],meta["width"],4))[:,:,3]
    feature = next(f for f in read(BUILD/"mapping/reviewed-stream-banks.geojson")["features"] if f["properties"]["observation"]["type"]=="observed-open-water")
    prop = feature["properties"]
    context = read(BUILD/"mapping/context.geojson")["features"]
    line = LineString(next(f for f in context if f["id"] == prop["sourceWayId"])["geometry"]["coordinates"])
    controls = read(REFERENCE/"reach-comparison.json")["crossSections"]
    centre = next(r["arclength"] for r in controls if r["offsetFromGreenMetres"] == 0)
    # Authoring rounded the source chainage stored for each section after sampling.
    # +/-0.5 mm is well below the 0.32 m input cell.
    across = np.arange(-13,10.125,.125)
    u,v = np.meshgrid(across,np.linspace(-.75,.75,9))
    res = meta["pixelMetres"]
    stations = np.arange(-500,187,2)
    readings = []
    for offset in stations:
        d=centre+offset; at=line.interpolate(d);te,tn=direction(line,d)
        e=at.x-u*tn+v*te; n=at.y+u*te+v*tn
        y=(meta["maxNorthing"]-res/2-n)/res; x=(e-meta["minEasting"]-res/2)/res
        samples = np.median(map_coordinates(nir,[y,x],order=1,mode="constant",cval=0,prefilter=False),axis=0).astype(float)
        boundaries = banks(samples,across,np.interp(offset,STATIONS,CENTRES),65)
        readings.append(boundaries if boundaries and 1.25<=round(boundaries[1]-boundaries[0],2)<=7.25 else None)
    pairs=[]
    for i,offset in enumerate(stations):
        nearby=[b for b in readings[max(0,i-2):i+3] if b is not None]
        d=centre+offset;at=line.interpolate(d);te,tn=direction(line,d)
        pair=[[round(at.x-b*tn,2),round(at.y+b*te,2)] for b in np.median(nearby,axis=0)]
        pairs.append(pair)
    expected=np.asarray(feature["geometry"]["coordinates"])
    residual=np.linalg.norm(np.asarray(pairs)-expected,axis=2)
    print(f"{len(pairs)} source sections, {sum(b is None for b in readings)} optically interrupted; maximum written-bank difference {residual.max():.3f} m")
    if residual.max()>.025:
        raise ValueError("reviewed bank coordinates differ by more than 2.5 cm")


if __name__ == "__main__":
    main()
