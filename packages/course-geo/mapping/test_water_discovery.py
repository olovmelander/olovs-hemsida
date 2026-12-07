import json
from pathlib import Path
import unittest

import numpy as np
from shapely.geometry import LineString

from water_discovery import components, persistent_water


class WaterDiscoveryTests(unittest.TestCase):
    def test_existing_flight_signatures_find_omitted_ponds_and_reject_roofs_and_shadows(self):
        fixture = json.loads((Path(__file__).parent / 'fixtures/water-discovery.json').read_bytes())
        for case in fixture['cases']:
            with self.subTest(case=case['name']):
                size = case['size']

                def unpack(rows):
                    packed = np.frombuffer(bytes.fromhex(rows), dtype=np.uint8).reshape(size, -1)
                    return np.unpackbits(packed, axis=1)[:, :size].astype(bool)

                observed = np.asarray([unpack(y) for y in case['byYear']])
                exposed, coverage = persistent_water(observed, np.ones_like(observed))
                self.assertTrue(coverage.all())
                roof = unpack(case['roof'])
                e, n = case['origin']
                route = [(case['name'], LineString([(e, n), (e + size, n - size)]))]
                original = components(exposed, roof, (e, n), route)
                if case['kind'] == 'pond':
                    self.assertTrue(any(c['status'] == 'needs-source-review' for c in original))
                    self.assertEqual(components(exposed & ~unpack(case['restored']), roof, (e, n), route), [])
                elif case['kind'] == 'roof':
                    self.assertTrue(original)
                    self.assertTrue(all(c['status'] == 'mapped-roof' and c['roofFraction'] >= .9 for c in original))
                else:
                    self.assertEqual(original, [])

    def test_latest_flight_and_two_observed_dates_are_required(self):
        data = np.ones((3, 1, 3))
        data[-1, 0, 0] = 0
        available = np.ones(data.shape, dtype=bool)
        available[-1, 0, 1] = False
        available[:-1, 0, 2] = False
        wet, covered = persistent_water(data, available)
        self.assertEqual(wet.tolist(), [[False, False, False]])
        self.assertEqual(covered.tolist(), [[True, False, False]])
