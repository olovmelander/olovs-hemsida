#!/usr/bin/env node
/* Johannesberg's water source review, pinned to the traced water (5 December 2026).

   node johannesbergbuild/mapping/rebind-water-review.mjs [--write]

   The review (water-source-review.json, 13 September) identifies its ponds in a pack by their whole pinned ring,
   since the pack's water carries no ids, and gives each a level read off interior controls. Once the ground's water
   is traced (tools/water-trace.mjs), a pond is drawn with its trace: the review's baseline ring is the trace's seed
   (`seedKey`, the ring's point count and first point), and the pond is drawn as the trace's pieces. This writes,
   for each pond, `traced`: the record's body and, for each of its pieces, the index every layout draws it at and its
   ring's fingerprint (ringFingerprint: point count, first point, a hash of every coordinate; a traced ring runs to
   thousands of points, and pinned whole the review the player bundles grew from 30 KB to 577 KB), which
   applyWaterSourceReview matches exactly in place of the baseline. A pond the record merged into another is drawn
   as part of that pond, at its level: it is written `mergedInto` that pond and matched no more.

   The September evidence (baselines, controls, levels) is not touched. It refuses: a pond whose seed the record
   does not name; a piece some layout does not draw, or draws at another index or ring; a merge into a pond at
   another level. Without --write it says what it would write. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readPack, inflateStream } from '../../packages/course-pack/lib.mjs';
import { ringKey } from '../../packages/course-pack/traced-water.mjs';
import { ringFingerprint } from '../../apps/golf/src/engine/scenery/johannesberg-water.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const REVIEW = 'johannesbergbuild/mapping/water-source-review.json';
const RECORD = 'geo_data/course-v2/johannesberg/water/traced-water.json';
const read = file => JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8'));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const review = read(REVIEW), record = read(RECORD);
const water = Object.fromEntries(review.courseSlugs.map(slug => [slug,
  JSON.parse(inflateStream(readPack(fs.readFileSync(path.join(ROOT, `apps/golf/public/courses/${slug}/pack.bin`))).sv)).water]));

/** A pond's trace in one layout: the traced body, its pieces, or the body it was merged into. */
function traceOf(source, slug) {
  const key = ringKey(source.baseline.ring);
  const body = record.bodies.find(b => b.status === 'traced' && b.layouts?.[slug]?.seedKey === key);
  if (body) {
    const layout = body.layouts[slug];
    return { body: body.id, rings: [layout.ring, ...(layout.parts ?? []).map(part => part.ring)] };
  }
  const merged = (record.untraced ?? []).find(b => b.status === 'merged' && b.layouts?.[slug]?.seedKey === key);
  if (merged) return { body: merged.id, merged: merged.into };
  throw new Error(`${source.id}: ${slug} has no traced body seeded with its baseline ring (${key}); trace the ground first`);
}

const bodies = review.bodies.map(source => {
  const { traced: _t, mergedInto: _m, ...september } = source;
  const [first, ...others] = review.courseSlugs.map(slug => traceOf(september, slug));
  for (const other of others) if (!same(other, first)) throw new Error(`${source.id}: the layouts trace it differently`);
  if (first.merged) {
    const into = review.bodies.find(b => traceOf(b, review.courseSlugs[0]).body === first.merged);
    if (!into) throw new Error(`${source.id}: merged into ${first.merged}, which the review does not hold`);
    if (into.levelRH2000Metres !== september.levelRH2000Metres) throw new Error(`${source.id}: merged into ${into.id}, at another level`);
    return { ...september, mergedInto: into.id, traced: { body: first.body, merged: first.merged } };
  }
  const pieces = first.rings.map(ring => {
    const at = review.courseSlugs.map(slug => water[slug].findIndex(w => same(w.ring, ring)));
    if (at.some(i => i < 0) || at.some(i => i !== at[0])) throw new Error(`${source.id}: a piece of ${first.body} is drawn at ${at.join(', ')} in ${review.courseSlugs.join(', ')}`);
    return { packIndex: at[0], fingerprint: ringFingerprint(ring) };
  });
  return { ...september, traced: { body: first.body, pieces } };
});

const next = { ...review, tracedWater: { record: RECORD, pinnedOn: '2026-12-05',
  about: 'Each pond is drawn with its trace (traced.pieces: the index every layout draws each piece at, and its ring\'s fingerprint), matched in place of its baseline; the baseline, controls and levels are the September review\'s. A pond merged into another (mergedInto) is drawn as part of it, at its level.' },
bodies };
for (const b of bodies) console.log(b.id.padEnd(22), b.mergedInto ? `merged into ${b.mergedInto} (${b.traced.body} -> ${b.traced.merged})`
  : `${b.traced.body}, pieces at ${b.traced.pieces.map(p => p.packIndex).join(', ')} (was ${b.packIndex})`);
if (process.argv.includes('--write')) {
  fs.writeFileSync(path.join(ROOT, REVIEW), JSON.stringify(next, null, 2) + '\n');
  console.log(`wrote ${REVIEW}`);
}
