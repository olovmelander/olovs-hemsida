"""List local canopy peaks for retrospective crown review. No annotations enter peak finding."""

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
from scipy import ndimage


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache", type=Path, help="directory containing rasters and low-tree-study")
    parser.add_argument("out", type=Path)
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[3]
    review = root / "geo_data/course-v2/tjusta/vegetation/review-2026-12-06"
    windows = json.loads((review / "reference-windows-r2.json").read_bytes())["windows"]
    survey = json.loads((review / "canopy-rasters.json").read_bytes())
    canopy = survey["files"]["chmPitFree"]
    binary = args.cache / "rasters" / Path(canopy["file"]).name
    with binary.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    if digest != canopy["sha256"]:
        raise ValueError("This comparison requires the registered Tjusta half-metre canopy")
    east, southern_edge, eastern_edge, north = survey["windowEpsg3006"]
    spacing = 0.5
    shape = (int((north - southern_edge) / spacing), int((eastern_edge - east) / spacing))
    chm = np.memmap(binary, dtype="<f4", mode="r", shape=shape)
    output = {}
    for window in windows:
        west, south, right, top = window["bbox"]
        row = int((north - top - 12) // spacing)
        col = int((west - east - 12) // spacing)
        end_row = int((north - south + 12) // spacing) + 1
        end_col = int((right - east + 12) // spacing) + 1
        if row < 0 or col < 0 or end_row > chm.shape[0] or end_col > chm.shape[1]:
            raise ValueError(f"Incomplete source context at {window['id']}")
        values = np.nan_to_num(chm[row:end_row, col:end_col])
        peaks = set()
        for sigma, size in [(0.65, 5), (1.2, 7), (1.8, 9)]:
            smoothed = ndimage.gaussian_filter(values, sigma)
            high = (smoothed == ndimage.maximum_filter(smoothed, size=size)) & (smoothed >= 2.4)
            for rr, cc in zip(*np.where(high)):
                x = east + (col + cc + 0.5) * spacing
                y = north - (row + rr + 0.5) * spacing
                if west - 4 <= x < right + 4 and south - 4 <= y < top + 4:
                    peaks.add((float(x), float(y)))
        output[window["id"]] = sorted(peaks)
    args.out.write_text(json.dumps(output, separators=(",", ":")) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
