/* A full course atlas is too large for the phone map. Keep only the measured
   near-play tree positions rejected by the detailed atlas, apron or grounds,
   and every tree standing in a club building's footprint, near play or not.
   The map uses this record while it draws the same pack and vegetation tiles. */
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { checkGroundQuality } from './check-course-quality.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export function treePlacementRecord({ inputs, differences, seats = [] }) {
  const exclude = {}, seated = {};
  // A seated tree: the map drew it at its crown's centre, the detailed planter
  // beside the played ground it leans over. The record moves the map's tree to
  // the same seat (map-trees.mjs seatFor) instead of omitting it.
  const key = (tile, [x, z]) => `${tile}/${Math.fround(x)},${Math.fround(z)}`;
  const origins = new Set(seats.map(s => key(s.tile, s.at)));
  const seatsAt = new Set(seats.map(s => key(s.tile, s.seat)));
  for (const s of seats) (seated[s.tile] ??= []).push([...s.at, ...s.seat]);
  for (const tree of differences) {
    if (tree.mode === 'map only or different height/species' && origins.has(key(tree.tile, tree.at))) continue;
    if (tree.mode === 'detailed only or different height/species' && seatsAt.has(key(tree.tile, tree.at))) continue;
    if (tree.mode !== 'map only or different height/species' ||
        !/^(?:detailed atlas |detailed green or tee apron$|campus exclusion |photographic mowing mask$)/.test(tree.reason)) {
      throw new Error(`${tree.id} at ${tree.at}: ${tree.reason ?? tree.mode}; cannot resolve this difference by omitting a map tree`);
    }
    (exclude[tree.tile] ??= []).push(tree.at);
  }
  for (const rows of [...Object.values(exclude), ...Object.values(seated)]) rows.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return { version: 1, inputs, exclude, ...(seats.length ? { seats: seated } : {}) };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), groundId = args[args.indexOf('--ground') + 1];
  const root = args.includes('--public-root') ? args[args.indexOf('--public-root') + 1] : path.join(ROOT, 'apps/golf/public');
  if (!args.includes('--ground') || !groundId || groundId.startsWith('--') || !root || root.startsWith('--'))
    throw new Error('Usage: bake-map-tree-placement.mjs --ground <id> [--public-root <dir>] [--check]');
  const publicRoot = path.resolve(root);
  const { summary } = checkGroundQuality({ groundId, publicRoot, deriveTreePlacement: true });
  const files = summary.courses.map(course => {
    if (!course.drawProof?.trees) throw new Error(`${course.slug}: missing detailed/map tree comparison`);
    const record = treePlacementRecord(course.drawProof.trees);
    return { file: path.join(publicRoot, 'models/map-tree-placement', course.slug + '.json'),
      contents: JSON.stringify(record) + '\n', slug: course.slug, count: Object.values(record.exclude).flat().length,
      seated: course.drawProof.trees.seats ?? [] };
  });
  if (!files.length) throw new Error(`${groundId}: no routing with tree placement data`);
  for (const { file, contents, slug, count, seated } of files) {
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
    const inPlace = seated.filter(s => Math.fround(s.seat[0]) === s.at[0] && Math.fround(s.seat[1]) === s.at[1]).length;
    console.log(`${slug}: ${count} map trees excluded by the detailed planter (near play, or standing in a club building), ${seated.length - inPlace} stood beside the played ground they lean over, ${inPlace} where measured on ground the course keeps`);
  }
}
