import test from 'node:test';
import assert from 'node:assert/strict';
import { markLandArea, projectLandArea } from './map-land-polygons.mjs';

test('a woodland island stays out of the flat-water and open-field masks in the map frame', () => {
  const square = (a, b) => [[a,a],[b,a],[b,b],[a,b]];
  const frame = { toWorld: (x, z) => [x + 2, z + 1] };
  const grid = { x0: 0, z0: 0, spacing: 1, width: 14, height: 14 };
  const mask = new Uint8Array(grid.width * grid.height);
  const cell = (x, z) => mask[z * grid.width + x];
  const field = projectLandArea({ ring: square(0, 10), innerRings: [square(2, 8)] }, frame);
  assert.deepEqual(field.innerRings[0][0], [4, 3]);
  markLandArea(mask, projectLandArea(square(3, 5), frame), grid);
  markLandArea(mask, field, grid);
  assert.equal(cell(3, 2), 1);
  assert.equal(cell(7, 6), 0);
  assert.equal(cell(5, 4), 1);
  assert.equal(cell(0, 0), 0);
});
