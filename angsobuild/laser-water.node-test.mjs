/* The shore tracer walks the cells' edges corner to corner. Where two cells meet only at a corner, two edges leave
   it; kept in one slot per corner, the second overwrote the first, the walk met the corner again and the ring closed
   on a straight chord (Ängsö's farmland w520133398 laid 5.6 ha of field over the 2nd's and 3rd's rough on one 484 m
   chord, and the reed belts carried chords of up to 1.7 km). */
import assert from 'node:assert/strict';
import test from 'node:test';
import { traceShore } from './laser-water.mjs';

const SPACING = 10, SIZE = 16;
function lakeOf(cells) {
  const mask = new Uint8Array(SIZE * SIZE);
  for (const [c, r] of cells) mask[r * SIZE + c] = 1;
  return { raster: { width: SIZE, height: SIZE, spacing: SPACING, x0: 0, z0: 0 }, mask };
}
const block = (c0, r0, n) => Array.from({ length: n * n }, (_, i) => [c0 + (i % n), r0 + Math.floor(i / n)]);
const area = ring => { let a = 0; for (let i = 0; i < ring.length; i++) { const p = ring[i], q = ring[(i + 1) % ring.length]; a += p[0] * q[1] - q[0] * p[1]; } return Math.abs(a / 2); };
const longest = ring => Math.max(...ring.map((p, i) => { const q = ring[(i + 1) % ring.length]; return Math.hypot(q[0] - p[0], q[1] - p[1]); }));
const clip = { x0: -50, x1: SIZE * SPACING + 50, z0: -50, z1: SIZE * SPACING + 50 };

test('two blocks that touch only at a corner trace as two whole rings, without a chord', () => {
  for (const cells of [[...block(2, 2, 4), ...block(6, 6, 4)], [...block(6, 2, 4), ...block(2, 6, 4)]]) {
    const rings = traceShore(lakeOf(cells), { clip, tolerance: 2, keyholeHectares: Infinity });
    assert.equal(rings.length, 2);
    for (const { ring } of rings) {
      assert.equal(area(ring), 16 * SPACING * SPACING);
      assert.ok(longest(ring) <= 4 * SPACING + 1e-9, `an edge of ${longest(ring)} m is a chord`);
    }
  }
});


/* A field the lake or its reeds cut into is re-traced on a 1 m grid (build-laser-water.mjs): on the lake's 4 m cells
   its straight edges far from any water came out as staircases too, and the phone map drew them (15 December). Only
   the cut along the water may run on the grid, so a re-traced field keeps most of its edges off it. */
test('the published re-traced fields keep their own straight edges', async () => {
  const { readFileSync } = await import('node:fs');
  const record = JSON.parse(readFileSync(new URL('./laser-water.json', import.meta.url), 'utf8'));
  assert.ok(record.landuse.rings.length > 0);
  for (const field of record.landuse.rings) for (const ring of field.rings) {
    let onGrid = 0;
    for (let i = 0; i < ring.length; i++) {
      const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length];
      if (Math.abs(ax - bx) < 1e-6 || Math.abs(az - bz) < 1e-6) onGrid++;
    }
    assert.ok(onGrid / ring.length < 0.7, `${field.id}: ${(100 * onGrid / ring.length).toFixed(0)}% of its edges run along the grid`);
  }
});
