#!/usr/bin/env python3
"""A ground's hard ground round the club, traced from its photos and its laser (14 December 2026, owner request:
"In Johannesberg, i think the ground around the clubhouse and parkinglots look quite off. Can we trace and solve
that?", then "And the parkinglots and roads paths around the clubhouse and the driving range").

    node tools/hard-ground-trace.mjs --ground <id>     gathers the job from the published ground and runs this

The job names the ground's 4-band photos (R, G, B, NIR: the photos the water and the rock are traced from), the
club's zone (round its own buildings and its practice ground, and what the ground's decisions add), the ground
mapped as something else, the mapped ways and car parks, the decided car parks, and the laser's ground and highest
return. This tool decides where the ground is hard, what it is drawn as, and where the ways run:

- HARD GROUND is bare in the newest leaf-on photo and open to the sky. A pixel is hard where its vegetation index
  lies below `indexShare` of the way from the ground's own car parks and roads to its own turf (greens, tees and
  fairways: a drought fairway still bears more green than gravel does), where it is not warm (red over blue, as a
  share of brightness, under `warmCut`: bare soil, sand and a heap of earth are warm, asphalt and gravel are not; in a
  mapped way's own band, `wayBandMetres` past its drawn half-width, a brown gravel road is hard whatever its warmth,
  and so is tan gravel or paving inside one of the ground's `warmHard` decisions),
  and where the laser's highest return stands under `canopyMetres` over its ground, widened by a metre: a crown or a
  roof (its empty cells filled from their neighbours). A leaf-off photo cannot tell dormant grass from gravel, so only
  the newest leaf-on photo decides; the older ones are on the sheets to show what changed.
- IN SHADE the index is read against the ground's own turf and ways in shade: shade is lit by the sky alone, blue
  ((blue - red) over brightness above `shadeBlue`; sunlit asphalt and gravel lie near nought), and a lawn in a
  house's shadow is nearly as bare by its index as a road in the sun. Where the ground has too little of either in
  shade (`shadeLeastReference` pixels), nothing in shade is hard but by the fills below.
- NEVER ON GROUND MAPPED AS SOMETHING ELSE: buildings, greens, tees, fairways, bunkers, the range and the practice
  greens, water and its ditches, sand, the traced rock, the reviewed hard ground already mapped, and the ground's
  own `notHard` decisions.
- A CAR IS HARD GROUND (a car park is full of them, and a red one is warm): holes under `fillSquareMetres` are filled.
  So is a tree's pit in a car park.
- UP TO THE WALL: the photo's roofs lean off their footprints, over the ground beside them. Bare ground within
  `wallMetres` of a footprint, next to hard ground, is hard: a forecourt runs to its wall, and a lawn is green. A
  leaning roof is bare too, and a slate roof in its own shade as blue as a road in shade: where one is traced, the
  looks find it and the ground's `notHard` decisions keep it out. (Measuring each roof's lean against the laser was
  tried: the photo's strongest edges by a house are its shadow's, and the lean found was the shadow's.)
- ONLY ROUND THE CLUB: the zone is the club's own buildings grown by `clubMetres`, the practice ground by
  `practiceMetres`, the mapped car parks by `parkingMetres`, and the decisions' own rings. From the zone a mapped way
  is followed out along its band (ground under `followWidthMetres` wide, in the way's own band) for `followMetres`,
  so a path does not end in the rough at the zone's edge, and a farmyard beyond it is not traced.
- A MAPPED WAY RUNS WHERE THE PHOTO SHOWS IT: each mapped path, track and road in the traced ground is moved, point
  by point, across itself to the middle of the band it lies in (searched `snapMetres` to either side, a band
  `snapBand` wide at most); its moves are smoothed, carried over stretches the photo cannot show (under a crown),
  and eased to nothing over `easeMetres` where it leaves the traced ground. Outside, it is as it was.
- ASPHALT OR GRAVEL, ONE TO A PIECE, BY HOW IT LOOKS: the traced ground is cut into pieces, each way's corridor
  (its band's width, at most `corridorMostMetres` to a side) and each yard between them, and each piece is drawn as
  one material from the brightness of its own sunlit, bare pixels (cars, lines and shade left out: a car park full
  of dark cars, or in a house's shadow, is still gravel). The cut lies halfway between the two tones' means; tones
  closer than `materialGap` are one material, gravel. A piece the photo cannot read takes its neighbour's. A way
  whose corridor reads otherwise than it is drawn is drawn as its corridor reads.
- A CAR PARK is the ground's own judgement: a decided point in `parking` names the yard cars park in, and the car
  park is that yard as traced, its lawns kept out; a decided ring (a row of bays along a road, a yard that runs on
  past its car park) takes every piece of the traced ground inside it. Detaljerad 3D
  parks its cars there by its own rule. Once the ground has said where its cars park (decided car parks, or a
  campus that draws the club's own: Ängsö), the mapped car parks more than half inside the zone round the club's
  buildings, practice ground and decisions are replaced, never one a facility stands in for or one on grass, nor one in the
  zone only by its own `parkingMetres` (Ängsö's two far car parks were dropped so). Without either, the mapped ones
  are kept as they are.

Writes trace.json (areas, ways, car parks, calibration), sheets/ for the first look and blind/ for the second
(each sheet one 128 m tile: the newest photo with what is drawn, the same photo bare, an older photo). The photos
are private: the sheets stay in output/, which is never staged.
"""
import hashlib
import json
import math
import sys
import warnings
from pathlib import Path

import numpy as np
import rasterio
from rasterio import features
from rasterio.enums import Resampling
from rasterio.transform import from_origin
from rasterio.windows import from_bounds
from scipy import ndimage
from scipy.interpolate import LinearNDInterpolator
from scipy.spatial import Delaunay
from shapely.geometry import Polygon, LineString, MultiPolygon, Point, mapping, shape, box as shapely_box
from shapely.ops import unary_union
from shapely import set_precision
from PIL import Image, ImageDraw

warnings.filterwarnings('ignore', message='All-NaN slice')
warnings.filterwarnings('ignore', message='Mean of empty slice')

HARD = {
    'pixelMetres': 0.25,
    'tileMetres': 128.0,
    'turfQuantile': 10,
    'bareQuantile': 25,
    'indexShare': 0.45,
    'warmCut': 0.09,
    'canopyMetres': 2.5,
    'fillSquareMetres': 15.0,
    'wallMetres': 3.0,
    'clubMetres': 60.0,
    'practiceMetres': 30.0,
    'parkingMetres': 20.0,
    'followMetres': 150.0,
    'followWidthMetres': 6.0,
    'leastSquareMetres': 6.0,
    'closeMetres': 0.5,
    'simplifyMetres': 0.3,
    'componentLeastSquareMetres': 20.0,
    'materialLeastSquareMetres': 20.0,
    'snapMetres': 8.0,
    'snapBand': [1.0, 14.0],
    'snapLeastShare': 0.3,
    'easeMetres': 15.0,
    'shadeBlue': 0.25,
    'shadeLeastReference': 400,
    'toneMetres': 15,
    'objectContrast': 30.0,
    'objectColour': 0.28,
    'pieceLeastGround': 40,
    'pieceSunShare': 0.2,
    'corridorMostMetres': 6.0,
    'materialGap': 25.0,
    'wayLeastMetres': 10.0,
    'wayBandMetres': 3.0,
}


def disc(radius_px):
    r = max(1, int(round(radius_px)))
    y, x = np.ogrid[-r:r + 1, -r:r + 1]
    return x * x + y * y <= r * r


def polygon_of(ring, holes=()):
    try:
        p = Polygon(ring, [h for h in holes if len(h) >= 3]).buffer(0)
    except Exception:
        return None
    return p if not p.is_empty else None


def raster(geoms, transform, shp):
    geoms = [g for g in geoms if g is not None and not g.is_empty]
    if not geoms:
        return np.zeros(shp, bool)
    return features.rasterize([(mapping(g), 1) for g in geoms], out_shape=shp, transform=transform, all_touched=False).astype(bool)


def read_photo(photo, box, shp):
    w, s, e, n = box
    with rasterio.open(photo['file']) as src:
        win = from_bounds(w, s, e, n, src.transform)
        a = src.read(window=win, out_shape=(src.count, shp[0], shp[1]), boundless=True, fill_value=0,
                     resampling=Resampling.average).astype(np.float32)
    return a


def ndvi(a):
    return (a[3] - a[0]) / np.maximum(a[3] + a[0], 1.0)


def laser_grids(job, box, res, shp):
    """The laser's ground over the window at 1 m, and how far its highest return stands over it, at `res`."""
    lf = job.get('laser')
    if not lf:
        return None
    w, s, e, n = box
    pts = np.fromfile(lf['file'], dtype=np.float32).reshape(-1, 3)
    pe = pts[:, 0].astype(np.float64) + lf['originEasting']
    pn = pts[:, 1].astype(np.float64) + lf['originNorthing']
    m = (pe > w - 6) & (pe < e + 6) & (pn > s - 6) & (pn < n + 6)
    if m.sum() < 100:
        return None
    cols, rows = int(math.ceil(e - w)), int(math.ceil(n - s))
    f = LinearNDInterpolator(Delaunay(np.c_[pe[m] - w, pn[m] - s]), pts[m, 2])
    ee, nn = np.meshgrid(np.arange(cols) + 0.5, (n - s) - (np.arange(rows) + 0.5))
    g = f(ee, nn).astype(np.float32)
    t = lf['top']
    top = np.fromfile(t['file'], dtype=np.float32).reshape(t['rows'], t['cols'])
    ys = np.floor(lf['box'][3] - (n - (np.arange(rows) + 0.5))).astype(int)
    xs = np.floor(w + np.arange(cols) + 0.5 - lf['originEasting']).astype(int)
    oky = (ys >= 0) & (ys < top.shape[0])
    okx = (xs >= 0) & (xs < top.shape[1])
    hi = np.full((rows, cols), np.nan, np.float32)
    hi[np.ix_(oky, okx)] = top[np.ix_(ys[oky], xs[okx])]
    # the laser's highest return leaves whole rows and columns of 1 m cells empty between its scan lines (a third of
    # them over Johannesberg's clubhouse), and an empty cell in a crown or on a roof is open ground to this tool: each
    # empty cell takes the mean of its neighbours either side, twice
    for _ in range(2):
        nb = np.stack([np.roll(hi, 1, 0), np.roll(hi, -1, 0), np.roll(hi, 1, 1), np.roll(hi, -1, 1)])
        with np.errstate(all='ignore'):
            fill = np.nanmean(nb, axis=0)
        hi = np.where(np.isnan(hi), fill, hi)
    over = np.where(np.isfinite(hi) & np.isfinite(g), hi - g, 0)
    covered = ndimage.binary_dilation(over > HARD['canopyMetres'], iterations=1)
    up = lambda x: np.asarray(Image.fromarray(x.astype(np.uint8) * 255).resize((shp[1], shp[0]), Image.NEAREST)) > 127
    return {'covered': up(covered)}


def geodesic_follow(seed, through, steps):
    """The pixels of `through` reachable from `seed` within `steps` steps (8-connected), at the grid given."""
    reached = seed & through
    frontier = reached.copy()
    st = np.ones((3, 3), bool)
    for _ in range(steps):
        grown = ndimage.binary_dilation(frontier, structure=st) & through & ~reached
        if not grown.any():
            break
        reached |= grown
        frontier = grown
    return reached


def to_polys(mask, transform, least, simplify):
    out = []
    for geom, value in features.shapes(mask.astype(np.uint8), mask=mask, transform=transform, connectivity=8):
        if value != 1:
            continue
        p = shape(geom).buffer(0)
        if p.is_empty:
            continue
        p = p.simplify(simplify, preserve_topology=True).buffer(0)
        for part in (p.geoms if isinstance(p, MultiPolygon) else [p]):
            if part.area >= least:
                out.append(part)
    return out


def ring_out(coords):
    return [[round(x, 2), round(y, 2)] for x, y in list(coords)[:-1]]


def normal_form(poly):
    """A polygon as rings that start at their lowest-left point and run counter-clockwise, rounded to the cm, so a
    trace that moves nothing writes the same record."""
    from shapely.geometry.polygon import orient
    poly = orient(set_precision(poly, 0.01), 1.0)
    def start(r):
        pts = ring_out(r.coords)
        k = min(range(len(pts)), key=lambda i: (pts[i][1], pts[i][0]))
        return pts[k:] + pts[:k]
    return start(poly.exterior), [start(h) for h in poly.interiors]


def snap_way(line, hard, transform, inv, zone_trace, res):
    """A mapped way moved across itself onto the middle of the hard band it lies in, where the photo shows one; eased
    to nothing where it leaves the traced ground. Returns (new line, share of its traced length found, its width)."""
    ls = LineString(line)
    if ls.length < 2:
        return line, 0.0, None, False
    step = 1.0
    n = max(2, int(math.ceil(ls.length / step)) + 1)
    pts = np.array([ls.interpolate(i * ls.length / (n - 1)).coords[0] for i in range(n)])
    tang = np.gradient(pts, axis=0)
    tang /= np.maximum(np.hypot(tang[:, 0], tang[:, 1])[:, None], 1e-9)
    nor = np.c_[-tang[:, 1], tang[:, 0]]
    inside = np.array([zone_trace(p) for p in pts])
    if not inside.any():
        return line, 0.0, None, False
    R = HARD['snapMetres']
    offs = np.arange(-R, R + res / 2, res / 2)
    found = np.full(n, np.nan)
    widths = np.full(n, np.nan)
    H, W = hard.shape
    for i in range(n):
        if not inside[i]:
            continue
        q = pts[i][None, :] + offs[:, None] * nor[i][None, :]
        cols, rows = inv * (q[:, 0], q[:, 1])
        cols = np.floor(cols).astype(int); rows = np.floor(rows).astype(int)
        ok = (rows >= 0) & (rows < H) & (cols >= 0) & (cols < W)
        v = np.zeros(len(offs), bool)
        v[ok] = hard[rows[ok], cols[ok]]
        if not v.any():
            continue
        # runs of hard ground across the way
        edges = np.diff(np.r_[0, v.astype(int), 0])
        starts = np.where(edges == 1)[0]; ends = np.where(edges == -1)[0] - 1
        best = None
        for a, b in zip(starts, ends):
            lo, hi = offs[a], offs[b]
            width = hi - lo + res / 2
            centre = (lo + hi) / 2
            if lo <= 0 <= hi or best is None or abs(centre) < abs(best[0]):
                cand = (centre, width, lo <= 0 <= hi)
                if best is None or cand[2] and not best[2] or (cand[2] == best[2] and abs(centre) < abs(best[0])):
                    best = cand
        centre, width, through = best
        if width > HARD['snapBand'][1]:
            # the way runs through a paved area wider than any way: it lies on hard ground as it is
            if through:
                found[i] = 0.0
            continue
        if width < HARD['snapBand'][0]:
            continue
        found[i] = centre
        widths[i] = width
    known = np.isfinite(found)
    share = float(known[inside].mean()) if inside.any() else 0.0
    if share < HARD['snapLeastShare']:
        return line, share, None, False
    idx = np.arange(n)
    o = np.interp(idx, idx[known], found[known])
    o = ndimage.median_filter(o, size=7, mode='nearest')
    o = ndimage.gaussian_filter1d(o, 3.0, mode='nearest')
    # ease to nothing where the way leaves the traced ground
    d_out = ndimage.distance_transform_edt(np.r_[True, inside, True])[1:-1] * step
    ease = np.clip(d_out / HARD['easeMetres'], 0, 1)
    ease = 0.5 - 0.5 * np.cos(np.pi * ease)
    o = o * ease * inside
    moved = pts + o[:, None] * nor
    out = LineString(moved).simplify(0.2)
    # keep the way's own ends where it ends outside the traced ground
    coords = [[round(x, 2), round(y, 2)] for x, y in out.coords]
    wmed = float(np.nanmedian(widths)) if np.isfinite(widths).sum() >= 5 else None
    return coords, share, wmed, True


def ground_tone(a, hard, res, metres=15):
    """The hard ground's own brightness round each pixel: the median of its hard pixels in blocks a third of `metres`
    across, and the median of those over the block and its neighbours, so a car does not move it."""
    b = a[:3].mean(0)
    k = max(1, int(round(metres / 3 / res)))
    H, W = b.shape
    hb = (H // k) * k; wb = (W // k) * k
    blocks = np.where(hard[:hb, :wb], b[:hb, :wb], np.nan).reshape(hb // k, k, wb // k, k).transpose(0, 2, 1, 3).reshape(hb // k, wb // k, k * k)
    share = np.isfinite(blocks).mean(axis=2)
    with np.errstate(all='ignore'):
        coarse = np.where(share > 0.2, np.nanmedian(blocks, axis=2), np.nan)
    fill = float(np.nanmedian(coarse)) if np.isfinite(coarse).any() else 128.0
    with np.errstate(all='ignore'):
        windows = np.lib.stride_tricks.sliding_window_view(np.pad(coarse, 1, constant_values=np.nan), (3, 3))
        bg = np.nanmedian(windows.reshape(windows.shape[0], windows.shape[1], -1), axis=2)
    bg = np.where(np.isfinite(bg), bg, fill)
    bg = np.kron(bg, np.ones((k, k)))
    return np.pad(bg, ((0, H - bg.shape[0]), (0, W - bg.shape[1])), mode='edge').astype(np.float32)


def keyhole(poly):
    """A polygon with holes as one ring: each hole opened to the outside by a slit 2 cm wide, so a car park keeps its
    lawns out (a car park's ring has no holes)."""
    from shapely.ops import nearest_points
    for h in list(poly.interiors):
        a_, b_ = nearest_points(Polygon(h).exterior, poly.exterior)
        poly = poly.difference(LineString([a_, b_]).buffer(0.01, cap_style=2)).buffer(0)
        if isinstance(poly, MultiPolygon):
            poly = max(poly.geoms, key=lambda q: q.area)
    return Polygon(poly.exterior)


def two_means(values, weights):
    """The cut between two tones: halfway between the weighted means either side of it, settled."""
    order = np.argsort(values)
    cw = np.cumsum(weights[order])
    cut = float(values[order][min(np.searchsorted(cw, cw[-1] / 2), len(values) - 1)])
    lo_m = hi_m = cut
    for _ in range(50):
        lo = values < cut
        if lo.all() or (~lo).all():
            break
        lo_m = float(np.average(values[lo], weights=weights[lo])); hi_m = float(np.average(values[~lo], weights=weights[~lo]))
        new = 0.5 * (lo_m + hi_m)
        if abs(new - cut) < 0.05:
            cut = new
            break
        cut = new
    return cut, lo_m, hi_m


def stretch(a):
    out = np.zeros(a.shape[1:] + (3,), np.uint8)
    for k in range(3):
        lo, hi = np.percentile(a[k], [1, 99])
        out[..., k] = np.clip((a[k] - lo) / max(hi - lo, 1) * 255, 0, 255)
    return out


def trace(job):
    out = Path(job['out'])
    for d in ('sheets', 'blind'):
        (out / d).mkdir(parents=True, exist_ok=True)
        for old in (out / d).glob('*.png'):
            old.unlink()
    res = HARD['pixelMetres']
    reach = {'club': HARD['clubMetres'], 'practice': HARD['practiceMetres'], 'parking': HARD['parkingMetres'], 'decided': 0.0}
    zone = unary_union([p.buffer(reach[z['grow']]) for z in job['zone'] for p in [polygon_of(z['ring'])] if p is not None])
    # and the zone without the mapped car parks' own reach, which judges the car parks themselves
    club_zone = unary_union([p.buffer(reach[z['grow']]) for z in job['zone'] if z['grow'] != 'parking'
                             for p in [polygon_of(z['ring'])] if p is not None])
    win = zone.buffer(HARD['followMetres'] + 10)
    photos = job['photos']
    newest = max((p for p in photos if p['leafState'] == 'leaf-on'), key=lambda p: (int(p['year']), p['id']))['year']
    cover = unary_union([shapely_box(*p['bounds']) for p in photos if p['year'] == newest])
    win = win.intersection(cover)
    w, s, e, n = [math.floor(v) if i < 2 else math.ceil(v) for i, v in enumerate(win.bounds)]
    box = (w, s, e, n)
    W, H = int(round((e - w) / res)), int(round((n - s) / res))
    shp = (H, W)
    transform = from_origin(w, n, res, res)
    inv = ~transform
    print(f'window {box} {W}x{H}', flush=True)

    def mosaic(year):
        acc = np.zeros((4, H, W), np.float32); got = np.zeros(shp, bool)
        for p in photos:
            if p['year'] != year:
                continue
            b = p['bounds']
            if b[2] <= w or b[0] >= e or b[3] <= s or b[1] >= n:
                continue
            a = read_photo(p, box, shp)
            m = (a[:3].sum(0) > 0) & ~got
            acc[:, m] = a[:, m]; got |= m
        return acc, got

    a, got = mosaic(newest)
    v = ndimage.uniform_filter(ndimage.median_filter(ndimage.uniform_filter(ndvi(a), 2), 3), 1)
    bright = a[:3].mean(0)
    # warmth read over a metre and a half: a bunker's shaded lip is as warm as its sand
    warm = ndimage.median_filter((a[0] - a[2]) / np.maximum(bright, 1), size=int(round(1.5 / res)) | 1)
    # shade: lit by the sky alone, blue
    shade = ndimage.median_filter((a[2] - a[0]) / np.maximum(bright, 1) > HARD['shadeBlue'], size=int(round(1.0 / res)) | 1) & got
    sun = ~shade

    ex = job['exclude']
    def polys(rings):
        return [p for p in (polygon_of(r['ring'] if isinstance(r, dict) else r, r.get('innerRings', []) if isinstance(r, dict) else ()) for r in rings) if p is not None]
    footprints = polys(ex['buildings'])
    foot = raster(footprints, transform, shp)
    play = raster(polys(ex['play']), transform, shp)
    water = raster(polys(ex['water']) + [LineString(l['line']).buffer(l['half'] + 0.5) for l in ex.get('waterLines', []) if len(l['line']) >= 2], transform, shp)
    sand = raster(polys(ex['sand']), transform, shp)
    rock = raster(polys(ex['rock']), transform, shp)
    known_polys = polys(ex['knownHard'])
    known = raster(known_polys, transform, shp)
    not_hard = raster(polys(ex['notHard']), transform, shp)
    turf = raster([p.buffer(-1.0) for p in polys(ex['turf'])], transform, shp) & got
    bare_ref = raster([p.buffer(-0.5) for p in polys(job['parking'])] + [LineString(wy['line']).buffer(0.6) for wy in job['ways'] if len(wy['line']) >= 2 and wy['bareReference']], transform, shp) & got
    laser = laser_grids(job, box, res, shp)
    covered = laser['covered'] if laser else np.zeros(shp, bool)
    # the mapped ways' own bands: a way is bare in the photo whatever its gravel's colour
    way_band = raster([LineString(wy['line']).buffer(wy['half'] + HARD['wayBandMetres']) for wy in job['ways'] if len(wy['line']) >= 2], transform, shp)
    # the ground's own warmHard decisions: a yard or a walk of tan gravel or paving, which the warmth test takes for soil
    warm_ok = raster(polys(job.get('warmHard', [])), transform, shp)

    vt = float(np.percentile(v[turf & sun], HARD['turfQuantile'])) if (turf & sun).sum() > 500 else 0.3
    vb = float(np.percentile(v[bare_ref & sun], HARD['bareQuantile'])) if (bare_ref & sun).sum() > 200 else -0.1
    cut = vb + HARD['indexShare'] * (vt - vb)
    ts, bs = turf & shade, bare_ref & shade
    cut_s = vts = vbs = None
    if ts.sum() >= HARD['shadeLeastReference'] and bs.sum() >= HARD['shadeLeastReference']:
        vts = float(np.percentile(v[ts], HARD['turfQuantile'])); vbs = float(np.percentile(v[bs], HARD['bareQuantile']))
        if vts > vbs:
            cut_s = vbs + HARD['indexShare'] * (vts - vbs)
    print(f'calibration newest {newest}: turf q{HARD["turfQuantile"]} {vt:.3f}, ways q{HARD["bareQuantile"]} {vb:.3f}, cut {cut:.3f}; '
          f'in shade ({ts.sum()} turf, {bs.sum()} way pixels): ' + (f'turf {vts:.3f}, ways {vbs:.3f}, cut {cut_s:.3f}' if cut_s is not None else 'too little to read: nothing in shade is hard by its index'), flush=True)

    elsewhere = foot | play | water | sand | rock | known | not_hard
    bare = np.where(shade, (v < cut_s) if cut_s is not None else False, v < cut) & got
    hard = bare & ((warm < HARD['warmCut']) | way_band | warm_ok) & ~covered & ~elsewhere
    hard = ndimage.binary_opening(hard, structure=disc(0.3 / res))
    # cars, a red car, a manhole, a tree's pit: small holes in hard ground are hard ground
    holes = ndimage.binary_fill_holes(hard) & ~hard
    lab, nl = ndimage.label(holes)
    if nl:
        sizes = ndimage.sum(np.ones(shp), lab, range(1, nl + 1)) * res * res
        small = np.zeros(nl + 1, bool); small[1:] = sizes < HARD['fillSquareMetres']
        hard |= small[lab] & ~foot & ~play & ~water
    # up to the wall: bare ground under a leaning roof's image beside hard ground
    near_wall = ndimage.binary_dilation(foot, structure=disc(HARD['wallMetres'] / res)) & ~foot
    hard |= near_wall & bare & ((warm < HARD['warmCut']) | warm_ok) & ndimage.binary_dilation(hard, structure=disc(HARD['wallMetres'] / res)) & ~(elsewhere & ~foot)
    hard &= ~elsewhere
    hard = ndimage.binary_closing(hard, structure=disc(HARD['closeMetres'] / res)) & ~elsewhere

    zone_m = raster([zone], transform, shp)
    # follow the ways out of the zone along their bands, at 1 m
    k = int(round(1.0 / res))
    Hc, Wc = H // k, W // k
    hc = hard[:Hc * k, :Wc * k].reshape(Hc, k, Wc, k).mean(axis=(1, 3)) > 0.4
    zc = zone_m[:Hc * k, :Wc * k].reshape(Hc, k, Wc, k).mean(axis=(1, 3)) > 0.5
    wide = ndimage.binary_opening(hc, structure=disc(HARD['followWidthMetres'] / 2))
    band = hc & ~wide
    seed = hc & zc
    wc = way_band[:Hc * k, :Wc * k].reshape(Hc, k, Wc, k).mean(axis=(1, 3)) > 0.3
    reach = geodesic_follow(seed, zc & hc | band & wc, int(HARD['followMetres']))
    reach = ndimage.binary_dilation(reach, iterations=1)
    reach_f = np.kron(reach, np.ones((k, k), bool))
    reach_f = np.pad(reach_f, ((0, H - reach_f.shape[0]), (0, W - reach_f.shape[1])))
    traced = hard & (zone_m | reach_f | warm_ok)
    # keep only what is connected to the zone, or decided warmHard: a footpath that a bike rack or a tree's shade cuts
    # off from the club's ground is still the club's
    lab, nl = ndimage.label(traced)
    if nl:
        touch = np.unique(lab[traced & (zone_m | warm_ok)]); keep = np.zeros(nl + 1, bool); keep[touch[touch > 0]] = True
        traced = keep[lab]
    # a lone speck is a bunker's shaded lip, a stone or a shadow: only ground of some size is traced
    lab, nl = ndimage.label(traced)
    if nl:
        sizes = ndimage.sum(np.ones(shp), lab, range(1, nl + 1)) * res * res
        big = np.zeros(nl + 1, bool); big[1:] = sizes >= HARD['componentLeastSquareMetres']
        traced = big[lab]

    if job.get('debugBox'):
        de, dn, de1, dn1 = job['debugBox']
        c0, r0 = inv * (de, dn1); c1, r1 = inv * (de1, dn)
        sl = (slice(int(r0), int(r1)), slice(int(c0), int(c1)))
        np.savez_compressed(out / 'debug.npz', a=a[:, sl[0], sl[1]], traced=traced[sl], foot=foot[sl], covered=covered[sl], shade=shade[sl],
                            bare=bare[sl], hard=hard[sl], elsewhere=elsewhere[sl], warm_ok=warm_ok[sl], warm=warm[sl])
    # the mapped ways, moved onto the photo's ways
    traced_zone = traced | ndimage.binary_dilation(traced, structure=disc(2.0 / res))
    def in_traced(p):
        c, r = inv * (p[0], p[1])
        c, r = int(c), int(r)
        return 0 <= r < H and 0 <= c < W and bool(traced_zone[r, c])
    snapped = []
    for wy in job['ways']:
        if len(wy['line']) < 2:
            continue
        line, share, width, moved = snap_way(wy['line'], traced, transform, inv, in_traced, res)
        snapped.append({'wy': wy, 'line': line if moved else wy['line'], 'share': share, 'width': width, 'moved': moved})

    # pieces: each way's corridor (roads over tracks over paths), and each yard between them
    rank = {'paths': 0, 'tracks': 1, 'roads': 2}
    order = sorted(range(len(snapped)), key=lambda i: rank.get(snapped[i]['wy']['key'].split(':')[0], 1))
    shapes_ = []
    for i in order:
        sw = snapped[i]
        half = min(sw['width'] / 2 if sw['width'] else sw['wy']['half'] + 0.5, HARD['corridorMostMetres'])
        sw['half'] = half
        shapes_.append((mapping(LineString(sw['line']).buffer(half, cap_style=2)), i + 1))
    corr = features.rasterize(shapes_, out_shape=shp, transform=transform, dtype='int32') if shapes_ else np.zeros(shp, np.int32)
    corr[~traced] = 0
    nw = len(snapped)
    yard, ny = ndimage.label(traced & (corr == 0))
    piece = np.where(corr > 0, corr, np.where(yard > 0, yard + nw, 0)).astype(np.int32)
    npieces = nw + ny
    idx = np.arange(1, npieces + 1)

    # each piece's tone: the median of its sunlit, bare pixels (no car, no line, no shade)
    tone_bg = ground_tone(a, traced & sun, res, HARD['toneMetres'])
    mx = a[:3].max(0); mn = a[:3].min(0)
    sat = (mx - mn) / np.maximum(mx, 1)
    obj = (np.abs(bright - tone_bg) > HARD['objectContrast']) | (sat > HARD['objectColour'])
    ground_px = traced & sun & ~obj
    count = np.asarray(ndimage.sum(traced, piece, idx), float) if npieces else np.zeros(0)
    gcount = np.asarray(ndimage.sum(ground_px, piece, idx), float) if npieces else np.zeros(0)
    med = np.asarray(ndimage.median(bright, labels=np.where(ground_px, piece, 0), index=idx), float) if npieces else np.zeros(0)
    readable = (gcount >= np.maximum(HARD['pieceLeastGround'], HARD['pieceSunShare'] * count)) & \
        ((idx <= nw) | (count * res * res >= HARD['materialLeastSquareMetres']))
    tones = np.where(readable, med, np.nan)
    mat = np.full(npieces + 1, -1, np.int8)   # 1 asphalt, 0 gravel
    tcut = lo_m = hi_m = None
    if readable.any():
        tcut, lo_m, hi_m = two_means(tones[readable], count[readable])
        if hi_m - lo_m < HARD['materialGap']:
            mat[1:][readable] = 0
        else:
            mat[1:][readable] = (tones[readable] < tcut).astype(np.int8)
    # a piece the photo cannot read takes its neighbour's material (the one it shares most border with)
    slices = ndimage.find_objects(piece)
    for _ in range(8):
        undecided = [kk for kk in range(1, npieces + 1) if mat[kk] < 0 and slices[kk - 1] is not None]
        if not undecided:
            break
        changed = False
        for kk in undecided:
            sl = slices[kk - 1]
            sl2 = (slice(max(sl[0].start - 2, 0), sl[0].stop + 2), slice(max(sl[1].start - 2, 0), sl[1].stop + 2))
            sub = piece[sl2]
            own = sub == kk
            rim = ndimage.binary_dilation(own, iterations=2) & ~own
            nb = sub[rim]
            nb = nb[nb > 0]
            nb = nb[mat[nb] >= 0]
            if nb.size:
                mat[kk] = np.bincount(mat[nb], minlength=2).argmax(); changed = True
        if not changed:
            break
    mat[mat < 0] = 0
    # the pieces read, for the record: where each is, how big, its tone
    cms = ndimage.center_of_mass(traced, piece, idx[readable]) if readable.any() else []
    pieces_read = []
    for kk, (rr, cc) in zip(idx[readable], cms):
        ce, cn = transform * (cc + 0.5, rr + 0.5)
        pieces_read.append({'piece': snapped[kk - 1]['wy']['key'] if kk <= nw else f'yard-{kk - nw}', 'at': [round(ce, 1), round(cn, 1)],
                            'squareMetres': round(float(count[kk - 1]) * res * res, 1), 'tone': round(float(tones[kk - 1]), 1),
                            'material': 'asphalt' if mat[kk] == 1 else 'gravel'})
    asphalt = traced & (mat[piece] == 1)
    gravel = traced & ~asphalt
    print(f'material: {int(readable.sum())} of {npieces} pieces read, tone cut {None if tcut is None else round(tcut, 1)} '
          f'(means {None if lo_m is None else round(lo_m, 1)} and {None if hi_m is None else round(hi_m, 1)}); '
          f'asphalt {asphalt.sum() * res * res:.0f} m2, gravel {gravel.sum() * res * res:.0f} m2', flush=True)

    areas = []
    for material, m in (('asphalt', asphalt), ('gravel', gravel)):
        for p in to_polys(m, transform, HARD['leastSquareMetres'], HARD['simplifyMetres']):
            ring, inner = normal_form(p)
            areas.append({'material': material, 'ring': ring, 'innerRings': [h for h in inner if len(h) >= 3],
                          'squareMetres': round(p.area, 1)})
    areas.sort(key=lambda r: (r['ring'][0][1], r['ring'][0][0], r['material']))
    for i, r in enumerate(areas, 1):
        r['id'] = f"{job['groundId']}-hard-{i:03d}"
    hard_union = unary_union([polygon_of(r['ring'], r['innerRings']) for r in areas]) if areas else Polygon()
    print(f'areas {len(areas)}, {sum(r["squareMetres"] for r in areas):.0f} m2', flush=True)

    # the ways: moved onto the photo, and drawn as their corridors read
    ways = []
    for i, sw in enumerate(snapped):
        wy = sw['wy']
        length = count[i] * res * res / max(2 * sw['half'], 1e-6) if i < len(count) else 0.0
        surface = None
        if length >= HARD['wayLeastMetres'] and mat[i + 1] >= 0:
            surface = 'asphalt' if mat[i + 1] == 1 else 'gravel'
        resurfaced = surface is not None and surface != wy.get('drawnSurface')
        if not sw['moved'] and not resurfaced:
            continue
        shift = LineString(sw['line']).hausdorff_distance(LineString(wy['line'])) if sw['moved'] else 0.0
        rec = {'key': wy['key'], 'id': wy.get('id'), 'kind': wy.get('kind'), 'line': sw['line'], 'found': round(sw['share'], 3),
               'width': round(sw['width'], 2) if sw['width'] else None, 'shift': round(shift, 2), 'moved': bool(sw['moved'])}
        if resurfaced:
            rec['surface'] = surface
        ways.append(rec)
    print(f'ways moved {sum(1 for wy in ways if wy["moved"])} of {len(job["ways"])}, redrawn as their ground reads {sum(1 for wy in ways if "surface" in wy)}', flush=True)

    # the decided car parks: the yard each names, as traced, its lawns kept out; or, where the decision draws a ring
    # (a row of bays along a road, a yard that runs on past its car park), the traced ground inside it
    lots = []
    for dp in job.get('parkingDecided', []):
        c, r = inv * tuple(dp['at'])
        c, r = int(c), int(r)
        mask = None
        if dp.get('ring'):
            mask = traced & raster([polygon_of(dp['ring'])], transform, shp)
        elif 0 <= r < H and 0 <= c < W:
            R = int(5 / res)
            r0, c0 = max(r - R, 0), max(c - R, 0)
            sub = piece[r0:r + R + 1, c0:c + R + 1]
            yy, xx = np.nonzero(sub > nw)
            if yy.size:
                j = np.argmin((yy + r0 - r) ** 2 + (xx + c0 - c) ** 2)
                kk = int(sub[yy[j], xx[j]])
                sl = slices[kk - 1]
                mask = np.zeros(shp, bool); mask[sl] = piece[sl] == kk
        parts = to_polys(mask, transform, 1.0, HARD['simplifyMetres']) if mask is not None and mask.any() else []
        if not parts:
            print(f'car park {dp["id"]}: no traced ground at {dp["at"]}', flush=True)
            lots.append({'decision': dp['id'], 'found': False})
            continue
        at = Point(dp['at'])
        # a decided ring is the judgement: every piece of the traced ground inside it is car park (a row of bays that a
        # tree's shade or a gap cuts in two is still the one row); a decided point names one yard, the nearest
        if dp.get('ring'):
            chosen = [p for p in parts if p.area >= HARD['materialLeastSquareMetres']] or [max(parts, key=lambda p: p.area)]
        else:
            chosen = [min(parts, key=lambda p: (p.distance(at), -p.area))]
        for part in sorted(chosen, key=lambda p: (p.distance(at), -p.area)):
            poly = keyhole(part)
            pm = raster([poly], transform, shp) & traced
            lots.append({'decision': dp['id'], 'found': True, 'ring': normal_form(poly)[0],
                         'surface': 'asphalt' if (asphalt & pm).sum() > 0.5 * max(pm.sum(), 1) else 'gravel',
                         'squareMetres': round(poly.area, 1)})
    for i, lot in enumerate([l for l in lots if l['found']], 1):
        lot['id'] = f"{job['groundId']}-lot-{i:02d}"
    print(f'car parks {sum(1 for l in lots if l["found"])} of {len(lots)} decided', flush=True)

    # the mapped car parks the trace stands in for: in the club's zone, once the ground has said where its cars park.
    # The zone without the car parks' own reach: grown from every mapped car park it holds them all, and Ängsö's two
    # car parks a kilometre north of the club were dropped (15 December; Johannesberg's three are replaced either way)
    replaced = []
    if job.get('parkingDecided') or job.get('campusParks'):
        for lot in job['parking']:
            p = polygon_of(lot['ring'])
            if p is not None and p.intersection(club_zone).area > 0.5 * p.area:
                replaced.append(lot['key'])

    # sheets: 128 m tiles over the traced ground
    T = HARD['tileMetres']
    tb = hard_union.buffer(HARD['easeMetres'] + 5).bounds if areas else None
    orig = {wy['key']: wy['line'] for wy in job['ways']}
    def shown_in(wy, tile):
        new, old = LineString(wy['line']).intersection(tile), LineString(orig[wy['key']]).intersection(tile)
        if new.is_empty and old.is_empty:
            return False
        return 'surface' in wy or new.is_empty or old.is_empty or new.hausdorff_distance(old) > 0.1
    sheets = []
    older = sorted({p['year'] for p in photos if p['year'] != newest}, reverse=True)
    found_lots = [l for l in lots if l['found']]
    inv_t = ~transform
    def tile_pixels(x, y):
        c0, r0 = inv_t * (x, y + T)
        c1, r1 = inv_t * (x + T, y)
        r0, r1, c0, c1 = (min(max(int(round(v)), 0), lim) for v, lim in ((r0, H), (r1, H), (c0, W), (c1, W)))
        return slice(r0, r1), slice(c0, c1)
    if tb:
        a_old = mosaic(older[0])[0] if older else None
        for x in range(int(math.floor(tb[0] / T) * T), int(tb[2]) + 1, int(T)):
            for y in range(int(math.floor(tb[1] / T) * T), int(tb[3]) + 1, int(T)):
                tile = shapely_box(x, y, x + T, y + T)
                own = [r for r in areas if polygon_of(r['ring'], r['innerRings']).intersects(tile)]
                own_w = [wy for wy in ways if shown_in(wy, tile)]
                own_l = [l for l in found_lots if Polygon(l['ring']).intersects(tile)]
                if not own and not own_w:
                    continue
                sid = f't{x}_{y}'
                # signed by what the tile itself holds: its traced pixels by material, and the ways and car parks as they cross
                # it. An area is one ring across many tiles, simplified whole, so a decision at the farm moved the hotel's
                # outline by a few centimetres and asked for a look at eleven sheets of fourteen (14 December 2026)
                rs, cs = tile_pixels(x, y)
                clip = lambda g: mapping(set_precision(g.intersection(tile), 0.01))
                sig = hashlib.sha256(json.dumps({'gravel': hashlib.sha256(np.packbits(gravel[rs, cs]).tobytes()).hexdigest(),
                                                 'asphalt': hashlib.sha256(np.packbits(asphalt[rs, cs]).tobytes()).hexdigest(),
                                                 'w': [(wy['key'], clip(LineString(wy['line'])), wy.get('surface')) for wy in own_w],
                                                 'l': [(clip(Polygon(l['ring'])), l['surface']) for l in own_l],
                                                 'k': [clip(k) for k in known_polys if k.intersects(tile)]}, sort_keys=True).encode()).hexdigest()[:16]
                sheets.append({'id': sid, 'box': [x, y, x + T, y + T], 'signature': sig})
                draw_sheet(out, sid, (x, y, x + T, y + T), a, a_old, transform, areas, own_w, job['ways'], own_l, zone, res,
                           [k for k in known_polys if k.intersects(tile)])
    result = {
        'params': HARD, 'newest': newest, 'older': older,
        'calibration': {'turf': round(vt, 4), 'ways': round(vb, 4), 'cut': round(cut, 4),
                        'shade': {'turf': round(vts, 4), 'ways': round(vbs, 4), 'cut': round(cut_s, 4)} if cut_s is not None else None,
                        'tone': {'cut': round(tcut, 1), 'dark': round(lo_m, 1), 'pale': round(hi_m, 1)} if tcut is not None else None,
                        'pieces': pieces_read},
        'zone': [normal_form(p)[0] for p in (zone.geoms if isinstance(zone, MultiPolygon) else [zone])],
        'areas': areas, 'ways': ways, 'lots': lots, 'replacedParking': replaced, 'sheets': sheets,
    }
    (out / 'trace.json').write_text(json.dumps(result))
    print(f'sheets {len(sheets)}', flush=True)


def draw_sheet(out, sid, box, a, a_old, transform, areas, ways, mapped_ways, lots, zone, res, known=()):
    w, s, e, n = box
    inv = ~transform
    c0, r0 = inv * (w, n); c1, r1 = inv * (e, s)
    c0, r0, c1, r1 = int(round(c0)), int(round(r0)), int(round(c1)), int(round(r1))
    H, W = a.shape[1:]
    def crop(img):
        pad = np.zeros((max(0, r1 - r0), max(0, c1 - c0), 3), np.uint8)
        rr0, cc0 = max(r0, 0), max(c0, 0); rr1, cc1 = min(r1, H), min(c1, W)
        if rr1 > rr0 and cc1 > cc0:
            pad[rr0 - r0:rr1 - r0, cc0 - c0:cc1 - c0] = img[rr0:rr1, cc0:cc1]
        return Image.fromarray(pad)
    rgb = np.transpose(np.clip(a[:3], 0, 255), (1, 2, 0)).astype(np.uint8)
    S = 800 / (e - w)
    base = crop(rgb).resize((800, 800))
    px = lambda x, y: ((x - w) * S, (n - y) * S)
    def filled(img, colour_of):
        """The areas laid over the photo at half strength (a lawn inside one left clear), their edges drawn."""
        layer = Image.new('RGBA', img.size, (0, 0, 0, 0))
        ld = ImageDraw.Draw(layer)
        for r in areas:
            ld.polygon([px(*p) for p in r['ring']], fill=colour_of(r) + (110,))
            for h in r['innerRings']:
                ld.polygon([px(*p) for p in h], fill=(0, 0, 0, 0))
        out_img = Image.alpha_composite(img.convert('RGBA'), layer).convert('RGB')
        dd = ImageDraw.Draw(out_img)
        for r in areas:
            for ring in [r['ring']] + r['innerRings']:
                pts = [px(*p) for p in ring]
                dd.line(pts + [pts[0]], fill=colour_of(r), width=1)
        return out_img
    def outline_known(dd):
        """The hard ground the ground has mapped already (both modes draw it as such): orange outlines."""
        for k in known:
            for part in (k.geoms if hasattr(k, 'geoms') else [k]):
                for ring in [part.exterior] + list(part.interiors):
                    dd.line([px(*p) for p in ring.coords], fill=(255, 140, 0), width=2)
    drawn = filled(base, lambda r: (90, 170, 255) if r['material'] == 'asphalt' else (255, 220, 90))
    d = ImageDraw.Draw(drawn)
    outline_known(d)
    for wy in mapped_ways:
        if len(wy['line']) >= 2:
            d.line([px(*p) for p in wy['line']], fill=(255, 60, 60), width=1)
    for wy in ways:
        d.line([px(*p) for p in wy['line']], fill=(40, 120, 255) if wy.get('surface') == 'asphalt' else (0, 255, 255), width=2)
    for l in lots:
        pts = [px(*p) for p in l['ring']]
        d.line(pts + [pts[0]], fill=(255, 0, 255), width=2)
    zb = zone.boundary
    for part in (zb.geoms if hasattr(zb, 'geoms') else [zb]):
        d.line([px(*p) for p in part.coords], fill=(255, 255, 255), width=1)
    panels = [drawn, base]
    if a_old is not None:
        panels.append(crop(np.transpose(np.clip(a_old[:3], 0, 255), (1, 2, 0)).astype(np.uint8)).resize((800, 800)))
    sheet = Image.new('RGB', (808 * len(panels) - 8, 826), (20, 20, 20))
    ImageDraw.Draw(sheet).text((6, 6), f'{sid}  E {w}-{e}  N {s}-{n}', fill=(255, 255, 255))
    for i, p in enumerate(panels):
        sheet.paste(p, (i * 808, 26))
    sheet.save(out / 'sheets' / f'{sid}.png')
    # the blind sheet: what is drawn, without the mapped ways, the zone or the materials (the hard ground mapped already
    # is outlined: both blind looks of 14 December doubted Johannesberg's mapped farmyards as missing)
    blind = filled(base, lambda r: (255, 0, 255)); bd = ImageDraw.Draw(blind)
    outline_known(bd)
    # and the ways mapped already that the trace leaves where they are, thin and orange as that ground: without them
    # the blind look of 15 December doubted Ängsö's mapped roads and tracks as missing
    kept_where_mapped = {wy['key'] for wy in ways}
    for wy in mapped_ways:
        if wy['key'] not in kept_where_mapped and len(wy['line']) >= 2:
            bd.line([px(*p) for p in wy['line']], fill=(255, 140, 0), width=1)
    for wy in ways:
        bd.line([px(*p) for p in wy['line']], fill=(0, 255, 255), width=2)
    for l in lots:
        pts = [px(*p) for p in l['ring']]
        bd.line(pts + [pts[0]], fill=(255, 255, 0), width=1)
    bs = Image.new('RGB', (808 * 2 - 8, 800), (20, 20, 20))
    bs.paste(blind, (0, 0)); bs.paste(base, (808, 0))
    bs.save(out / 'blind' / f'{sid}.png')


if __name__ == '__main__':
    trace(json.loads(Path(sys.argv[1]).read_text()))
