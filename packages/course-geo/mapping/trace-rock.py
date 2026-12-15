#!/usr/bin/env python3
"""A ground's rock beside play, traced from its photos and its laser (14 December 2026, owner request:
"how do we get the rock formations to be seen on the detailed 3d and light 3d?" ... "Rock with boulders").

    node tools/rock-trace.mjs --ground <id>          gathers the job from the published ground and runs this

The job names the ground's 4-band photos (R, G, B, NIR; the same photos the water is traced from), the hole lines,
the ground mapped as something else, the builder's own rock (its seeds) and, where the ground's tree cache holds
it, the laser's ground returns. This tool decides where bare rock shows and where its stones stand:

- BARE ROCK is grey, cool and bare in summer. A leaf-on photo is calibrated on itself, on the ground's own mapped
  turf (greens, tees and fairways: green) against its own mapped paths, roads and car parks (grey and bare). A pixel
  is rock where its vegetation index lies well below the turf's, it is as bright as the paths, as grey, and no
  warmer than they are (red over blue: bare soil, sand and dry grass are warm, granite and its lichen are not; a
  fallow field's bare soil passed every other test); and it must be so in every leaf-on year the ground has (a mown
  patch, a dry summer or a heap is one year's; rock is every year's). And it is rock in spring too where the leaf-off
  photo covers it (`bareSpring`): not green, not warm and not dark, however bright. Tjusta's hay meadow in the 2025
  drought was as bare and grey as rock in 2025 and 2023 and is tan in spring; a ditch's fresh spoil and a gravel road
  cut through a wood since were green or in shade in the spring photo.
- LICHEN ROCK, which is most of an outcrop and never as bright as a path, is read from two seasons together: in the
  newest leaf-on photo it bears no more green than `outcropIndexShare` of the way from the paths to the turf and is
  out of shadow (`outcropShadeShare` of the tile's median brightness); in the leaf-off photo it is grey where the
  dormant rough is tan (warmth under `springWarmCut`), darker than the rough (`springDarkShare` of the tile's median)
  and not green (under `springIndexShare` of that year's own way from its paths to its turf: turf greened by spring,
  where rock does not). Grass beside play passes the summer test in a dry June and fails the spring one, and the
  dormant rough passes the spring test's index and fails its warmth (Johannesberg, 14 December: the strict test
  found 4 of some 15 rocks in the rough by 11's green, and none of the lichen outcrops by the barn). Colour alone
  cannot tell lichen rock from an unmapped gravel lot, a court or a lawn in a building's shadow, so lichen rock must
  also STAND UP OUT OF THE GROUND: the laser's ground model there lies `knollMetres` above itself opened by a square
  `knollOpeningMetres` wide (a glacier-scoured outcrop, a boulder or a clearance cairn), within `knollReachMetres`.
  Without the laser only bare rock is read. Never within `buildingMarginMetres` of a building: its eaves, its walls
  and the shade at its foot.
- A SLAB IS ROCK AS A WHOLE. An unmapped gravel lot or yard, a court or a yard's stacks are as bright and as grey as
  a slab, so a slab of either kind must be mottled as granite is with its cracks and lichen (`slabMottle`), where a
  lot or a yard is even, and rock in the leaf-off photo over `slabSpringShare` of itself, where a stack of bales is
  white and logs are brown; a slab that lies flat in the laser must be the more mottled (a flush granite slab above
  Johannesberg's 11th green lies as flat as a lot). A slab the laser's ground stands up under over
  `slabBrightSpringStands` of itself, and not shaped as a way, may be bright in spring: a white-topped boulder in its
  own mown ring on Johannesberg's fairway was dropped as a bale, and the ground model never rises under a bale.
  A DITCH'S BANK IS NOT ROCK: its channel is water, and a slab lying over `ditchBankShare` of itself within
  `ditchBankMetres` of the channel is the spoil of its cleaning (Tjusta's drains), unless the laser's ground stands up
  under `ditchBankStands` of it (spoil heaped on a bank is a ridge, and stands in part). What is still taken (a yard's log piles, a burn heap) is the
  ground's judgement: its `notRock` decisions are ground mapped as something else. Every slab judged, and why, is
  written to slabs.json beside the sheets.
- A WAY LIES FLAT, OR IS EVEN. An exposure long and narrow (`wayShape`) is an unmapped track only where it lies flat
  in the laser: a glacier-scoured granite ridge is as long and as narrow, and stands (the shape test alone dropped
  6,100 m² of Johannesberg's outcrops beside play, the blind look of 14 December). Before that, the even bare ground
  (`wayEvenMottle`: asphalt and gravel) is taken out at any height where it is long and narrow or runs on from a
  mapped way, grown by `wayMarginMetres`; and a mapped road keeps a wider margin than a path (`dryRoadMarginMetres`:
  its shoulder, and a road mapped a metre or two off its asphalt). A gravel path rutted by carts, or one in shade,
  is as mottled as granite; those are the ground's decisions.
- NEVER UNDER A CROWN: rock is seen from above only where the laser's highest return stands less than `canopyMetres`
  over its ground. Under a crown the photo's grey is shade, a crown's own or a felled stand's slash (the blind looks
  could not tell most rings under crowns). And ONLY IN THE OPEN: not where crowns stand over `woodShare` of the
  ground `woodReachMetres` round it, a small gap in a wood, shaded in every photo (some 100 "cannot tell"s on the
  blind looks of 14 December) and hidden from a golfer by the trees round it.
- NEVER ON GROUND MAPPED AS SOMETHING ELSE: greens, tees, fairways, bunkers, paths, roads, car parks, buildings,
  bridges and piers, sand, farmland and water (an island a fairway or a green leaves out is not its ground, and is
  read). The builder's own rock (a seed) is rock evidence, and it is kept where the photos agree.
- A SLAB is an exposure larger than a stone; A ROCK AREA is the slabs closed over their cracks, and a seed the
  photos confirm.
- A STONE is an exposure the size of a stone (`stoneSquareMetres`), seen in every leaf-on year, off a slab and
  beside one or a seed: its centre, its length, width and heading from its own pixels. On a slab a stone is what
  the laser measures standing above the ground round it (`laserKnobMetres`); the photo cannot tell a boulder on a
  slab from the slab. Its height is the
  laser's where the laser measures a knob there, and else a stated share of its width: at 1-3 ground returns a
  square metre a laser ground model does not resolve a small stone, and says so (`source`).
- EVERY ROCK AREA CARRIES ITS BOULDERS (owner, 13 December: "Rock with boulders"). A rock area beside play whose
  measured stones fall short of one for every `ruleSquareMetresPerStone` is given the rest by rule, placed from the
  area's own hash, apart from the others, never on ground mapped as something else, and marked `source: 'rule'`.
  A builder's reviewed rock island of rock and rubble, which the strict photo test rarely sees bare, reads as rock
  with boulders and not as a flat grey patch (Johannesberg's blind look of 13 December).
- ONLY BESIDE PLAY: rock is traced within `rockMetres` of a hole line or the practice ground (the range and the
  practice greens), stones within `stoneMetres` (the trees' near zone); further out nothing is drawn of it.

Writes trace.json (the areas, stones, seeds and calibration), sheets/ for the first look and blind/ for the second
(each sheet one tile: the newest leaf-on photo with the outlines and stones drawn as the packs draw them, the
builder's rock no area holds among them, the same photo bare, and the leaf-off photo), as the water tracer does. Never on private photos in git: the sheets stay in the ignored output.
"""
import hashlib
import json
import math
import sys
from pathlib import Path

import numpy as np
import rasterio
from rasterio import features
from rasterio.transform import from_origin
from rasterio.windows import from_bounds
from scipy import ndimage
from scipy.interpolate import LinearNDInterpolator
from scipy.spatial import Delaunay
from shapely.geometry import Polygon, mapping, shape, box as shapely_box
from shapely.ops import unary_union
from PIL import Image, ImageDraw, ImageFont

ROCK = {
    'tileMetres': 128.0,          # one tile, one sheet
    'marginMetres': 6.0,          # read round a tile, so a stone or a closing at its edge sees its neighbours
    'pixelMetres': 0.16,          # the photos' own grid
    # the calibration, on the ground's own mapped turf and bare ways
    'turfQuantile': 10,           # the turf's low vegetation index
    'bareQuantile': 75,           # the bare ways' high one
    'indexShare': 0.45,           # rock lies below this share of the way from the bare ways to the turf
    'brightShare': 0.85,          # and at least this share of the bare ways' 25th-percentile brightness
    'greyMargin': 0.03,           # and no more saturated than the bare ways' 90th percentile and this
    'warmQuantile': 75,           # and no warmer ((red - blue) / brightness) than the bare ways' 75th percentile ...
    'warmMargin': 0.02,           # ... and this
    'otherYearReachPixels': 2,    # an exposure in the newest year must lie within this of one in every other leaf-on year
    # lichen rock, from the newest leaf-on photo and the leaf-off one together
    'outcropIndexShare': 0.9,     # summer: below this share of the way from the bare ways to the turf
    'outcropShadeShare': 0.75,    # summer: at least this share of the tile's median brightness (out of shadow)
    'springIndexShare': 0.55,     # spring: below this share of that year's way from its bare ways to its turf
    'springWarmCut': 0.03,        # spring: no warmer than this ((red - blue) / brightness): dormant grass is tan
    'springDarkShare': [0.45, 1.3],    # spring: between these shares of the tile's median brightness (a sunlit
                                       # face is brighter than the tan rough; a dark one is shade)
    'knollOpeningMetres': 16.0,   # lichen rock stands this far above the laser's ground opened by a square this wide ...
    'knollMetres': 0.3,
    'knollReachMetres': 1.0,      # ... or this close to ground that does
    # a slab is mottled as rock is: the spread of the newest photo's brightness over `slabTextureWindow` pixels
    # (1.1 m), as a share of it, has at least the first median over the slab (Johannesberg's granite 0.07-0.14,
    # Tjusta's 0.09-0.10; a gravel yard 0.02-0.035, grass 0.04), and at least the second where the slab lies flat
    # in the laser (a fenced court 0.06)
    'slabTextureWindow': 7,
    'slabMottle': [0.05, 0.075],
    'slabStandsShare': 0.25,      # a slab lies flat unless it stands up over this share of itself
    'slabSpringShare': 0.4,       # and a slab is rock in the leaf-off photo over this share of itself (granite 0.54-0.96;
                                  # a stack of white bales 0.07-0.23)
    'slabBrightSpringStands': 0.5,  # a slab standing up over this share of itself may be bright in spring
    'ditchBankMetres': 6.0,       # a flat slab lying over half within this of a ditch's channel is its bank: the spoil
    'ditchBankShare': 0.5,        # of its cleaning (Tjusta's drains, fresh since 2021), not an outcrop
    'ditchBankStands': 0.75,      # unless it stands up over this share of itself: spoil heaped on a bank stands in part
    'buildingMarginMetres': 2.0,
    'stoneSquareMetres': [0.12, 4.0],   # an exposure this size is a stone; a larger one is a slab
    'closeMetres': 1.5,           # an area closes over cracks and stones this wide
    'growMetres': 0.6,
    'leastAreaSquareMetres': 6.0,
    'seedConfirmShare': 0.05,     # a seed the photos show this share of as bare rock ...
    'seedConfirmStones': 3,       # ... or this many stones in, is kept
    'dryWayMarginMetres': 1.5,    # past a mapped way's own half width (a gravel way's verge is as bare as the way)
    'dryRoadMarginMetres': 3.0,   # and past a road's, whatever its tagged width: its shoulder and edge line, and a road mapped a
                                  # metre or two off its asphalt (Tjusta's public roads were traced along their shoulders)
    'wayShape': [5.0, 5.0],       # a flat exposure this many times longer than wide, and narrower than this, is a way
                                  # (a way lies flat; a scoured granite ridge is as long and narrow, and stands)
    'wayEvenMottle': 0.04,        # and a band of that shape this even is a way at any height (asphalt and gravel
    'wayLeastSquareMetres': 4.0,  # 0.02-0.035), at least this large, grown by its verge
    'wayMarginMetres': 2.0,
    'canopyMetres': 2.5,          # rock is seen from above only where the laser's highest return stands less than this
                                  # over its ground: under a crown, the photo's grey is shade, slash or a crown's own
    'woodReachMetres': 10.0,      # and rock is traced only in the open: not where crowns stand over more than
    'woodShare': 0.6,             # this share of the square this far round it (a gap in a wood under 12 m across)
    'crownCells': 3,              # read with the highest return within this many laser cells (a crown's width)
    'bareSpring': True,           # bare rock is not green, warm or dark in the leaf-off photo either
    'stoneReachMetres': 1.5,      # a stone stands on a rock area or a seed, or this close to one
    'waterMarginMetres': 1.0,
    # stones
    'stoneLengthMetres': [0.4, 3.0],
    'stoneHeightShare': 0.55,     # a stone's height by its width, where the laser does not measure it (a field stone
    'stoneHeightMetres': [0.15, 1.2],  # is about half as high as it is wide)
    'laserKnobMetres': 0.4,       # a knob this high in the laser's ground is a measured stone
    'laserKnobFootMetres': 0.2,   # its footprint: the ground standing this far above the ground round it
    'laserOpeningMetres': 2.5,    # the ground round a stone: the ground model opened by a disc this wide
    'laserCellMetres': 0.25,
    'laserMostMetres': 2.5,
    # the floor: a rock area beside play carries a stone for every this many square metres, measured ones first
    'ruleSquareMetresPerStone': 12.0,
    'ruleSpacingMetres': 1.4,
    'ruleLengthMetres': [0.6, 1.6],
}


def ring_area(ring):
    a = 0.0
    for i in range(len(ring)):
        x0, y0 = ring[i - 1]
        x1, y1 = ring[i]
        a += x0 * y1 - x1 * y0
    return abs(a) / 2


def read_tile(photo_files, box, res):
    """One year's 4 bands over a box, pasted from every window file that holds part of it (0 where none)."""
    w, s, e, n = box
    cols, rows = int(round((e - w) / res)), int(round((n - s) / res))
    out = np.zeros((4, rows, cols), np.float32)
    valid = np.zeros((rows, cols), bool)
    for f in photo_files:
        with rasterio.open(f['file']) as ds:
            b = ds.bounds
            iw, is_, ie, in_ = max(w, b.left), max(s, b.bottom), min(e, b.right), min(n, b.top)
            if iw >= ie or is_ >= in_:
                continue
            c0, r0 = int(round((iw - w) / res)), int(round((n - in_) / res))
            c1, r1 = int(round((ie - w) / res)), int(round((n - is_) / res))
            if c1 <= c0 or r1 <= r0:
                continue
            data = ds.read(window=from_bounds(iw, is_, ie, in_, ds.transform), out_shape=(ds.count, r1 - r0, c1 - c0)).astype(np.float32)
            out[:, r0:r1, c0:c1] = data[:4]
            valid[r0:r1, c0:c1] = data[:3].sum(axis=0) > 0
    return out, valid


def indices(a):
    r, g, b, nir = a
    ndvi = (nir - r) / np.maximum(nir + r, 1)
    bright = (r + g + b) / 3
    mx = np.maximum(np.maximum(r, g), b)
    mn = np.minimum(np.minimum(r, g), b)
    return ndvi, bright, (mx - mn) / np.maximum(mx, 1), (r - b) / np.maximum(bright, 1)


def rock_like(a, valid, c):
    nd, br, sa, wa = indices(a)
    return (nd < c['indexCut']) & (br > c['brightCut']) & (sa < c['greyCut']) & (wa < c['warmCut']) & valid


def upsample(grid, shape_rc):
    """A coarser grid over the same box, at the photos' pixels."""
    rows = (np.arange(shape_rc[0]) * grid.shape[0] // shape_rc[0]).clip(0, grid.shape[0] - 1)
    cols = (np.arange(shape_rc[1]) * grid.shape[1] // shape_rc[1]).clip(0, grid.shape[1] - 1)
    return grid[rows][:, cols]


def share_cut(c, share):
    """A vegetation index this share of the way from a year's bare ways to its turf."""
    return c['bareIndex'] + share * (c['turfIndex'] - c['bareIndex'])


def spring_rock_like(spring, c_spring):
    """Rock in the leaf-off photo: grey where the dormant rough is tan, not green, neither in shade nor far brighter
    than the rough (a stack of white bales is; granite is not)."""
    b, valid_b = spring
    if not valid_b.any():
        return np.zeros(valid_b.shape, bool)
    nd_b, br_b, _, wa_b = indices(b)
    median_b = float(np.median(br_b[valid_b]))
    dark = ROCK['springDarkShare']
    return (valid_b & (nd_b < share_cut(c_spring, ROCK['springIndexShare'])) & (wa_b < ROCK['springWarmCut'])
            & (br_b > dark[0] * median_b) & (br_b < dark[1] * median_b))


def spring_bare_like(spring, c_spring):
    """Bare rock in the leaf-off photo: not green, not warm and not dark, however bright (bare granite may be brighter
    than the rough). A meadow dried in a drought summer is as bare and grey as rock in every leaf-on photo, and tan in
    spring; ground dug after the spring photo (a ditch's spoil) was dark or green then. Rock is neither."""
    b, valid_b = spring
    if not valid_b.any():
        return np.zeros(valid_b.shape, bool)
    nd_b, br_b, _, wa_b = indices(b)
    median_b = float(np.median(br_b[valid_b]))
    return (valid_b & (nd_b < share_cut(c_spring, ROCK['springIndexShare'])) & (wa_b < ROCK['springWarmCut'])
            & (br_b > ROCK['springDarkShare'][0] * median_b))


def outcrop_like(summer, spring_rock, c_summer):
    """Lichen rock: bare and lit in the newest leaf-on photo, and rock in the leaf-off one."""
    a, valid = summer
    both = valid & spring_rock
    if not both.any():
        return np.zeros(valid.shape, bool)
    nd, br, _, _ = indices(a)
    median = float(np.median(br[valid]))
    return both & (nd < share_cut(c_summer, ROCK['outcropIndexShare'])) & (br > ROCK['outcropShadeShare'] * median)


def raster_of(geoms, box, res, shape_rc):
    w, s, e, n = box
    tf = from_origin(w, n, res, res)
    geoms = [g for g in geoms if g is not None and not g.is_empty]
    if not geoms:
        return np.zeros(shape_rc, bool)
    return features.rasterize([(g, 1) for g in geoms], out_shape=shape_rc, transform=tf, fill=0, dtype='uint8').astype(bool)


def polygon_of(ring, holes=()):
    try:
        p = Polygon(ring, holes)
        return p if p.is_valid else p.buffer(0)
    except Exception:
        return None


def disc(radius_px):
    r = max(1, int(round(radius_px)))
    yy, xx = np.mgrid[-r:r + 1, -r:r + 1]
    return (xx * xx + yy * yy) <= r * r


def calibrate(year_files, job, res):
    """Each leaf-on year on itself: its turf's and its bare ways' pixels, sampled over the near tiles."""
    turf = [polygon_of(r) for r in job['reference']['turf']]
    bare = [polygon_of(r) for r in job['reference']['bareAreas']] + [
        shapely_line(l['line']).buffer(max(0.4, l['half'] - 0.5)) for l in job['reference']['bareLines']]
    sample = {'turf': [], 'bare': []}
    # the tiles that hold the turf and those that hold the ways, up to 24 of each, spread over the ground: a ground
    # whose ways are few (Tjusta's three car parks) is calibrated on all of them
    chosen = {}
    for geoms in (turf, bare):
        kind = unary_union([g for g in geoms if g is not None])
        holding = [t for t in job['tiles'] if kind.intersects(shapely_box(*t['box']))]
        for t in holding[::max(1, len(holding) // 24)]:
            chosen[t['id']] = t
    for tile in chosen.values():
        a, valid = read_tile(year_files, tile['box'], res)
        if not valid.any():
            continue
        ndvi, bright, sat, warm = indices(a)
        shp = valid.shape
        for name, geoms in (('turf', turf), ('bare', bare)):
            m = raster_of(geoms, tile['box'], res, shp) & valid
            if m.any():
                sample[name].append(np.c_[ndvi[m], bright[m], sat[m], warm[m]][::7])
    if not sample['turf'] or not sample['bare']:
        return None
    t = np.concatenate(sample['turf'])
    b = np.concatenate(sample['bare'])
    t_low = float(np.percentile(t[:, 0], ROCK['turfQuantile']))
    b_high = float(np.percentile(b[:, 0], ROCK['bareQuantile']))
    if not t_low > b_high + 0.05:
        return {'usable': False, 'turfIndex': round(t_low, 3), 'bareIndex': round(b_high, 3), 'turfPixels': len(t), 'barePixels': len(b),
                'why': 'the turf and the bare ways are not apart in this year'}
    return {'usable': True, 'turfIndex': round(t_low, 3), 'bareIndex': round(b_high, 3),
            'indexCut': round(b_high + ROCK['indexShare'] * (t_low - b_high), 3),
            'brightCut': round(ROCK['brightShare'] * float(np.percentile(b[:, 1], 25)), 1),
            'greyCut': round(float(np.percentile(b[:, 2], 90)) + ROCK['greyMargin'], 3),
            'warmCut': round(float(np.percentile(b[:, 3], ROCK['warmQuantile'])) + ROCK['warmMargin'], 3),
            'turfPixels': len(t), 'barePixels': len(b)}


def shapely_line(points):
    from shapely.geometry import LineString
    return LineString(points)


def laser_ground(job):
    lf = job.get('laser')
    if not lf or not lf.get('file'):
        return None
    meta = lf
    pts = np.fromfile(lf['file'], dtype=np.float32).reshape(-1, 3)
    return {'e': pts[:, 0].astype(np.float64) + meta['originEasting'], 'n': pts[:, 1].astype(np.float64) + meta['originNorthing'], 'z': pts[:, 2]}


def laser_knobs(ground, box, res):
    """The laser's ground over a box at `res`, how far each cell stands above the ground round it (a stone), and
    above the broader ground round it (a knoll: an outcrop, a boulder or a cairn)."""
    w, s, e, n = box
    m = (ground['e'] >= w - 4) & (ground['e'] <= e + 4) & (ground['n'] >= s - 4) & (ground['n'] <= n + 4)
    if m.sum() < 50:
        return None, None, None
    pe, pn, pz = ground['e'][m] - w, ground['n'][m] - s, ground['z'][m]
    cols, rows = int(round((e - w) / res)), int(round((n - s) / res))
    tri = Delaunay(np.c_[pe, pn])
    f = LinearNDInterpolator(tri, pz)
    ee, nn = np.meshgrid((np.arange(cols) + 0.5) * res, (n - s) - (np.arange(rows) + 0.5) * res)
    g = f(ee, nn).astype(np.float32)
    g = np.where(np.isfinite(g), g, np.nanmedian(g) if np.isfinite(g).any() else 0)
    opened = ndimage.grey_opening(g, footprint=disc(ROCK['laserOpeningMetres'] / res))
    side = int(round(ROCK['knollOpeningMetres'] / res)) | 1
    return g - opened, g - ndimage.grey_opening(g, size=(side, side)), g


def unmapped_ways(exposure, mottle, mapped_ways, res):
    """The long, narrow bands of even exposure (an unmapped path, track or road: asphalt and gravel are even where
    granite is mottled), and the even exposure that runs on from a mapped way (a way mapped a few metres off its
    gravel leaves pieces of it outside its margin: Johannesberg's white paths), grown by `wayMarginMetres`."""
    even = exposure & (mottle < ROCK['wayEvenMottle'])
    lab, n = ndimage.label(even)
    found = np.zeros(exposure.shape, bool)
    beside_way = ndimage.binary_dilation(mapped_ways, iterations=2) if mapped_ways is not None else None
    for k, sl in enumerate(ndimage.find_objects(lab) if n else [], 1):
        own = lab[sl] == k
        size = float(own.sum()) * res * res
        if beside_way is not None and size >= ROCK['stoneSquareMetres'][0] and beside_way[sl][own].any():
            found[sl] |= own
            continue
        if size < ROCK['wayLeastSquareMetres']:
            continue
        inside = ndimage.distance_transform_edt(np.pad(own, 1))[1:-1, 1:-1][own] * res
        wide = 2 * float(np.percentile(inside, 90))
        long_ = size / max(wide, res)
        if long_ / max(wide, res) > ROCK['wayShape'][0] and wide < ROCK['wayShape'][1]:
            found[sl] |= own
    return ndimage.binary_dilation(found, structure=disc(ROCK['wayMarginMetres'] / res)) if found.any() else found


def laser_top(job):
    """The laser's highest return over every square metre (rock-trace-laser.mjs), or None."""
    t = (job.get('laser') or {}).get('top')
    if not t or not t.get('file') or not Path(t['file']).exists():
        return None
    grid = np.fromfile(t['file'], dtype=np.float32).reshape(t['rows'], t['cols'])
    return {'grid': grid, 'cell': t['cellMetres'], 'w': job['laser']['originEasting'], 'n': job['laser']['box'][3]}


def covered(top, ground_g, box, cell, shp):
    """Where a crown stands over the ground (the highest return more than `canopyMetres` over the laser's ground),
    and where the ground lies in a wood: crowns over more than `woodShare` of the square `woodReachMetres` round it."""
    w, s, e, n = box
    rows, cols = ground_g.shape
    ys = ((top['n'] - (n - (np.arange(rows) + 0.5) * cell)) / top['cell']).astype(int)
    xs = ((w + (np.arange(cols) + 0.5) * cell - top['w']) / top['cell']).astype(int)
    ok_y = (ys >= 0) & (ys < top['grid'].shape[0])
    ok_x = (xs >= 0) & (xs < top['grid'].shape[1])
    hi = np.full(ground_g.shape, np.nan, np.float32)
    hi[np.ix_(ok_y, ok_x)] = top['grid'][np.ix_(ys[ok_y], xs[ok_x])]
    over = np.where(np.isfinite(hi), hi - ground_g, 0) > ROCK['canopyMetres']
    # a wood is read from the highest return within a crown's width: at 1-3 returns a square metre many a metre
    # under a crown has only its ground return (Tjusta's dense spruce read half open metre by metre)
    crowned = ndimage.maximum_filter(np.where(np.isfinite(hi), hi - ground_g, 0), size=ROCK['crownCells']) > ROCK['canopyMetres']
    reach = 2 * int(round(ROCK['woodReachMetres'] / cell)) + 1
    wood = ndimage.uniform_filter(crowned.astype(np.float32), reach, mode='nearest') > ROCK['woodShare']
    return upsample(over, shp), upsample(wood, shp)


def trace(job):
    out = Path(job['out'])
    for d in ('sheets', 'blind'):
        (out / d).mkdir(parents=True, exist_ok=True)
        for old in (out / d).glob('*.png'):
            old.unlink()
    res = ROCK['pixelMetres']
    photos = job['photos']
    leaf_on = sorted({p['year'] for p in photos if p.get('leafState') != 'leaf-off'})
    leaf_off = sorted({p['year'] for p in photos if p.get('leafState') == 'leaf-off'})
    by_year = {y: [p for p in photos if p['year'] == y] for y in leaf_on + leaf_off}
    calibration = {}
    for y in leaf_on:
        calibration[y] = calibrate(by_year[y], job, res)
    used = [y for y in leaf_on if calibration[y] and calibration[y]['usable']]
    if not used:
        raise SystemExit('no leaf-on photo year could be calibrated on its own turf and ways')
    # The newest year decides lichen rock and outcrops, so it must be a summer: a leaf-out photo (May) shows a broadleaf
    # wood's bare grey crowns, which read as lichen rock (Ängsö's 2023, 14 December). A leaf-out year still checks bare
    # rock as every other year does, which can only take rock away.
    summers = [y for y in used if any(p.get('leafState') == 'leaf-on' for p in by_year[y])]
    newest = summers[-1] if summers else used[-1]
    older_view = leaf_off[-1] if leaf_off else (used[0] if len(used) > 1 else None)
    # the leaf-off year, calibrated on its own turf and ways, for lichen rock; without one only bare rock is read
    spring_year = leaf_off[-1] if leaf_off else None
    spring_cal = calibrate(by_year[spring_year], job, res) if spring_year else None
    if spring_cal is not None and not spring_cal['usable']:
        spring_year = None
    seeds = [{'id': s['id'], 'poly': polygon_of(s['ring'])} for s in job['seeds']]
    dry = [polygon_of(r, h) for r, h in ((a['ring'], a.get('holes', [])) for a in job['dry']['areas'])]
    way_polys = [shapely_line(l['line']).buffer(l['half'] + ROCK['dryRoadMarginMetres' if l.get('road') else 'dryWayMarginMetres'])
                 for l in job['dry']['lines']]
    dry += way_polys
    dry += [polygon_of(r).buffer(ROCK['waterMarginMetres']) for r in job['water'] if polygon_of(r) is not None]
    # a ditch's channel is water, and flat bare ground along it is its bank
    ditches = [(shapely_line(d['line']), d['half']) for d in job.get('ditches', [])]
    dry += [line.buffer(half) for line, half in ditches]
    banks = [line.buffer(half + ROCK['ditchBankMetres']) for line, half in ditches]
    buildings = [p.buffer(ROCK['buildingMarginMetres']) for p in (polygon_of(r) for r in job['dry'].get('buildings', [])) if p is not None]
    seed_union = unary_union([s['poly'] for s in seeds if s['poly'] is not None]) if seeds else None
    lines = [shapely_line(l) for l in job['near']['lines']]
    lines += [p for p in (polygon_of(r) for r in job['near'].get('practice', [])) if p is not None]   # the practice ground
    near_rock = unary_union([l.buffer(job['near']['rockMetres']) for l in lines])
    near_stone = unary_union([l.buffer(job['near']['stoneMetres']) for l in lines])
    ground = laser_ground(job)
    crown_top = laser_top(job)
    pieces, stones, tiles = [], [], []
    slab_log = []     # every slab judged, and why: slabs.json beside the sheets

    seed_stats = {s['id']: {'exposure': 0, 'pixels': 0, 'stones': 0} for s in seeds}
    for tile in job['tiles']:
        core = tile['box']
        m = ROCK['marginMetres']
        box = [core[0] - m, core[1] - m, core[2] + m, core[3] + m]
        years = {}
        for y in used:
            a, valid = read_tile(by_year[y], box, res)
            years[y] = (a, valid)
        a_new, valid = years[newest]
        if not valid.any():
            continue
        shp = valid.shape
        # rock in the newest leaf-on year, and within a reach of rock in every other
        exposure = rock_like(a_new, valid, calibration[newest])
        for y in used:
            if y != newest:
                exposure &= ndimage.binary_dilation(rock_like(*years[y], calibration[y]), iterations=ROCK['otherYearReachPixels'])
        knob, knoll, ground_g = laser_knobs(ground, box, ROCK['laserCellMetres']) if ground is not None else (None, None, None)
        stands = None
        if knoll is not None:
            stands = ndimage.binary_dilation(upsample(knoll, shp) > ROCK['knollMetres'], structure=disc(ROCK['knollReachMetres'] / res))
        spring_tile = read_tile(by_year[spring_year], box, res) if spring_year else None
        spring_rock = spring_rock_like(spring_tile, spring_cal) if spring_tile is not None else None
        # bare rock is rock in spring as well, where the spring photo covers it (Tjusta's hay meadow in the 2025
        # drought and its ditches' fresh spoil were bare and grey in every leaf-on photo)
        spring_bare = spring_bare_like(spring_tile, spring_cal) if spring_tile is not None else None
        if spring_bare is not None and ROCK['bareSpring']:
            exposure &= spring_bare | ~spring_tile[1]
        if spring_rock is not None and stands is not None:
            exposure |= outcrop_like(years[newest], spring_rock, calibration[newest]) & stands
        seed_px = raster_of([s['poly'] for s in seeds], box, res, shp)
        dry_px = (raster_of(dry, box, res, shp) | raster_of(buildings, box, res, shp)) & ~seed_px
        near_px = raster_of([near_rock], box, res, shp)
        exposure &= ~dry_px & near_px
        # under a crown the photo's grey is shade, a crown's own or a felled stand's slash, never rock seen from above
        # (the blind looks of 14 December could not tell most rings under crowns, and none was rock they could see)
        crowns = covered(crown_top, ground_g, box, ROCK['laserCellMetres'], shp) if (crown_top is not None and ground_g is not None) else None
        if crowns is not None:
            under_crown, in_wood = crowns
            # and only in the open: in a small gap in a wood the photo's ground is in shade in every year, and the
            # blind looks of 14 December could tell none of it (some 100 "cannot tell"s on four batches); a golfer
            # does not see it past the trees
            exposure &= ~under_crown & ~in_wood
        exposure = ndimage.binary_opening(exposure, structure=np.ones((2, 2)))
        # how mottled the newest photo is: granite's cracks and lichen against a gravel lot's or a court's evenness
        br_new = indices(a_new)[1]
        win = ROCK['slabTextureWindow']
        mean = ndimage.uniform_filter(br_new, win)
        mottle = np.sqrt(np.maximum(ndimage.uniform_filter(br_new * br_new, win) - mean * mean, 0)) / np.maximum(mean, 1)
        # an unmapped way is even where rock is mottled: a long, narrow band of even bare ground is a way however the
        # laser's ground lies (Tjusta's clubhouse paths run among knolls and were taken with the rock beside them)
        ways = unmapped_ways(exposure, mottle, raster_of(way_polys, box, res, shp), res)
        if ways.any():
            exposure &= ~ways
            dry_px |= ways
        # A slab is judged closed over its cracks: a cracked, lichen-mottled slab is many thin fragments, each as long
        # and narrow as a path, and the way test dropped them one by one (the granite above Johannesberg's 11th green)
        knob_px = None if knob is None else upsample(knob, shp)
        bank_px = raster_of(banks, box, res, shp) if banks else None
        closed = ndimage.binary_closing(exposure, structure=disc(ROCK['closeMetres'] / res)) & ~dry_px
        clab, cn = ndimage.label(closed)
        csizes = ndimage.sum(closed, clab, range(1, cn + 1)) * res * res if cn else np.zeros(0)
        for k, sl in enumerate(ndimage.find_objects(clab) if cn else [], 1):
            if csizes[k - 1] <= ROCK['stoneSquareMetres'][1]:
                continue
            own = clab[sl] == k
            # an unmapped way is long and thin: its width from the distance to its own edge (a way bends; its width
            # does not), its length from its area
            inside = ndimage.distance_transform_edt(np.pad(own, 1))[1:-1, 1:-1][own] * res
            wide = 2 * float(np.percentile(inside, 90))
            long_ = csizes[k - 1] / max(wide, res)
            # and a slab must be rock as a whole: an unmapped gravel lot, a gravel yard or a court is as bright and as
            # grey as granite, and even where granite is cracked and lichen-mottled; a yard's stacks are as mottled,
            # and a stack of bales is white in spring where granite is grey. A slab flat in the laser must be the more
            # mottled (a flush granite slab above Johannesberg's 11th green is as flat as a lot).
            standing = None if stands is None else float(stands[sl][own].mean())
            mottled = float(np.median(mottle[sl][own]))
            spring_share = None if spring_rock is None else float(spring_rock[sl][own].mean())
            # a slab the laser's ground stands up under is rock in spring however bright: a white-topped boulder in
            # its own mown ring on Johannesberg's fairway and a stone island in another were dropped as too bright
            # (the bales the bright limit is for stand on the ground; the laser's ground model does not rise under them).
            # Not a band shaped as a way: a white gravel path over a rise stands as well, and is as bright in spring.
            way_shaped = long_ / max(wide, res) > ROCK['wayShape'][0] and wide < ROCK['wayShape'][1]
            if (spring_bare is not None and standing is not None and standing >= ROCK['slabBrightSpringStands']
                    and not way_shaped):
                spring_share = max(spring_share or 0.0, float(spring_bare[sl][own].mean()))
            flat = standing is not None and standing < ROCK['slabStandsShare']
            unlike = (mottled < ROCK['slabMottle'][1 if flat else 0]
                      or (spring_share is not None and spring_share < ROCK['slabSpringShare']))
            way = (stands is None or flat) and way_shaped
            # a ditch's bank lies flat beside it: its spoil, as pale and as lumpy as broken stone, and fresh where the
            # spring photo shows the bank green (the blind looks could not tell spoil from stone; the laser can)
            bank_share = float(bank_px[sl][own].mean()) if bank_px is not None else 0.0
            # (spoil heaped along a bank is a ridge and stands in part; an outcrop by a ditch stands as a whole)
            bank = (bank_share > ROCK['ditchBankShare']
                    and standing is not None and standing < ROCK['ditchBankStands'])
            cy, cx = [float(v.mean()) for v in np.nonzero(own)]
            slab_log.append({'tile': tile['id'], 'e': round(box[0] + (sl[1].start + cx) * res, 1), 'n': round(box[3] - (sl[0].start + cy) * res, 1),
                             'squareMetres': round(float(csizes[k - 1]), 1), 'wide': round(wide, 2), 'long': round(long_, 1),
                             'relief': None if knob_px is None else round(float(np.mean(knob_px[sl][own] > 0.1)), 2),
                             'reliefP90': None if knob_px is None else round(float(np.percentile(knob_px[sl][own], 90)), 2),
                             'standing': None if standing is None else round(standing, 2),
                             'mottled': round(mottled, 3), 'spring': None if spring_share is None else round(spring_share, 2),
                             'way': bool(way), 'bankShare': round(bank_share, 2), 'bank': bool(bank),
                             'kept': not (unlike or way or bank)})
            if unlike or way or bank:
                exposure[sl][own] = False
                closed[sl][own] = False
                csizes[k - 1] = 0
        slab = np.isin(clab, 1 + np.nonzero(csizes > ROCK['stoneSquareMetres'][1])[0]) & closed if cn else np.zeros(shp, bool)
        area = ndimage.binary_dilation(slab, structure=disc(ROCK['growMetres'] / res)) & ~dry_px
        lab, nlab = ndimage.label(exposure)
        sizes = ndimage.sum(exposure, lab, range(1, nlab + 1)) * res * res if nlab else np.zeros(0)
        # the seeds' share of exposure, counted on each seed's own pixels inside the tile's core
        tf_core = int(round(m / res))
        for s in seeds:
            if s['poly'] is None:
                continue
            sp = raster_of([s['poly']], box, res, shp)
            sp[:tf_core, :] = False; sp[-tf_core:, :] = False; sp[:, :tf_core] = False; sp[:, -tf_core:] = False
            if sp.any():
                seed_stats[s['id']]['pixels'] += int(sp.sum())
                seed_stats[s['id']]['exposure'] += int((exposure & sp).sum())
        near_stone_px = raster_of([near_stone], box, res, shp)
        kc = ROCK['laserCellMetres']

        def knob_at(e, n, reach):
            if knob is None:
                return None
            ky, kx, kr = int((box[3] - n) / kc), int((e - box[0]) / kc), int(round(reach / kc)) + 1
            around = knob[max(0, ky - kr):ky + kr + 1, max(0, kx - kr):kx + kr + 1]
            return float(around.max()) if around.size else None

        def add_stone(e, n, length, width, heading, measured):
            if not (core[0] <= e < core[2] and core[1] <= n < core[3]):
                return
            rule = float(np.clip(ROCK['stoneHeightShare'] * width, *ROCK['stoneHeightMetres']))
            if measured is not None and measured >= ROCK['laserKnobMetres']:
                height, source = min(measured, ROCK['laserMostMetres']), 'laser'
            else:
                height, source = (min(rule, measured + 0.35) if measured is not None else rule), 'photo'
            stones.append({'e': round(e, 2), 'n': round(n, 2), 'length': round(length, 2), 'width': round(width, 2),
                           'height': round(max(height, ROCK['stoneHeightMetres'][0]), 2), 'heading': round(heading, 3), 'source': source,
                           'laserKnob': None if measured is None else round(measured, 2)})

        def axes(py, px, cell):
            py = (py - py.mean()) * cell
            px = (px - px.mean()) * cell
            cov = np.cov(np.vstack([px, -py])) if len(px) > 2 else np.zeros((2, 2))
            evals, evecs = np.linalg.eigh(cov + np.eye(2) * (cell * cell / 12))
            length = float(np.clip(4 * math.sqrt(max(evals[1], 0)), *ROCK['stoneLengthMetres']))
            width = float(np.clip(4 * math.sqrt(max(evals[0], 0)), ROCK['stoneLengthMetres'][0], length))
            return length, width, float(math.atan2(evecs[1, 1], evecs[0, 1]))   # the long axis, from east toward north

        # a stone: an exposure the size of a stone, on or beside a rock area or a seed, beside play
        on_rock = ndimage.binary_dilation(area | seed_px, structure=disc(ROCK['stoneReachMetres'] / res))
        for k, sl in enumerate(ndimage.find_objects(lab) if nlab else [], 1):
            size = sizes[k - 1]
            if not (ROCK['stoneSquareMetres'][0] <= size <= ROCK['stoneSquareMetres'][1]):
                continue
            own = lab[sl] == k
            py, px = np.nonzero(own)
            cy, cx = py.mean() + sl[0].start, px.mean() + sl[1].start
            if not (near_stone_px[int(cy), int(cx)] and on_rock[int(cy), int(cx)]) or area[int(cy), int(cx)]:
                continue    # beside play and beside rock; on a slab, only the laser tells a boulder from the slab
            e, n = box[0] + (cx + 0.5) * res, box[3] - (cy + 0.5) * res
            length, width, heading = axes(py, px, res)
            add_stone(e, n, length, width, heading, knob_at(e, n, width / 2))
        # on a slab, a boulder is what the laser measures standing above the ground round it
        if knob is not None:
            foot = knob > ROCK['laserKnobFootMetres']
            klab, kn = ndimage.label(foot)
            slab_k = ndimage.zoom((area | seed_px).astype(np.uint8), (knob.shape[0] / shp[0], knob.shape[1] / shp[1]), order=0).astype(bool)
            for k, sl in enumerate(ndimage.find_objects(klab) if kn else [], 1):
                own = klab[sl] == k
                top = float(knob[sl][own].max())
                if top < ROCK['laserKnobMetres']:
                    continue
                py, px = np.nonzero(own)
                cy, cx = py.mean() + sl[0].start, px.mean() + sl[1].start
                iy, ix = min(int(cy), slab_k.shape[0] - 1), min(int(cx), slab_k.shape[1] - 1)
                if not slab_k[iy, ix]:
                    continue
                e, n = box[0] + (cx + 0.5) * kc, box[3] - (cy + 0.5) * kc
                if not near_stone_px[min(int((box[3] - n) / res), shp[0] - 1), min(int((e - box[0]) / res), shp[1] - 1)]:
                    continue
                length, width, heading = axes(py, px, kc)
                add_stone(e, n, length, width, heading, top)
        # this tile's areas, in its core
        tf = from_origin(box[0], box[3], res, res)
        polys = [shape(g) for g, v in features.shapes(area.astype(np.uint8), mask=area, transform=tf) if v == 1]
        core_box = shapely_box(*core)
        for p in polys:
            q = p.intersection(core_box)
            if not q.is_empty:
                pieces.append(q)
        tiles.append({'id': tile['id'], 'box': core})
    # one ground: the tiles' pieces joined, the confirmed seeds added
    seed_out = []
    confirmed = []
    for s in seeds:
        st = seed_stats[s['id']]
        inside = sum(1 for k in stones if s['poly'] is not None and s['poly'].contains(Point(k['e'], k['n'])))
        share = st['exposure'] / st['pixels'] if st['pixels'] else 0.0
        ok = share >= ROCK['seedConfirmShare'] or inside >= ROCK['seedConfirmStones']
        seed_out.append({'id': s['id'], 'exposureShare': round(share, 3), 'stones': inside, 'confirmed': bool(ok), 'nearPlay': bool(s['poly'] is not None and s['poly'].intersects(near_rock))})
        if ok:
            confirmed.append(s['poly'])
    merged = unary_union(pieces + confirmed) if (pieces or confirmed) else None
    areas = []
    if merged is not None and not merged.is_empty:
        geoms = [merged] if merged.geom_type == 'Polygon' else list(merged.geoms)
        for g in sorted(geoms, key=lambda g: (-g.centroid.y, g.centroid.x)):
            # normalised first: the union starts each ring wherever the whole ground's pieces lead it, and the simplified
            # ring follows its start, so a decision anywhere moved every sheet's outlines by a few tenths of a metre
            # (14 December: 8 small decisions moved 41 of Tjusta's 66 sheets); in normal form an area no decision
            # touches comes out byte for byte as before, and a look is owed only where the rock changed
            g = g.normalize().simplify(0.12, preserve_topology=True)
            if g.is_empty or g.area < ROCK['leastAreaSquareMetres']:
                continue
            ring = [[round(x, 2), round(y, 2)] for x, y in list(g.exterior.coords)[:-1]]
            holes = [[[round(x, 2), round(y, 2)] for x, y in list(h.coords)[:-1]] for h in g.interiors if Polygon(h).area >= 1.0]
            areas.append({'ring': ring, 'innerRings': holes, 'area': round(g.area, 1),
                          'seeds': [s['id'] for s, so in zip(seeds, seed_out) if so['confirmed'] and s['poly'] is not None and s['poly'].intersects(g)]})
    # every rock area beside play carries its boulders: the measured ones, and by rule up to a floor
    rock_polys = [polygon_of(a['ring'], a['innerRings']) for a in areas]
    rock_polys += [s['poly'] for s, so in zip(seeds, seed_out) if s['poly'] is not None and not any(s['id'] in a['seeds'] for a in areas)]
    dry_union = unary_union(dry) if dry else None
    for poly in rock_polys:
        if poly is None or poly.is_empty or not poly.intersects(near_stone):
            continue
        stones.extend(rule_stones(poly.intersection(near_stone), stones, dry_union))
    stones.sort(key=lambda k: (-k['n'], k['e']))
    # the sheets: a tile with rock beside play, drawn as the packs draw it: the areas, and the builder's rock no area
    # holds, which the packs keep (a seed the photos do not confirm is still the builder's reviewed rock, and a look
    # must see it: the heart-shaped island in Johannesberg's fairway had no outline on its sheet)
    drawn_areas = areas + [{'ring': [[round(x, 2), round(y, 2)] for x, y in list(g.exterior.coords)[:-1]], 'innerRings': [], 'seed': s['id']}
                           for s in seeds if s['poly'] is not None and not any(s['id'] in a['seeds'] for a in areas)
                           for g in (s['poly'].geoms if hasattr(s['poly'], 'geoms') else [s['poly']])]
    sheets = []
    for tile in tiles:
        core = shapely_box(*tile['box'])
        in_areas = [a for a in drawn_areas if polygon_of(a['ring'], a['innerRings']).intersects(core)]
        in_stones = [k for k in stones if tile['box'][0] <= k['e'] < tile['box'][2] and tile['box'][1] <= k['n'] < tile['box'][3]]
        rock_here = sum(polygon_of(a['ring'], a['innerRings']).intersection(core).area for a in in_areas)
        if rock_here < ROCK['leastAreaSquareMetres'] and not in_stones:
            continue
        parts = [polygon_of(a['ring'], a['innerRings']).intersection(core) for a in in_areas]
        parts = [g for p in parts for g in (p.geoms if hasattr(p, 'geoms') else [p]) if g.geom_type == 'Polygon']
        clip = [[[round(x, 1), round(y, 1)] for x, y in g.exterior.coords] for g in parts]
        sig = hashlib.sha256(json.dumps({'areas': clip, 'stones': [[k['e'], k['n'], k['length'], k['width'], k['height']] for k in in_stones]},
                                        separators=(',', ':')).encode()).hexdigest()
        sheets.append({'id': tile['id'], 'box': tile['box'], 'signature': sig, 'rockSquareMetres': round(rock_here, 1), 'stones': len(in_stones)})
        draw_sheet(out, tile, by_year, newest, older_view, in_areas, in_stones, res)
    result = {'params': ROCK, 'calibration': calibration, 'newest': newest, 'olderView': older_view, 'usedYears': used,
              'spring': None if not spring_year else {'year': spring_year, 'calibration': spring_cal},
              'areas': areas, 'stones': stones, 'seeds': seed_out, 'sheets': sheets,
              'laser': None if ground is None else {'groundReturns': int(len(ground['z']))}}
    (out / 'trace.json').write_text(json.dumps(result, separators=(',', ':')))
    (out / 'slabs.json').write_text(json.dumps(slab_log, separators=(',', ':')))
    print(json.dumps({'areas': len(areas), 'rockSquareMetres': round(sum(a['area'] for a in areas)), 'stones': len(stones),
                      'laserStones': sum(1 for k in stones if k['source'] == 'laser'), 'sheets': len(sheets),
                      'seeds': {'confirmed': sum(1 for s in seed_out if s['confirmed']), 'of': len(seed_out)}, 'calibration': calibration}))


def hash01(*values):
    h = hashlib.sha256(json.dumps(values).encode()).digest()
    return int.from_bytes(h[:8], 'big') / 2 ** 64


def rule_stones(poly, stones, dry_union):
    """Stones by rule in a rock area whose measured stones fall short of the floor: placed from the area's own hash,
    apart from every other stone, never on ground mapped as something else."""
    target = int(poly.area / ROCK['ruleSquareMetresPerStone'])
    inside = [k for k in stones if poly.contains(Point(k['e'], k['n']))]
    if len(inside) >= target:
        return []
    w, s, e, n = poly.bounds
    seed = (round(poly.centroid.x, 1), round(poly.centroid.y, 1), round(poly.area))
    inner = poly.buffer(-0.3)
    placed, out = [(k['e'], k['n']) for k in stones if Point(k['e'], k['n']).distance(poly) < 3], []
    for t in range(target * 30):
        if len(inside) + len(out) >= target:
            break
        x, y = w + hash01(seed, t, 'x') * (e - w), s + hash01(seed, t, 'y') * (n - s)
        if not inner.contains(Point(x, y)) or (dry_union is not None and dry_union.contains(Point(x, y))):
            continue
        if any((x - px) ** 2 + (y - py) ** 2 < ROCK['ruleSpacingMetres'] ** 2 for px, py in placed):
            continue
        length = ROCK['ruleLengthMetres'][0] + (ROCK['ruleLengthMetres'][1] - ROCK['ruleLengthMetres'][0]) * hash01(seed, t, 'l') ** 1.6
        width = length * (0.6 + 0.35 * hash01(seed, t, 'w'))
        placed.append((x, y))
        out.append({'e': round(x, 2), 'n': round(y, 2), 'length': round(length, 2), 'width': round(width, 2),
                    'height': round(float(np.clip(ROCK['stoneHeightShare'] * width, *ROCK['stoneHeightMetres'])), 2),
                    'heading': round(hash01(seed, t, 'h') * 2 * math.pi - math.pi, 3), 'source': 'rule', 'laserKnob': None})
    return out


def stretch(a):
    rgb = a[:3].transpose(1, 2, 0)
    lo, hi = np.percentile(rgb[rgb > 0], 1) if (rgb > 0).any() else 0, np.percentile(rgb, 99.5)
    return np.clip((rgb - lo) / max(hi - lo, 1) * 255, 0, 255).astype(np.uint8)


def draw_sheet(out, tile, by_year, newest, older, areas, stones, res):
    box = tile['box']
    a_new, _ = read_tile(by_year[newest], box, res)
    clean = Image.fromarray(stretch(a_new))
    drawn = clean.copy()
    d = ImageDraw.Draw(drawn)
    to_px = lambda e, n: ((e - box[0]) / res, (box[3] - n) / res)
    for a in areas:
        p = polygon_of(a['ring'], a['innerRings'])
        if p is None or not p.intersects(shapely_box(*box)):
            continue
        for ring in [a['ring']] + a['innerRings']:
            d.line([to_px(*q) for q in ring + [ring[0]]], fill=(0, 255, 255), width=2)
    for k in stones:
        x, y = to_px(k['e'], k['n'])
        r = k['length'] / res / 2
        d.ellipse([x - r, y - r, x + r, y + r], outline=(255, 70, 70), width=1)
    panels = [(f'{newest} photo, rock drawn', drawn), (f'{newest} photo', clean)]
    if older:
        a_old, _ = read_tile(by_year[older], box, res)
        panels.append((f'{older} photo', Image.fromarray(stretch(a_old))))
    w = sum(p.width for _, p in panels) + 8 * (len(panels) - 1)
    sheet = Image.new('RGB', (w, panels[0][1].height + 26), (18, 22, 30))
    dd = ImageDraw.Draw(sheet)
    x = 0
    for title, p in panels:
        sheet.paste(p, (x, 26))
        dd.text((x + 6, 6), title, fill=(230, 230, 230))
        x += p.width + 8
    dd.text((w - 260, 6), f"{tile['id']}  north up, 128 m", fill=(230, 230, 230))
    sheet.save(out / 'blind' / f"{tile['id']}.png")
    dd.text((w // 2 - 80, 6), f"{len(stones)} stones", fill=(255, 200, 120))
    sheet.save(out / 'sheets' / f"{tile['id']}.png")


from shapely.geometry import Point  # noqa: E402

if __name__ == '__main__':
    trace(json.loads(Path(sys.argv[1]).read_text()))
