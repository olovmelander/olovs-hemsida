"""Use the published 20 cm RGBI five-model ensemble on the spent Tjusta windows."""

import argparse
import hashlib
import io
import json
import zipfile
from pathlib import Path

import numpy as np
import torch
import torch.nn.functional as F

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("directory", type=Path)
parser.add_argument("weights", type=Path)
args = parser.parse_args()
archive_digest = "799c99a60a7cf827ea1e6ba5d03df5a634f57fdb96e02ecab56af0c3d0a1b02d"
with args.weights.open("rb") as source:
    if hashlib.file_digest(source, "sha256").hexdigest() != archive_digest:
        raise ValueError("Unexpected RGBI 1.0 weight archive")

torch.set_num_threads(2)
torch.set_num_interop_threads(1)
with zipfile.ZipFile(args.weights) as archive:
    models = [
        torch.jit.load(io.BytesIO(archive.read(name)), map_location="cpu").eval()
        for name in sorted(archive.namelist()) if name.endswith(".pt")
    ]
if len(models) != 5:
    raise ValueError("Expected five trained TorchScript models")


def predict_window(window):
    width, height = window["width"], window["height"]
    data = (args.directory / (window["id"] + ".rgbi")).read_bytes()
    if hashlib.sha256(data).hexdigest() != window["sha256"]:
        raise ValueError("Unexpected native image bytes at " + window["id"])
    image = np.frombuffer(data, np.uint8).copy().reshape(height, width, 4)
    native = torch.from_numpy(image).permute(2, 0, 1)[None].float() / 255
    # Match the original spatial dimensions calculation for the 20 cm model.
    shape = (round(height * window["pixelMetres"] / 0.20),
             round(width * window["pixelMetres"] / 0.20))
    grid = F.interpolate(native, size=shape, mode="bilinear", antialias=True, align_corners=False)
    red, nir = grid[:, 0:1], grid[:, 3:4]
    ndvi = (nir - red) / (nir + red + 1e-8)
    grid = torch.cat([grid, (ndvi + 1) / 2], dim=1)
    height, width = shape
    tile = 224
    def starts(length):
        return sorted({0, (length - tile) // 2, length - tile})
    positions = [(y, x) for y in starts(height) for x in starts(width)]
    patches = torch.cat([grid[:, :, y:y + tile, x:x + tile] for y, x in positions])
    total = np.zeros((3, height, width), np.float32)
    count = np.zeros((height, width), np.float32)
    for offset in range(0, len(patches), 3):
        batch = patches[offset:offset + 3]
        values = torch.stack([model(batch) for model in models]).mean(0)
        values[:, :2] = values[:, :2].sigmoid()
        for value, (y, x) in zip(values.numpy(), positions[offset:offset + 3]):
            # Discard 24-pixel interior tile margins before overlap averaging.
            top, bottom = (24 if y else 0), (200 if y + tile < height else tile)
            left, right = (24 if x else 0), (200 if x + tile < width else tile)
            total[:, y+top:y+bottom, x+left:x+right] += value[:, top:bottom, left:right]
            count[y+top:y+bottom, x+left:x+right] += 1
    if count.min() == 0:
        raise ValueError("Uncovered prediction pixel at " + window["id"])
    return total / count


with torch.inference_mode():
    for window in json.loads((args.directory / "rgbis.json").read_text()):
        np.save(args.directory / (window["id"] + ".pred.npy"), predict_window(window))
