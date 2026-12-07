"""Photo-fit regressions using synthetic RGBI and a labelled copy of a measured Bro Hof bank."""
import hashlib
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest

import numpy as np
from shapely.affinity import translate
from shapely.geometry import LineString, Point, Polygon, box, shape

import turf_tracing as tt
from fairway_edge_fit import cut_reviewed_terminal, fit_edge, fit_reviewed_outline, match_fairway_footprint, seed_hash, splice_reviewed_outline, validate_decisions, validate_perimeter_comparison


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
    def test_local_green_repair_requires_both_dated_sources_and_the_exact_joins(self):
        path = Path(__file__).with_name('trace-course-surfaces.py')
        spec = importlib.util.spec_from_file_location('course_surface_test', path)
        tracer = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(tracer)
        seed = Polygon([(0, 0), (12, 0), (12, 12), (0, 12)])
        original = tt.clean_rings(seed)[0]
        a, b = original[0], original[1]
        towards = seed.centroid
        mid = [(a[0] + b[0] + towards.x) / 3, (a[1] + b[1] + towards.y) / 3]
        points = [a, mid, b]
        window = list(LineString(points).envelope.buffer(0.1, join_style=2).exterior.coords)
        with tempfile.TemporaryDirectory() as tmp:
            comparison = Path(tmp) / 'comparison.tif'
            comparison.write_bytes(b'independent spring image')
            primary = dict(captured='2025-06-14', tile='primary.tif', sha256='a'*64)
            older = dict(captured='2023-05-10', tile=comparison.name, sha256=tracer.sha(comparison))
            cfg = {'imagery': {'captured': primary['captured']},
                   'reviewComparisons': {'spring': {'captured': older['captured'], 'rasters': [str(comparison)]}}}
            review = dict(id='sample-west', reviewer='independent reader', reason='two distinct photographed cuts',
                          seedSha256=seed_hash(seed), primary=primary, comparison=older, points=points,
                          uncertaintyMetres=0.25, window=window)
            def repaired(observation, poly=seed):
                return tracer.reviewed_green_arc(observation, poly, cfg, {primary['tile']: primary['sha256']})
            self.assertTrue(seed.covers(repaired(review)))
            with self.assertRaisesRegex(ValueError, 'seed changed'):
                repaired(review, translate(seed, xoff=0.1))
            for changes, error in [
                    ({'primary': {**primary, 'sha256': 'b'*64}}, 'primary photo'),
                    ({'comparison': {**older, 'sha256': 'c'*64}}, 'comparison photo'),
                    ({'points': [[a[0]+0.01, a[1]], mid, b]}, 'both original vertices'),
                    ({'points': [b, mid, a]}, 'broke the green'),
                    ({'window': list(box(20, 20, 30, 30).exterior.coords)}, 'outside its photographed window')]:
                with self.subTest(error=error), self.assertRaisesRegex(ValueError, error):
                    repaired({**review, **changes})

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

    def test_terminal_preserves_the_other_banks_and_rejects_bad_landmarks(self):
        seed = Polygon([(0, 0), (50, 0), (70, -5), (140, 0), (140, 40), (85, 39), (10, 40)])
        observation = {'points': [(115, -3), (110, 20), (117, 50)], 'reason': 'the rear band surrounds the green',
                       'reviewer': 'test', 'playingSide': (50, 20), 'excludedSide': (130, 20),
                       'boundaryInterpretationUncertaintyMetres': 1.5}
        result = cut_reviewed_terminal(seed, observation, Photo())
        self.assertTrue(result.contains(Point(50, 20)))
        self.assertFalse(result.covers(Point(130, 20)))
        control = box(-10, -10, 65, 50)
        self.assertEqual(seed.intersection(control), result.intersection(control))
        for bad in [{'excludedSide': (90, 20)}, {'playingSide': (200, 200)}, {'points': [(85, -8), (90, 1), (88, 3)]}]:
            with self.assertRaisesRegex(ValueError, 'landmarks'):
                cut_reviewed_terminal(seed, {**observation, **bad}, Photo())
        with self.assertRaisesRegex(ValueError, 'coverage'):
            cut_reviewed_terminal(seed, observation, Photo(no_data=True))

    def test_terminal_comparison_requires_its_registered_date_and_actual_bytes(self):
        flight = {'sourceId': 'older-flight', 'captured': '2019-07-20', 'rasters': ['private/2019.tif']}
        check = {'sourceId': 'older-flight', 'captured': '2019-07-20', 'path': 'private/2019.tif', 'sha256': 'a' * 64}
        digest = {'private/2019.tif': 'a' * 64}.__getitem__
        validate_perimeter_comparison(check, [flight], '2025-06-14', digest)
        for change in [{'captured': '2021-04-18'}, {'path': 'private/other.tif'}, {'sha256': 'b' * 64}, {'sourceId': 'other'}]:
            with self.assertRaisesRegex(ValueError, 'comparison flight'):
                validate_perimeter_comparison({**check, **change}, [flight], '2025-06-14', digest)
        with self.assertRaisesRegex(ValueError, 'comparison flight'):
            validate_perimeter_comparison(check, [flight], check['captured'], digest)

    def test_labelled_stadium_1_copy_retains_its_other_banks(self):
        # The four stations were surveyed blind to this fault injection on 2025-06-14.
        # Running from a checkout with the private tile also verifies its bytes and actual coverage.
        mapping = Path(__file__).resolve().parents[3] / 'brohofbuild/mapping'
        survey = json.loads((mapping / 'fairway-edges.json').read_text(encoding='utf8'))
        arc = next(a for a in survey['arcs'] if a['id'] == '1-east-open')
        features = json.loads((mapping / 'playing-surfaces.geojson').read_text(encoding='utf8'))['features']
        original = shape(next(f['geometry'] for f in features if f['id'] == arc['featureId']))
        stations = [(s['cut'], s['station']) for s in arc['stations']]
        band = Polygon([(x - 5, y) for x, y in stations] + [(x + 7, y) for x, y in reversed(stations)])
        padded = original.union(band)
        observation = {'sourceId': survey['sourceId'], 'captured': survey['captured'], 'tile': arc['tile'],
                       'sha256': survey['sources'][arc['tile']], 'seedSha256': seed_hash(padded),
                       'reviewer': 'labelled method control', 'reason': '7 m artificial extension on a copy',
                       'boundaryInterpretationUncertaintyMetres': 1, 'playingSide': (648832, 6598320),
                       'excludedSide': (648842, 6598320), 'points': [(stations[0][0] + 10, stations[0][1] - .5),
                                                                    *stations, (stations[-1][0] + 10, stations[-1][1] + .5)]}
        photo = Photo()
        tile_path = Path('brohofbuild/cache/ortho/2025') / arc['tile']
        if tile_path.exists():
            with tile_path.open('rb') as raster:
                self.assertEqual(hashlib.file_digest(raster, 'sha256').hexdigest(), observation['sha256'])
            photo = tt.Imagery([tile_path])
        validate_decisions([observation], padded, survey['sourceId'], survey['captured'], survey['sources'])
        with self.assertRaisesRegex(ValueError, 'seed changed'):
            validate_decisions([observation], translate(padded, xoff=.1), survey['sourceId'], survey['captured'], survey['sources'])
        window = box(648800, 6598320, 648880, 6598350)
        with self.assertRaisesRegex(ValueError, 'unsupported'):
            splice_reviewed_outline(original, padded, window, arc['limitMetres'])
        self.assertTrue(splice_reviewed_outline(original, original, window, arc['limitMetres']).equals_exact(original, 0))
        repaired = cut_reviewed_terminal(padded, observation, photo)
        control = box(648819, 6598300, 648869, 6598350)
        self.assertTrue(original.difference(control).equals(repaired.difference(control)))
        for x, y in stations:
            transect = LineString([(x - 10, y), (x + 12, y)])
            self.assertLessEqual(abs(original.intersection(transect).bounds[2] - x), arc['limitMetres'])
            self.assertAlmostEqual(padded.intersection(transect).bounds[2] - x, 7)
            self.assertLess(abs(repaired.intersection(transect).bounds[2] - x), .01)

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


if __name__ == '__main__':
    unittest.main()
