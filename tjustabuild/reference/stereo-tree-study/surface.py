"""Fit 3 m preview stereo on locked, previously scored Tjusta windows.
Run prepare before this script. Only the exact public RGB previews in the receipt are downloaded.
"""

import argparse
import hashlib
import json
import math
from pathlib import Path
from urllib.request import urlopen
import cv2
import numpy as np
import rasterio
from PIL import Image
from scipy import ndimage as ndi

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("cache", type=Path)
parser.add_argument(
    "--ortho",
    type=Path,
    required=True,
    help="Native June 2025 registered course overview GeoTIFF",
)
parser.add_argument(
    "--terrain-config",
    type=Path,
    required=True,
    help="Course mapping/trace-config.json with native DTM",
)
parser.add_argument(
    "--rasters",
    type=Path,
    required=True,
    help="Directory containing the locked chm-pitfree-050 grid",
)
args = parser.parse_args()
cache = args.cache


def read(file):
    return json.loads(file.read_text(encoding="utf-8-sig"))


repo = Path(__file__).resolve().parents[3]
receipt = read(
    repo / "geo_data/course-v2/tjusta/acquisition/stereo-canopy-sources.json"
)
frames = receipt["national"]["frames"]
windows = read(cache / "windows-bounds.json")
cv2.setNumThreads(2)
cv2.setRNGSeed(20261206)
cm = read(args.rasters / "chm-pitfree-050.json")
chm = np.memmap(
    args.rasters / "chm-pitfree-050.bin",
    mode="r",
    dtype="<f4",
    shape=(cm["height"], cm["width"]),
)
dm = read(args.terrain_config)["terrain"]
terrain_path = args.terrain_config.resolve().parents[2] / dm["path"]
dem = np.memmap(terrain_path, mode="r", dtype="<f4", shape=(dm["side"], dm["side"]))


def rh(e, n):
    return ndi.map_coordinates(
        dem,
        [dm["firstNorthing"] - n, e - dm["firstEasting"]],
        order=1,
        mode="nearest",
        prefilter=False,
    )


def bare(e, n):
    i = int((e - cm["originEasting"]) / 0.5)
    j = int((cm["originNorthing"] - n) / 0.5)
    if i < 9 or j < 9 or i + 9 >= cm["width"] or j + 9 >= cm["height"]:
        return False
    local = chm[j - 9 : j + 10, i - 9 : i + 10]
    finite = local[np.isfinite(local)]
    return len(finite) >= 30 and np.percentile(finite, 95) < 1.4


height = 3000
ds = rasterio.open(args.ortho)
h = 1100
w = 650
ortho = np.moveaxis(
    ds.read(
        [1, 2, 3], out_shape=(3, h, w), resampling=rasterio.enums.Resampling.average
    ),
    0,
    -1,
)


def en(a):
    return np.array(
        [
            ds.bounds.left + (a[:, 0] + 0.5) * (ds.bounds.right - ds.bounds.left) / w,
            ds.bounds.top - (a[:, 1] + 0.5) * (ds.bounds.top - ds.bounds.bottom) / h,
        ]
    ).T


def features(im):
    g = cv2.cvtColor(im, cv2.COLOR_RGB2GRAY)
    k, d = cv2.SIFT_create(nfeatures=13000, contrastThreshold=0.015).detectAndCompute(
        g, None
    )
    return np.array([p.pt for p in k]), d


orig, od = features(ortho)
esc = en(orig)
bareMask = np.array([bare(e, n) for e, n in esc])
matcher = cv2.FlannBasedMatcher(dict(algorithm=1, trees=5), dict(checks=120))
cameras = {}
controls = []


def plane(c, e, n, z):
    return np.stack(
        [(e - c["E"]) * height / (height - z), (n - c["N"]) * height / (height - z)],
        axis=-1,
    )


def uv(c, e, n, z):
    """Project world coordinates through the fitted frame homography."""
    pts = plane(c, e, n, z)
    a = np.concatenate([pts, np.ones((*pts.shape[:-1], 1))], axis=-1) @ c["M"].T
    return (a[..., :2] / a[..., 2:3]).astype("float32")


for frame in frames:
    id = frame["frame"]
    preview = next(p for p in frame["preview"] if p["band"] == "RGB")
    imagefile = cache / ("thumb-" + str(id) + "-RGB.jpg")
    if not imagefile.exists():
        with urlopen(preview["url"], timeout=30) as response:
            imagefile.write_bytes(response.read())
    if hashlib.sha256(imagefile.read_bytes()).hexdigest() != preview["sha256"]:
        raise ValueError("Unexpected public preview bytes for " + str(id))
    im = np.array(Image.open(imagefile).convert("RGB"))
    tip, td = features(im)
    m = matcher.knnMatch(od, td, k=2)
    good = [i for i, j in m if i.distance < 0.74 * j.distance and bareMask[i.queryIdx]]
    if len(good) < 10:
        print("insufficient", id, len(good))
        continue
    e, n = esc[[k.queryIdx for k in good]].T
    dest = tip[[k.trainIdx for k in good]]
    c = dict(E=frame["cameraCentreEN"][0], N=frame["cameraCentreEN"][1], im=im)
    zz = rh(e, n)
    keep = np.isfinite(zz) & (abs(zz) < 300)
    e, n, dest = e[keep], n[keep], dest[keep]
    ground = plane(c, e, n, zz[keep])
    # Exclude complete 100 m spatial cells from camera fitting.
    valid = ((np.floor(e / 100) + np.floor(n / 100)).astype(int) % 5) == 1
    M, ok = cv2.findHomography(
        ground[~valid], dest[~valid], cv2.RANSAC, 1.9, maxIters=10000, confidence=0.999
    )
    if M is None:
        print("no-matrix", id, len(good), int(valid.sum()))
        continue
    c["M"] = M
    uvv = uv(c, e, n, rh(e, n))
    err = np.linalg.norm(uvv - dest, axis=1)
    ix = valid & (err < 5)
    if sum(ix) < 3:
        print("low inliers", id, len(good), len(e), sum(ix), flush=True)
        continue
    controls.append(
        dict(
            frame=id,
            groundMatches=len(e),
            spatialHoldout=int(valid.sum()),
            holdoutWithin5px=int(ix.sum()),
            p50px=round(float(np.median(err[ix])), 3),
            p90px=round(float(np.percentile(err[ix], 90)), 3),
            rawHeldoutMedianPx=round(float(np.median(err[valid])), 3),
        )
    )
    c["gray"] = cv2.cvtColor(c["im"], cv2.COLOR_RGB2GRAY).astype("float32")
    cameras[id] = c
print(controls, flush=True)
rows = {}
# 1 m interpolation grid; native image samples are around three metres apart.
for win in windows:
    b = win["bbox"]
    left, top = math.floor(b[0] - 22), math.ceil(b[3] + 22)
    right, bottom = math.ceil(b[2] + 22), math.floor(b[1] - 22)
    E, N = np.meshgrid(np.arange(left, right + 1), np.arange(top, bottom - 1, -1))
    H = rh(E, N)
    cen = (E.shape[0] // 2, E.shape[1] // 2)
    valid = []
    for id, c in cameras.items():
        q = uv(c, E, N, H)
        inside = (
            (q[:, :, 0] > 6)
            & (q[:, :, 0] < c["im"].shape[1] - 7)
            & (q[:, :, 1] > 6)
            & (q[:, :, 1] < c["im"].shape[0] - 7)
        )
        if inside.all():
            valid.append((abs(c["N"] - N[cen]), id))
    if len(valid) < 2:
        raise ValueError(f"Insufficient paired preview coverage at {win['id']}")
    pair = [id for _, id in sorted(valid)[:2]]
    correlation_by_height = []
    # For each trial height, compare two independently captured optical views.
    for cap in range(0, 35):
        imgs = []
        for id in pair:
            c = cameras[id]
            q = uv(c, E, N, H + cap)
            imgs.append(cv2.remap(c["gray"], q, None, cv2.INTER_LINEAR))
        a, bv = imgs
        vals = []
        for radius in [4, 7, 10]:
            box = lambda v: ndi.uniform_filter(v, size=radius * 2 + 1, mode="nearest")
            ma, mb = box(a), box(bv)
            cov = box(a * bv) - ma * mb
            varA = np.maximum(0, box(a * a) - ma * ma)
            varB = np.maximum(0, box(bv * bv) - mb * mb)
            den = np.sqrt(varA * varB)
            ncc = cov / np.maximum(den, 1e-4)
            vals.append(ncc)
        correlation_by_height.append(vals)
    volume = np.array(correlation_by_height)
    np.savez_compressed(
        cache / ("stereo-" + win["id"] + ".npz"),
        height=np.argmax(volume, axis=0),
        confidence=np.max(volume, axis=0),
        prominence=np.max(volume, axis=0) - volume[0],
        left=left,
        top=top,
    )
    rows[win["id"]] = dict(frames=pair)
print("covered", sum(len(q["frames"]) == 2 for q in rows.values()), len(rows))
(cache / "national-stereo-fit.json").write_text(
    json.dumps(dict(controls=controls, windows=rows), indent=2) + "\n"
)
