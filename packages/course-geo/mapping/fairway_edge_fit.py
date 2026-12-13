"""Fit a continuous mowing boundary to RGBI transects through a finished fairway ring (EPSG:3006)."""
import hashlib
import json

import numpy as np
from scipy import ndimage as nd
from shapely.geometry import LineString, Point, Polygon, box
from shapely.geometry.polygon import orient
from shapely.ops import linemerge, split, unary_union

import turf_tracing as tt


FIT_PIXEL_METRES = 0.32


def _continuous_path(cost, offsets, spacing):
    # Two passes allow the closed contour to settle before the retained circuit.
    count, width = cost.shape
    transition = 1.2 * ((offsets[:, None] - offsets[None, :]) / spacing) ** 2
    previous = np.empty((2 * count, width), dtype=np.uint16)
    accumulated = cost[0]
    for station in range(1, 2 * count):
        alternatives = accumulated[:, None] + transition
        parents = alternatives.argmin(axis=0)
        previous[station] = parents
        accumulated = alternatives[parents, np.arange(width)] + cost[station % count]
    path = np.empty(2 * count, dtype=int)
    path[-1] = accumulated.argmin()
    for station in range(2 * count - 1, 0, -1):
        path[station - 1] = previous[station, path[station]]
    midpoint = count // 2
    return np.r_[path[count:count + midpoint], path[midpoint:count]]


def _gradient(image, polygon, guide, normals, spacing):
    resolution = FIT_PIXEL_METRES
    raw, transform, have = image.read(*polygon.buffer(27).bounds, resolution)
    def blur(values, metres):
        return nd.gaussian_filter(values, metres / resolution)
    intensity = raw[:3].astype('f').mean(axis=0)
    texture = np.sqrt(np.maximum(blur((intensity - blur(intensity, 0.8)) ** 2, 0.8), 0))
    channels = [*raw.astype('f'), texture]
    offsets = np.arange(-25, 25.25, 0.25)
    points = guide[:, None, :] + offsets[None, :, None] * normals[:, None, :]
    pixels = [(points[:, :, 1] - transform.f) / transform.e - 0.5,
              (points[:, :, 0] - transform.c) / transform.a - 0.5]
    available = nd.map_coordinates(have.astype(np.uint8), pixels, order=0, mode='constant').all(axis=1)
    profiles = np.array([nd.map_coordinates(blur(channel, 0.32), pixels, order=1, mode='nearest') for channel in channels])
    profiles = nd.gaussian_filter1d(profiles, 1 / spacing, axis=1, mode='wrap')
    change = profiles[:, :, 8:] - profiles[:, :, :-8]  # 1 metre either side
    spectral = np.sqrt(np.sum((change[:4] / 8) ** 2, axis=0))
    response = np.clip(spectral, 0, 9) + 0.65 * np.clip(change[4] / 1.25, -4, 4)
    response = response[:, 8:-8]
    strength = response / np.maximum(np.median(response, axis=1, keepdims=True), 0.65)
    return offsets[12:-12], strength, available


def seed_hash(poly):
    coords = json.dumps(tt.clean_rings(poly), separators=(',', ':')).encode('ascii')
    return hashlib.sha256(coords).hexdigest()


def match_fairway_footprint(poly, hole, footprints, seen):
    """Keep the identity of a mowing patch when a different component disappears or changes order."""
    matches = []
    for fid, (previous_hole, outline, _) in footprints.items():
        if previous_hole == hole and outline.intersects(poly):
            common = outline.intersection(poly).area
            if common > .5 * (poly.area + outline.area - common):
                matches.append(fid)
    if len(matches) != 1 or matches[0] in seen:
        raise ValueError(f'hole {hole} at {poly.centroid.wkt}: new, split or ambiguous fairway; review its footprint identity')
    seen[matches[0]] = poly
    return matches[0]


def splice_reviewed_outline(prior, observed, extent, uncertainty):
    """Require the two fitted boundaries to meet within one fit pixel at a partial observation."""
    if prior.equals_exact(observed, 0):
        return prior
    joined = prior.difference(extent).union(observed.intersection(extent))
    at_limit = joined.boundary.intersection(extent.boundary)
    artificial = at_limit.difference(prior.boundary.union(observed.boundary))
    parts = [g for g in getattr(artificial, 'geoms', [artificial]) if g.geom_type == 'LineString' and g.length > 0]
    if parts:
        connected = linemerge(parts)
        longest = max(getattr(connected, 'geoms', [connected]), key=lambda g: g.length)
        if longest.length > min(uncertainty, FIT_PIXEL_METRES):
            where = longest.interpolate(.5, normalized=True)
            raise ValueError(f'rectangular fairway splice adds an unsupported {longest.length:.2f} m connector '
                             f'near ({where.x:.2f}, {where.y:.2f}); move the join into the photographed '
                             f'overlap (fit pixel {FIT_PIXEL_METRES:g} m, photographic uncertainty {uncertainty:g} m)')
    return joined


def fit_reviewed_outline(seed, decision, image, protected=None):
    """Reacquire a misclassified component from a dated whole-perimeter observation."""
    points = np.asarray(decision.get('points', []), dtype=float)
    if (points.ndim != 2 or points.shape[1] != 2 or len(points) < 4 or not np.isfinite(points).all()
            or not decision.get('reviewer') or not decision.get('reason') or not decision.get('crosscheck')):
        raise ValueError('incomplete reviewed fairway perimeter')
    perimeter = Polygon(points)
    if not perimeter.is_valid or perimeter.area <= 0 or perimeter.intersection(seed).area < min(seed.area, perimeter.area) / 2:
        raise ValueError('reviewed perimeter does not identify the same fairway')
    uncertainty = decision['boundaryInterpretationUncertaintyMetres']
    if not np.isfinite(uncertainty) or uncertainty <= 0:
        raise ValueError('reviewed perimeter needs a positive photographic uncertainty')
    # The source record can move a terminal well beyond the local reach of the old class mask.
    # Search only around the newly observed line, at the uncertainty recorded for that observation.
    _, _, have = image.read(*perimeter.buffer(uncertainty + 5).bounds, .5)
    if not have.all():
        raise ValueError('incomplete photo coverage around the reviewed perimeter')
    reach = decision.get('maxPhotoAdjustmentMetres', uncertainty)
    if not isinstance(reach, (float, int)) or not np.isfinite(reach) or not 0 < reach <= uncertainty:
        raise ValueError('photo adjustment must be positive and within the recorded interpretation uncertainty')
    # A second search from the already displaced ring can leave its original observation window.
    passes = 1 if 'maxPhotoAdjustmentMetres' in decision else 2
    found, stats = tt.refine_ring(image, perimeter, reach, ds=.75, res=FIT_PIXEL_METRES, inside_m=1,
                                  gap_m=1, outside_m=3, smooth_m=1, stiffness=1.2, passes=passes)
    separation = stats.get('dPrime', 0)
    if found is None or not np.isfinite(separation) or separation < .8:
        raise ValueError('reviewed perimeter has insufficient photographic separation')
    if 'applyWithinBounds' in decision:
        bounds = decision['applyWithinBounds']
        windows = [bounds] if isinstance(bounds, list) and bounds and isinstance(bounds[0], (float, int)) else bounds
        if not isinstance(windows, list) or not windows or any(not isinstance(w, list) or len(w) != 4
                or not all(isinstance(v, (int, float)) and np.isfinite(v) for v in w)
                or w[0] >= w[2] or w[1] >= w[3] for w in windows):
            raise ValueError('invalid geographic extent for the reviewed fairway section')
        areas = [box(*w) for w in windows]
        prior, _ = fit_edge(seed, image, protected)
        if any(not prior.intersects(area) or not found.intersects(area) for area in areas):
            raise ValueError('reviewed fairway section misses the observed feature')
        extent = unary_union(areas)
        found = splice_reviewed_outline(prior, found, extent, uncertainty)
    if protected is not None:
        found = found.difference(protected.difference(seed))
    if found.geom_type != 'Polygon' or not found.is_valid or found.interiors:
        raise ValueError('reviewed perimeter crosses protected surfaces or changes topology')
    rounded = Polygon(tt.clean_rings(found)[0])
    if not rounded.is_valid:
        raise ValueError('reviewed perimeter intersects itself at published precision')
    return rounded, {'reviewedPerimeter': True, 'photoFit': stats, 'boundaryInterpretationUncertaintyMetres': uncertainty}


def validate_perimeter_comparison(check, flights, primary_date, digest):
    """Match the observed date and file against the ground's registered flights."""
    path = check.get('path')
    matching = any(check.get('captured') == f.get('captured') and path in f.get('rasters', [])
                   and (not f.get('sourceId') or f['sourceId'] == check.get('sourceId')) for f in flights)
    if (not matching or not path or not check.get('sourceId') or not check.get('captured')
            or check['captured'] == primary_date or not check.get('sha256') or digest(path) != check['sha256']):
        raise ValueError('the reviewed fairway boundary requires a dated, matching comparison flight')


def cut_reviewed_terminal(fairway, decision, image):
    """Keep the playing side of a photographed finish without refitting the other banks."""
    points = np.asarray(decision.get('points', []), dtype=float)
    controls = np.asarray([decision.get('playingSide'), decision.get('excludedSide')], dtype=float)
    if (points.ndim != 2 or points.shape[1] != 2 or len(points) < 3 or not np.isfinite(points).all()
            or controls.shape != (2, 2) or not np.isfinite(controls).all()
            or not decision.get('reviewer') or not decision.get('reason')):
        raise ValueError('incomplete reviewed fairway terminal or side landmarks')
    line = LineString(points)
    if not line.is_simple or line.length == 0:
        raise ValueError('invalid photographed fairway terminal')
    _, _, have = image.read(*line.buffer(decision['boundaryInterpretationUncertaintyMetres']).bounds, .5)
    if not have.all():
        raise ValueError('incomplete photo coverage around the reviewed terminal')
    parts = list(split(fairway, line).geoms)
    playing_side, excluded_side = map(Point, controls)
    kept = [p for p in parts if p.contains(playing_side)]
    removed = [p for p in parts if p.contains(excluded_side)]
    if len(parts) != 2 or len(kept) != 1 or len(removed) != 1 or kept[0].equals(removed[0]):
        raise ValueError('reviewed terminal must separate the two photographed side landmarks on this fairway')
    rounded = Polygon(tt.clean_rings(kept[0])[0])
    if not rounded.is_valid or rounded.is_empty or not rounded.contains(playing_side) or rounded.covers(excluded_side):
        raise ValueError('reviewed terminal fails at published precision')
    return rounded


def validate_decisions(arcs, poly, source_id, captured, raster_sha):
    for arc in arcs:
        if (arc.get('sourceId') != source_id or arc.get('captured') != captured
                or not raster_sha.get(arc.get('tile')) or raster_sha[arc['tile']] != arc.get('sha256')):
            raise ValueError('reviewed fairway arc has a missing or changed photo')
        if arc.get('seedSha256') != seed_hash(poly):
            raise ValueError('fairway seed changed since the reviewed source arc was authored')
        uncertainty = arc.get('boundaryInterpretationUncertaintyMetres')
        if not isinstance(uncertainty, (int, float)) or not np.isfinite(uncertainty) or uncertainty <= 0:
            raise ValueError('reviewed fairway arc needs a positive interpretation uncertainty in metres')


def _reviewed_guidance(arcs, points, normals, offsets):
    """Only allow independent survey decisions to select among locally evidenced photographic edges."""
    target = np.full(len(points), np.nan)
    for arc in arcs:
        if not (arc.get('reviewer') and arc.get('reason') and arc.get('sourceId') and arc.get('captured')
                and len(arc.get('points', [])) >= 3):
            raise ValueError('reviewed fairway arc requires reviewer, sourceId, captured, reason and three or more independently surveyed points')
        line = LineString(arc['points'])
        if line.is_empty or not np.isfinite(np.asarray(line.coords)).all() or not line.is_simple or line.length < 6:
            raise ValueError('reviewed fairway arc must be simple and at least 6 m long')
        hits = 0
        for index, (point, normal) in enumerate(zip(points, normals)):
            hit = line.intersection(LineString([point + offsets[0] * normal, point + offsets[-1] * normal]))
            if hit.geom_type != 'Point' or hit.is_empty:
                continue
            distance = np.dot(np.array(hit.coords[0]) - point, normal)
            if np.isfinite(target[index]) and abs(target[index] - distance) > 1:
                raise ValueError('reviewed fairway arcs conflict on the same station')
            target[index] = distance
            hits += 1
        if hits < 6:
            raise ValueError('reviewed fairway arc does not intersect enough transects on this feature')
    return target


def fit_edge(poly, image, protected=None, reviewed=()):
    """Return the checked polygon and evidence summary. Held-out controls are never an input."""
    xy, spacing = tt.resample_closed(orient(poly, 1).exterior.coords, 1)
    guide = tt.smooth_ring(xy, 7, spacing)
    tangent = np.roll(guide, -1, 0) - np.roll(guide, 1, 0)
    lengths = np.linalg.norm(tangent, axis=1)
    if np.any(lengths < 1e-6):
        return poly, {'kept': 'indeterminate normal'}
    tangent /= lengths[:, None]
    normals = np.column_stack((tangent[:, 1], -tangent[:, 0]))
    offsets, strength, available = _gradient(image, poly, guide, normals, spacing)
    seed = np.sum((xy - guide) * normals, axis=1)
    shift = offsets[None, :] - seed[:, None]
    local = np.max(np.where(np.abs(shift) <= 1.25, strength, 0), axis=1)
    indentation = np.maximum.reduce([
        np.sum(((np.roll(xy, radius, 0) + np.roll(xy, -radius, 0)) * 0.5 - xy) * normals, axis=1)
        for radius in (8, 12, 16, 24, 32)])
    weak_indent = ((indentation > 1.5) & (local < 3)).astype(float)
    eligible = nd.maximum_filter1d(weak_indent, 2 * int(12 / spacing) + 1, mode='wrap')
    confidence = nd.gaussian_filter1d(eligible, 2 / spacing, mode='wrap')
    cost = -np.clip(strength, 0, 8) + 0.035 * np.abs(shift)
    cost += 2.5 * (1 - confidence[:, None]) * np.maximum(np.abs(shift) - 0.5, 0)
    cost += 1.2 * np.maximum(-shift - 2, 0)
    cost += 1.5 * np.maximum(shift - nd.maximum_filter1d(indentation, 25, mode='wrap')[:, None] - 6, 0)
    targets = _reviewed_guidance(reviewed, guide, normals, offsets)
    guided = np.isfinite(targets)
    # A reviewed guide can select a branch. It cannot supply the actual edge or bypass the imagery check.
    cost[guided] = -np.clip(strength[guided], 0, 8) + 2.5 * np.abs(offsets[None, :] - targets[guided, None])
    path = _continuous_path(cost, offsets, spacing)
    displacement = offsets[path] - seed
    substantial = available & ((displacement > 1.3) | (guided & (np.abs(displacement) > 1.3)))
    mask = np.zeros(len(xy))
    breaks = np.flatnonzero(~substantial)
    accepted = 0
    if len(breaks):
        order = np.roll(np.arange(len(xy)), -breaks[0])
        for run in np.split(order, np.flatnonzero(np.diff(substantial[order])) + 1):
            if not substantial[run[0]] or len(run) * spacing <= 6:
                continue
            guided_run = np.count_nonzero(guided[run]) * spacing >= 6 and guided[run].mean() >= 0.75
            proposed = guide[run] + offsets[path[run], None] * normals[run]
            previous_length = np.linalg.norm(np.diff(xy[run], axis=0), axis=1).sum()
            new_length = np.linalg.norm(np.diff(proposed, axis=0), axis=1).sum()
            gradient_improves = np.median(strength[run, path[run]] - local[run]) > 0
            if (indentation[run].max() > 1.5 or guided_run) and new_length <= previous_length * 1.08 and gradient_improves:
                mask[run] = 1
                accepted += 1
    if not accepted:
        return poly, {'kept': 'no supported alternative', 'reviewedArcs': len(reviewed)}
    mask = nd.gaussian_filter1d(mask, 1 / spacing, mode='wrap')
    moved = xy + (mask * displacement)[:, None] * normals
    candidate = Polygon(tt.smooth_ring(moved, 1.3, spacing), [r.coords for r in poly.interiors])
    if not candidate.is_valid:
        # Reconstruct the sealed loop as in mower_smooth. Tight successive transects can cross
        # at a sharp bend. Never drop a new island or fill a hole to make a single fairway.
        candidate = candidate.buffer(0)
        if candidate.geom_type != 'Polygon' or candidate.is_empty or len(candidate.interiors) != len(poly.interiors):
            return poly, {'kept': 'proposed ring changes topology'}
    if protected is not None and candidate.intersects(protected):
        # Exclude only new incursions. A small adjacent bunker must not invalidate a distant measured correction.
        candidate = candidate.difference(protected.difference(poly))
        if (candidate.geom_type != 'Polygon' or not candidate.is_valid or len(candidate.interiors) != len(poly.interiors)):
            return poly, {'kept': 'proposed ring changes protected geometry'}
    # A sub-centimetre tongue beside a clipped hazard can cross its neighbour only after writing.
    rings = tt.clean_rings(candidate)
    rounded = Polygon(rings[0], rings[1:])
    if not rounded.is_valid:
        return poly, {'kept': 'photographic correction intersects itself at output precision'}
    return rounded, {'acceptedArcs': accepted, 'reviewedArcs': len(reviewed)}
