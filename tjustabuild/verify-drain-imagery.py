"""Verify the independently acquired, dated RGBI strips for all 26 Tjusta drains."""
import argparse
from contextlib import ExitStack
import hashlib
import json
import os
from pathlib import Path

import numpy as np
from PIL import Image
import rasterio
from rasterio.io import MemoryFile
from rasterio.merge import merge
from rasterio.windows import Window
from scipy.ndimage import map_coordinates

REVIEW = Path(__file__).resolve().parents[1] / "geo_data/course-v2/tjusta/water/review-2026-12-06"


def sample(dataset, station):
    across, along = np.meshgrid(np.linspace(-12, 12, 168), np.linspace(7, -7, 98))
    east = station["e"] - across * station["tn"] + along * station["te"]
    north = station["n"] + across * station["te"] + along * station["tn"]
    res = dataset.res[0]
    cols = (east - dataset.bounds.left) / res - .5
    rows = (dataset.bounds.top - north) / res - .5
    col, row = int(cols.min()), int(rows.min())
    width, height = int(cols.max()) + 2 - col, int(rows.max()) + 2 - row
    if row < 0 or col < 0 or row + height > dataset.height or col + width > dataset.width:
        raise ValueError(f"station outside source raster at {station['e']}, {station['n']}")
    pixels = dataset.read(window=Window(col, row, width, height))
    return np.stack([map_coordinates(band, [rows - row, cols - col], order=1, mode="nearest", prefilter=False)
                     for band in pixels], axis=-1)


def geotiff_environment():
    env = {"GDAL_DISABLE_READDIR_ON_OPEN": "EMPTY_DIR", "CPL_VSIL_CURL_ALLOWED_EXTENSIONS": ".tif"}
    if os.getenv("LANTMATERIET_BEARER_TOKEN"):
        env["GDAL_HTTP_HEADERS"] = "Authorization: Bearer " + os.environ["LANTMATERIET_BEARER_TOKEN"]
    elif os.getenv("LANTMATERIET_USERNAME") and os.getenv("LANTMATERIET_PASSWORD"):
        env["GDAL_HTTP_AUTH"] = "BASIC"
        env["GDAL_HTTP_USERPWD"] = os.environ["LANTMATERIET_USERNAME"] + ":" + os.environ["LANTMATERIET_PASSWORD"]
    return env


def fetch_strip(urls, station, opened, outer):
    datasets = []
    for url in urls:
        if url not in opened:
            opened[url] = outer.enter_context(rasterio.open("/vsicurl/" + url))
        datasets.append(opened[url])
    if len(datasets) == 1:
        return sample(datasets[0], station)
    # Two stations straddle native tile boundaries. Match the fixed 34 m window
    # used by the source sitting before sampling the rotated strip.
    east, north = station["e"], station["n"]
    array, transform = merge(datasets, bounds=(east-17, north-17, east+17, north+17))
    profile = datasets[0].profile.copy()
    profile.update(driver="GTiff", width=array.shape[2], height=array.shape[1], transform=transform)
    with MemoryFile() as memory, memory.open(**profile) as dataset:
        dataset.write(array)
        return sample(dataset, station)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, required=True, help="Local directory for the 156 registered source crops")
    parser.add_argument("--fetch-missing", action="store_true", help="Read missing source windows using existing provider access")
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)
    records = json.loads((REVIEW / "sources.json").read_bytes())["datedStations"]
    ways = {w["id"]: w for w in json.loads((REVIEW / "drains.json").read_bytes())["ways"]}
    opened = {}
    with rasterio.Env(**geotiff_environment()), ExitStack() as stack:
        for record in records:
            date = record["captured"]
            year = (date if isinstance(date, str) else date[0])[:4]
            name = f"{record['index']:02}-{record['station']}-{year}.png"
            target = args.cache / name
            if not target.is_file() and args.fetch_missing:
                urls = record["url"]
                station = ways[record["id"]]["stations"][record["station"] - 1]
                pixels = fetch_strip([urls] if isinstance(urls, str) else urls, station, opened, stack)
                # The fourth PNG channel carries NIR. No alpha blending is applied.
                Image.fromarray(pixels, mode="RGBA").save(target)
            if not target.is_file() or hashlib.sha256(target.read_bytes()).hexdigest() != record["sha256"]:
                raise ValueError(f"missing or changed source strip {name}")
    print(f"{len(records)} verified RGBI strips across {len(ways)} source ways")


if __name__ == "__main__":
    main()
