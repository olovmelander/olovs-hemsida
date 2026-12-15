/* No water in a bunker (the owner, 15 December 2026, at Veckefjärden's 4th: "Are there water in the bunker or bunker
   in the water?"). A watercourse drawn through a bunker is a builder's mistake, not the ground: there the laser's
   valley filter had read the sand's dish and the green's front slope as a ditch, and the 2024 photo showed dry sand and
   no channel. Every published course is measured: no watercourse may run more than a metre inside any bunker, its
   holes' or the scenery's. A known case is listed with its reason, held to the length it has, and must leave the list
   once it is fixed. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(ROOT, 'apps/golf/public');
const INSIDE_METRES = 1;

/* slug -> where a watercourse runs through a bunker today, and why it is not fixed yet */
const KNOWN = {
  puttom: {
    9: { metres: 22, reason: 'Puttom is paused (the owner, 15 December 2026) and its photos and laser are not on the machine that found this; tell the stream from the bunker in its next sitting' },
  },
};

function vectorsOf(meta) {
  const bytes = fs.readFileSync(path.join(PUBLIC, meta.packUrl));
  const headerBytes = bytes.readUInt32LE(4);
  const header = JSON.parse(bytes.subarray(8, 8 + headerBytes).toString('utf8'));
  const start = 8 + headerBytes + header.HF0.bytes + header.HF1.bytes;
  return JSON.parse(zlib.inflateRawSync(bytes.subarray(start, start + header.VEC.bytes)).toString('utf8'));
}

const inRing = (x, z, ring) => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
};

/** metres of each watercourse inside each bunker, by the hole the bunker is on ('scenery' for the course's others) */
export function waterInBunkers(vectors) {
  const ringOf = b => (Array.isArray(b?.[0]) ? b : b?.ring);
  const bunkers = [
    ...(vectors.holes || []).flatMap(h => (h.bunkers || []).map(b => ({ on: String(h.n), ring: ringOf(b) }))),
    ...(vectors.scenery?.bunkers || []).map(b => ({ on: 'scenery', ring: ringOf(b) })),
  ].filter(b => b.ring?.length >= 3);
  const found = {};
  for (const stream of vectors.streams || []) {
    const line = stream.line || [];
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]], length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (let t = 0.25; t < length; t += 0.5) {
        const x = a[0] + (b[0] - a[0]) * t / length, z = a[1] + (b[1] - a[1]) * t / length;
        for (const bunker of bunkers) if (inRing(x, z, bunker.ring)) found[bunker.on] = (found[bunker.on] || 0) + 0.5;
      }
    }
  }
  return found;
}

test('no published course draws a watercourse through a bunker', () => {
  const index = JSON.parse(fs.readFileSync(path.join(PUBLIC, 'courses/index.json'), 'utf8'));
  const courses = (Array.isArray(index) ? index : index.courses).filter(meta => meta.packUrl);
  assert.ok(courses.length >= 12, 'every published course is measured');
  const faults = [];
  for (const meta of courses) {
    const found = waterInBunkers(vectorsOf(meta)), known = KNOWN[meta.slug] || {};
    for (const [on, metres] of Object.entries(found)) {
      if (metres <= INSIDE_METRES) continue;
      if (known[on] && metres <= known[on].metres) continue;
      faults.push(`${meta.slug}: a watercourse runs ${metres} m inside a bunker on ${on === 'scenery' ? 'the scenery' : `hole ${on}`}`);
    }
    for (const [on, entry] of Object.entries(known)) {
      assert.ok(entry.reason?.length > 20, `${meta.slug} ${on}: give the reason`);
      assert.ok((found[on] || 0) > INSIDE_METRES, `${meta.slug} hole ${on}: no longer draws water in a bunker; take it off the known list`);
    }
  }
  assert.deepEqual(faults, [], 'a bunker\'s dish is not a channel: take the watercourse out of the sand at its builder');
});

test('the measure finds a stream through a bunker and none beside it', () => {
  const ring = [[0, 0], [10, 0], [10, 6], [0, 6]];
  assert.deepEqual(waterInBunkers({ holes: [{ n: 4, bunkers: [{ ring }] }], streams: [{ line: [[-5, 3], [15, 3]] }] }), { 4: 10 });
  assert.deepEqual(waterInBunkers({ holes: [{ n: 4, bunkers: [{ ring }] }], streams: [{ line: [[-5, 8], [15, 8]] }] }), {});
  assert.deepEqual(waterInBunkers({ holes: [], scenery: { bunkers: [ring] }, streams: [{ line: [[5, -2], [5, 8]] }] }), { scenery: 6 });
});
