"""Run in the mapping environment: python -m unittest discover -s packages/course-geo/mapping -p test_render_ring_sheets.py."""
import contextlib
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import numpy as np
from PIL import Image, ImageDraw
import rasterio
from rasterio.transform import from_origin
from shapely.geometry import MultiPolygon, Polygon, box, mapping

spec = importlib.util.spec_from_file_location('ring_sheets', Path(__file__).with_name('render-ring-sheets.py'))
sheets = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sheets)


class RingSheetTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.photo = self.root / 'source.tif'
        with rasterio.open(self.photo, 'w', driver='GTiff', width=300, height=300, count=4,
                           dtype='uint8', crs='EPSG:3006', transform=from_origin(0, 300, 1, 1)) as dest:
            dest.write(np.full((4, 300, 300), 120, dtype=np.uint8))
        self.config = self.root / 'config.json'
        courses = []
        self.ids = ['a-fairway-01-1', 'a-waste-01-1', 'b-tee-mark-01']
        split = MultiPolygon([box(20, 40, 35, 55),
                              Polygon([(130, 50), (165, 50), (165, 80), (130, 80)],
                                      [[(140, 60), (150, 60), (150, 70), (140, 70)]])])
        for prefix, rows in [('a', [(self.ids[0], 'fairway', mapping(box(50, 90, 230, 120))),
                                    (self.ids[1], 'waste_sand', mapping(split))]),
                             ('b', [(self.ids[2], 'tee-mark', {'type': 'Point', 'coordinates': [75, 125]})])]:
            sub = self.root / prefix
            sub.mkdir()
            fs = [dict(id=id, geometry=geometry, properties=dict(kind=kind, hole=1)) for id, kind, geometry in rows]
            (sub / 'playing-surfaces.geojson').write_text(json.dumps(dict(features=fs)))
            courses.append(dict(slug=prefix, prefix=prefix, outDir=str(sub)))
        self.config.write_text(json.dumps(dict(courses=courses, imagery=dict(rasters=[str(self.photo)], captured='2025-06-14'))))

    def render(self, out, *options):
        dest = self.root / out
        argv = ['render', '--config', str(self.config), '--out', str(dest),
                '--compare', str(self.photo), '--compare-captured', '2023-05-10', *options]
        with patch('sys.argv', argv), contextlib.redirect_stdout(io.StringIO()):
            sheets.main()
        return json.loads((dest / 'manifest.json').read_text())

    def test_each_photo_has_its_own_date_on_the_blind_image(self):
        labels = []
        draw_text = ImageDraw.ImageDraw.text
        def capture(draw, position, value, *args, **kwargs):
            labels.append((position, value))
            return draw_text(draw, position, value, *args, **kwargs)
        with patch.object(ImageDraw.ImageDraw, 'text', capture):
            manifest = self.render('dates', '--blind', '--only', self.ids[0])
        [(x1, y1)] = [pos for pos, value in labels if value == '2025-06-14']
        [(x2, y2)] = [pos for pos, value in labels if value == '2023-05-10']
        width, height = manifest['sheets'][0]['panels'][0]['pixels']
        self.assertTrue(x1 < width < x2 and y1 == y2 > height)
        with Image.open(self.root / 'dates' / manifest['sheets'][0]['file']) as image:
            for x in (x1, x2):
                self.assertGreater(image.crop((x, y1, x + 80, image.height)).convert('L').getextrema()[1], 200)

    def test_full_and_changed_only_retain_exact_presented_evidence(self):
        for mode, flags in [('first', []), ('blind', ['--blind'])]:
            manifest = self.render(mode, *flags)
            self.assertEqual(flags == ['--blind'], manifest['blind'])
            self.assertEqual([p['captured'] for p in manifest['photos']], ['2025-06-14', '2023-05-10'])
            for photo in manifest['photos']:
                self.assertEqual(photo['files'], [dict(file='source.tif', sha256=hashlib.sha256(self.photo.read_bytes()).hexdigest())])
            found = {}
            for sheet in manifest['sheets']:
                self.assertEqual(sheet['sha256'], hashlib.sha256((self.root / mode / sheet['file']).read_bytes()).hexdigest())
                for panel in sheet['panels']:
                    self.assertNotIn(panel['id'], found)
                    found[panel['id']] = panel
                    width, height = panel['pixels']
                    west, south, east, north = panel['bounds']
                    self.assertAlmostEqual((east - west) / width, panel['metresPerPixel'])
                    self.assertAlmostEqual((north - south) / height, panel['metresPerPixel'])
                    self.assertLessEqual(panel['metresPerPixel'], 0.4)
            self.assertEqual(set(found), set(self.ids))
            self.assertEqual(found[self.ids[2]]['geometryType'], 'Point')
            self.assertEqual(found[self.ids[1]]['geometryType'], 'MultiPolygon')
            for slug in ('a', 'b'):
                raw = (self.root / slug / 'playing-surfaces.geojson').read_bytes()
                self.assertEqual(manifest['surfaces'][slug], hashlib.sha256(raw).hexdigest())
            inc = self.render(mode, *flags, '--only', self.ids[0])
            self.assertEqual([p['id'] for s in inc['sheets'] for p in s['panels']], [self.ids[0]])
            self.assertLess(inc['sheets'][0]['panels'][0]['metresPerPixel'], found[self.ids[0]]['metresPerPixel'])
            self.assertTrue(all((self.root / mode / s['file']).exists() for s in manifest['sheets']))
            with self.assertRaisesRegex(ValueError, 'missing-id'):
                self.render(mode, '--only', 'missing-id')
            self.assertEqual(json.loads((self.root / mode / 'manifest.json').read_text()), inc)

    def test_disconnected_part_and_inner_island_are_both_drawn(self):
        rings, _ = sheets.inventory(self.root / 'a', 'a')
        geometry = rings[self.ids[1]]['geometry']
        canvas = Image.new('RGB', (250, 150))
        sheets.draw_feature(ImageDraw.Draw(canvas), geometry, lambda p: p, 'white', 1)
        for point in [(20, 42), (130, 65), (140, 65)]:
            self.assertEqual(canvas.getpixel(point), (255, 255, 255))


if __name__ == '__main__':
    unittest.main()
