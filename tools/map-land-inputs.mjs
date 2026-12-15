import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { digest, hashObject, importClosure } from '../packages/course-workflow/io.mjs';
import { literalSpan } from '../packages/course-workflow/ground-card.mjs';
import { MAP_GROUND_FRAMES } from '../apps/golf/src/map/map-frames.mjs';

const FRAMES = 'apps/golf/src/map/map-frames.mjs';
const JOHANNESBERG = 'apps/golf/src/engine/scenery/johannesberg-water.mjs';
const HELPERS = 'tools/map-land-inputs.mjs';
const recipeFiles = (root, groundId) => importClosure(root, ['tools/bake-map-land.mjs'], {
  skip: (_, file) => file === HELPERS || file === JOHANNESBERG && groundId !== 'johannesberg',
});
/* The bake's code every ground runs: its recipe less what names one ground's own (Johannesberg's water review,
   each ground's frame). An edit to one of these moves a ground's pictures by a rule every course shares. */
export function sharedLandFiles(root) {
  return recipeFiles(root, null).filter(file => file !== FRAMES && file !== JOHANNESBERG);
}
export function landRecipe(root, groundId) {
  const files = recipeFiles(root, groundId);
  return hashObject(files.map(file => {
    let text = fs.readFileSync(path.join(root, file), 'utf8').replaceAll('\r\n', '\n');
    if (file === FRAMES) {
      const { start, end } = literalSpan(text, 'MAP_GROUND_FRAMES');
      text = text.slice(0, start) + JSON.stringify(MAP_GROUND_FRAMES[groundId]) + text.slice(end);
    }
    return [file, digest(text)];
  }));
}

/* Check the content addresses before accepting a cache hit. The ground manifest
   also binds the grid, origin, tile bounds, object layers and order of tiles. */
export function landInputs({ root, publicRoot, groundId, entries, layouts, ground, groundRef }) {
  const checked = new Set(), verify = ref => {
    if (!ref) return;
    const key = ref.url + '#' + ref.sha256;
    if (checked.has(key)) return;
    const bytes = fs.readFileSync(path.join(publicRoot, ref.url));
    if (bytes.length !== ref.bytes || digest(bytes) !== ref.sha256) throw new Error(`${ref.url}: input bytes differ from published reference`);
    checked.add(key);
  };
  verify(groundRef);
  for (const tile of ground.tiles) {
    verify(tile.layers.terrain);
    if (tile.lod === 0) verify(tile.layers.stands);
  }
  const courses = entries.map(({ slug, manifest }) => {
    verify(manifest);
    const meta = layouts.find(c => c.slug === slug);
    verify({ url: meta.packUrl, bytes: meta.bytes, sha256: meta.sha256 });
    verify(meta.landcover); verify(meta.surroundings);
    return [slug, meta.sha256, meta.landcover?.sha256 ?? null, meta.surroundings?.sha256 ?? null];
  });
  return hashObject({ version: 1, ground: groundRef.sha256, courses, recipe: landRecipe(root, groundId) });
}

export function currentLand(publicRoot, row, inputs, receipt) {
  if (!row || inputs !== receipt?.inputs || hashObject(row) !== receipt.row) return false;
  for (const ref of [row.water, row.forest, row.shores?.picture, row.shores?.lakes].filter(Boolean)) {
    const file = path.join(publicRoot, ref.file);
    if (!fs.existsSync(file)) return false;
    const bytes = fs.readFileSync(file);
    if (bytes.length !== ref.bytes || digest(bytes) !== ref.sha256) return false;
  }
  return true;
}

export function atomicBytes(file, bytes) {
  if (fs.existsSync(file) && Buffer.from(bytes).equals(fs.readFileSync(file))) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.' + randomUUID() + '.tmp';
  try { fs.writeFileSync(tmp, bytes); fs.renameSync(tmp, file); }
  finally { fs.rmSync(tmp, { force: true }); }
}

/* The expensive calculations overlap freely. Serialize the short publication
   and reread the current catalogue under the lock so other grounds survive. */
export async function publishLand({ catalogFile, rows, receiptsDir, lod, retired = [] }) {
  if (!rows.length && !retired.length) return;
  const lock = catalogFile + '.lock';
  for (let attempt = 0; ; attempt++) {
    try { fs.writeFileSync(lock, String(process.pid), { flag: 'wx' }); break; }
    catch (error) {
      if (error.code !== 'EEXIST') throw error;
      if (attempt === 100) throw new Error(`${lock}: map-land publication locked. Retry after the holder exits; remove an orphaned lock left by an interrupted publisher.`);
      await new Promise(resolve => setTimeout(resolve, 50));
    }
  }
  try {
    const previous = fs.existsSync(catalogFile) ? JSON.parse(fs.readFileSync(catalogFile)) : { version: 1, lod, grounds: {} };
    for (const id of retired) delete previous.grounds[id];
    for (const { id, row } of rows) previous.grounds[id] = row;
    previous.grounds = Object.fromEntries(Object.entries(previous.grounds).sort(([a], [b]) => a.localeCompare(b)));
    atomicBytes(catalogFile, JSON.stringify(previous, null, 1) + '\n');
    for (const { id, row, inputs } of rows) {
      atomicBytes(path.join(receiptsDir, id + '.json'), JSON.stringify({ inputs, row: hashObject(row) }, null, 1) + '\n');
    }
    for (const id of retired) fs.rmSync(path.join(receiptsDir, id + '.json'), { force: true });
  } finally { fs.unlinkSync(lock); }
}
