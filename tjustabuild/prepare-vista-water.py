"""Extract the two reviewed far-water survey features without clipping their islands."""
import argparse
import hashlib
import json
from pathlib import Path
import sqlite3

import numpy as np
from shapely import from_wkb, get_coordinates

ROOT = Path(__file__).resolve().parents[1]
BUILD = ROOT / "tjustabuild"
LAKES = [("Fysingen", "660_66", 32), ("Halmsjön", "661_66", 116)]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, default=BUILD / "cache/water")
    parser.add_argument("--out", type=Path, default=BUILD / "surroundings.json")
    args = parser.parse_args()
    cfg = json.loads((BUILD / "mapping/course-input.json").read_bytes())["frame"]
    catalogue = json.loads((ROOT / "geo_data/course-v2/tjusta/acquisition/d2-discovery.json").read_bytes())
    assets = {item["id"]: item["assets"]["breakgeometry"] for item in catalogue["terrain"]["items"]}

    def local(ring):
        return [[round(e - cfg["easting"], 2), round(cfg["northing"] - n, 2)] for e, n, *_ in ring.coords[:-1]]

    water = []
    for name, item, fid in LAKES:
        file = args.cache / f"{item}_brytgeometri.gpkg"
        digest = hashlib.sha256(file.read_bytes()).hexdigest()
        if digest != assets[item]["sha256"]:
            raise ValueError(f"{item}: source SHA-256 mismatch")
        with sqlite3.connect(file.resolve().as_uri() + "?mode=ro", uri=True) as db:
            blob, = db.execute("SELECT geom FROM polygons WHERE fid = ?", (fid,)).fetchone()
        envelope = (blob[3] >> 1) & 7
        geom = from_wkb(blob[8 + [0, 32, 48, 48, 64][envelope]:])
        heights = get_coordinates(geom, include_z=True)[:, 2]
        if geom.geom_type != "Polygon" or not geom.is_valid or not np.isfinite(heights).all() or np.ptp(heights) > .01:
            raise ValueError(f"{item}/{fid}: expected a valid, level 3D survey polygon")
        water.append(dict(id=f"lm-break-{item}-{fid}", name=name, kind="lake", ring=local(geom.exterior),
                          innerRings=[local(ring) for ring in geom.interiors], level=round(float(np.median(heights)), 2),
                          area=round(geom.area), levelSamples=len(heights),
                          surveyedBreak=dict(sourceItem=item, sourceFid=fid, sha256=digest, url=assets[item]["href"],
                                             horizontal="EPSG:3006", vertical="RH2000")))
    box = lambda half: dict(x0=-half, x1=half, z0=-half, z1=half)
    result = dict(version=1, source="Lantmäteriet Markhöjdmodell Nedladdning, levelled break geometry",
                  origin=dict(lat=cfg["latitude"], lon=cfg["longitude"]), box=box(8192), inner=box(2048), water=water,
                  **{k: [] for k in ("buildings", "landmarks", "roads", "railway", "landuse", "piers", "pistes", "lifts", "sports", "towers", "peaks")},
                  power=dict(lines=[], towers=[], poles=[]), stats=dict(water=len(water)))
    args.out.write_bytes((json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n").encode())
    print(f"{args.out}: {len(water)} source polygons and {sum(len(w['innerRings']) for w in water)} islands")


if __name__ == "__main__":
    main()
