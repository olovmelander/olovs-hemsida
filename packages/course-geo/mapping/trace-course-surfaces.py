#!/usr/bin/env python3
"""Trace every course of one ground from its reviewed decisions files.

    pixi run --manifest-path packages/course-geo/toolchain/pixi.toml -e mapping --frozen \
      python packages/course-geo/mapping/trace-course-surfaces.py --config brohofbuild/mapping/trace-config.json

Writes, per course, EPSG:3006 `routes.geojson`, `playing-surfaces.geojson` and
`trace-report.json` (edge statistics, card-length residuals, what each outline
started from). Deterministic: same imagery, terrain and decisions give the same
bytes. Every output keeps `status: traced-awaiting-review` until a reviewer says
otherwise; nothing is warped to reach a card length.
"""
import argparse
import hashlib
import inspect
import json
import os
import platform
import math
import subprocess
import sys
from importlib.metadata import version
from pathlib import Path

# BLAS reads its thread environment when NumPy/SciPy load. Changing the reduction
# order after a cold L-BFGS fit moved 19 Tjusta cells across a class threshold
# and changed the component count at hole 14. Configure the normal CLI before import.
if __name__ == '__main__':
    for variable in ('OPENBLAS_NUM_THREADS', 'OMP_NUM_THREADS', 'MKL_NUM_THREADS', 'BLIS_NUM_THREADS', 'VECLIB_MAXIMUM_THREADS'):
        os.environ[variable] = '1'

import numpy as np
from rasterio.features import rasterize
from scipy import ndimage as nd
from shapely.geometry import LineString, Point, Polygon, mapping, shape
from shapely.ops import substring, unary_union

sys.path.insert(0, str(Path(__file__).resolve().parent))
import turf_tracing as tt  # noqa: E402

from fairway_edge_fit import cut_reviewed_terminal, fit_edge, fit_reviewed_outline, match_fairway_footprint, seed_hash, splice_reviewed_outline, validate_decisions, validate_perimeter_comparison

TURF_RES = 0.4


def sha(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for block in iter(lambda: f.read(1 << 20), b''):
            h.update(block)
    return h.hexdigest()


def classifier_cache_identity():
    # Fingerprint only the code involved in classifying pixels. Changes in later
    # edge fitting, reporting or publishing do not incur a fresh classifier fit.
    return dict(blasThreads=1, latticeMetres=TURF_RES, system=platform.system(), machine=platform.machine(),
                versions={name: version(name) for name in ('numpy', 'scipy', 'shapely', 'rasterio')},
                routines=[hashlib.sha256(inspect.getsource(fn).encode()).hexdigest()
                          for fn in (train_turf, line_labels, flights_agree)])


def labelled_line_inputs(holes):
    # Hole number and card par select the positive sample strips in line_labels.
    return [[number, par, list(line.coords)] for number, par, line in holes]


def osm_index(path):
    out = {}
    for f in tt.load_json(path)['features']:
        out[f['id']] = (f['properties'].get('tags') or {}, shape(f['geometry']))
    return out


def train_turf(imagery, box, osm, routes, res, labels=None, ndvi_above=0.12, settled=False):
    """Train on the flight's own verified Stadium-style outlines (greens, fairways) and the rough beside them.

    `labels` is (fairway ground, rough ground) from `line_labels`, for a ground whose OSM fairways cannot teach
    the model; `ndvi_above` is the vegetation line of the photo read (a drought photo's turf is paler); `settled` fits
    the model to convergence (`TurfModel.fit` says why line-taught fairways need it)."""
    img, tr, have = imagery.read(*box, res)
    feats = tt.turf_features(img, res)
    veg = tt.vegetated(feats, ndvi_above) & have
    shp = have.shape
    rast = lambda g: rasterize([(g, 1)], out_shape=shp, transform=tr, fill=0, dtype=np.uint8).astype(bool) if not g.is_empty else np.zeros(shp, bool)
    by = lambda k: [g for t, g in osm.values() if t.get('golf') == k and g.geom_type == 'Polygon']
    near = unary_union([r.buffer(60) for r in routes])
    greens = unary_union([p for p in by('green') if near.contains(p)])
    fairways = labels[0] if labels else unary_union([p for p in by('fairway') if sum(p.intersection(r).length for r in routes) > 20])
    paths = unary_union([g.buffer(4) for t, g in osm.values() if t.get('golf') == 'cartpath'])
    keepout = unary_union([greens.buffer(6), fairways.buffer(4), unary_union(by('bunker')).buffer(2),
                           unary_union(by('water_hazard')).buffer(3), unary_union(by('tee')).buffer(3), paths])
    bright = (feats[4] + feats[5] + feats[6]) / 3 > 62
    if labels:
        masks = [rast(greens.buffer(-1.5)), rast(fairways.difference(greens.buffer(6))) & veg, rast(labels[1].difference(keepout)) & veg & bright]
    else:
        masks = [rast(greens.buffer(-1.5)), rast(fairways.difference(greens.buffer(3)).buffer(-3)),
                 rast(unary_union([r.buffer(55) for r in routes]).difference(keepout)) & veg & bright]
    rng = np.random.default_rng(1)
    flat = feats.reshape(feats.shape[0], -1)
    samples = []
    for m, n in zip(masks, (9000, 16000, 16000)):
        i = np.flatnonzero(m.ravel())
        samples.append(flat[:, rng.choice(i, min(n, len(i)), replace=False)].T)
    model = tt.TurfModel().fit(samples, settled=settled)
    prob = model.predict(feats) * veg
    return prob, tr, model.accuracy


def flights_agree(probs):
    """One verdict from several flights' models: the geometric mean of their class probabilities, and nothing where
    any flight saw no turf. A fairway is mown in every flight; rough that one dry summer bleached is not.

    One model over the flights' features side by side was tried first (Tjusta, November 2026). With four flights it
    has 861 terms, did not settle in the training's 900 steps, and moved by a tenth of the fairway when a line
    moved two metres. Each flight's own model is the single-flight model every ground uses."""
    seen = np.all([p.sum(0) > 0 for p in probs], axis=0)
    mean = np.exp(np.mean([np.log(np.clip(p, 1e-4, 1)) for p in probs], axis=0))
    return (mean / mean.sum(0, keepdims=True) * seen).astype(np.float32)


def component_at(mask, tr, seed, cap=32):
    inv = ~tr
    c, r = inv * seed
    yy, xx = np.ogrid[:mask.shape[0], :mask.shape[1]]
    disc = ((xx - c) ** 2 + (yy - r) ** 2) * tr.a ** 2 < cap ** 2
    lab, _ = nd.label(mask & disc)
    near = ((xx - c) ** 2 + (yy - r) ** 2) * tr.a ** 2 < 8 ** 2
    ids, counts = np.unique(lab[near & (lab > 0)], return_counts=True)
    if not len(ids):
        raise SystemExit(f'no classified component at seed {seed}')
    return lab == ids[counts.argmax()]


def along_route(route, p):
    line = LineString(route)
    return line.length - line.project(Point(p))


def remaining(route, p):
    """Playing distance from p to the green: to the next bend still ahead, then along the route."""
    line = LineString(route)
    s = line.project(Point(p))
    cum, best = 0.0, None
    pts = [np.array(q) for q in route]
    for i in range(1, len(pts)):
        cum += np.hypot(*(pts[i] - pts[i - 1]))
        if cum > s + 25 or i == len(pts) - 1:
            best = i
            break
    d = math.hypot(*(pts[best] - np.array(p)))
    for i in range(best + 1, len(pts)):
        d += math.hypot(*(pts[i] - pts[i - 1]))
    return d


def place_mark(pad, route, want):
    """A point on the pad, 1.2 m inside its edge, whose playing distance is nearest the card's."""
    inner = pad.buffer(-1.2)
    inner = tt.largest(inner) or tt.largest(pad.buffer(-0.5)) or pad
    c = inner.representative_point() if not inner.contains(inner.centroid) else inner.centroid
    nxt = np.array(route[1], float)
    d = nxt - np.array([c.x, c.y])
    d /= np.hypot(*d)
    ray = LineString([(c.x - d[0] * 60, c.y - d[1] * 60), (c.x + d[0] * 60, c.y + d[1] * 60)]).intersection(inner)
    if ray.is_empty:
        return (c.x, c.y)
    if ray.geom_type != 'LineString':
        ray = max(ray.geoms, key=lambda g: g.length)
    best = min((ray.interpolate(t) for t in np.linspace(0, ray.length, 81)), key=lambda q: abs(remaining(route, (q.x, q.y)) - want))
    return (best.x, best.y)


def pad_point(spec, osm):
    if spec['src'] == 'osm':
        return tt.largest(osm[spec['id']][1]).centroid.coords[0]
    if spec['src'] == 'ellipse':
        return tuple(spec['c'])
    if spec['src'] == 'platform':
        return tuple(spec['at'])
    return Polygon(spec['ring']).centroid.coords[0]


def reviewed_green_ring(g, osm):
    outline = g['ring']
    ring = tt.largest(osm[outline.split(':', 1)[1]][1]) if isinstance(outline, str) else Polygon(outline)
    if 'trainingSeed' in g:
        seed = g['trainingSeed']
        if (not isinstance(seed, (tuple, list)) or len(seed) != 2 or
                any(type(v) not in (int, float) or not math.isfinite(v) for v in seed) or
                not ring.contains(Point(seed))):
            raise ValueError(f'green trainingSeed {seed} must be a finite point inside the surveyed ring')
    return ring


def green_point(g, osm):
    """Return the centre for the turf training line. A new measured perimeter may retain its interior label."""
    if 'seed' in g:
        if 'trainingSeed' in g:
            raise ValueError('green trainingSeed belongs to a surveyed ring; a classified green already has a seed')
        return tuple(g['seed'])
    ring = reviewed_green_ring(g, osm)
    return tuple(g['trainingSeed']) if 'trainingSeed' in g else ring.centroid.coords[0]


def decision_holes(courses, osm):
    """(hole number, par, line) for every hole: the pad farthest from the green that carries a tee, the bends, the green."""
    out = []
    for course in courses:
        par = {h['number']: h['par'] for h in tt.load_json(course['card'])['holes']}
        for key, hole in tt.load_json(course['decisions'])['holes'].items():
            g = green_point(hole['green'], osm)
            back = max((pad_point(p, osm) for p in hole['pads'] if p['tees']), key=lambda p: math.dist(p, g))
            out.append((int(key), par[int(key)], LineString([back, *[tuple(b) for b in hole['bends']], g])))
    return out


def decision_lines(courses, osm):
    """Each hole's line as the decisions draw it.

    The turf model learns where play is from OSM's hole ways. A ground OSM has none for (Tjusta,
    whose OSM course carries greens and fairways but no `golf=hole`) learns it from these instead."""
    return [line for _, _, line in decision_holes(courses, osm)]


def line_labels(holes, skip=()):
    """Where the fairway and the rough are known without an outline: on a par 4 or 5 the line runs down the fairway
    from 100 m off the tee to 45 m short of the green, so the 7 m either side of it is fairway; the ground 26-55 m
    from every line is rough, or trees, which the vegetation line leaves out. `skip` names the holes whose line
    does not follow their fairway (a carry over trees). The model learns the two from these and draws the rest."""
    lines = unary_union([line for _, _, line in holes])
    cores = [substring(line, 100.0, line.length - 45.0).buffer(7) for n, par, line in holes if par >= 4 and n not in skip and line.length > 220]
    return unary_union(cores), lines.buffer(55).difference(lines.buffer(26))


def trace_course(course, ctx):
    imagery, osm, prob, tr, platforms, sand = (ctx[k] for k in ('imagery', 'osm', 'prob', 'tr', 'platforms', 'sand'))
    dec = tt.load_json(course['decisions'])
    card = tt.load_json(course['card'])
    rows = {h['number']: h for h in card['holes']}
    order = [t['id'] for t in card['tees']]
    greens_mask = nd.binary_closing(prob[0] > 0.4, iterations=3)
    features, routes, report = [], [], []
    greens, green_exclusions, pads_by_hole, route_lines = {}, {}, {}, {}
    for key in sorted(dec['holes'], key=int):
        n, hole = int(key), dec['holes'][key]
        g = hole['green']
        if 'seed' in g:
            m = nd.binary_fill_holes(component_at(greens_mask, tr, green_point(g, osm)))
            m = nd.binary_opening(m, iterations=3)
            start = tt.largest(unary_union(tt.polygon_from_mask(m, tr, 60)).buffer(1.5).buffer(-1.5).buffer(-1).buffer(1))
            src = 'classified-component'
            # A routing may start its classified greens inside the collar (`greenInsetMetres` in its decisions, or a green's
            # own `inset`): the turf model's component runs to the collar's outer edge, the strongest edge on a dry summer's
            # photo, and a search begun there stays there. Begun that far inside, with a reach that stops short of that
            # edge (`greenReachMetres`), it finds the putting surface's own rim.
            inset = g.get('inset', dec.get('greenInsetMetres', 0))
            if inset:
                start = tt.largest(start.buffer(-inset)) or start
        else:
            start = reviewed_green_ring(g, osm)
            src = g['ring'] if isinstance(g['ring'], str) else 'reviewed-ring'
        reach = g.get('reach', dec.get('greenReachMetres', 3.0) if 'seed' in g else 3.0)
        poly, st = tt.refine_ring(imagery, start, reach, avoid=ctx['bunkerAvoid'], smooth_m=0.8, stiffness=1.0)
        if poly is None or st['dPrime'] < 0.8:
            poly, st = start, {**st, 'kept': 'start'}
        # A routing may trim its greens (`greenOpenMetres` in its decisions): the classified component follows a mowing
        # line or an apron out of the putting surface as a spike a few metres long, and an opening of that radius
        # takes off what is narrower than twice it and leaves the rest of the edge where it was measured. The edge
        # search only leans away from sand and water; here the green is cut clear of them (0.8 m and 0.5 m).
        if dec.get('greenOpenMetres'):
            clear = tt.largest(poly.difference(ctx['bunkerAvoid'])) or poly
            poly = tt.largest(clear.buffer(-dec['greenOpenMetres']).buffer(dec['greenOpenMetres'])) or clear
        # Turf removed by a photographed collar correction is still collar. Hold that outer mowing
        # boundary for fairway classification and exclusion, independently of the inner putting line.
        green_exclusions[n] = poly
        # A local edge correction preserves the existing line of play when its target remains on the green.
        route_target = poly.centroid if poly.contains(poly.centroid) else poly.representative_point()
        if 'reviewedArc' in g:
            poly = reviewed_green_arc(g['reviewedArc'], poly, ctx['config'], ctx['rasterSha'])
            if not poly.contains(route_target):
                raise ValueError(f'hole {n}: reviewed green arc removes the existing route target; review the routing')
            st = {**st, 'reviewedArc': g['reviewedArc']['id']}
        greens[n] = poly
        features.append(tt.feature(f"{course['prefix']}-green-{n:02d}", 'green', poly, hole=n, sourceId=ctx['imageId'], start=src, edge=st))
        report.append(dict(hole=n, kind='green', start=src, area=round(poly.area, 1), **st))
        pads = []
        for k, spec in enumerate(hole['pads'], 1):
            if spec['src'] == 'osm':
                start, src = tt.largest(osm[spec['id']][1]), f"osm:{spec['id']}"
            elif spec['src'] == 'ellipse':
                start, src = tt.ellipse(spec['c'], *spec['size'], spec['rot']), 'reviewed-ellipse'
            elif spec['src'] == 'ring':
                start, src = Polygon(spec['ring']), 'reviewed-ring'
            else:
                q = min(platforms, key=lambda p: p['polygon'].distance(Point(spec['at'])) + 0.02 * p['polygon'].centroid.distance(Point(spec['at'])))
                if q['polygon'].distance(Point(spec['at'])) > 4:
                    raise SystemExit(f'hole {n}: no terrain platform at {spec["at"]}')
                start, src = q['polygon'], 'terrain-platform'
            reach = spec.get('reach', 0.9 if spec['src'] == 'ring' else 2.2)
            poly, st = (start, dict(dPrime=0.0, weakShare=1.0, kept='as-drawn')) if reach == 0 else tt.refine_ring(
                imagery, start, reach, ds=0.5, inside_m=0.6, gap_m=0.9, outside_m=3.2, smooth_m=0.5, stiffness=0.9)
            keep = reach == 0 or (poly is not None and st['dPrime'] >= 1.0 and st['weakShare'] <= 0.5 and 0.5 < poly.area / start.area < 1.9)
            if not keep:
                # Shade or a tree over the deck: the terrain platform under it is the better measurement.
                under = [p['polygon'] for p in platforms if p['polygon'].intersection(start).area > 0.45 * min(p['polygon'].area, start.area)
                         and 0.5 < p['polygon'].area / start.area < 1.6]
                # A ring a reviewer drew on the photo stands; a platform is already the terrain's own.
                swap = bool(under) and spec['src'] not in ('platform', 'ring')
                poly = under[0] if swap else start
                st = {**st, 'kept': 'terrain-platform' if swap else 'start'}
            poly = tt.largest(poly.buffer(0))
            fid = f"{course['prefix']}-tee-{n:02d}-{k}"
            pads.append(dict(id=fid, poly=poly, tees=spec['tees'], src=src, st=st))
        back = next(p for p in pads if order[0] in p['tees'])
        c = route_target
        route = [(back['poly'].centroid.x, back['poly'].centroid.y), *[tuple(b) for b in hole['bends']], (c.x, c.y)]
        marks = {}
        for p in pads:
            for t in p['tees']:
                marks[t] = place_mark(p['poly'], route, rows[n]['lengths'][t])
        route[0] = marks[order[0]]
        missing = [t for t in order if t not in marks]
        if missing:
            raise SystemExit(f'{course["slug"]} hole {n}: no platform for {missing}')
        res = {t: round(remaining(route, marks[t]) - rows[n]['lengths'][t], 1) for t in order}
        for p in pads:
            features.append(tt.feature(p['id'], 'tee', p['poly'], hole=n, sourceId=ctx['imageId'], start=p['src'], edge=p['st'],
                                       teeIds=p['tees'], teeMarks={t: [round(v, 2) for v in marks[t]] for t in p['tees']}))
            report.append(dict(hole=n, kind='tee', id=p['id'], start=p['src'], tees=p['tees'], area=round(p['poly'].area, 1), **p['st']))
        report.append(dict(hole=n, kind='route', length=round(LineString(route).length, 1), card=rows[n]['lengths'][order[0]], cardResidual=res))
        routes.append({'type': 'Feature', 'id': f"{course['prefix']}-route-{n:02d}",
                       'properties': {'kind': 'hole', 'hole': n, 'par': rows[n]['par'], 'lengthMetres': round(LineString(route).length, 1)},
                       'geometry': {'type': 'LineString', 'coordinates': [[round(x, 2), round(y, 2)] for x, y in route]}})
        pads_by_hole[n], route_lines[n] = pads, LineString(route)
    return dict(features=features, routes=routes, report=report, greens=greens, greenExclusions=green_exclusions, pads=pads_by_hole, lines=route_lines, dec=dec)


def fairways_by_hole(courses, ctx, mown, greens, reach):
    """Mown ground shared out hole by hole: each piece of it belongs to the hole whose line is nearest, and to none
    beyond `reach` metres of a line (a range, a lawn).

    Where holes lie side by side in open ground their mown turf is one connected piece, and a piece has one owner
    in `assign_fairways`: at Tjusta the 1st took ten hectares and the 5th, 17th and 18th none. Sharing by the
    nearest line cuts such a piece along the middle between two holes."""
    tr = ctx['tr']
    lines = [(c, hn, line) for c in courses for hn, line in c['out']['lines'].items()]
    nearest = np.full(mown.shape, np.inf, np.float32)
    owner = np.full(mown.shape, -1, np.int16)
    for k, (_, _, line) in enumerate(lines):
        on = rasterize([(line, 1)], out_shape=mown.shape, transform=tr, fill=0, dtype=np.uint8, all_touched=True).astype(bool)
        d = (nd.distance_transform_edt(~on) * TURF_RES).astype(np.float32)
        closer = d < nearest
        owner[closer], nearest[closer] = k, d[closer]
    sandy = unary_union([p['polygon'].buffer(0.6) for p in ctx['sandKept']])
    tees = unary_union([p['poly'].buffer(1.5) for c in courses for ps in c['out']['pads'].values() for p in ps])
    made = []
    for k, (c, hn, _) in enumerate(lines):
        own = mown & (owner == k) & (nearest <= reach)
        lab, _ = nd.label(nd.binary_opening(own, structure=nd.generate_binary_structure(2, 1), iterations=4))
        lab = np.where(own & (lab == 0), nd.grey_dilation(lab, size=(9, 9)), lab) * own
        for p0, sl in enumerate(nd.find_objects(lab), 1):
            if sl is None:
                continue
            m = np.pad(lab[sl] == p0, 2)
            if m.sum() * TURF_RES ** 2 < 180:
                continue
            t2 = tr * tt.rasterio.Affine.translation(sl[1].start - 2, sl[0].start - 2)
            for p in tt.polygon_from_mask(nd.binary_fill_holes(m), t2, 180):
                p = tt.largest(p.buffer(3.5).buffer(-6.5).buffer(3.0))
                p = tt.largest(p.difference(sandy)) if p is not None else None
                if p is None or p.area < 180 or p.intersection(tees).area > 0.5 * p.area or p.difference(greens).area < 100:
                    continue
                made.append((c, hn, p))
    return made


def assign_fairways(courses, ctx, reach=None):
    """Mown ground (fairway and green classes together), cut at narrow necks, owned by the nearest route.

    With `reach`, the ground is shared out hole by hole instead (`fairways_by_hole`)."""
    prob, tr = ctx['prob'], ctx['tr']
    mown = nd.gaussian_filter(prob[0] + prob[1], 1.2) > 0.5
    # A green is mown whatever its colour says (shade, a dry ridge), so it never opens a hole in its own fairway.
    greens = unary_union([g.buffer(1.0) for c in courses for g in c['out']['greenExclusions'].values()])
    mown |= rasterize([(greens, 1)], out_shape=mown.shape, transform=tr, fill=0, dtype=np.uint8).astype(bool)
    block = unary_union([p['polygon'] for p in ctx['sandKept']] + [ctx['water']] + ctx['fairwayExclude'])
    mown &= ~rasterize([(block, 1)], out_shape=mown.shape, transform=tr, fill=0, dtype=np.uint8).astype(bool)
    if reach:
        return fairways_by_hole(courses, ctx, mown, greens, reach)
    lab, n = nd.label(nd.binary_opening(mown, structure=nd.generate_binary_structure(2, 1), iterations=4))
    # Grow the opened cores back inside the mask, so the opening only cuts necks and never erodes an edge.
    grown = nd.grey_dilation(lab, size=(9, 9))
    lab = np.where(mown & (lab == 0), grown, lab) * mown
    sandy = unary_union([p['polygon'].buffer(0.6) for p in ctx['sandKept']])
    tees = unary_union([p['poly'].buffer(1.5) for c in courses for ps in c['out']['pads'].values() for p in ps])
    made = []
    for p0, sl in enumerate(nd.find_objects(lab), 1):
        if sl is None:
            continue
        m = np.pad(lab[sl] == p0, 2)
        if m.sum() * TURF_RES ** 2 < 180:
            continue
        m = nd.binary_fill_holes(m)
        t2 = tr * tt.rasterio.Affine.translation(sl[1].start - 2, sl[0].start - 2)
        for p in tt.polygon_from_mask(m, t2, 180):
            # A tree's shadow bites the edge and a path beside it leaves a spike: close 3.5 m, open 3 m.
            p = tt.largest(p.buffer(3.5).buffer(-6.5).buffer(3.0))
            p = tt.largest(p.difference(sandy)) if p is not None else None
            if p is None or p.area < 180 or p.intersection(tees).area > 0.5 * p.area or p.difference(greens).area < 100:
                continue
            best = []
            for c in courses:
                for hn, line in c['out']['lines'].items():
                    d = line.distance(p.representative_point())
                    overlap = line.intersection(p).length
                    best.append((overlap, -d, c['slug'], hn, c))
            best.sort(key=lambda b: (b[0], b[1]), reverse=True)
            overlap, nd_, _, hn, c = best[0]
            if overlap < 5 and -nd_ > 35:
                continue
            made.append((c, hn, p))
    return made


def split_fairways(made, images, ctx, courses, opts):
    """Each hole's mown ground split into its fairway and the semi-rough round it (`tt.split_semi_rough`), on a par 4
    or 5; a par 3's mown ground, and a hole the split cannot read, stay as they were. A piece of mown ground holding
    a point of `keepWhole` ([{at: [E, N], why}]) is a reviewer's decision: it is all fairway, and is not split."""
    opts = dict(opts or {})
    keep_at = [Point(k['at']) for k in opts.pop('keepWhole', [])]
    pads = unary_union([g.buffer(6) for c in courses for g in c['out']['greenExclusions'].values()]
                       + [p['poly'].buffer(4) for c in courses for ps in c['out']['pads'].values() for p in ps])
    holes = {}
    for c, hn, poly, st in made:
        holes.setdefault((c['slug'], hn), []).append((c, hn, poly, st))
    out = []
    for (slug, hn), pieces in holes.items():
        c = pieces[0][0]
        par = next(r['properties']['par'] for r in c['out']['routes'] if r['properties']['hole'] == hn)
        if par < 4:
            out += pieces
            continue
        whole = [pc for pc in pieces if any(pc[2].contains(p) for p in keep_at)]
        out += [(c, hn, poly, {**st, 'kept': 'mown ground kept whole (keepWhole)'}) for c, hn, poly, st in whole]
        pieces = [pc for pc in pieces if not any(pc[2].contains(p) for p in keep_at)]
        if not pieces:
            continue
        polys, stats = tt.split_semi_rough(images, [p for _, _, p, _ in pieces], c['out']['lines'][hn], pads, opts)
        windows = stats.pop('windows', [])
        stats['windowsSplit'] = f"{sum(1 for v in windows if v['split'])}/{len(windows)}"
        stats['separations'] = [v.get('separation') for v in windows]
        print(f"{slug} {hn:>2}: {stats['status']}, {stats['windowsSplit']} windows, fairway {stats['fairwayShareOfMown']} of the mown ground")
        if stats['status'] != 'split':
            out += [(c, hn, poly, {**st, 'semiRough': stats}) for c, hn, poly, st in pieces]
            continue
        out += [(c, hn, p, {'kept': 'semi-rough split', 'semiRough': stats}) for p in polys]
    return out


def snap_fairways(made, images, ids, edge, ctx):
    """Each fairway snapped to its mown edge on one flight (`edge.flight`, a source id) within `edge.reachMetres`
    (`tt.snap_fairway`): the flight where that edge is plainest (the June 2025 drought at Tjusta, where the fairway is
    pale and even and the semi-rough green and swirled by its rotary mowers)."""
    image = images[ids.index(edge['flight'])]
    out = []
    for c, hn, poly, st in made:
        q, es = tt.snap_fairway(image, poly, edge.get('reachMetres', 8.0), avoid=ctx['bunkerAvoid'])
        out.append((c, hn, q, {**st, 'snap': es if 'kept' in es else {**es, 'flight': edge['flight']}}))
    snapped = sum(1 for *_, st in out if 'kept' not in st['snap'])
    print(f"fairway edges snapped on {edge['flight']}: {snapped} of {len(out)}")
    return out


def check_reviewed_boundary_sources(review, extracted, cfg, raster_sha, subject):
    """Both dated source bytes and the original rounded component must still identify this observation."""
    if review.get('seedSha256') != seed_hash(extracted):
        raise ValueError(f'{subject}: the extracted seed changed')
    primary = review.get('primary', {})
    if (primary.get('captured') != cfg['imagery'].get('captured') or not primary.get('tile')
            or not raster_sha.get(primary['tile']) or raster_sha[primary['tile']] != primary.get('sha256')):
        raise ValueError(f'{subject}: the primary photo changed')
    comparison = review.get('comparison', {})
    flights = [*cfg.get('reviewComparisons', {}).values(), *cfg.get('fairways', {}).get('flights', [])]
    matches = {p for flight in flights if flight.get('captured') == comparison.get('captured')
               for p in flight.get('rasters', []) if Path(p).name == comparison.get('tile')}
    if (not comparison.get('captured') or comparison['captured'] == primary['captured']
            or not any(sha(p) == comparison.get('sha256') for p in matches)):
        raise ValueError(f'{subject}: the independent comparison photo changed')

def reviewed_green_arc(review, extracted, cfg, raster_sha):
    """Replace one observed arc between two precise old vertices. Every other rounded edge stays in place."""
    check_reviewed_boundary_sources(review, extracted, cfg, raster_sha, 'reviewed green arc')
    rings = tt.clean_rings(extracted)
    arc = review.get('points', [])
    if (len(rings) != 1 or len(arc) < 3 or not review.get('id') or not review.get('reviewer') or not review.get('reason')
            or not math.isfinite(review.get('uncertaintyMetres', 0)) or review.get('uncertaintyMetres', 0) <= 0
            or not all(len(p) == 2 and all(math.isfinite(v) for v in p) for p in arc)):
        raise ValueError('reviewed green arc needs dated observations, a reviewer and finite points')
    old = rings[0][:-1]
    if arc[0] == arc[-1] or arc[0] not in old or arc[-1] not in old:
        raise ValueError('reviewed green arc does not meet both original vertices')
    start = old.index(arc[0])
    rotated = old[start:] + old[:start]
    restored = Polygon(arc + rotated[rotated.index(arc[-1]) + 1:])
    # Equal endpoints forbid an artificial connector. The photographed window bounds the replacement,
    # including a mistakenly reversed pair of joins, using the existing partial-observation seam check.
    window = Polygon(review['window'])
    prior = Polygon(old)
    if (not restored.is_valid or restored.is_empty or not prior.covers(restored) or not restored.contains(prior.representative_point())
            or not window.is_valid or not window.covers(LineString(arc))
            or not window.covers(prior.symmetric_difference(restored))):
        raise ValueError('reviewed green arc moved outside its photographed window or broke the green')
    splice_reviewed_outline(prior, restored, window, review['uncertaintyMetres'])
    return restored


def reviewed_sand_ring(review, extracted, cfg, raster_sha):
    """Keep the original candidate identity while tracing a sand face that the material threshold misses."""
    check_reviewed_boundary_sources(review, extracted, cfg, raster_sha, 'reviewed sand boundary')
    ring = Polygon(review['ring'])
    if (not ring.is_valid or ring.is_empty or not ring.contains(extracted.representative_point())
            or not isinstance(review.get('reason'), str) or not review['reason'].strip()):
        raise ValueError('reviewed sand boundary needs a valid ring around the identified face and its reason')
    return ring


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--config', type=Path, required=True)
    ap.add_argument('--cache', type=Path, help='directory for the classifier raster (gitignored)')
    args = ap.parse_args()
    cfg = tt.load_json(args.config)
    imagery = tt.Imagery(cfg['imagery']['rasters'])
    osm = osm_index(cfg['osm'])
    box = cfg['box']
    t = cfg['terrain']
    h = np.fromfile(t['path'], np.float32).reshape(t['side'], t['side'])
    if sha(t['path']) != t['sha256']:
        raise SystemExit('terrain checksum differs from the configuration')
    platforms = tt.tee_platforms(h, t['firstEasting'], t['firstNorthing'], box)
    train = [g for tags, g in osm.values() if tags.get('golf') == 'hole']
    raster_sha = {Path(p).name: sha(p) for p in cfg['imagery']['rasters']}
    # The slow, decision-free steps are cached on exactly what they read.
    keyed = [classifier_cache_identity(), raster_sha, sha(cfg['osm']), box, sha(Path(__file__).parent / 'turf_tracing.py')]
    if not train:
        # Then the classifier reads the decisions' lines, so they belong in its cache key. They are taken to 10 m: the
        # training reads 55-60 m round each line, and a tee moved a few metres (or a reason reworded) must not
        # retrain the model.
        train = [LineString([(round(x, -1), round(y, -1)) for x, y in line.coords]) for line in decision_lines(cfg['courses'], osm)]
        keyed.append([[list(p) for p in line.coords] for line in train])
        print(f'no OSM hole ways: the turf model trains on {len(train)} decision lines')
    measured_sand = cfg.get('sand', {})
    if measured_sand:
        keyed.append(measured_sand)
    key = hashlib.sha256(json.dumps(keyed).encode()).hexdigest()[:16]
    cached = args.cache / f'trace-{key}.npz' if args.cache else None
    if cached and cached.exists():
        z = np.load(cached, allow_pickle=False)
        prob, acc = z['prob'], z['acc'].tolist()
        tr = tt.from_origin(box[0], box[3], TURF_RES, TURF_RES)
        sand = [dict(kind=k, polygon=shape(g)) for k, g in json.loads(str(z['sand']))]
    else:
        prob, tr, acc = train_turf(imagery, box, osm, train, TURF_RES)
        sand = [dict(kind=k, polygon=p) for k in ('bunker', 'waste_sand') for p in tt.extract_sand(imagery, box, k, measured_sand.get(k))]
        if cached:
            args.cache.mkdir(parents=True, exist_ok=True)
            np.savez_compressed(cached, prob=prob.astype(np.float16), acc=np.array(acc),
                                sand=np.array(json.dumps([[s['kind'], mapping(s['polygon'])] for s in sand])))
    prob = np.asarray(prob, np.float16).astype(np.float32)
    print(f'platforms {len(platforms)}, classifier accuracy G/F/R {np.round(acc, 3)}')
    print('sand candidates', len(sand))
    sd = tt.load_json(cfg['sandDecisions'])
    kept = []
    for rule in sd['keep']:
        hits = [s for s in sand if s["kind"] == rule["kind"] and s["polygon"].centroid.distance(Point(rule["at"])) < (1.5 if rule["kind"] == "bunker" else 25)]
        if len(hits) != 1:
            near = min((s for s in sand if s['kind'] == rule['kind']), key=lambda s: s['polygon'].centroid.distance(Point(rule['at'])))
            c = near['polygon'].centroid
            raise SystemExit(f"sand decision {rule['at']} ({rule['kind']}) matches {len(hits)} candidates; nearest is at ({c.x:.1f}, {c.y:.1f}), {near['polygon'].area:.0f} m2")
        hit = hits[0]
        if rule['kind'] == 'waste_sand':
            # Bedrock beside a waste area frays its edge into slivers a metre wide: those are rock, not sand.
            q = tt.largest(hit['polygon'].buffer(-0.9).buffer(1.8).buffer(-0.9))
            q = Polygon(q.exterior, [r for r in q.interiors if Polygon(r).area > 8])
            hit = {**hit, 'polygon': tt.largest(q.simplify(0.15))}
        if 'reviewedBoundary' in rule:
            boundary = rule['reviewedBoundary']
            hit = {**hit, 'polygon': reviewed_sand_ring(boundary, hits[0]['polygon'], cfg, raster_sha),
                   'reviewedBoundary': {k: boundary[k] for k in ('seedSha256', 'primary', 'comparison')}}
        elif rule.get('trimMetres'):
            # A bare patch on a bunker's lip reads as sand and hangs on its ring as a knob: an opening of this radius takes
            # off what is narrower than twice it (a decision of the ground's, with its reason, per bunker).
            hit = {**hit, 'polygon': tt.largest(hit['polygon'].buffer(-rule['trimMetres']).buffer(rule['trimMetres'])) or hit['polygon']}
        kept.append({**hit, **{k: rule.get(k) for k in ('hole', 'course', 'role', 'material')}})
    for rule in sd.get('add', []):
        start = Polygon(rule['ring'])
        poly, st = tt.refine_ring(imagery, start, rule.get('reach', 1.5), ds=0.4, inside_m=0.5, gap_m=0.7, outside_m=2.5, smooth_m=0.4)
        kept.append(dict(kind=rule['kind'], polygon=poly if poly is not None and st['dPrime'] > 1 else start,
                         **{k: rule.get(k) for k in ('hole', 'course', 'role', 'material')}))
    water = unary_union([shape(f['geometry']) for f in tt.load_json(cfg['water'])['features']])
    ctx = dict(config=cfg, rasterSha=raster_sha, imagery=imagery, osm=osm, prob=prob, tr=tr, platforms=platforms, sand=sand, sandKept=kept, water=water,
               imageId=cfg['imagery']['sourceId'], bunkerAvoid=unary_union([k['polygon'].buffer(0.8) for k in kept] + [water.buffer(0.5)]),
               fairwayExclude=[Polygon(r) for r in cfg.get('fairwayExclude', [])])
    courses = cfg['courses']
    for c in courses:
        c['out'] = trace_course(c, ctx)
    # Fairways from another flight, when the ground says so: on a dry summer photo mown turf can read as rough (Tjusta's
    # 2025 photo), while in April it is green against straw. The turf model is trained again on that photo, the same
    # way and on the same lines; greens, tees and sand stay the tracing photo's.
    #
    # `flights` reads several photo years, each with its own model, and keeps what they agree on (`flights_agree`;
    # the last one listed also draws the edges). `training: "decision-lines"` teaches each model from the holes' own
    # lines (`line_labels`) where OSM's fairways are too few or too old to: Tjusta's six, of 2012, taught it that
    # every other hole's fairway was rough. `fit: "settled"` fits each such model to convergence, which the fixed
    # steps do not reach on fairway against rough.
    fw = cfg.get('fairways')
    if fw:
        flights = fw.get('flights') or [fw['imagery']]
        fsource = '+'.join(f['sourceId'] for f in flights)
        fshas = [{Path(p).name: sha(p) for p in f['rasters']} for f in flights]
        frules = {k: fw[k] for k in ('training', 'skipHoles', 'ndviAbove', 'fit') if k in fw}
        fsplit = {k: fw[k] for k in ('semiRough', 'edge', 'mowerRadiusMetres') if k in fw}
        fimages = [tt.Imagery(f['rasters']) for f in flights]
        fimagery = fimages[-1]
        labels = None
        if fw.get('training') == 'decision-lines':
            # The lines are taken to 2 m, and the cache is keyed on exactly those: the teaching strip is 14 m wide, so
            # the 10 m the main model's key is content with would move it half off a narrow fairway (it cost a
            # sixth of the line ground at Tjusta).
            holes = [(n, par, LineString([(round(x / 2) * 2, round(y / 2) * 2) for x, y in line.coords])) for n, par, line in decision_holes(cfg['courses'], osm)]
            labels = line_labels(holes, fw.get('skipHoles', []))
            frules['lines'] = labelled_line_inputs(holes)
        fkey = hashlib.sha256(json.dumps([key, fshas[0] if len(flights) == 1 and not frules else [fshas, frules]]).encode()).hexdigest()[:16]
        fcached = args.cache / f'fairways-{fkey}.npz' if args.cache else None
        if fcached and fcached.exists():
            z = np.load(fcached, allow_pickle=False)
            fprob, facc = z['prob'], z['acc'].tolist()
        else:
            each = [train_turf(image, box, osm, train, TURF_RES, labels=labels, ndvi_above=fw.get('ndviAbove', 0.12),
                               settled=fw.get('fit') == 'settled') for image in fimages]
            fprob = each[0][0] if len(each) == 1 else flights_agree([p for p, _, _ in each])
            facc = each[0][2] if len(each) == 1 else [a for _, _, a in each]
            if fcached:
                np.savez_compressed(fcached, prob=fprob.astype(np.float16), acc=np.array(facc))
        print(f"fairways from {fsource}, classifier accuracy G/F/R {np.round(facc, 3).tolist()}")
        fctx = {**ctx, 'prob': np.asarray(fprob, np.float16).astype(np.float32), 'imageId': fsource}
    else:
        fimagery, fctx = imagery, ctx
    made = []
    for c, hn, p in assign_fairways(courses, fctx, reach=(fw or {}).get('holeReachMetres')):
        poly, st = tt.refine_ring(fimagery, p, 2.0, ds=0.9, avoid=ctx['bunkerAvoid'], smooth_m=1.2, stiffness=1.2, passes=1)
        if poly is None or st['dPrime'] < 0.8 or not 0.8 < poly.area / p.area < 1.25:
            poly, st = p, {**(st or {}), 'kept': 'classified'}
        made.append((c, hn, poly, st))
    # `semiRough` splits each hole's mown ground into its fairway and the semi-rough round it, on every flight the
    # fairways are read from (`split_fairways`); `mowerRadiusMetres` then smooths each outline as a mower turns
    # (`tt.mower_smooth`), and keeps it clear of the sand the blur may round it into.
    # `edge` then snaps each outline to its edge on the flight where it is clearest (`snap_fairways`).
    semi = (fw or {}).get('semiRough')
    if semi is not None and semi is not False:
        made = split_fairways(made, fimages, ctx, courses, semi if isinstance(semi, dict) else None)
    edge = (fw or {}).get('edge')
    if edge:
        made = snap_fairways(made, fimages, [f['sourceId'] for f in flights], edge, ctx)
    mower = (fw or {}).get('mowerRadiusMetres')
    edge_context = osm_index(cfg['fairwayEdgeContext']) if cfg.get('fairwayEdgeContext') else {}
    protected = unary_union([ctx['bunkerAvoid'], *ctx['fairwayExclude'],
        *[g for course in courses for g in course['out']['greenExclusions'].values()],
        *[p['poly'] for course in courses for pads in course['out']['pads'].values() for p in pads],
        *[geom.buffer(1) if geom.geom_type.endswith('LineString') else geom for tags, geom in edge_context.values()
          if tags.get('highway') or tags.get('waterway') in ('ditch', 'drain') or tags.get('golf') == 'driving_range']])
    piece_counts = {}
    retired = {}
    footprints = {}
    seen = {c['slug']: {} for c in courses}
    for c in courses:
        if c.get('fairwayIdentities'):
            survey = tt.load_json(c['fairwayIdentities'])
            rows = {r['id']: (r['hole'], Polygon(r['footprint']), r['seedSha256']) for r in survey['pieces']}
            if (survey['slug'] != c['slug'] or len(rows) != len(survey['pieces'])
                    or not all(p.is_valid and p.area > 0 for _, p, _ in rows.values())):
                raise ValueError(f"{c['slug']}: invalid fairway footprint inventory")
            footprints[c['slug']] = rows
    for c, hn, poly, st in made:
        if mower:
            poly = tt.largest(tt.mower_smooth(poly, mower).difference(ctx['bunkerAvoid'])) or poly
            st = {**st, 'mowerRadius': mower}
        if poly is None or poly.area < 150:
            continue
        identity = (c['slug'], hn)
        k = piece_counts[identity] = piece_counts.get(identity, 0) + 1
        fid = f"{c['prefix']}-fairway-{hn:02d}-{k}"
        poly = Polygon(poly.exterior)
        if c['slug'] in footprints:
            fid = match_fairway_footprint(poly, hn, footprints[c['slug']], seen[c['slug']])
        if c.get('fitFairwayEdges', True):
            # Start at the final, centimetre-rounded polygon. All checks see the same geometry the compiler reads.
            poly = shape(tt.feature(fid, 'fairway', poly)['geometry'])
            retirement = c['out']['dec'].get('retiredFairways', {}).get(fid)
            if retirement:
                if (retirement.get('seedSha256') != seed_hash(poly) or not retirement.get('reason')
                        or not retirement.get('reviewer') or not retirement.get('sources')):
                    raise ValueError(f'{fid}: the fairway retirement lacks evidence or its seed changed')
                retired.setdefault(c['slug'], []).append({'featureId': fid, **retirement})
                c['out']['report'].append(dict(hole=hn, kind='fairway', id=fid, retired=retirement))
                continue
            decision = c['out']['dec'].get('reviewedFairwayEdges', {})
            reviewed = decision.get(fid, [])
            perimeter = c['out']['dec'].get('reviewedFairwayOutlines', {}).get(fid)
            terminal = c['out']['dec'].get('reviewedFairwayTerminals', {}).get(fid)
            observations = [*reviewed, *(d for d in (perimeter, terminal) if d)]
            validate_decisions(observations, poly, cfg['imagery']['sourceId'], cfg['imagery']['captured'], raster_sha)
            seed_digest = seed_hash(poly)
            if perimeter:
                if reviewed:
                    raise ValueError(f'{fid}: the reviewed perimeter conflicts with separate reviewed arcs')
                comparisons = [*cfg.get('reviewComparisons', {}).values(), *cfg.get('fairways', {}).get('flights', [])]
                validate_perimeter_comparison(perimeter.get('crosscheck', {}), comparisons, cfg['imagery']['captured'], sha)
                poly, fit = fit_reviewed_outline(poly, perimeter, imagery, protected)
            else:
                poly, fit = fit_edge(poly, imagery, protected, reviewed)
            if terminal:
                comparisons = [*cfg.get('reviewComparisons', {}).values(), *cfg.get('fairways', {}).get('flights', [])]
                validate_perimeter_comparison(terminal.get('crosscheck', {}), comparisons, cfg['imagery']['captured'], sha)
                poly = cut_reviewed_terminal(poly, terminal, imagery)
                fit = {**fit, 'reviewedTerminal': {k: terminal[k] for k in ('sourceId', 'captured', 'tile', 'sha256', 'crosscheck', 'playingSide', 'excludedSide')}}
            st = {**st, 'continuousEdge': {**fit, 'seedSha256': seed_digest, 'flight': cfg['imagery']['sourceId']}}
        c['out']['features'].append(tt.feature(fid, 'fairway', poly, hole=hn,
                                               sourceId=fctx['imageId'], start='classified-mown-ground', edge=st))
        c['out']['report'].append(dict(hole=hn, kind='fairway', area=round(poly.area), **st))
    for k, s in enumerate(kept, 1):
        c = next((c for c in courses if c['slug'] == s.get('course')), None)
        if c is None:
            continue
        kind = s['kind']
        i = 1 + sum(1 for f in c['out']['features'] if f['properties']['kind'] == kind and f['properties']['hole'] == s['hole'])
        tag = f"{s['hole']:02d}" if s['hole'] is not None else 'p'
        source = {'start': 'reviewed-sand-ring', 'reviewedBoundary': s['reviewedBoundary']} if 'reviewedBoundary' in s else {'start': 'extracted-sand'}
        c['out']['features'].append(tt.feature(f"{c['prefix']}-{kind.replace('_', '-')}-{tag}-{i}", kind, s['polygon'], hole=s['hole'],
                                               sourceId=ctx['imageId'], **source, material=s.get('material')))
    provenance = dict(imagery=cfg['imagery']['sourceId'], imagerySha256=raster_sha,
                      terrainSha256=t['sha256'], osmSha256=sha(cfg['osm']), tool='packages/course-geo/mapping/trace-course-surfaces.py')
    if fw:
        provenance['fairwayImagery'] = fsource
        provenance['fairwayImagerySha256'] = {name: value for one in fshas for name, value in one.items()}
        if frules:
            provenance['fairwayTraining'] = {k: v for k, v in frules.items() if k != 'lines'}
        if fsplit:
            provenance['fairwayShape'] = fsplit
    for c in courses:
        out, where = c.pop('out'), Path(c['outDir'])
        course_provenance = dict(provenance)
        retirements = retired.get(c['slug'], [])
        if c['slug'] in footprints:
            course_provenance['fairwayIdentitiesSha256'] = sha(c['fairwayIdentities'])
            # A better classifier can stop proposing a previously reviewed false fairway.
            # Preserve the reason for its disappearance and keep its ID reserved.
            for fid in sorted(footprints[c['slug']].keys() - seen[c['slug']].keys()):
                record = out['dec'].get('retiredFairways', {}).get(fid, {})
                if (record.get('seedSha256') != footprints[c['slug']][fid][2] or not record.get('reason')
                        or not record.get('reviewer') or not record.get('sources')):
                    raise ValueError(f'{fid}: the historical fairway disappeared without a matching source decision')
                previous = footprints[c['slug']][fid][1]
                absorbed = [key for key, polygon in seen[c['slug']].items()
                            if polygon.intersection(previous).area > .5 * previous.area]
                if any(key not in out['dec'].get('retiredFairways', {}) and key != record.get('mergedInto') for key in absorbed):
                    raise ValueError(f'{fid}: the retired footprint was absorbed by an unreviewed playing fairway {absorbed}')
                retirements.append({'featureId': fid, **record, 'noSeparateComponent': True, 'absorbedBy': absorbed})
        if {item['featureId'] for item in retirements} != set(out['dec'].get('retiredFairways', {})):
            raise ValueError(f"{c['slug']}: a reviewed fairway retirement did not match a seed")
        if retirements:
            course_provenance['retiredFairways'] = retirements
        tt.write_json(where / 'routes.geojson', tt.collection(out['routes'], status='traced-awaiting-review', provenance=course_provenance))
        feats = sorted(out['features'], key=lambda f: (f['properties']['hole'] if f['properties']['hole'] is not None else 99, f['properties']['kind'], f['id']))
        tt.write_json(where / 'playing-surfaces.geojson', tt.collection(feats, status='traced-awaiting-review', provenance=course_provenance))
        tt.write_json(where / 'trace-report.json', dict(schemaVersion=1, slug=c['slug'], classifierAccuracy=dict(zip(('green', 'fairway', 'otherGrass'), [round(a, 4) for a in acc])),
                                                       provenance=course_provenance, rows=out['report']))
        reviewed_ids = {fid for group in ('reviewedFairwayEdges', 'reviewedFairwayOutlines', 'reviewedFairwayTerminals')
                        for fid in out['dec'].get(group, {})}
        unmatched = reviewed_ids - {f['id'] for f in feats if f['properties']['kind'] == 'fairway'}
        if unmatched:
            raise ValueError(f'reviewed fairway decisions do not match trace feature IDs: {sorted(unmatched)}')
        counts = {}
        for f in feats:
            counts[f['properties']['kind']] = counts.get(f['properties']['kind'], 0) + 1
        print(c['slug'], counts)
    # Write every layout before the diagnostic exit, including those sharing a classifier with a failing layout.
    status = 0
    for c in courses:
        evidence = Path(c.get('fairwayEdgeEvidence') or Path(c['outDir']) / 'fairway-edges.json')
        if c.get('fairwayEdgeEvidence') or evidence.is_file():
            checked = subprocess.run(['node', str(Path(__file__).with_name('fairway-edge.mjs')), '--check',
                                      '--surfaces', str(Path(c['outDir']) / 'playing-surfaces.geojson'),
                                      '--evidence', str(evidence)])
            status = max(status, checked.returncode)
    if status:
        raise SystemExit(status)


if __name__ == '__main__':
    main()
