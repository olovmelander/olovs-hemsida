import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import { measureLandmarks, treeLandmarks } from './landmarks.mjs';

test('a tree can satisfy only one independently confirmed crown and poles stay clear', () => {
  const at = (id, expect, easting) => ({ id, expect, easting, northing: 0 });
  const controls = [at('a', 'tree', 1), at('b', 'tree', 2), at('pole', 'no-tree', 20)];
  const objects = [at('one', '', 1), at('lamp', '', 20)].map(row => ({ ...row, class: 'tree' }));
  assert.deepEqual(measureLandmarks(controls, objects, 4).map(row => row.ok), [true, false, false]);
  objects[1].class = 'utility';
  assert.equal(measureLandmarks(controls, objects, 4)[2].ok, true);
});

test('Bro Hof retains the photographed car-park tree and excludes both photographed lamp posts', () => {
  const report = treeLandmarks(process.cwd(), 'bro-hof');
  assert.equal(report.checks.length, 3);
  assert.ok(report.checks.every(row => row.ok));
  assert.equal(report.checks.find(row => row.expect === 'tree').treeId, 'tree-bro-hof-016671');
});

test('the frozen Tjusta detector recovers the measured third-green tree missed by the automatic pack', () => {
  const file = 'geo_data/course-v2/tjusta/acquisition/hole-03-green-tree.json';
  const survey = JSON.parse(fs.readFileSync(file));
  const measured = survey.observations.find(row => row.role === 'east green tree');
  const controls = [{ id: 'east', expect: 'tree', easting: measured.easting, northing: measured.northing }];
  const record = row => ({ ...row, class: 'tree', id: 'candidate' });
  assert.equal(measureLandmarks(controls, [record(measured.currentNearestIncludingUnfilteredStandRepresentatives)], 4)[0].ok, false);
  assert.equal(measureLandmarks(controls, [record(measured.lockedR2Nearest)], 4)[0].ok, true);
});
