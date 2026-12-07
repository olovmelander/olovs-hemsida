"""Reproduce the bracketed RGBI observations without opening a trace or looking at a model line.

pixi run --manifest-path packages/course-geo/toolchain/pixi.toml -e mapping --frozen python \
  packages/course-geo/mapping/measure-fairway-edges.py --build tjustabuild
"""
import argparse
import hashlib
from pathlib import Path

import numpy as np
from scipy import ndimage as nd
from scipy.signal import correlate2d

from turf_tracing import Imagery, load_json


def cut_at(image, side, station):
    position = station['station']
    low, high = station['bracket']
    east_west = side in ('east', 'west')
    bounds = ((low - 2, position - 1.5, high + 2, position + 1.5) if east_west
              else (position - 1.5, low - 2, position + 1.5, high + 2))
    raw, _, have = image.read(*bounds, .25)
    if not have.all():
        raise ValueError(f'no complete four-band coverage at {position}')
    profile = np.median(raw, axis=1) if east_west else np.median(raw, axis=2)[:, ::-1]
    coordinates = low - 2 + (np.arange(profile.shape[1]) + .5) * .25
    def transition(i):
        return np.linalg.norm(np.median(profile[:, i + 1:i + 6], axis=1) - np.median(profile[:, i - 5:i], axis=1))
    candidates = np.flatnonzero((coordinates >= low) & (coordinates <= high))
    return coordinates[max(candidates, key=transition)]


def registration(template, comparison, point, settings):
    res = settings['resolutionMetres']
    def patch(image, half):
        x, y = point
        raw, _, have = image.read(x - half, y - half, x + half, y + half, res)
        if not have.all():
            raise ValueError(f'no complete fixed-landmark photo coverage at {point}')
        grey = raw[:3].astype(float).mean(axis=0)
        return grey - nd.gaussian_filter(grey, 2 / res)
    half = settings['templateHalfMetres']
    pattern = patch(template, half)
    window = patch(comparison, half + settings['searchMetres'])
    basis = np.ones(pattern.shape)
    centered = pattern - pattern.mean()
    total = correlate2d(window, basis, mode='valid')
    squares = correlate2d(window ** 2, basis, mode='valid') - total ** 2 / pattern.size
    scores = correlate2d(window, centered, mode='valid') / np.sqrt(np.maximum(squares, 1e-10) * np.sum(centered ** 2))
    y, x = np.unravel_index(scores.argmax(), scores.shape)
    return res * x - settings['searchMetres'], settings['searchMetres'] - res * y, scores[y, x]


def cuts_on_arc(image, arc):
    method = arc.get('method', 'single-transect')
    if method not in ('single-transect', 'median-of-five-transects'):
        raise ValueError(f'unknown source measurement method: {method}')
    offsets = (-2, -1, 0, 1, 2) if method == 'median-of-five-transects' else (0,)
    return [float(np.median([cut_at(image, arc['side'], {**s, 'station': s['station'] + offset})
                             for offset in offsets])) for s in arc['stations']]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--build', type=Path, required=True)
    parser.add_argument('--source-root', type=Path, default=Path('.'), help='root containing private ground imagery')
    args = parser.parse_args()
    evidence = load_json(args.build / 'mapping/fairway-edges.json')
    mapping = args.build / 'mapping'
    config_path = mapping / 'trace-config.json'
    if not config_path.exists():
        sibling = load_json(mapping / 'course-input.json')['siblingSurfaces']
        config_path = (mapping / sibling).parent / 'trace-config.json'
    config = load_json(config_path)
    source = config['imagery']
    if (source['sourceId'], source['captured']) != (evidence['sourceId'], evidence['captured']):
        raise SystemExit('reference flight differs from trace configuration')
    files = {Path(p).name: args.source_root / p for p in source['rasters']}
    images = {}
    for tile, digest in evidence['sources'].items():
        with files[tile].open('rb') as stream:
            if hashlib.file_digest(stream, 'sha256').hexdigest() != digest:
                raise SystemExit('reference imagery bytes changed: ' + tile)
        images[tile] = Imagery([files[tile]])
    failures = 0
    for arc in evidence['arcs']:
        cuts = cuts_on_arc(images[arc['tile']], arc)
        failures += sum(abs(value - s['cut']) > .001 for value, s in zip(cuts, arc['stations']))
        print(arc['id'], ' '.join(f'{v:.3f}' for v in cuts))
    comparisons = [evidence['comparison']] if evidence.get('comparison') else []
    for repeat in comparisons + evidence.get('otherComparisons', []):
        flights = [*config['fairways']['flights'], *config.get('reviewComparisons', {}).values()]
        flight = next((f for f in flights if f.get('sourceId') == repeat['sourceId']), None)
        if not flight or flight['captured'] != repeat['captured']:
            raise SystemExit('secondary photo capture date changed')
        tile = next(args.source_root / p for p in flight['rasters'] if Path(p).name == repeat['tile'])
        with tile.open('rb') as stream:
            if hashlib.file_digest(stream, 'sha256').hexdigest() != repeat['sha256']:
                raise SystemExit('secondary photo bytes changed')
        second = Imagery([tile])
        for arc in evidence['arcs']:
            if arc['id'] in repeat['cutAtSameStations']:
                expected = repeat['cutAtSameStations'][arc['id']]
                cuts = cuts_on_arc(second, arc)
                failures += int(len(cuts) != len(expected) or not np.allclose(cuts, expected, rtol=0, atol=.001))
                print(repeat['captured'], arc['id'], ' '.join(f'{v:.3f}' for v in cuts))
        settings = repeat.get('registration')
        if not settings:
            continue
        mosaic = Imagery([args.source_root / p for p in source['rasters']])
        for control in settings['controls']:
            de, dn, score = registration(mosaic, second, control['at'], settings)
            print('fixed junction', control['at'], f'E {de:+.2f} N {dn:+.2f} correlation {score:.3f}')
            failures += int(abs(de - control['easting']) > .001 or abs(dn - control['northing']) > .001
                            or abs(score - control['correlation']) > .001)
    if failures:
        raise SystemExit(f'{failures} recorded observations differ from the source photographs')


if __name__ == '__main__':
    main()
