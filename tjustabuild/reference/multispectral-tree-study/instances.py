"""Convert crown, outline and distance predictions to projected crown centres."""

import argparse
import json
import math
from pathlib import Path

import numpy as np
from scipy import ndimage
from skimage.feature import corner_peaks
from skimage.segmentation import watershed

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("directory", type=Path)
directory = parser.parse_args().directory


def crown_centres(scores, window, distance, threshold):
    peaks = corner_peaks(scores, min_distance=distance, threshold_abs=threshold,
                         exclude_border=False, p_norm=2)
    markers = np.zeros(scores.shape, np.int32)
    for label, (row, column) in enumerate(peaks, 1):
        markers[row, column] = label
    labels = watershed(-scores, markers, mask=scores > 0.05, connectivity=2)
    slices = ndimage.find_objects(labels)
    counts = np.bincount(labels.flatten())
    dx = window["width"] * window["pixelMetres"] / scores.shape[1]
    dy = window["height"] * window["pixelMetres"] / scores.shape[0]
    east, north = window["minEasting"], window["maxNorthing"]
    result = []
    for label, (row, column) in enumerate(peaks, 1):
        if label >= len(counts):
            continue
        area = counts[label] * dx * dy
        if area < 3:
            continue
        y, x = slices[label - 1]
        rows, columns = np.where(labels[y, x] == label)
        result.append(dict(
            easting=east + (column + 0.5) * dx,
            northing=north - (row + 0.5) * dy,
            centroidE=east + (columns.mean() + x.start + 0.5) * dx,
            centroidN=north - (rows.mean() + y.start + 0.5) * dy,
            radius=math.sqrt(area / math.pi),
            score=float(scores[row, column]),
        ))
    return result


outputs = {}
for window in json.loads((directory / "rgbis.json").read_text()):
    mask, outline, distance = np.load(directory / (window["id"] + ".pred.npy"))
    response = np.clip(mask**2 - 5 * outline, 0, 1) * np.clip(distance, 0, 1)**0.5
    scores = ndimage.gaussian_filter(response, 2, mode="nearest")
    outputs[window["id"]] = {
        f"d{spacing}-t{threshold}": crown_centres(scores, window, spacing, threshold)
        for spacing in [6, 10, 14] for threshold in [0.18, 0.28, 0.4, 0.52]
    }
(directory / "instances.json").write_text(json.dumps(outputs, separators=(",", ":")))
