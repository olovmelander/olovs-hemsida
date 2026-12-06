"""Photo-fit regressions on synthetic geometry with metre coordinates and unsigned RGBI."""
import unittest

import numpy as np
from shapely.geometry import Point, Polygon, box

import turf_tracing as tt
from fairway_edge_fit import fit_edge, fit_reviewed_outline, match_fairway_footprint, seed_hash, validate_decisions


class Photo:
    def __init__(self, no_data=False):
        self.no_data = no_data

    def read(self, x0, y0, x1, y1, res):
        w, h = round((x1 - x0) / res), round((y1 - y0) / res)
        x, y = np.meshgrid(x0 + (np.arange(w) + .5) * res, y1 - (np.arange(h) + .5) * res)
        short = (x >= 0) & (x <= 140) & (y >= 0) & (y <= 40)
        bands = np.array([np.where(short, a, b) for a, b in [(160, 70), (155, 105), (112, 69), (148, 190)]], dtype='uint8')
        return bands, tt.from_origin(x0, y1, res, res), np.full((h, w), not self.no_data)


class FitTests(unittest.TestCase):
    def test_one_missing_component_does_not_transfer_its_id_to_the_next_fairway(self):
        pieces = {'04-1': (4, box(0, 0, 10, 10), 'a'), '04-2': (4, box(20, 0, 80, 20), 'b')}
        seen = {}
        self.assertEqual(match_fairway_footprint(box(19, -1, 80, 20), 4, pieces, seen), '04-2')
        with self.assertRaisesRegex(ValueError, 'ambiguous'):
            match_fairway_footprint(box(20, 0, 79, 20), 4, pieces, seen)
        with self.assertRaisesRegex(ValueError, 'review'):
            match_fairway_footprint(box(20, 0, 80, 20), 7, pieces, {})

    def test_reacquire_a_rounded_terminal_without_moving_the_other_end(self):
        class TexturedPhoto(Photo):
            def read(self, *args):
                bands, transform, have = super().read(*args)
                y, x = np.indices(have.shape)
                noise = np.rint(3 * np.sin(y * .43) + 2 * np.cos(x * .33)).astype('int16')
                return (bands.astype('int16') + noise).astype('uint8'), transform, have

        seed = box(-25, 0, 140, 40)
        observation = {'points': [(0, 0), (140, 0), (140, 40), (0, 40)], 'reviewer': 'independent reading',
                       'reason': 'the old terminal continues into the tee surround', 'crosscheck': {'captured': '2019-07-20'},
                       'boundaryInterpretationUncertaintyMetres': 1.5, 'applyWithinBounds': [-40, -10, 52, 50]}
        repaired, stats = fit_reviewed_outline(seed, observation, TexturedPhoto())
        self.assertTrue(stats['reviewedPerimeter'])
        self.assertLess(abs(repaired.bounds[0]), 1.5)
        reference, _ = fit_edge(seed, TexturedPhoto())
        self.assertEqual(repaired.intersection(box(60, -10, 150, 50)), reference.intersection(box(60, -10, 150, 50)))
        # Two misclassified ends can border a sound central stretch on the same fairway.
        observation['applyWithinBounds'] = [[-40, -10, 25, 50], [120, -10, 150, 50]]
        ends, _ = fit_reviewed_outline(seed, observation, TexturedPhoto())
        middle = box(35, -10, 110, 50)
        self.assertEqual(ends.intersection(middle), reference.intersection(middle))
        with self.assertRaisesRegex(ValueError, 'coverage'):
            fit_reviewed_outline(seed, observation, Photo(no_data=True))
        with self.assertRaisesRegex(ValueError, 'same fairway'):
            fit_reviewed_outline(box(180, 0, 230, 40), observation, TexturedPhoto())

    def test_interior_bite_and_protected_strip(self):
        bitten = Polygon([(0, 0), (140, 0), (140, 40), (92, 40), (80, 36), (74, 29),
                          (66, 28), (58, 33), (49, 40), (0, 40)])
        protected = box(60, 37, 77, 41)
        restored, _ = fit_edge(bitten, Photo())
        clipped, _ = fit_edge(bitten, Photo(), protected)
        self.assertTrue(restored.is_valid and clipped.is_valid)
        self.assertGreater(restored.intersection(protected).area, 25)
        self.assertEqual(clipped.intersection(protected).area, 0)
        self.assertGreater(clipped.area - bitten.area, 150)
        unreadable, summary = fit_edge(bitten, Photo(no_data=True))
        self.assertTrue(unreadable.equals_exact(bitten, 0))
        self.assertIn('kept', summary)

    def test_separate_reviewed_decision_can_select_a_photo_edge(self):
        seed = box(0, 0, 140, 33)
        digest = '0' * 64
        guide = {'points': [[30, 40], [70, 40], [110, 40]], 'sourceId': 'survey', 'captured': '2025-06-14',
                 'tile': 'synthetic', 'sha256': digest, 'seedSha256': seed_hash(seed),
                 'boundaryInterpretationUncertaintyMetres': 1, 'reviewer': 'test', 'reason': '7 m displacement'}
        validate_decisions([guide], seed, 'survey', '2025-06-14', {'synthetic': digest})
        with self.assertRaisesRegex(ValueError, 'seed changed'):
            validate_decisions([guide], seed.buffer(.1), 'survey', '2025-06-14', {'synthetic': digest})
        with self.assertRaisesRegex(ValueError, 'photo'):
            validate_decisions([guide], seed, 'survey', '2025-06-14', {'synthetic': 'wrong'})
        restored, summary = fit_edge(seed, Photo(), reviewed=[guide])
        self.assertEqual(summary['reviewedArcs'], 1)
        self.assertLess(restored.exterior.distance(Point(70, 40)), 1)
        unreadable, _ = fit_edge(seed, Photo(no_data=True), reviewed=[guide])
        self.assertEqual(unreadable.exterior.distance(Point(70, 40)), 7)


if __name__ == '__main__':
    unittest.main()
