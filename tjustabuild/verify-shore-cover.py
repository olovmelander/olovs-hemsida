"""Score the prepared map and authored dry-cover grid against Tjusta's fixed shore controls."""
import argparse
import base64
import hashlib
import io
import json
from pathlib import Path
import urllib.request
import zlib

import numpy as np
from PIL import Image
from scipy import ndimage

BUILD = Path(__file__).resolve().parent
ROOT = BUILD.parent
REVIEW = ROOT/"geo_data/course-v2/tjusta/water/review-2026-12-06"


def read(path):
    return json.loads(path.read_bytes())


def checked(path, expected):
    raw = path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != expected:
        raise ValueError(f"{path}: SHA-256 mismatch")
    return raw


def grid_at(grid, array, x, z, spacing_key):
    col = np.floor((x-grid["x0"])/grid[spacing_key]).astype(int)
    row = np.floor((z-grid["z0"])/grid[spacing_key]).astype(int)
    h, w = array.shape
    valid = (row >= 0) & (row < h) & (col >= 0) & (col < w)
    return np.where(valid, array[row.clip(0,h-1),col.clip(0,w-1)], 0)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--public", type=Path, default=ROOT/"apps/golf/public", help="Root of a staged public tree")
    parser.add_argument("--cache", type=Path, default=BUILD/"cache/hydro-20261206")
    parser.add_argument("--fetch-missing", action="store_true", help="Restore pinned WMS control images")
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)
    layout = next(c for c in read(args.public/"courses/index.json")["courses"] if c["slug"] == "tjusta")
    entry = layout["landcover"]
    cover = json.loads(checked(args.public/entry["url"], entry["sha256"]))
    packed = np.frombuffer(zlib.decompress(base64.b64decode(cover["b64"]), -15), dtype=np.uint8)
    cells = np.empty(2*len(packed), dtype=np.uint8)
    cells[::2], cells[1::2] = packed & 15, packed >> 4
    cells = cells[:cover["nx"]*cover["nz"]].reshape(cover["nz"],cover["nx"])
    map_grid = read(args.public/"models/map-land.json")["grounds"]["tjusta"]

    def alpha(kind):
        entry = map_grid[kind]
        raw = checked(args.public/entry["file"], entry["sha256"])
        return np.asarray(Image.open(io.BytesIO(raw)).convert("RGBA"))[:,:,3]

    def source(name, item):
        file = args.cache/name
        if args.fetch_missing and not file.exists():
            file.write_bytes(urllib.request.urlopen(item["url"], timeout=45).read())
        return checked(file, item["sha256"])

    wet, wood = alpha("water"), alpha("forest")
    frame = read(BUILD/"mapping/course-input.json")["frame"]
    east, north = frame["easting"], frame["northing"]
    photo_hits = dict(map=0, authored=0, scored=0)
    for pt in read(REVIEW/"shore-comparison.json")["photoControls"]:
        source(f"dry-source-{pt['id']}.png",pt)
        if pt["photo"] not in ("open","wood","water"):
            continue
        x,z = np.asarray(pt["e"]-east), np.asarray(north-pt["n"])
        kind = grid_at(cover,cells,x,z,"cell")
        detail = "unknown" if kind == 0 else "water" if kind == 1 else "wood" if kind in (3,5) else "open"
        view = "water" if grid_at(map_grid,wet,x,z,"spacing") else "wood" if grid_at(map_grid,wood,x,z,"spacing") else "open"
        photo_hits["scored"] += 1
        photo_hits["map"] += int(view == pt["photo"])
        photo_hits["authored"] += int(detail == pt["photo"])
    print("Photo controls",photo_hits)
    passed = photo_hits["scored"] == 18 and photo_hits["map"] >= 17 and photo_hits["authored"] >= 16
    seeds = read(REVIEW/"sources.json")["farWater"]["seeds"]
    for sheet in read(BUILD/"mapping/vista-landcover.json")["sheets"]:
        name = sheet["name"]
        raw = source(f"shoreNmd-{name}.png",sheet)
        rgb = np.asarray(Image.open(io.BytesIO(raw)).convert("RGB"),dtype=np.int16)
        regions,_ = ndimage.label(np.abs(rgb-[102,153,204]).max(axis=2)<=3)
        west,_,_,top = sheet["bbox"]
        e,n = seeds[name]
        region = regions[int((top-n)/10),int((e-west)/10)]
        if not region: raise ValueError(f"{name}: control seed fell outside NMD water")
        lake = regions == region
        for label,mask,floor in [("entire",lake,.97),("20m-interior",ndimage.binary_erosion(lake,iterations=2),.99)]:
            row,col = np.where(mask)
            x,z = west+10*(col+.5)-east, north-(top-10*(row+.5))
            detail = np.count_nonzero(grid_at(cover,cells,x,z,"cell")==1)
            map_wet = np.count_nonzero(grid_at(map_grid,wet,x,z,"spacing"))
            map_wood = np.count_nonzero(grid_at(map_grid,wood,x,z,"spacing"))
            print(f"{name} {label}: {len(row)} NMD water; {detail} authored water; {map_wet} map water; {map_wood} map forest")
            passed &= min(detail,map_wet) >= floor*len(row)
    if not passed: raise SystemExit("Prepared shore controls failed")


if __name__ == "__main__":
    main()
