import hashlib
import importlib.util
from pathlib import Path
import tempfile
import unittest

from shapely.geometry import Polygon, box


spec = importlib.util.spec_from_file_location('course', Path(__file__).with_name('trace-course-surfaces.py'))
course = importlib.util.module_from_spec(spec)
spec.loader.exec_module(course)


class SandBoundaryTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        comparison = Path(directory.name) / 'spring.tif'
        comparison.write_bytes(b'other flight')
        self.g = box(0, 0, 10, 10)
        self.ring = [[1, 0], [10, 0], [10, 9], [1, 10]]
        self.sha = {'summer.tif': hashlib.sha256(b'summer').hexdigest()}
        self.cfg = {'imagery': {'captured': '2025-06-14'}, 'reviewComparisons': {
            'sheets': {'captured': '2023-05-10', 'rasters': [str(comparison)]}}}
        self.review = {'ring': self.ring, 'reason': 'Bare turf continues beyond the visible sand lip.',
                       'seedSha256': course.seed_hash(self.g),
                       'primary': {'captured': '2025-06-14', 'tile': 'summer.tif', 'sha256': self.sha['summer.tif']},
                       'comparison': {'captured': '2023-05-10', 'tile': 'spring.tif', 'sha256': course.sha(comparison)}}

    def test_survey_replaces_the_boundary_of_the_identified_face(self):
        self.assertTrue(course.reviewed_sand_ring(self.review, self.g, self.cfg, self.sha).equals(Polygon(self.ring)))

    def test_changed_seed_either_photo_or_wrong_face_reopens_the_survey(self):
        cases = [
            ({'seedSha256': 'other'}, 'seed changed'),
            ({'primary': {**self.review['primary'], 'sha256': 'other'}}, 'primary photo'),
            ({'comparison': {**self.review['comparison'], 'sha256': 'other'}}, 'comparison photo'),
            ({'comparison': self.review['primary']}, 'comparison photo'),
            ({'ring': [[25, 0], [30, 0], [30, 10]]}, 'identified face'),
        ]
        for update,reason in cases:
            with self.subTest(update=update), self.assertRaisesRegex(ValueError, reason):
                course.reviewed_sand_ring({**self.review, **update}, self.g, self.cfg, self.sha)


if __name__ == '__main__':
    unittest.main()
