"""Photo-fit regressions on synthetic geometry with metre coordinates and unsigned RGBI."""
import json
import unittest
from pathlib import Path

import numpy as np
from shapely.geometry import LineString, Point, Polygon, box, shape

import turf_tracing as tt
from fairway_edge_fit import fit_edge, fit_reviewed_outline, seed_hash, splice_reviewed_outline, validate_decisions, validate_perimeter_comparison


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

    def test_reject_unsupported_rectangular_edges_seen_at_tjusta_10_and_11(self):
        # Four-metre native geometry clips around each historical extent limit, relative to local origins.
        # H11 E668643 N6611023, east bank at N6611025. H10 E668743 N6611317, north bank at E668745.
        east_prior = Polygon([(10.74, 4), (9.42, 1.91), (7.94, 0), (0, 0), (0, 4)])
        east_observed = Polygon([(18.96, 0), (0, 0), (0, 4), (20.07, 4)])
        north_prior = Polygon([(0, 3.32), (2.16, 4.10), (4, 4.63), (4, 0), (0, 0)])
        north_observed = Polygon([(2.01, 8.20), (3.43, 8.68), (4, 8.78), (4, 0), (0, 0), (0, 7.31)])
        for old, fitted, window, length in [
                (east_prior, east_observed, box(-1, 2, 23, 8), '10.0'),
                (north_prior, north_observed, box(2, -2, 8, 14), '4.1')]:
            with self.assertRaisesRegex(ValueError, 'unsupported ' + length):
                splice_reviewed_outline(old, fitted, window, 2)
            self.assertTrue(splice_reviewed_outline(old, old, window, 2).equals(old))
        # A true straight mowing boundary on the edge of a review window is already present in an input.
        square = box(0, 0, 12, 12)
        fitted = box(0, 0, 12, 13)
        self.assertTrue(splice_reviewed_outline(square, fitted, box(0, -2, 16, 18), .5).equals(fitted))
        # A seam below one fit pixel may survive; a tighter recorded uncertainty still wins.
        close = box(0, 0, 12, 12.22)
        self.assertTrue(splice_reviewed_outline(square, close, box(6, -2, 18, 18), 1.1).is_valid)
        with self.assertRaisesRegex(ValueError, 'unsupported 0.22'):
            splice_reviewed_outline(square, close, box(6, -2, 18, 18), .1)
        with self.assertRaisesRegex(ValueError, 'unsupported 1.00'):
            splice_reviewed_outline(square, fitted, box(6, -2, 18, 18), .5)

    def test_tjusta_fourteenth_joins_at_the_meeting_of_two_measured_southern_edges(self):
        # Native EPSG:3006 coordinates relative to E669170 N6610580. Turf is north of these two lines.
        cap = [(18, 10), (3, 10)]
        retained = Polygon([(3, 1.061), (3.70, 1.35), (4.61, 1.76), (5.52, 2.18), (6.44, 2.57),
                            (7.37, 2.92), (8.32, 3.21), (9.29, 3.43), (10.28, 3.57), (11.27, 3.64),
                            (12.27, 3.66), (13.27, 3.67), (18, 3.67), *cap])
        observed = Polygon([(3, 4.182), (4.69, 4.23), (7.68, 4.16), (18, 3.497), *cap])
        with self.assertRaisesRegex(ValueError, 'unsupported 1.82'):
            splice_reviewed_outline(retained, observed, box(0, -2, 6, 12), 2)
        window = box(0, -2, 15.30, 12)
        repaired = splice_reviewed_outline(retained, observed, window, 2)
        self.assertTrue(repaired.difference(window).equals(retained.difference(window)))
        measured_side = box(0, -2, 15.29, 12)
        self.assertLess(repaired.symmetric_difference(observed).intersection(measured_side).area, 1e-12)

    def test_perimeter_comparison_requires_its_registered_date_and_actual_bytes(self):
        flight = {'sourceId': 'older-flight', 'captured': '2019-07-20', 'rasters': ['private/2019.tif']}
        check = {'sourceId': 'older-flight', 'captured': '2019-07-20', 'path': 'private/2019.tif', 'sha256': 'a' * 64}
        digest = {'private/2019.tif': 'a' * 64}.__getitem__
        validate_perimeter_comparison(check, [flight], '2025-06-14', digest)
        for change in [{'captured': '2021-04-18'}, {'path': 'private/other.tif'}, {'sha256': 'b' * 64}, {'sourceId': 'other'}]:
            with self.assertRaisesRegex(ValueError, 'comparison flight'):
                validate_perimeter_comparison({**check, **change}, [flight], '2025-06-14', digest)
        with self.assertRaisesRegex(ValueError, 'comparison flight'):
            validate_perimeter_comparison(check, [flight], check['captured'], digest)

    def test_labelled_stadium_one_splice_preserves_the_measured_bank(self):
        mapping = Path(__file__).resolve().parents[3] / 'brohofbuild/mapping'
        survey = json.loads((mapping / 'fairway-edges.json').read_text(encoding='utf8'))
        arc = next(a for a in survey['arcs'] if a['id'] == '1-east-open')
        surfaces = json.loads((mapping / 'playing-surfaces.geojson').read_text(encoding='utf8'))
        original = shape(next(f['geometry'] for f in surfaces['features'] if f['id'] == arc['featureId']))
        stations = [(s['cut'], s['station']) for s in arc['stations']]
        band = Polygon([(x - 5, y) for x, y in stations] + [(x + 7, y) for x, y in reversed(stations)])
        padded = original.union(band)
        with self.assertRaisesRegex(ValueError, 'unsupported'):
            splice_reviewed_outline(padded, original, box(648800, 6598320, 648880, 6598350), arc['limitMetres'])
        local = box(*band.buffer(1).bounds)
        restored = splice_reviewed_outline(padded, original, local, arc['limitMetres'])
        self.assertLess(restored.symmetric_difference(original).area, 1e-7)
        self.assertLess(restored.hausdorff_distance(original), 1e-8)
        for x, y in stations:
            line = LineString([(x - 10, y), (x + 12, y)])
            self.assertLessEqual(abs(restored.intersection(line).bounds[2] - x), arc['limitMetres'])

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
