import assert from 'node:assert/strict';
import test from 'node:test';
import { readUpperCrown } from './tree-segment-review.mjs';

test('a tree on a logging stack gets the reflectance of its own displaced crown; a neighbouring survivor stays green', () => {
  const local = { width: 5, height: 5, originEasting: 0, originNorthing: 5, sampleSpacingMetres: 1,
    values: new Float32Array(25) };
  const owners = new Int32Array(25).fill(-1);
  local.values[11] = 10;
  local.values[12] = 12;
  local.values[13] = 8;
  owners[11] = owners[13] = 1;
  owners[12] = 2;
  const patch = { local, owners, edge: new Set() };
  const mosaic = { width: 12, height: 8, minEasting: 0, maxNorthing: 8, pixelMetres: 1,
    valid: new Uint8Array(96).fill(1), data: new Uint8Array(96 * 4).fill(60) };
  const field = { bbox: [0, 0, 20, 20], blockMetres: 20, rows: 1, columns: 1,
    blocks: [{kx: .1, ky: 0, state: 'filled'}] };
  // The earlier crown and its neighbour are both green. Only the former
  // loses its canopy in the later flight.
  const spring = {field, mosaic: {...mosaic, data: Uint8Array.from(mosaic.data, (v, i) => i%4 === 3 ? 150 : v)}};
  assert.equal(readUpperCrown(patch, 1, spring).vegetated, 2);
  local.values[13] = 7; // A low branch of the old tree cannot speak for its top.
  for (const x of [3,4]) mosaic.data[4*(5*12+x)+3] = 150;
  const lost = readUpperCrown(patch, 1, {field, mosaic});
  assert.deepEqual(lost.locations, [[2.5, 2.5]]);
  assert.equal(lost.vegetated, 0);
  assert.deepEqual(lost.registration, ['filled']);
  assert.equal(readUpperCrown(patch, 2, {field, mosaic}).vegetated, 1);
  assert.throws(() => readUpperCrown({...patch, edge: new Set([1])}, 1, spring), /complete/);
  assert.throws(() => readUpperCrown(patch, 3, spring), /missing/);
  assert.throws(() => readUpperCrown(patch, 1, {...spring,field:{...field,blocks:[]}}), /registration/);
  assert.throws(() => readUpperCrown(patch, 1, {field,mosaic:{...mosaic,valid:new Uint8Array(96)}}), /coverage/);
});

