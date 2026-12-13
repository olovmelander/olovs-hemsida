"""Dated open water can recover an obscured interior without crossing a bank."""
import importlib.util
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

import numpy as np
import rasterio
from rasterio.transform import from_origin

spec = importlib.util.spec_from_file_location('trace_water', Path(__file__).with_name('trace-water.py'))
water = importlib.util.module_from_spec(spec)
spec.loader.exec_module(water)


class WaterObservationTests(unittest.TestCase):
    def setUp(self):
        temporary = TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        root = Path(temporary.name)
        self.photo = dict(id='april', sha256='April bytes', capturedAt='2021-04-18T09:10:18Z',
                          file=str(root / 'april.tif'), resolution=1, bounds=[0, 0, 10, 10])
        self.data = np.full((4, 10, 10), 20, dtype='uint8')
        self.data[3, 5, 6] = 100
        np.zeros((10, 10), dtype='float32').tofile(root / 'height.f32')
        self.win = water.Window({'window': dict(e0=0, n1=10, res=1, cols=10, rows=10),
                                 'heights': dict(file='height.f32', step=1, cols=10, rows=10)}, root)
        self.blocked = np.zeros((10, 10), bool)
        self.blocked[4, 5] = True
        self.decision = dict(id='pond', reference=self.photo.copy(), regions=[[[2, 2], [8, 2], [8, 8], [2, 8]]],
                             maxReferenceNir=50)

    def trace(self):
        with rasterio.open(self.photo['file'], 'w', driver='GTiff', width=10, height=10, count=4,
                           dtype='uint8', crs='EPSG:3006', transform=from_origin(0, 10, 1, 1)) as tile:
            tile.write(self.data)
        return water.photographed_open_water(self.decision, [self.photo], self.win, self.blocked)

    def test_only_dated_dark_pixels_in_the_reviewed_interior_can_join(self):
        result = self.trace()
        self.assertTrue(result[4, 4], 'obscured water seen in the comparison flight')
        self.assertFalse(result[4, 5], 'adjacent mapped bank or stream')
        self.assertFalse(result[5, 6], 'bright standing growth, despite lying in the region')
        self.assertFalse(result[1, 5], 'unreviewed adjacent dark surface')
        self.assertEqual(int(result.sum()), 34)

    def test_changed_flight_hash_date_or_incomplete_coverage_stops_collection(self):
        for key in ['id', 'sha256', 'capturedAt']:
            with self.subTest(key=key):
                self.decision['reference'] = dict(self.photo, **{key: 'different'})
                with self.assertRaisesRegex(ValueError, 'missing identified'):
                    self.trace()
        self.decision['reference'] = self.photo.copy()
        self.data[:, 5, 5] = 0
        with self.assertRaisesRegex(ValueError, 'incomplete coverage'):
            self.trace()

    def test_a_ring_outside_the_extraction_window_cannot_be_clipped_and_accepted(self):
        self.decision['regions'][0][0] = [-1, 0]
        with self.assertRaisesRegex(ValueError, 'out-of-window'):
            self.trace()
