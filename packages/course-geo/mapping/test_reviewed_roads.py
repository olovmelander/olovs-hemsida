"""Photo-surveyed road reaches preserve the raw OSM and untouched reaches."""
import copy
import importlib.util
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from shapely.geometry import LineString, Point, shape
from shapely.ops import unary_union

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
spec = importlib.util.spec_from_file_location('prepare_context', HERE / 'prepare-osm-context.py')
context = importlib.util.module_from_spec(spec)
spec.loader.exec_module(context)


def read(path):
    return json.loads(Path(path).read_text(encoding='utf-8'))


class ReviewedRoadTests(unittest.TestCase):
    def setUp(self):
        self.review = read(ROOT / 'tjustabuild/mapping/reviewed-roads.json')['roads'][0]
        self.raw = next(f for f in read(ROOT / 'geo_data/course-v2/tjusta/reference/osm-context-epsg3006.geojson')['features']
                        if f['id'] == self.review['way'])
        self.original = shape(self.raw['geometry']).simplify(0.15)

    def test_sixth_hole_old_overlap_and_native_holdouts(self):
        parts = context.reviewed_road_sections(self.raw, self.original, self.review)
        surfaces = read(ROOT / 'tjustabuild/mapping/playing-surfaces.geojson')['features']
        sand = shape(next(f['geometry'] for f in surfaces if f['id'] == 'tjusta-bunker-06-2'))
        old = self.original.buffer(2.5)
        new = unary_union([line.buffer(float(tags.get('width', 5)) / 2) for _, line, tags in parts])
        self.assertAlmostEqual(old.intersection(sand).area, 5.58, delta=0.1)
        self.assertAlmostEqual(new.distance(sand), 4.16, delta=0.1)
        self.assertEqual([f['id'] for f in surfaces if (old ^ new).intersects(shape(f['geometry']))],
                         ['tjusta-bunker-06-2'])
        main = next(line for key, line, _ in parts if key.endswith('-survey-bunker'))
        for check in self.review['independentCheck']['profiles']:
            self.assertLess(main.distance(Point(check['centre'])), 0.4)
            self.assertLess(abs(3.9 - check['widthMetres']), 0.65)
        for _, line, tags in (parts[0], parts[-1]):
            self.assertLess(line.difference(self.original.buffer(0.02)).length, 0.001)
            self.assertEqual(tags, {})
        join = next(tags for key, _, tags in parts if key.endswith('farm-junction'))
        self.assertEqual(join, {})

    def test_rejects_replaced_osm_undated_photo_and_disconnected_stations(self):
        changed = copy.deepcopy(self.raw)
        changed['geometry']['coordinates'][2][0] += 1
        with self.assertRaisesRegex(ValueError, 'source changed'):
            context.reviewed_road_sections(changed, self.original, self.review)
        self.review['sources'][0]['capturedAt'] = '2025'
        with self.assertRaisesRegex(ValueError, 'photograph changed'):
            context.reviewed_road_sections(self.raw, self.original, self.review)
        self.review['sources'][0]['capturedAt'] = '2025-06-14T07:19:41Z'
        self.review['sections'][1]['points'][0][0] += 1
        with self.assertRaisesRegex(ValueError, 'gap between'):
            context.reviewed_road_sections(self.raw, self.original, self.review)

    def test_normal_context_reproduces_changed_and_untouched_grounds(self):
        with tempfile.TemporaryDirectory() as temp:
            for ground in ['tjusta', 'brohof']:
                folder = ROOT / (ground + 'build/mapping')
                config = read(folder / 'context-config.json')
                config.update(out=str(Path(temp) / 'context.geojson'), farOut=str(Path(temp) / 'far.json'))
                cfg = Path(temp) / 'config.json'
                cfg.write_text(json.dumps(config), encoding='utf-8')
                subprocess.run([sys.executable, HERE / 'prepare-osm-context.py', '--config', cfg],
                               cwd=ROOT, check=True, capture_output=True)
                self.assertEqual(read(config['out']), read(folder / 'context.geojson'))
                self.assertEqual(read(config['farOut']), read(folder / 'far-buildings.json'))
