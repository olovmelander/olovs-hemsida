import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import unittest
from unittest.mock import patch

from shapely.geometry import LineString

TRACE = Path(__file__).with_name('trace-course-surfaces.py')
spec = importlib.util.spec_from_file_location('course', TRACE)
course = importlib.util.module_from_spec(spec)
spec.loader.exec_module(course)


class TraceClassifierCacheTests(unittest.TestCase):
    def test_normal_cli_fits_the_same_model_with_different_inherited_thread_counts(self):
        # --help exercises the actual CLI initialization without requiring the private photographs.
        script = """
import contextlib, hashlib, io, json, os, runpy, sys
target = sys.argv[1]
sys.argv = [target, '--help']
with contextlib.redirect_stdout(io.StringIO()):
    try:
        runpy.run_path(target, run_name='__main__')
    except SystemExit as exc:
        assert exc.code == 0
import numpy as np
from turf_tracing import TurfModel
rng = np.random.default_rng(108)
samples = [rng.normal(.2 * k, 1, (2500, 10)).astype(np.float32) for k in range(3)]
model = TurfModel().fit(samples, settled=True)
print(json.dumps([os.environ['OPENBLAS_NUM_THREADS'], os.environ['OMP_NUM_THREADS'],
                  hashlib.sha256(model.w.tobytes()).hexdigest()]))
"""
        results = []
        for threads in ('1', '4'):
            env = dict(os.environ, OPENBLAS_NUM_THREADS=threads, OMP_NUM_THREADS=threads)
            output = subprocess.check_output([sys.executable, '-c', script, str(TRACE)], env=env, text=True)
            results.append(json.loads(output))
        self.assertEqual(results[0][:2], ['1', '1'])
        self.assertEqual(results[0], results[1])

    def test_line_identity_includes_all_inputs_used_to_select_the_training_strip(self):
        line = LineString([(0, 0), (300, 10)])
        identity = course.labelled_line_inputs([(1, 4, line)])
        self.assertNotEqual(identity, course.labelled_line_inputs([(1, 3, line)]))
        self.assertNotEqual(identity, course.labelled_line_inputs([(2, 4, line)]))
        self.assertNotEqual(identity, course.labelled_line_inputs([(1, 4, LineString([(0, 0), (300, 12)]))]))

    def test_grid_identity_depends_on_pixel_training_code_and_resolution(self):
        identity = course.classifier_cache_identity()
        with patch.object(course, 'TURF_RES', course.TURF_RES * 2):
            self.assertNotEqual(identity, course.classifier_cache_identity())
        with patch.object(course, 'line_labels', course.flights_agree):
            self.assertNotEqual(identity, course.classifier_cache_identity())


if __name__ == '__main__':
    unittest.main()
