import importlib.util
from pathlib import Path
import unittest

from shapely.geometry import Polygon


spec = importlib.util.spec_from_file_location('course', Path(__file__).with_name('trace-course-surfaces.py'))
course = importlib.util.module_from_spec(spec)
spec.loader.exec_module(course)


class GreenTrainingSeedTests(unittest.TestCase):
    def setUp(self):
        self.outline = [[0, 0], [20, 0], [18, 12], [0, 12]]
        self.seed = [7.4, 5]
        self.ring = Polygon(self.outline)

    def test_surveyed_edge_and_interior_training_label_move_independently(self):
        green = {'ring': self.outline, 'trainingSeed': self.seed}
        self.assertNotEqual(self.ring.centroid.coords[0], tuple(self.seed))
        self.assertEqual(course.green_point(green, {}), tuple(self.seed))
        self.assertTrue(course.reviewed_green_ring(green, {}).equals_exact(self.ring, 0))
        green['ring'] = [[0, 0], [24, 0], [24, 14], [0, 14]]
        self.assertEqual(course.green_point(green, {}), tuple(self.seed))
        self.assertFalse(course.reviewed_green_ring(green, {}).equals(self.ring))

    def test_existing_classified_and_surveyed_green_sources(self):
        self.assertEqual(course.green_point({'seed': self.seed}, {}), tuple(self.seed))
        self.assertEqual(course.green_point({'ring': self.outline}, {}), self.ring.centroid.coords[0])
        osm = {'6': ({'golf': 'green'}, self.ring)}
        self.assertEqual(course.green_point({'ring': 'osm:6'}, osm), self.ring.centroid.coords[0])
        self.assertEqual(course.green_point({'ring': 'osm:6', 'trainingSeed': self.seed}, osm), tuple(self.seed))

    def test_training_seed_requires_a_real_interior_point_and_a_surveyed_green(self):
        for bad in ([0, 0], [-4, 4], [float('nan'), 4], [5], ['7', 5], [True, 5], None):
            with self.subTest(bad=bad), self.assertRaisesRegex(ValueError, 'inside the surveyed ring'):
                course.reviewed_green_ring({'ring': self.outline, 'trainingSeed': bad}, {})
        with self.assertRaisesRegex(ValueError, 'classified green'):
            course.green_point({'seed': self.seed, 'trainingSeed': [7, 5]}, {})


if __name__ == '__main__':
    unittest.main()
