/* A full course atlas is too large for the phone map. Keep only the measured
   near-play tree positions rejected by the detailed atlas, apron or grounds.
   The map uses this record while it draws the same pack and vegetation tiles. */
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { checkGroundQuality } from './check-course-quality.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export function treePlacementRecord({ inputs, differences }) {
  const exclude = {};
  for (const tree of differences) {
    if (tree.mode !== 'map only or different height/species' ||
        !/^(?:detailed atlas |detailed green or tee apron$|campus exclusion |photographic mowing mask$)/.test(tree.reason)) {
      throw new Error(`${tree.id} at ${tree.at}: ${tree.reason ?? tree.mode}; cannot resolve this difference by omitting a map tree`);
    }
    (exclude[tree.tile] ??= []).push(tree.at);
  }
  for (const pairs of Object.values(exclude)) pairs.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return { version: 1, inputs, exclude };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), groundId = args[args.indexOf('--ground') + 1];
  if (!args.includes('--ground') || !groundId) throw new Error('Usage: bake-map-tree-placement.mjs --ground <id> [--check]');
  const publicRoot = path.join(ROOT, 'apps/golf/public');
  const { summary } = checkGroundQuality({ groundId, publicRoot, deriveTreePlacement: true });
  const files = summary.courses.map(course => {
    if (!course.drawProof?.trees) throw new Error(`${course.slug}: missing detailed/map tree comparison`);
    const record = treePlacementRecord(course.drawProof.trees);
    return { file: path.join(publicRoot, 'models/map-tree-placement', course.slug + '.json'),
      contents: JSON.stringify(record) + '\n', slug: course.slug, count: course.drawProof.trees.differences.length };
  });
  if (!files.length) throw new Error(`${groundId}: no routing with tree placement data`);
  for (const { file, contents, slug, count } of files) {
    const unchanged = fs.existsSync(file) && fs.readFileSync(file, 'utf8') === contents;
    if (!unchanged) {
      if (args.includes('--check')) throw new Error(`${file}: regenerate from the current detailed planter`);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const tmp = file + '.' + randomUUID() + '.tmp';
      try {
        fs.writeFileSync(tmp, contents);
        fs.renameSync(tmp, file);
      } finally { fs.rmSync(tmp, { force: true }); }
    }
    console.log(`${slug}: ${count} measured near-play map trees excluded by the detailed planter`);
  }
}
