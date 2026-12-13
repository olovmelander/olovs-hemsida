#!/usr/bin/env python3
"""Draw private review sheets of the actual playing-surface features, in every configured routing.

    python render-ring-sheets.py --config <build>/mapping/trace-config.json \
      [--compare <older-photo.tif> ...] [--compare-captured YYYY-MM-DD] [--blind] \
      [--only <id>,...] [--kinds <kind>,...] [--photo-root <checkout-with-caches>] [--out <dir>]

The default includes every polygon, every island and hole, and the separate point tee marks. Each
panel shows the current photo and any comparison side by side. The selected outline is white, other
features pale blue. A point mark is a cross, not an inferred deck. Blind sheets show no scores or
tee labels. The manifest identifies the sheets and source photos by their bytes, and the features
and viewports actually drawn. Keep both the sheets and their manifest in the private cache.
"""
import argparse
from hashlib import sha256
from io import BytesIO
import json
import math
from pathlib import Path
from tempfile import NamedTemporaryFile

from PIL import Image, ImageDraw
from shapely.geometry import box as rectangle, shape

from photo_views import ROOT, Imagery, crop, font, load_json, pixel


def file_hash(path):
    digest = sha256()
    with path.open('rb') as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b''):
            digest.update(chunk)
    return digest.hexdigest()


def write_atomic(path, data):
    with NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
        tmp.write(data)
        name = Path(tmp.name)
    try:
        name.replace(path)
    finally:
        name.unlink(missing_ok=True)


def inventory(where, prefix):
    scores = {}
    report = where / 'trace-report.json'
    for row in (load_json(report)['rows'] if report.exists() else []):
        if 'dPrime' in row:
            rid = row.get('id') or f"{prefix}-{row['kind']}-{row['hole']:02d}"
            scores[rid] = (row['dPrime'], row.get('kept'))
    surfaces = where / 'playing-surfaces.geojson'
    raw = surfaces.read_bytes()
    rings = {}
    for feature in json.loads(raw)['features']:
        rid, props = feature['id'], feature['properties']
        geometry = shape(feature['geometry'])
        point_tee = geometry.geom_type == 'Point' and props['kind'] in ('tee-mark', 'tee')
        if not point_tee and geometry.geom_type not in ('Polygon', 'MultiPolygon'):
            raise ValueError(f'{rid}: unsupported {props["kind"]} geometry {geometry.geom_type}')
        if not rid or rid in rings or geometry.is_empty:
            raise ValueError(f'{rid!r}: empty geometry or missing/duplicate feature identity')
        rings[rid] = dict(id=rid, kind=props['kind'], hole=props.get('hole') or 0, geometry=geometry,
                          tees=props.get('teeIds') or [], score=scores.get(rid))
    return rings, sha256(raw).hexdigest()


def viewport(geometry, detailed):
    # Centre on the extent, not the centroid: an asymmetric waste area can extend off a centroid-based sheet.
    west, south, east, north = geometry.bounds
    span_x, span_y = east - west + 14, north - south + 14
    scale = min(0.25 if detailed else 0.4, max(span_x, span_y) / 200)
    scale = max(0.16, scale)
    width = max(180, math.ceil(span_x / scale))
    height = max(120, math.ceil(span_y / scale))
    x, y = (east + west) / 2, (north + south) / 2
    bounds = (x - width * scale / 2, y - height * scale / 2, x + width * scale / 2, y + height * scale / 2)
    return width, height, bounds, scale


def draw_feature(draw, geometry, convert, colour, weight):
    if geometry.geom_type == 'Point':
        x, y = convert(geometry.coords[0])
        draw.line([(x - 5, y), (x + 5, y)], fill=colour, width=weight)
        draw.line([(x, y - 5), (x, y + 5)], fill=colour, width=weight)
        return
    polygons = geometry.geoms if geometry.geom_type == 'MultiPolygon' else [geometry]
    for polygon in polygons:
        for edge in [polygon.exterior, *polygon.interiors]:
            draw.line([convert(p) for p in edge.coords], fill=colour, width=weight)


class ReviewImagery(Imagery):
    def read(self, *args):
        image, have = super().read(*args)
        if not have.any():
            raise ValueError(f'no photo coverage at {args[:4]} in {self.paths}')
        return image, have


def tile(ring, neighbours, sources, detailed, blind):
    geometry = ring['geometry']
    width, height, bounds, scale = viewport(geometry, detailed)
    view = rectangle(*bounds)
    nearby = [other['geometry'] for other in neighbours if other is not ring and view.intersects(other['geometry'])]
    convert = lambda p: pixel(p, bounds, width, height)
    out = Image.new('RGB', (width * len(sources) + 2 * (len(sources) - 1), height + 36))
    for k, (imagery, captured) in enumerate(sources):
        im = crop(imagery, bounds, width, height)
        draw = ImageDraw.Draw(im)
        for other in nearby:
            draw_feature(draw, other, convert, (120, 200, 255), 1)
        draw_feature(draw, geometry, convert, 'white', 2)
        out.paste(im, (k * (width + 2), 0))
        ImageDraw.Draw(out).text((k * (width + 2) + 3, height + 19), captured or 'Date unknown',
                                 fill='white', font=font(12))
    label = ring['id']
    if geometry.geom_type == 'Point':
        label += ' (point)'
    if not blind:
        label += ' ' + '/'.join(ring['tees'])
        if ring['score']:
            score, kept = ring['score']
            label += f' dP {score}' + (f' kept {kept}' if kept else '')
    label += f'  {width * scale:.0f} m'
    ImageDraw.Draw(out).text((3, height + 2), label, fill=(255, 235, 120), font=font(12))
    return out, dict(id=ring['id'], geometryType=geometry.geom_type, metresPerPixel=scale,
                     bounds=list(bounds), pixels=[width, height])


def make_sheets(tiles, out, stem):
    # Pack by actual dimensions. A long fairway retains its readable scale without enlarging all tee decks.
    page, x, y, row_height = [], 0, 0, 0
    def save_page():
        picture = Image.new('RGB', (max(px + im.width for im, _, px, py in page),
                                    max(py + im.height for im, _, px, py in page)), (30, 30, 30))
        panels = []
        for image, evidence, px, py in page:
            picture.paste(image, (px, py))
            panels.append(dict(evidence, at=[px, py]))
        buf = BytesIO()
        picture.save(buf, format='JPEG', quality=90)
        data = buf.getvalue()
        digest = sha256(data).hexdigest()
        filename = f'{stem}-{digest[:16]}.jpg'
        write_atomic(out / filename, data)
        return dict(file=filename, sha256=digest, panels=panels)

    for image, evidence in tiles:
        if x and x + image.width > 1450:
            x, y, row_height = 0, y + row_height + 4, 0
        if page and y + image.height > 1250:
            yield save_page()
            page, x, y, row_height = [], 0, 0, 0
        page.append((image, evidence, x, y))
        x += image.width + 4
        row_height = max(row_height, image.height)
    if page:
        yield save_page()


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--config', type=Path, required=True)
    ap.add_argument('--compare', type=Path, nargs='*', default=[])
    ap.add_argument('--compare-captured')
    ap.add_argument('--kinds', help='limit sheets to these comma-separated kinds')
    ap.add_argument('--only', help='draw exactly these comma-separated feature IDs at an enlarged scale')
    ap.add_argument('--photo-root', type=Path, default=ROOT, help='checkout holding the private raster paths from the config')
    ap.add_argument('--out', type=Path)
    ap.add_argument('--blind', action='store_true')
    args = ap.parse_args()
    cfg = load_json(args.config)
    photos = [([args.photo_root / p for p in cfg['imagery']['rasters']], cfg['imagery'].get('captured'))]
    if args.compare:
        photos.append(([p if p.exists() else args.photo_root / p for p in args.compare], args.compare_captured))
    sources = [(ReviewImagery(paths), captured) for paths, captured in photos]
    out = args.out.resolve() if args.out else ROOT / Path(cfg['courses'][0]['outDir']).parent / 'cache' / ('ring-sheets-blind' if args.blind else 'ring-sheets')
    out.mkdir(parents=True, exist_ok=True)
    manifest = dict(schemaVersion=1, blind=args.blind, surfaces={}, photos=[], sheets=[])
    for paths, captured in photos:
        manifest['photos'].append(dict(captured=captured, files=[dict(file=p.name, sha256=file_hash(p)) for p in paths]))

    only = set(args.only.split(',')) if args.only is not None else None
    kinds = set(args.kinds.split(',')) if args.kinds is not None else None
    selected = set()
    for course in cfg['courses']:
        rings, digest = inventory(ROOT / course['outDir'], course['prefix'])
        manifest['surfaces'][course['slug']] = digest
        groups = {}
        for rid, ring in rings.items():
            if (only is None or rid in only) and (kinds is None or ring['kind'] in kinds):
                if rid in selected:
                    raise ValueError(f'{rid}: duplicate across routings')
                selected.add(rid)
                kind = 'tee-mark' if ring['geometry'].geom_type == 'Point' else ring['kind']
                groups.setdefault(kind, []).append(ring)
        for kind, group in sorted(groups.items()):
            group.sort(key=lambda r: (r['hole'], r['id']) if args.blind else
                       (r['score'][0] if r['score'] else math.inf, r['hole'], r['id']))
            tiles = (tile(ring, rings.values(), sources, only is not None, args.blind) for ring in group)
            manifest['sheets'].extend(make_sheets(tiles, out, f"{course['prefix']}-{kind}"))
    if only is not None and only != selected:
        raise ValueError(f'not drawn: {", ".join(sorted(only - selected))}')
    if not selected:
        raise ValueError('no matching playing-surface features')
    path = out / 'manifest.json'
    write_atomic(path, (json.dumps(manifest, indent=1) + '\n').encode())
    print(json.dumps(dict(manifest=str(path), sheets=[str(out / s['file']) for s in manifest['sheets']]), indent=1))


if __name__ == '__main__':
    main()
