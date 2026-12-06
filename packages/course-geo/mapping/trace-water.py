#!/usr/bin/env python3
"""Every water body of a ground, traced from its photos and its laser (5 December 2026).

    node tools/water-trace.mjs --ground <id>          loads current compiled vectors with the measured terrain and runs this

The job names the ground's 4-band photos (R, G, B, NIR), every body it publishes (its seed ring, the level the
runtime reads off the published ground, and that ground under a window round it) and the ground mapped dry. This
tool decides, pixel by pixel on the photo's grid, where the water is:

- THE PHOTO, calibrated on itself. Each photo year is a classifier of its own (logistic, on the bands' water and
  vegetation indices, brightness, blue against red and the near infrared's local texture, with their squares and
  products), fitted on pixels whose answer the laser gives: open water is the flat plate at the level well inside a
  seed, dry land is ground half a metre above the level a few metres outside one. Fixed thresholds (the shared
  builder's N < 52) are one exposure's; a calibration is each photo's own. Its held-out accuracy, by bodies it
  was not fitted on, is recorded; a photo that does not reach the line is not used. A body whose laser water (land)
  the rest of the ground's photo mostly does not call so teaches nothing of it, and is left out of that side.
- THE LASER, twice. Ground more than 0.3 m above the water's own height is a bank, and no water stands on it
  whatever the photo says (a shadow, a dark roof). And Lantmäteriet's ground model is flattened over every larger body: a plane, flat to
  the millimetre where natural ground is rough by millimetres to centimetres. The plane stands at the water's height
  on the day of the flight, 6-25 cm under the level the runtime fits to the shore at Ängsö, so it is found body by
  body, never taken to be the level. The smallest ponds have none. It is the agency's map of the water, not a sight
  of it: it is water within a few metres of water a photo shows (the crowns at a shore), and beyond that only as far
  as the photo half agrees or lies as dark as the body's water (shade), never where the photo sees ground.
- THE GROUND MAPPED DRY: fairways, greens, tees, bunkers, paths, roads, car parks and buildings never become water,
  unless the photo is sure of open water there (0.8), or the evidence agrees against the drawing: most photo years
  show water, the laser has the ground at the water's own height and the near infrared is as dark as the body's water.
  A builder's fairway ring cut the open water of Ängsö's 14th that way. Water over a mapped ring is reported.

The water of a body is what of that is joined to its seed. The newest photo decides; older years fill what it
cannot see, and on ground the laser has under the level any year's open water counts (a mat of weed or ice in one
spring hides water another shows). Its shore is then measured on the body itself: where the near infrared crosses
halfway from its own water to its own bank, the 50% edge, which a classifier fitted on the whole ground places up
to a metre inside a black pond (Ängsö's 18th, found by the blind second look of 5 December). Open water is dark
in the near infrared: what the newest photo shows brighter than that edge is not open water, however sure the
calibration (reed on the plate inside a seed is water to a calibration fitted on it: Ribbingsfors's lake), unless
the plate lies within the crowns' reach of dark open water, or most years show dark open water there. A patch cut
from the water's inside alone lies loose on it, and is water. Water the photos show that no seed reaches is listed as a candidate, never
adopted: a new pond is a decision. Where a window runs past the photos, the seed stands outside them.
"""
import argparse
import json
import math
import zlib
from pathlib import Path

import numpy as np
import rasterio
from PIL import Image, ImageDraw
from rasterio.enums import Resampling
from rasterio.features import rasterize, shapes
from rasterio.transform import from_origin
from rasterio.windows import from_bounds
from scipy import ndimage as nd
from shapely.geometry import LineString, MultiPolygon, Point, Polygon, box, mapping, shape
from shapely.ops import unary_union

RULE = {
    'bankMetres': 0.30,       # ground this far above the water's own height is a bank: no water (above the level, for the
                              # rim the height is measured on)
    'plateMetres': 0.02,      # the laser's water: within this of the body's flattened plate ...
    'plateRoughness': 0.002,  # ... and this flat (mean |h - its 1.5 m mean|: 0.000 on a flattened plate, 0.001-0.03 on ground)
    'plateShare': 0.3,        # a body has a plate when this much of its inside lies within a centimetre of one height
    'belowMetres': 0.03,      # open water for the calibration, where a body has no plate: this far under the level
    'insideMetres': 3.0,      # open water for the calibration: this far inside a seed, on the plate
    'landMetres': 0.5,        # dry land for the calibration: this far above the level ...
    'landRing': (5.0, 30.0),  # ... this far outside a seed
    'perBody': 4000,          # samples a class and body, at most: every body teaches the photo alike, a lake no more than a pond
    'heldOutLine': 0.92,      # a photo's balanced accuracy on bodies it was not fitted on, at least
    'folds': 8,               # the calibration's held-out measure: bodies in up to this many folds
    'streamBankMetres': 4.0,  # a stream's channel: its drawn width and this much bank either side ...
    'streamGateMetres': 5.0,  # ... closed this far past a body's seed
    'bodyAgree': 0.5,         # a body's laser water (land) the other half of the ground's model calls so, at least, to teach
    'dryHolds': (0.8, 5.0),   # a mapped dry ring that holds this share of a seed is the ground the water lies in, not its
                              # bank: within this many metres of the seed it is not dry (Ribbingsfors's 2nd and 9th fairways)
    'pieceSquareMetres': 20.0,  # a piece of the trace cut off from its body's main water (by a bridge, or a creek that
    'pieceInSeed': 0.5,         # leaves its seed and comes back) is drawn as a piece of the body at this size, lying this
                                # much in its seed (Ribbingsfors's lake past its causeway, Upsala's pool past a footbridge)
    'smoothMetres': 0.35,     # the water mask is smoothed this much before it is outlined
    'roundMetres': 0.4,       # the outline is opened and closed by this much, then rounded (two Chaikin passes)
    'simplifyMetres': 0.06,
    'plateReachMetres': 3.0,  # the laser's plate is water this far from water a photo shows, at most ...
    'openAcrossMetres': 4.0,  # ... open water this wide (or half a narrower body's mean width), as dark as the body's
    'grow': 0.2,              # water grows from where photo or plate are sure into low ground (level + 5 cm) the photo half agrees is water
    'growAboveMetres': 0.05,
    'sureOverDry': 0.8,       # the photo this sure of water overrules a mapped dry surface, which is then reported
    'edgeReachMetres': 3.0,   # the shore is found on the body's own near infrared, this far past its sure water at most
    'edgeContrast': 12.0,     # ... where its water and its bank differ by this much (8-bit near infrared) or more,
    'edgeAboveMetres': 0.10,  # ... and on ground at most this far above the level: a shadow on the bank is as dark in an
                              # April near infrared as the water, and stood beside three of Ängsö's ponds (5 December)
    'holeSquareMetres': 6.0,  # holes smaller than this are filled (a lily pad, a glint); larger ones are islands
    'minimumSquareMetres': 4.0,
    'candidateSquareMetres': 40.0,
    'yearsAgree': 0.7,        # the newest photo's water against the next year's, round the trace: a small pond's April
                              # water differs by 0.6-0.9 between years (Ängsö), so only less than this is flagged
    'shoreTileMetres': 200.0,  # a body whose blind sheet is coarser than half a metre a pixel (the line's own tolerance
    'shoreTileAbove': 0.5,     # is a metre) is looked at along its shore too, in tiles this wide: Ribbingsfors's lake
                               # drew at 3.5 m a pixel, where its reed belt could not be told, and Puttom's 5th at 0.67,
                               # where a 3 m outlet channel read as fen (5 December)
}


def load(path):
    return json.loads(Path(path).read_text(encoding='utf-8'))


# ------------------------------------------------------------------ rasters on a body's window

class Window:
    def __init__(self, body, out):
        w = body['window']
        self.e0, self.n1, self.res, self.cols, self.rows = w['e0'], w['n1'], w['res'], w['cols'], w['rows']
        self.transform = from_origin(self.e0, self.n1, self.res, self.res)
        hg = body['heights']
        grid = np.fromfile(out / hg['file'], np.float32).reshape(hg['rows'], hg['cols'])
        # the photo's pixel centres on the height grid (its nodes at e0 + c step, n1 - r step)
        cc = (np.arange(self.cols) + 0.5) * self.res / hg['step']
        rr = (np.arange(self.rows) + 0.5) * self.res / hg['step']
        R, C = np.meshgrid(rr, cc, indexing='ij')
        known = np.isfinite(grid)
        filled = np.where(known, grid, np.nanmax(grid) if known.any() else 0)
        self.h = nd.map_coordinates(filled, [R, C], order=1, mode='nearest').astype(np.float32)
        self.known = nd.map_coordinates(known.astype(np.float32), [R, C], order=0, mode='nearest') > 0.5
        # flatness on the height grid itself, then onto the pixels
        mean = nd.uniform_filter(filled, size=3, mode='nearest')
        rough = nd.uniform_filter(np.abs(filled - mean), size=3, mode='nearest')
        self.rough = nd.map_coordinates(rough, [R, C], order=1, mode='nearest').astype(np.float32)

    def mask(self, geoms):
        geoms = [g for g in geoms if g is not None and not g.is_empty]
        if not geoms:
            return np.zeros((self.rows, self.cols), bool)
        return rasterize([(mapping(g), 1) for g in geoms], out_shape=(self.rows, self.cols), transform=self.transform, dtype=np.uint8).astype(bool)

    def box(self):
        return box(self.e0, self.n1 - self.rows * self.res, self.e0 + self.cols * self.res, self.n1)


def read_year(year_photos, win):
    """A year's windows, mosaicked best resolution first, on the body's grid."""
    out = np.zeros((4, win.rows, win.cols), np.float32)
    have = np.zeros((win.rows, win.cols), bool)
    e1, n0 = win.e0 + win.cols * win.res, win.n1 - win.rows * win.res
    for photo in sorted(year_photos, key=lambda p: p['resolution']):
        b = photo['bounds']
        if b[2] <= win.e0 or b[0] >= e1 or b[3] <= n0 or b[1] >= win.n1:
            continue
        with rasterio.open(photo['file']) as src:
            fine = win.res > 1.5 * abs(src.transform.a)
            d = src.read([1, 2, 3, 4], window=from_bounds(win.e0, n0, e1, win.n1, src.transform), out_shape=(4, win.rows, win.cols),
                         boundless=True, fill_value=0, resampling=Resampling.average if fine else Resampling.bilinear)
        ok = d.any(axis=0) & ~have
        out[:, ok] = d[:, ok]
        have |= ok
    return out, have


def features(d):
    R, G, B, N = d
    ndwi = (G - N) / (G + N + 1)
    ndvi = (N - R) / (N + R + 1)
    bright = (R + G + B) / 3
    blue = (B - R) / (B + R + 1)
    m = nd.uniform_filter(N, 3)
    texture = np.sqrt(np.maximum(nd.uniform_filter(N * N, 3) - m * m, 0))
    base = [ndwi, ndvi, np.log1p(N), np.log1p(bright), blue, np.log1p(texture)]
    terms = base + [base[i] * base[j] for i in range(len(base)) for j in range(i, len(base))]
    return np.stack(terms).astype(np.float32)


# ------------------------------------------------------------------ the calibration

def fit_logistic(X, y, l2=1.0, iterations=30):
    X = X.astype(np.float64)  # a model kept between passes comes back from JSON as it went
    mu, sd = X.mean(0), X.std(0) + 1e-6
    Z = np.hstack([(X - mu) / sd, np.ones((len(X), 1), np.float32)]).astype(np.float64)
    w = np.zeros(Z.shape[1])
    for _ in range(iterations):
        p = 1 / (1 + np.exp(-np.clip(Z @ w, -30, 30)))
        W = p * (1 - p) + 1e-9
        H = (Z.T * W) @ Z + l2 * np.eye(len(w))
        step = np.linalg.solve(H, Z.T @ (p - y) + l2 * w)
        w -= step
        if np.abs(step).max() < 1e-6:
            break
    return {'mu': mu, 'sd': sd, 'w': w}


def predict(model, F):
    k, rows, cols = F.shape
    Z = (F.reshape(k, -1).T - model['mu']) / model['sd']
    return (1 / (1 + np.exp(-np.clip(Z @ model['w'][:-1] + model['w'][-1], -30, 30)))).reshape(rows, cols).astype(np.float32)


def balanced_accuracy(model, X, y):
    if not len(y) or y.min() == y.max():
        return None
    Z = (X - model['mu']) / model['sd']
    p = 1 / (1 + np.exp(-np.clip(Z @ model['w'][:-1] + model['w'][-1], -30, 30)))
    return float(((p[y == 1] >= 0.5).mean() + (p[y == 0] < 0.5).mean()) / 2)


def plate_of(win, seed_mask):
    """The height of the plane the ground model is flattened to under a body, or None where it has none."""
    inner = nd.binary_erosion(seed_mask, iterations=max(1, int(1.0 / win.res))) & win.known
    if inner.sum() < 20:
        return None
    flat = win.h[inner & (win.rough <= RULE['plateRoughness'])]
    if flat.size < 20:
        return None
    cm = np.round(flat * 100).astype(np.int64)
    values, counts = np.unique(cm, return_counts=True)
    mode = values[counts.argmax()] / 100
    return float(mode) if (np.abs(win.h[inner] - mode) <= 0.01).mean() >= RULE['plateShare'] else None


def plate_mask(win, plate):
    if plate is None:
        return np.zeros((win.rows, win.cols), bool)
    return (np.abs(win.h - plate) <= RULE['plateMetres']) & (win.rough <= RULE['plateRoughness']) & win.known


def keyed(*parts):
    """A generator of its own for each draw, keyed by what it draws for: one body's samples never move another's, and
    a ground traced twice is traced alike (Tortuna's 19th moved with a decision on its 42nd)."""
    return np.random.default_rng(zlib.crc32('|'.join(map(str, parts)).encode()))


def photographed_open_water(decision, photos, win, blocked):
    """A second dated reading can identify water through a floating mat or canopy in the newest image."""
    ref = decision['reference']
    matches = [p for p in photos if p['id'] == ref['id'] and p['sha256'] == ref['sha256']
               and p['capturedAt'] == ref['capturedAt']]
    if len(matches) != 1:
        raise ValueError(f"{decision['id']}: missing identified open-water photo")
    shapes = [Polygon(r) for r in decision['regions']]
    if any(not s.is_valid or s.area <= 0 or not win.box().covers(s) for s in shapes):
        raise ValueError(f"{decision['id']}: invalid or out-of-window open-water region")
    inside = win.mask(shapes)
    data, have = read_year(matches, win)
    if np.any(inside & ~have):
        raise ValueError(f"{decision['id']}: incomplete coverage around the observed open water")
    return inside & (data[3] <= decision['maxReferenceNir']) & ~blocked


def samples(body, win, d, have, seed_mask, dry_mask, rng):
    """Pixels whose answer the laser gives: open water well inside the seed (on its plate, or under the level where
    it has none), dry land above the level outside it."""
    level = body['level']
    inner = nd.binary_erosion(seed_mask, iterations=max(1, int(RULE['insideMetres'] / win.res)))
    plate = plate_of(win, seed_mask)
    under = plate_mask(win, plate) if plate is not None else (win.h <= level - RULE['belowMetres'])
    water = inner & under & have & win.known
    outside = nd.distance_transform_edt(~seed_mask) * win.res
    land = have & win.known & ~seed_mask & (((outside >= RULE['landRing'][0]) & (outside <= RULE['landRing'][1]) & (win.h > level + RULE['landMetres'])) | dry_mask)
    F = features(d)
    take = lambda m: rng.permutation(np.flatnonzero(m))[:RULE['perBody']]
    wi, li = take(water), take(land)
    flat = F.reshape(F.shape[0], -1)
    return flat[:, wi].T, flat[:, li].T


# ------------------------------------------------------------------ outlines

def polygons(mask, transform):
    found = [shape(g) for g, v in shapes(mask.astype(np.uint8), mask=mask, transform=transform) if v == 1]
    return unary_union(found) if found else Polygon()


def parts(geom):
    if geom.is_empty:
        return []
    return list(geom.geoms) if isinstance(geom, MultiPolygon) or geom.geom_type == 'GeometryCollection' else [geom]


def fill_small_holes(mask, res):
    holes, n = nd.label(~mask)
    if not n:
        return mask
    sizes = nd.sum(np.ones_like(mask), holes, index=np.arange(1, n + 1)) * res * res
    border = set(np.unique(np.concatenate([holes[0], holes[-1], holes[:, 0], holes[:, -1]]))) - {0}
    small = np.array([0] + [s < RULE['holeSquareMetres'] and (i + 1) not in border for i, s in enumerate(sizes)], bool)
    return mask | small[holes]


def chaikin(coords, passes=2):
    pts = np.asarray(coords[:-1], float)
    for _ in range(passes):
        nxt = np.roll(pts, -1, axis=0)
        pts = np.stack([0.75 * pts + 0.25 * nxt, 0.25 * pts + 0.75 * nxt], axis=1).reshape(-1, 2)
    return [tuple(p) for p in pts] + [tuple(pts[0])]


def rounded(geom):
    """The outline of a pixel mask without its staircase: opened and closed, then each ring cut round twice."""
    r = RULE['roundMetres']
    g = geom.buffer(r, join_style=1).buffer(-2 * r, join_style=1).buffer(r, join_style=1)
    out = []
    for poly in parts(g):
        holes = [chaikin(list(h.coords)) for h in poly.interiors if Polygon(h).area >= RULE['holeSquareMetres']]
        smooth = Polygon(chaikin(list(poly.exterior.coords)), holes).buffer(0)
        out.extend(parts(smooth))
    return unary_union(out).simplify(RULE['simplifyMetres']).buffer(0) if out else Polygon()


def ring_out(poly):
    return [[round(x, 2), round(y, 2)] for x, y in list(poly.exterior.coords)[:-1]]


def edge_evidence(poly, win, level, water_p, dry_mask):
    """What stops the water along its edge, sampled every half metre half a metre outside it."""
    counts = {'bank': 0, 'dry': 0, 'photo': 0, 'window': 0}
    ring = poly.exterior
    n = max(8, int(ring.length / 0.5))
    inv = ~win.transform
    outer = poly.buffer(0.5)
    for k in range(n):
        p = ring.interpolate(k / n, normalized=True)
        q = outer.exterior.interpolate(outer.exterior.project(p))
        c, r = inv * (q.x, q.y)
        c, r = int(c), int(r)
        if not (0 <= r < win.rows and 0 <= c < win.cols):
            counts['window'] += 1
        elif win.h[r, c] > level + 0.10:
            counts['bank'] += 1
        elif dry_mask[r, c]:
            counts['dry'] += 1
        else:
            counts['photo'] += 1
    total = sum(counts.values()) or 1
    return {k: round(v / total, 3) for k, v in counts.items()}


def mean_distance(a, b):
    """The mean distance from a's edge to b's, sampled every metre: how far a trace moved a ring (a in pieces, each)."""
    d = []
    for piece in parts(a):
        ring = piece.exterior
        n = max(8, int(ring.length))
        d += [ring.interpolate(k / n, normalized=True).distance(b.exterior) for k in range(n)]
    return round(float(np.mean(d)), 2), round(float(np.max(d)), 2)


# ------------------------------------------------------------------ the sheets

def stretch(rgb, have):
    out = np.zeros(rgb.shape[1:] + (3,), np.uint8)
    for k in range(3):
        band = rgb[k][have] if have.any() else rgb[k].ravel()
        lo, hi = (np.percentile(band, [2, 98]) if band.size else (0, 255))
        out[..., k] = np.clip((rgb[k] - lo) / max(hi - lo, 1) * 255, 0, 255)
    return out


def relief(win, level, plate):
    """The laser round a body: under the level slate, up to the bank pale, the bank brown by height, the plate blue."""
    d = win.h - level
    out = np.zeros((win.rows, win.cols, 3), np.float32)
    under = d <= 0
    out[under] = np.array([110, 130, 160]) + np.clip(d[under] + 1, 0, 1)[:, None] * np.array([40, 40, 40])
    rim = (d > 0) & (d <= RULE['bankMetres'])
    out[rim] = (225, 222, 205)
    bank = d > RULE['bankMetres']
    up = np.clip((d[bank] - RULE['bankMetres']) / 2.0, 0, 1)[:, None]
    out[bank] = np.array([190, 165, 120]) * (1 - up) + np.array([95, 70, 45]) * up
    # hill shade, so the banks read as slopes
    gy, gx = np.gradient(win.h, win.res)
    shade = np.clip(1 - 0.6 * (gx - gy) / np.sqrt(1 + gx * gx + gy * gy), 0.55, 1.25)
    out *= shade[..., None]
    out[plate] = (40, 105, 235)
    return np.clip(out, 0, 255).astype(np.uint8)


def draw(img, win, scale, geoms, colour, width):
    dr = ImageDraw.Draw(img)
    inv = ~win.transform
    for g in geoms:
        for poly in parts(g):
            for ring in [poly.exterior, *poly.interiors]:
                pts = [tuple(v * scale for v in inv * xy) for xy in ring.coords]
                if len(pts) > 1:
                    dr.line(pts, fill=colour, width=width)


def sheet(path, panels, win, overlays, title):
    scale = min(1.0, 900 / max(win.cols, win.rows)) if max(win.cols, win.rows) > 900 else min(4.0, 600 / max(win.cols, win.rows))
    size = (max(1, int(win.cols * scale)), max(1, int(win.rows * scale)))
    tiles = []
    for name, arr in panels:
        img = Image.fromarray(arr).resize(size, Image.BILINEAR)
        for geoms, colour, width in overlays:
            draw(img, win, scale, geoms, colour, width)
        ImageDraw.Draw(img).text((6, 4), name, fill=(255, 255, 255))
        tiles.append(img)
    out = Image.new('RGB', (sum(t.width for t in tiles) + 8 * (len(tiles) - 1), size[1] + 22), (20, 20, 20))
    x = 0
    for t in tiles:
        out.paste(t, (x, 22))
        x += t.width + 8
    ImageDraw.Draw(out).text((6, 5), title, fill=(230, 230, 230))
    out.save(path)


def shore_tiles(out, body_id, win, drawn, per_year, newest, older):
    """A large body's blind sheets along its shore: a tile wherever the drawn line runs through a photo, each panel
    stretched on its own pixels (stretched on a whole lake's window, a mat and a loose patch read alike)."""
    for old in (out / 'blind').glob(f'{body_id}~*.png'):
        old.unlink()
    # each tile's window, so a decision's corners can be read off a tile (water-trace.mjs --at <id>~NN); kept out of
    # blind/, which is the reviewer's
    windows = out / 'tiles' / f'{body_id}.json'
    windows.unlink(missing_ok=True)
    if win.res * max(win.cols, win.rows) / 900 <= RULE['shoreTileAbove']:
        return
    placed = {}
    n = RULE['shoreTileMetres'] / win.res
    # the window split evenly, each tile about the tile's width: a remainder row of tiles was a strip 5 m tall (Ängsö's 15th)
    cuts = lambda size: np.linspace(0, size, max(1, round(size / n)) + 1).astype(int)
    shore = unary_union([g.boundary for g in drawn]).difference(win.box().exterior.buffer(2 * win.res))
    on_shore = win.mask([shore.buffer(win.res)]) & per_year[newest][1]
    k = 0
    for r0, r1 in zip(cuts(win.rows)[:-1], cuts(win.rows)[1:]):
        for c0, c1 in zip(cuts(win.cols)[:-1], cuts(win.cols)[1:]):
            if on_shore[r0:r1, c0:c1].sum() * win.res < RULE['shoreTileMetres'] / 10:
                continue
            rows, cols = r1 - r0, c1 - c0
            tile = type('Tile', (), {})()
            tile.e0, tile.n1, tile.res, tile.rows, tile.cols = win.e0 + c0 * win.res, win.n1 - r0 * win.res, win.res, rows, cols
            tile.transform = from_origin(tile.e0, tile.n1, tile.res, tile.res)
            d0, h0 = per_year[newest][2][:, r0:r0 + rows, c0:c0 + cols], per_year[newest][1][r0:r0 + rows, c0:c0 + cols]
            panels = [(f'{newest} photo', stretch(d0[:3], h0))]
            if older is not None:
                d1, h1 = per_year[older][2][:, r0:r0 + rows, c0:c0 + cols], per_year[older][1][r0:r0 + rows, c0:c0 + cols]
                panels.append((f'{older} photo', stretch(d1[:3], h1)))
            panels.append((f'{newest} near infrared', stretch(d0[[3, 0, 1]], h0)))
            k += 1
            sheet(out / 'blind' / f'{body_id}~{k:02d}.png', panels, tile, [(drawn, (0, 255, 255), 2)],
                  f'{body_id}  shore {k}  ({tile.e0:.0f}, {tile.n1 - rows * tile.res:.0f}) {cols * tile.res:.0f} m across')
            placed[f'{body_id}~{k:02d}'] = {'e0': float(tile.e0), 'n1': float(tile.n1), 'res': float(tile.res), 'cols': int(cols), 'rows': int(rows)}
    if placed:
        windows.parent.mkdir(parents=True, exist_ok=True)
        windows.write_text(json.dumps(placed, indent=1) + '\n', encoding='utf-8')


# ------------------------------------------------------------------ the ground

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--job', type=Path, required=True)
    job = load(ap.parse_args().job)
    out = Path(job['out'])
    for folder in ('sheets', 'blind'):
        (out / folder).mkdir(parents=True, exist_ok=True)
        # a whole trace draws every body's sheet afresh: a sheet left from an earlier trace (a body merged since) would
        # reach a reviewer
        if not job.get('trace'):
            for old in (out / folder).glob('*.png'):
                old.unlink()

    years = {}
    for photo in job['photos']:
        years.setdefault(photo['year'], []).append(photo)
    order = sorted(years, reverse=True)
    dry_areas = [Polygon(r).buffer(0) for r in job['dry']['areas'] if len(r) >= 3]
    dry_lines = [LineString(l['line']).buffer(l['half']) for l in job['dry']['lines'] if len(l['line']) >= 2]
    dry_all = [g for g in dry_areas + dry_lines if not g.is_empty]
    # the ground's ditches and streams, drawn by their own lines in their cut channels (stream-water.mjs), with their banks
    channels = [LineString(s['line']).buffer(s['half'] + RULE['streamBankMetres']) for s in job.get('streams', []) if len(s['line']) >= 2]

    bodies = [b for b in job['bodies'] if b.get('window')]
    windows, seeds, drys, chans = {}, {}, {}, {}
    for b in bodies:
        win = Window(b, out)
        seed = Polygon(b['seed'], [i for i in b['islands'] if len(i) >= 3]).buffer(0)
        windows[b['id']], seeds[b['id']] = win, seed
        wb = win.box()
        # a ring that holds the water (a fairway round its pond) is no bank: near the seed it is not dry, or the shore
        # has no bank side to be read from and the trace stops at the photo's sure water, a metre or two inside
        holds, margin = RULE['dryHolds']
        near_seed = seed.buffer(margin)
        drys[b['id']] = win.mask([(g.difference(near_seed) if g.intersection(seed).area >= holds * seed.area else g).intersection(wb)
                                  for g in dry_all if g.intersects(wb)])
        chans[b['id']] = win.mask([g.intersection(wb) for g in channels if g.intersects(wb)])

    # ---- each year calibrated on its own pixels, and tried on bodies it was not fitted on
    # a wider window's pass keeps the first pass's calibration: the photos are judged once a trace, whatever windows
    # widen (a decision that stopped a body at its window's edge moved every body of Tortuna)
    models, calibration = {}, []
    known = job.get('calibrated')
    if known:
        calibration = known['calibration']
        models = {y: {k: np.array(v, np.float64) for k, v in known['models'][str(y)].items()} for y in order if str(y) in known['models']}
    for year in ([] if known else order):
        rows = []
        for b in bodies:
            win = windows[b['id']]
            d, have = read_year(years[year], win)
            if have.mean() < 0.2:
                continue
            seed_mask = win.mask([seeds[b['id']]])
            xw, xl = samples(b, win, d, have, seed_mask, drys[b['id']], keyed(year, b['id']))
            if len(xw) or len(xl):
                rows.append((b['id'], xw, xl))
        water_n, land_n = sum(len(r[1]) for r in rows), sum(len(r[2]) for r in rows)
        entry = {'year': year, 'photos': [p['id'] for p in years[year]], 'leafState': years[year][0]['leafState'],
                 'waterSamples': water_n, 'landSamples': land_n, 'bodiesWithWater': sum(1 for r in rows if len(r[1]))}
        if water_n < 500 or land_n < 500:
            entry['used'] = False
            entry['why'] = 'too little water or land the laser proves under this photo'
            calibration.append(entry)
            print(f'photo {year}: not used ({water_n} water, {land_n} land pixels)', flush=True)
            continue

        def stack(subset):
            X = np.concatenate([r[1] for r in subset] + [r[2] for r in subset])
            y = np.concatenate([np.ones(len(r[1])) for r in subset] + [np.zeros(len(r[2])) for r in subset])
            weights_w = max(1, sum(len(r[1]) for r in subset))
            weights_l = max(1, sum(len(r[2]) for r in subset))
            # balance the classes by subsampling the larger
            idx_w, idx_l = np.flatnonzero(y == 1), np.flatnonzero(y == 0)
            n = min(len(idx_w), len(idx_l), 200000)
            rng = keyed(year, *sorted(r[0] for r in subset))
            keep = np.concatenate([rng.permutation(idx_w)[:n], rng.permutation(idx_l)[:n]])
            return X[keep], y[keep]

        def folds(subset):
            """Every body judged by a model fitted on the bodies of the other folds (grouped cross-validation, up to
            `folds` folds: one body a fold on a ground of few). The balanced accuracy over every held-out pixel, and
            by body the shares of its laser water and its laser land the model calls so. Two halves were the first
            measure: on Lidingö's five bodies each model saw two or three, and the score was noise."""
            right_w, right_l, agree, agree_land = [], [], {}, {}
            calls = lambda model, x: predict(model, x.T.reshape(x.shape[1], -1, 1)).ravel() >= 0.5
            if sum(1 for r in subset if len(r[1])) >= 2:
                K = min(len(subset), RULE['folds'])
                for fold in range(K):
                    fit_on = [r for k, r in enumerate(subset) if k % K != fold]
                    test_on = [r for k, r in enumerate(subset) if k % K == fold]
                    if not any(len(r[1]) for r in fit_on) or not any(len(r[2]) for r in fit_on):
                        continue
                    model = fit_logistic(*stack(fit_on))
                    for r in test_on:
                        if len(r[1]):
                            right_w.append(calls(model, r[1]))
                            agree[r[0]] = float(right_w[-1].mean())
                        if len(r[2]):
                            right_l.append(~calls(model, r[2]))
                            agree_land[r[0]] = float(right_l[-1].mean())
            held = (float(np.concatenate(right_w).mean()) + float(np.concatenate(right_l).mean())) / 2 if right_w and right_l else None
            return held, agree, agree_land

        # where the laser's answer is not what the photo sees, it teaches nothing. A body whose laser water most of the
        # ground's photo does not call water is not open water on this photo (a reed bed on a flattened plate, a hollow
        # dry that spring); one whose laser land the photo calls water stands by a reed belt the laser took for ground
        # (Bro Hof's Mälaren shore, 1.6-2.2 m over water the photo shows open, 5 December). Such a body's other
        # half still teaches, and both are recorded
        held, agree, agree_land = folds(rows)
        no_water = sorted(i for i, v in agree.items() if v < RULE['bodyAgree'])
        no_land = sorted(i for i, v in agree_land.items() if v < RULE['bodyAgree'])
        if no_water or no_land:
            rows = [(i, xw[:0] if i in no_water else xw, xl[:0] if i in no_land else xl) for i, xw, xl in rows]
            held, _, _ = folds(rows)
        if no_water:
            entry['notOpenWater'] = {i: round(agree[i], 2) for i in no_water}
        if no_land:
            entry['notDryLand'] = {i: round(agree_land[i], 2) for i in no_land}
        X, y = stack(rows)
        model = fit_logistic(X, y)
        entry['fitAccuracy'] = round(balanced_accuracy(model, X, y), 4)
        entry['heldOutAccuracy'] = round(held, 4) if held is not None else None
        entry['used'] = (held if held is not None else entry['fitAccuracy']) >= RULE['heldOutLine']
        if not entry['used']:
            entry['why'] = f'held-out accuracy under {RULE["heldOutLine"]}'
        calibration.append(entry)
        if entry['used']:
            models[year] = model
        left = ''.join(f'; {what}: {", ".join(f"{i} ({v})" for i, v in entry[key].items())}' for key, what in (('notOpenWater', 'not open water on it'), ('notDryLand', 'its land not dry on it')) if entry.get(key))
        print(f'photo {year}: {water_n} water and {land_n} land pixels; fit {entry["fitAccuracy"]}, held out {entry["heldOutAccuracy"]}{left}', flush=True)
    used_years = [y for y in order if y in models]
    if not used_years:
        raise SystemExit('no photo of the ground could be calibrated')

    # ---- each body
    results, candidates = [], []
    only = set(job.get('trace') or [b['id'] for b in job['bodies']])
    for b in job['bodies']:
        if b['id'] not in only:
            continue
        base = {k: b[k] for k in ('id', 'level', 'levelMethod', 'overlap', 'near', 'isSea', 'isLake', 'area')}
        if not b.get('window'):
            results.append({**base, 'status': 'beyond-photo'})
            continue
        win, seed, dry_mask = windows[b['id']], seeds[b['id']], drys[b['id']]
        level = b['level']
        prob, have_any, per_year = np.zeros((win.rows, win.cols), np.float32), np.zeros((win.rows, win.cols), bool), {}
        newest = None
        for year in used_years:
            d, have = read_year(years[year], win)
            if have.mean() < 0.2:
                continue
            p = nd.gaussian_filter(predict(models[year], features(d)), 1.0)
            per_year[year] = (p, have, d)
            if newest is None:
                newest = year
                prob[have], have_any = p[have], have.copy()
            else:
                # an older year fills what the newest cannot see, and where the newest is unsure
                fill = have & (~have_any | (np.abs(prob - 0.5) < 0.2))
                prob[fill] = np.where(have_any[fill], (prob[fill] + p[fill]) / 2, p[fill])
                have_any |= have
        if newest is None:
            results.append({**base, 'status': 'beyond-photo'})
            continue
        seed_mask = win.mask([seed])
        bank = win.h > level + RULE['bankMetres']
        plate_height = plate_of(win, seed_mask)
        plate = plate_mask(win, plate_height)
        photo_water = have_any & (prob >= 0.5)
        sure = have_any & (prob >= RULE['sureOverDry'])
        refused = win.mask([Polygon(r['ring'], [h for h in r.get('holes', []) if len(h) >= 3]).buffer(0) for r in b.get('notWater', []) if len(r['ring']) >= 3])
        # the water's own height, where a photo sees its edge: the ground along the rim of the sure water joined to the
        # seed. A flattened plate's rim is the plate; a small pond's ground model is a flat patch inside margins sloped
        # up to the banks, and measured from the patch Ängsö's 11th lost a shaded corner. Never under the plate, never
        # over the runtime's level, which is fitted to a seed's outline and stood 6-25 cm over the plates at Ängsö:
        # ground 'within ten centimetres of the level' was a bank in shade.
        water_height, water_from = (plate_height, 'plate') if plate_height is not None else (level, 'level')
        seen_sure = sure & ~bank & ~refused
        if (seen_sure & seed_mask).any():
            seen_sure = nd.binary_propagation(seen_sure & seed_mask, mask=seen_sure)
            # the window's frame is no shore: water cut by it has its rim inside (Bro Hof's Mälaren)
            rim = seen_sure & ~nd.binary_erosion(seen_sure, border_value=1) & win.known
            if rim.sum() >= 20:
                rim_height = float(np.median(win.h[rim]))
                water_height = min(level, max(plate_height if plate_height is not None else -math.inf, rim_height))
                water_from = 'rim' if water_height == rim_height else water_from if water_height != level else 'level'
        # on the basin, any calibrated year's open water
        low_ground = win.h <= water_height + RULE['growAboveMetres']
        any_year = np.zeros_like(photo_water)
        for p_year, have_year, _ in per_year.values():
            any_year |= have_year & (p_year >= 0.5)
        photo_water = photo_water | (any_year & low_ground)
        # a reviewer's decision that ground the trace took is not water (water-decisions.json): `refused`, above
        # a stream leaves its pond: its channel is closed a few metres past the seed, so the trace does not run on along
        # a creek the stream's own line draws (Tortuna's, Upsala's). A pond broader than the channel flows round the gate
        from_seed = nd.distance_transform_edt(~seed_mask) * win.res
        gate = chans[b['id']] & (from_seed > RULE['streamGateMetres']) & (from_seed <= RULE['streamGateMetres'] + max(1.5, 2 * win.res))
        # the bank from the water's own height, once it is measured: from the level, which stood 15-17 cm over the water
        # at Veckefjärden, shade on banks 40 cm over the water was taken for water (its 4th, 6th and 16th)
        bank = win.h > water_height + RULE['bankMetres']
        blocked = bank | refused | (dry_mask & ~sure) | gate
        # the plate where a photo shows water, or under the crowns at its edge
        plate_seen = plate & nd.binary_dilation(photo_water, iterations=max(1, int(RULE['plateReachMetres'] / win.res)))
        core = ~blocked & (photo_water | plate_seen)
        low = ~blocked & have_any & (prob >= RULE['grow']) & (win.h <= water_height + RULE['growAboveMetres'])
        water = nd.binary_propagation(core, mask=core | low)
        # the shore on the body's own near infrared: halfway from its water to its bank
        d_new, have_new = per_year[newest][2], per_year[newest][1]
        nir = nd.gaussian_filter(d_new[3], 0.7)
        joined = nd.binary_propagation(water & seed_mask, mask=water) if (water & seed_mask).any() else water
        deep = nd.binary_erosion(joined, iterations=max(1, int(1.0 / win.res))) & have_new
        reach = nd.binary_dilation(joined, iterations=max(1, int(RULE['edgeReachMetres'] / win.res)))
        bankside = reach & ~nd.binary_dilation(joined, iterations=max(1, int(1.0 / win.res))) & have_new & ~any_year & ~blocked
        nir_edge = None  # the near infrared's halfway mark between the body's water and its bank, recorded as edgeNearInfrared
        looked = sum(have_y.astype(np.int32) for _, have_y, _ in per_year.values())

        def open_in(p_y, have_y, d_y):
            """Open water in a year: its model calls it water, and it is as dark as the body's own water in that year's
            near infrared, halfway to its bank. A year whose water and bank differ less is judged by its model alone."""
            nir_y = nd.gaussian_filter(d_y[3], 0.7)
            dw, db = deep & have_y, bankside & have_y
            if dw.sum() > 20 and db.sum() > 20:
                w_y, l_y = float(np.median(nir_y[dw])), float(np.median(nir_y[db]))
                if l_y - w_y >= RULE['edgeContrast']:
                    return have_y & (p_y >= 0.5) & (nir_y <= (w_y + l_y) / 2)
            return have_y & (p_y >= 0.5)
        votes = sum(open_in(*year).astype(np.int32) for year in per_year.values())
        if deep.sum() > 20 and bankside.sum() > 20:
            w_val, l_val = float(np.median(nir[deep])), float(np.median(nir[bankside]))
            if l_val - w_val >= RULE['edgeContrast']:
                nir_edge = round((w_val + l_val) / 2, 1)
                dark = reach & have_new & ~blocked & (nir <= nir_edge) & (win.h <= water_height + RULE['edgeAboveMetres'])
                water = nd.binary_propagation(water, mask=water | dark)
                # open water is dark in the near infrared. Water the newest photo shows brighter than halfway to the body's
                # bank is not open water, however sure the calibration is: a reed belt standing on the agency's plate inside
                # a builder's ring is water to a calibration fitted on that plate (Ribbingsfors's lake: 112 stands of
                # reed, sure to 0.85; Bro Hof's Mälaren shore). Two things keep it: the plate within the crowns' reach of
                # open water as dark as the body's (the crowns at a shore; open for 4 m across at least, not the dark gaps
                # in a reed bed, or for half a narrower body's mean width: over a creek no water is 4 m across, and the
                # crowns across it cut it in two, Tortuna's 14th and 39th), and open water in most of the photo years
                # (ice, or a glint, in one spring)
                across = min(RULE['openAcrossMetres'], seed.area / max(seed.length, 1e-6))
                k = max(1, int(across / 2 / win.res))
                open_now = nd.binary_erosion(water & sure & (nir <= nir_edge), iterations=k)
                vouch = plate & nd.binary_dilation(open_now, iterations=k + max(1, int(RULE['plateReachMetres'] / win.res)))
                bright = water & have_new & (nir > nir_edge) & ~vouch & ~(2 * votes > looked)
                water = water & ~bright
                # a patch cut out of the water's inside and nothing else, open water in another year, lies loose on the
                # water (lilies, a mat, a floe): the line follows the bank, not each patch. One bright in every year is a
                # standing island of reed (Ribbingsfors's off its south cape), and an island the laser raises was never water
                holes, n = nd.label(~water)
                if n:
                    border = set(np.unique(np.concatenate([holes[0], holes[-1], holes[:, 0], holes[:, -1]]))) - {0}
                    index = np.arange(1, n + 1)
                    size = nd.sum(np.ones_like(water), holes, index=index)
                    cut = nd.sum(bright, holes, index=index)
                    once = nd.sum(votes > 0, holes, index=index)
                    loose = np.array([False] + [(i + 1) not in border and cut[i] >= 0.9 * size[i] and once[i] >= 0.5 * size[i] for i in range(n)], bool)
                    water = water | loose[holes]
                # a mapped dry ring gives way where the evidence agrees against it: as dark as the body's water, on ground at
                # the water's own height, and open water in at least half the photo years (a strip a metre wide beside
                # bright turf is water to few models: Ängsö's 14th, two of four)
                agreed = dry_mask & ~bank & ~refused & ~gate & (2 * votes >= looked) & (nir <= nir_edge) & (win.h <= water_height + RULE['growAboveMetres'])
                water = nd.binary_propagation(water, mask=water | agreed)
        for decision in b.get('observedWater', []):
            water |= photographed_open_water(decision, job['photos'], win, blocked | dry_mask)
        water = nd.gaussian_filter(water.astype(np.float32), RULE['smoothMetres'] / win.res) > 0.5
        water = fill_small_holes(water, win.res)
        labels, n = nd.label(water)
        if n:
            inside = nd.sum(seed_mask, labels, index=np.arange(1, n + 1))
            sizes = nd.sum(np.ones_like(water), labels, index=np.arange(1, n + 1))
            keep = np.array([0] + [inside[i] >= 20 or inside[i] >= 0.2 * sizes[i] for i in range(n)], bool)
            body_mask = keep[labels]
            for i in range(n):
                if keep[i + 1] or sizes[i] * win.res ** 2 < RULE['candidateSquareMetres']:
                    continue
                comp = labels == i + 1
                if photo_water[comp].mean() < 0.6 or chans[b['id']][comp].mean() > 0.5:
                    continue
                poly = max(parts(polygons(comp, win.transform)), key=lambda g: g.area, default=None)
                if poly is not None:
                    candidates.append({'nearBody': b['id'], 'ring': ring_out(poly.simplify(RULE['simplifyMetres'])), 'squareMetres': round(poly.area, 1),
                                       'photoShare': round(float(photo_water[comp].mean()), 2), 'plateShare': round(float(plate[comp].mean()), 2)})
        else:
            body_mask = water
        touch = 0
        for side, frame in zip(b['window'].get('open', []), (np.s_[:, :2], np.s_[-2:, :], np.s_[:, -2:], np.s_[:2, :])):
            if side:
                touch += int((body_mask[frame] & have_any[frame]).sum())
        if body_mask.sum() * win.res ** 2 < RULE['minimumSquareMetres']:
            results.append({**base, 'status': 'no-evidence', 'why': 'neither photo nor laser shows water joined to the seed'})
            continue
        traced = polygons(body_mask, win.transform)
        # where the window runs past the photos, the seed stands
        seen = polygons(nd.binary_erosion(have_any, iterations=3), win.transform)
        traced = unary_union([traced, seed.difference(seen)]).buffer(0)
        traced = rounded(traced)
        keep_parts = [g for g in parts(traced) if g.area >= RULE['minimumSquareMetres']]
        main = max(keep_parts, key=lambda g: g.intersection(seed).area + 1e-3 * g.area)
        # the body's own water cut off from its main water, by a bridge's mapped deck or a creek that leaves the seed
        # and comes back, is drawn as a piece of the body; what lies mostly outside the seed is not the body's
        pieces = [g for g in keep_parts if g is not main and g.area >= RULE['pieceSquareMetres']
                  and g.intersection(seed).area >= RULE['pieceInSeed'] * g.area]
        others = [g for g in keep_parts if g is not main and not any(g is p for p in pieces) and g.intersection(seed).area > 1]

        def with_islands(g):
            isles = [Polygon(r) for r in g.interiors if Polygon(r).area >= RULE['holeSquareMetres']]
            return Polygon(g.exterior, [i.exterior.coords for i in isles]), isles
        main, islands = with_islands(main)
        pieces = [with_islands(g) for g in sorted(pieces, key=lambda g: -g.area)]
        whole = unary_union([main] + [g for g, _ in pieces])
        iou = whole.intersection(seed).area / max(whole.union(seed).area, 1e-6)
        shift = mean_distance(whole, seed)
        flags = []
        above = have_any & (prob >= 0.7) & bank & win.mask([seed.buffer(3)])
        if above.sum() * win.res ** 2 > 0.1 * main.area:
            flags.append('photo-water-above-bank')
        if iou < 0.7:
            flags.append('large-change')
        if others:
            flags.append('split')
        if pieces:
            flags.append('pieces')
        over_dry = (body_mask & dry_mask).sum() * win.res ** 2
        if over_dry >= 2:
            flags.append('mapped-dry-ring-over-water')
        if len(per_year) >= 2:
            ys = list(per_year)
            a, b2 = per_year[ys[0]], per_year[ys[1]]
            both = a[1] & b2[1] & ~bank & ~dry_mask & win.mask([whole.buffer(5)])
            wa, wb = (a[0] >= 0.5) & both, (b2[0] >= 0.5) & both
            agree = (wa & wb).sum() / max((wa | wb).sum(), 1)
            if agree < RULE['yearsAgree']:
                flags.append('years-disagree')
        else:
            agree = None
        edge = edge_evidence(main, win, water_height, prob, dry_mask)
        record = {**base, 'status': 'traced', 'ring': ring_out(main), 'islands': [ring_out(Polygon(i.exterior)) for i in islands],
                  **({'parts': [{'ring': ring_out(g), 'islands': [ring_out(Polygon(i.exterior)) for i in isles], 'squareMetres': round(g.area, 1)}
                                for g, isles in pieces]} if pieces else {}),
                  'squareMetres': round(whole.area, 1), 'seedSquareMetres': round(seed.area, 1), 'iou': round(iou, 3),
                  'meanShiftMetres': shift[0], 'maxShiftMetres': shift[1], 'photo': newest, 'years': list(per_year),
                  'yearsAgree': None if agree is None else round(float(agree), 3), 'edge': edge,
                  'edgeNearInfrared': nir_edge, 'plateMetres': plate_height, 'waterMetres': round(water_height, 3), 'waterFrom': water_from, 'plateShare': round(float((plate & body_mask).sum() / max(body_mask.sum(), 1)), 3),
                  'photoShare': round(float((photo_water & body_mask).sum() / max(body_mask.sum(), 1)), 3),
                  'flags': flags, 'windowTouch': round(touch * win.res, 1), 'otherParts': [round(g.area, 1) for g in others], 'mappedDryUnderWaterSquareMetres': round(float(over_dry), 1)}
        results.append(record)

        d0 = per_year[newest][2]
        rgb, nir = stretch(d0[:3], per_year[newest][1]), stretch(d0[[3, 0, 1]], per_year[newest][1])
        older = [y for y in per_year if y != newest]
        chance = np.repeat((np.clip(prob, 0, 1) * 255).astype(np.uint8)[..., None], 3, axis=2)
        panels = [(f'{newest} photo', rgb), (f'{newest} near infrared', nir), ('photo water, calibrated (white = water)', chance),
                  ('laser: under the water (slate), plate (blue), bank (brown)', relief(win, water_height, plate))]
        drawn = [main] + [g for g, _ in pieces]
        title = f"{b['id']}  level {level:.2f}  seed {seed.area:.0f} m2 -> traced {whole.area:.0f} m2  IoU {iou:.2f}  moved {shift[0]:.1f} m (max {shift[1]:.1f})  {' '.join(flags)}"
        sheet(out / 'sheets' / f"{b['id']}.png", panels, win,
              [([g for g in dry_all if g.intersects(win.box())], (255, 70, 70), 1), ([seed], (255, 220, 0), 2), (drawn, (0, 255, 255), 2)], title)
        blind = [(f'{newest} photo', rgb)] + ([(f'{older[0]} photo', stretch(per_year[older[0]][2][:3], per_year[older[0]][1]))] if older else []) + [(f'{newest} near infrared', nir)]
        sheet(out / 'blind' / f"{b['id']}.png", blind, win, [(drawn, (0, 255, 255), 2)], f"{b['id']}")
        shore_tiles(out, b['id'], win, drawn, per_year, newest, older[0] if older else None)
        print(f"{b['id']}: {seed.area:.0f} -> {whole.area:.0f} m2, IoU {iou:.2f}, moved {shift[0]:.1f} m, edge {edge}, {' '.join(flags)}", flush=True)

    (out / 'result.json').write_text(json.dumps({'groundId': job['groundId'], 'rule': RULE, 'calibration': calibration,
                                                 'models': {str(y): {k: v.tolist() for k, v in m.items()} for y, m in models.items()},
                                                 'bodies': results, 'candidates': candidates}, indent=1), encoding='utf-8')


if __name__ == '__main__':
    main()
