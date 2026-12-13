#!/usr/bin/env node
/* Johannesberg's ground-surface review (ground-surface-review.json), carried in both course models.

   node johannesbergbuild/mapping/apply-ground-surface-review.mjs [--write]

   Run after reconcile.mjs and tools/build-nine.mjs, before the models are migrated and packed. The review
   replaces the September builder's solid fills off the 2025 photo: the 1.7 ha works yard round both barns,
   most of it meadow, becomes the three gravel surfaces the photo shows (mapped features), and the rock
   rings become the outcrops it shows. Until 13 December only the detailed player applied it, at boot
   (applyGroundSurfaceReview), and the map painted the September yard as one grey rectangle (the first
   blind look of 13 December). Carried in the models, both modes read the reviewed ground from the pack,
   and the boot only checks that the pack carries it.

   The function and its refusals are the player's own: a model whose yard or rock is neither the review's
   baseline nor its result is refused. Without --write it says what it would change. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyGroundSurfaceReview } from '../../apps/golf/src/engine/scenery/johannesberg-ground-surfaces.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MODELS = ['johannesbergbuild/course-model.json', 'johannesberg9build/course-model.json'];
const write = process.argv.includes('--write');

for (const file of MODELS) {
  const raw = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const model = JSON.parse(raw);
  const before = JSON.stringify(model);
  const stamp = applyGroundSurfaceReview(model, { origin: model.origin, mPerLon: model.mPerLon });
  const after = JSON.stringify(model);
  if (after === before) { console.log(`${file}: carries ${stamp.id}`); continue; }
  console.log(`${file}: ${write ? 'applied' : 'would apply'} ${stamp.id} (${stamp.rockSurfaces} rock, ${stamp.hardstandingSurfaces} gravel surfaces; the September yard removed)`);
  if (write) fs.writeFileSync(path.join(ROOT, file), after + (raw.endsWith('\n') ? '\n' : ''));
}
