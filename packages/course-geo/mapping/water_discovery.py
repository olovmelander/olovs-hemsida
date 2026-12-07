"""Find persistent, compact water signatures beyond the shore trace's seed windows."""
import argparse
import importlib.util
import json
import math
from pathlib import Path
from types import SimpleNamespace

import numpy as np
from scipy import ndimage as nd
from rasterio.features import rasterize
from rasterio.transform import from_origin
from shapely.geometry import LineString, Point, Polygon, mapping
from shapely.ops import unary_union


RULES = dict(corridorMetres=80, metresPerPixel=1, probability=.8, shareOfObservedYears=2/3,
             minimumAreaM2=28, minimumInteriorRadiusM=2, shoreAllowanceM=5, roofOverlap=.9)


def persistent_water(chances, observed):
    """The newest calibrated flight and two-thirds of available calibrated years must agree."""
    count = observed.sum(axis=0)
    sure = (chances >= RULES['probability']) & observed
    needed = np.maximum(2, np.ceil(RULES['shareOfObservedYears'] * count))
    coverage = (count >= 2) & observed[-1]
    return coverage & sure[-1] & (sure.sum(axis=0) >= needed), coverage


def components(wet, roof, origin, routes):
    labels, _ = nd.label(nd.binary_closing(wet, iterations=1), structure=np.ones((3, 3), dtype=bool))
    sizes = np.bincount(labels.ravel())
    found = []
    for label, region in enumerate(nd.find_objects(labels), 1):
        if sizes[label] < RULES['minimumAreaM2']:
            continue
        member = labels[region] == label
        radius = nd.distance_transform_edt(np.pad(member, 1))[1:-1, 1:-1]
        row, col = np.unravel_index(radius.argmax(), radius.shape)
        if radius[row, col] < RULES['minimumInteriorRadiusM']:
            continue
        e = origin[0] + region[1].start + col + .5
        n = origin[1] - region[0].start - row - .5
        point = Point(e, n)
        distance, route = min((line.distance(point), route) for route, line in routes)
        roof_share = float(roof[region][member].mean())
        rr, cc = np.nonzero(member)
        samples = np.linspace(0, len(rr)-1, min(64, len(rr)), dtype=int)
        sample_en = [[origin[0]+region[1].start+int(cc[j])+.5, origin[1]-region[0].start-int(rr[j])-.5] for j in samples]
        found.append(dict(easting=e, northing=n, route=route, distanceToPlayM=round(distance, 1), heightSampleEN=sample_en,
                          areaM2=int(sizes[label]), interiorDiameterM=round(2 * radius[row, col], 1),
                          roofFraction=round(roof_share, 3),
                          status='mapped-roof' if roof_share >= RULES['roofOverlap'] else 'needs-source-review'))
    return sorted(found, key=lambda x: (x['easting'], x['northing']))


def polygon(part):
    return Polygon(part['ring'], part.get('islands') or []).buffer(0)


def survey(data, photos, models, read_year, features, predict):
    routes = [(r['id'], LineString(r['line'])) for r in data['routes'] if len(r['line']) >= 2]
    years = sorted(int(y) for y in models)
    result = dict(schemaVersion=1, inputsSha256=data['inputsSha256'], rules=RULES,
                  years=years, corridorM2=0, measuredM2=0, components=[])
    if not routes or len(years) < 2:
        return result
    near = unary_union([line.buffer(RULES['corridorMetres']) for _, line in routes])
    west, south, east, north = near.bounds
    west, north = math.floor(west), math.ceil(north)
    width, height = math.ceil(east) - west, north - math.floor(south)
    transform = from_origin(west, north, 1, 1)

    def mask(shapes):
        features = [(mapping(g), 1) for g in shapes if g is not None and not g.is_empty]
        if not features:
            return np.zeros((height, width), dtype=bool)
        return rasterize(features, out_shape=(height, width), transform=transform, dtype='uint8').astype(bool)

    area = mask([near])
    known = mask([polygon(p).buffer(RULES['shoreAllowanceM']) for p in data['ponds']])
    channels = mask([LineString(s['line']).buffer(s['half'] + 2) for s in data['streams'] if len(s['line']) >= 2])
    roofs = mask([polygon(p).buffer(.8) for p in data['roofs']])
    wet = np.zeros_like(area)
    result['corridorM2'] = int(area.sum())
    parameters = {int(y): {k: np.asarray(v) for k, v in model.items()} for y, model in models.items()}
    for top in range(0, height, 192):
        end = min(top + 192, height)
        inside = area[top:end]
        if not inside.any():
            continue
        # One-pixel halo preserves the calibrated 3x3 infrared texture across strip and column boundaries.
        y0, y1 = max(0, top - 1), min(height, end + 1)
        win = SimpleNamespace(e0=west, n1=north-y0, res=1, cols=width, rows=y1-y0)
        observed = np.zeros((len(years), end-top, width), dtype=bool)
        chances = np.zeros(observed.shape, dtype=np.float32)
        row = slice(top-y0, end-y0)
        for i, year in enumerate(years):
            bands, valid = read_year([p for p in photos if p['year'] == year], win)
            observed[i] = valid[row]
            for left in range(0, width, 256):
                right = min(width, left+256)
                if not inside[:, left:right].any():
                    continue
                x0, x1 = max(0, left-1), min(width, right+1)
                probability = predict(parameters[year], features(bands[:, :, x0:x1]))
                chances[i, :, left:right] = probability[row, left-x0:right-x0]
        strong, measured = persistent_water(chances, observed)
        wet[top:end] = inside & strong & ~known[top:end] & ~channels[top:end]
        result['measuredM2'] += int((inside & measured).sum())
    result['components'] = components(wet, roofs, (west, north), routes)
    for item in result['components']:
        e, n = item['easting'], item['northing']
        probe = SimpleNamespace(e0=e-2.5, n1=n+2.5, res=1, cols=5, rows=5)
        item['flights'] = []
        for year in years:
            local = [p for p in photos if p['year'] == year and p['bounds'][0] <= e < p['bounds'][2]
                     and p['bounds'][1] <= n < p['bounds'][3]]
            bands, have = read_year(local, probe)
            probability = predict(parameters[year], features(bands))
            item['flights'].append(dict(year=year, sourceIds=[p['id'] for p in local],
                                        centreProbability=round(float(probability[2, 2]), 3) if have[2, 2] else None))
    return result


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--job', type=Path, required=True)
    parser.add_argument('--discover', type=Path, required=True)
    args = parser.parse_args()
    # Reuse the shore tracer's exact mosaic, feature transformation and fitted model evaluator.
    module = importlib.util.spec_from_file_location('trace_water', Path(__file__).with_name('trace-water.py'))
    trace = importlib.util.module_from_spec(module)
    module.loader.exec_module(trace)
    job = trace.load(args.job)
    inputs = trace.load(args.discover)
    fitted = trace.load(args.discover.parent / 'result.json')
    report = survey(inputs, job['photos'], fitted['models'], trace.read_year, trace.features, trace.predict)
    (args.discover.parent / 'near-play-water.json').write_bytes((json.dumps(report, indent=1) + '\n').encode())
