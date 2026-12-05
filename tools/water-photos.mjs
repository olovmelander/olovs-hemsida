#!/usr/bin/env node
/* The 4-band photos a ground's water is traced from, for a ground that has none (5 December 2026).

   node --env-file=<checkout>/.env tools/water-photos.mjs --ground <id> [--years 2025,2021] [--dry-run]

   tools/water-trace.mjs reads every photo year a ground's acquisition records name (R, G, B and near infrared).
   Ängsö, Bro Hof, Tjusta, Upsala and Visby fetched theirs for pipeline v2's looks, each with an intake of its own
   (<build>/run-ortho-intake.mjs). The grounds built before that have none. This is the same intake for any of them:

   - THE BOX is the ground's play, as its published packs draw it (every hole's line, green and tees), with
     `marginMetres` round it: the water beside play, and the bank behind it;
   - THE FLIGHTS are Lantmäteriet's orthophoto collections (STAC, `orto-<region>2-<year>`: o2, u2, k2, n2; open)
     with the near infrared
     that cover the whole box, newest first, `years` of them: the newest decides an outline, and an older year fills
     what it cannot see and says when the water stood otherwise;
   - THE PIXELS are read from the flights' COGs by packages/course-geo/intake/acquire-ortho-windows.py (credentials
     from the environment, never logged), into the ground's first build's ignored cache/ortho/<year>/; the records
     (sizes, checksums, capture times) go to geo_data/course-v2/<ground>/acquisition/orthophoto-water-<year>.json.

   The photos are for offline measurement and review only, never published as runtime textures. */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { STAC_ENDPOINTS, projectedBbox, stacSearch, summarizeFeature } from '../packages/course-geo/acquisition/stac.mjs';
import { sweref99TmToLatLon } from '../packages/course-geo/chmv2/projection.mjs';
import { PIXI } from '../packages/course-geo/toolchain/mapping-environment.mjs';
import { groundFrames, packVectors } from './water-trace.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(ROOT, 'apps/golf/public');
const pub = relative => JSON.parse(fs.readFileSync(path.join(PUBLIC, relative), 'utf8'));

export const WATER_PHOTOS = Object.freeze({
  marginMetres: 250,      // round the play: a pond beside a hole and the bank behind it
  years: 3,               // flights, newest first
  maxMegapixels: 80,      // a window larger than this is read in strips (the acquirer's own limit)
});

/** The ground's play in EPSG:3006: every hole's line, green and tees in every published layout, with the margin. */
export function playBox(groundId) {
  const entries = pub('courses/v2-index.json').courses.filter(entry => entry.groundId === groundId);
  if (!entries.length) throw new Error(`${groundId}: no published layout`);
  const ground = pub(pub(entries[0].manifest.url).groundManifest.url);
  const frames = groundFrames(groundId, ground);
  const layouts = pub('courses/index.json').courses;
  let box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { slug } of entries) {
    const meta = layouts.find(course => course.slug === slug);
    if (!meta) continue;
    for (const hole of packVectors(meta.packUrl).holes ?? []) {
      for (const p of [...(hole.line ?? []), ...(hole.green?.ring ?? []), ...(hole.tees?.pads ?? []).flatMap(pad => pad.ring ?? [])]) {
        const [e, n] = frames.toEN(p[0], p[1]);
        box = [Math.min(box[0], e), Math.min(box[1], n), Math.max(box[2], e), Math.max(box[3], n)];
      }
    }
  }
  if (!Number.isFinite(box[0])) throw new Error(`${groundId}: its packs draw no holes`);
  const m = WATER_PHOTOS.marginMetres;
  return [Math.floor(box[0] - m), Math.floor(box[1] - m), Math.ceil(box[2] + m), Math.ceil(box[3] + m)];
}

const season = capturedAt => {
  const month = +String(capturedAt).slice(5, 7);
  return month <= 4 ? 'leaf-off' : month === 5 ? 'leaf-out' : month <= 8 ? 'leaf-on' : 'autumn';
};

/** The flights with the near infrared that cover the whole box, newest first: one collection a year. */
export async function flights(box) {
  const corners = [[box[0], box[1]], [box[2], box[1]], [box[0], box[3]], [box[2], box[3]]].map(([e, n]) => sweref99TmToLatLon(e, n));
  const lat = corners.map(c => c.latitude ?? c[0]), lon = corners.map(c => c.longitude ?? c[1]);
  const wgs = [Math.min(...lon) - 0.01, Math.min(...lat) - 0.01, Math.max(...lon) + 0.01, Math.max(...lat) + 0.01];
  const features = await stacSearch(STAC_ENDPOINTS.imagery, { bbox: wgs });
  const by = new Map();
  for (const f of features) {
    if (!/^orto-[a-z]2-\d{4}$/.test(f.collection)) continue;   // the yearly flights of every region (o2, u2, k2, n2)
    const b = projectedBbox(f), s = summarizeFeature(f);
    if (!b || b[2] <= box[0] || b[0] >= box[2] || b[3] <= box[1] || b[1] >= box[3] || s.spectralType !== 'rgbi') continue;
    if (!by.has(f.collection)) by.set(f.collection, []);
    by.get(f.collection).push({ id: s.id, collection: f.collection, capturedAt: s.capturedAt, projBbox: s.projBbox, resolutionMetres: s.resolutionMetres,
      spectral: s.spectralType, assets: { data: { href: s.assets.data?.href, bytes: s.assets.data?.bytes, sha256: s.assets.data?.sha256 } } });
  }
  /* a flight is used only if its tiles cover the whole box: a strip of one year beside another is two exposures */
  const covers = items => {
    const step = 50;
    for (let e = box[0]; e <= box[2]; e += step) for (let n = box[1]; n <= box[3]; n += step) {
      if (!items.some(i => e >= i.projBbox[0] && e <= i.projBbox[2] && n >= i.projBbox[1] && n <= i.projBbox[3])) return false;
    }
    return true;
  };
  return [...by].filter(([, items]) => covers(items)).map(([collection, items]) => ({
    collection, year: +collection.slice(-4), items, resolutionMetres: Math.min(...items.map(i => i.resolutionMetres ?? 0.25)),
    capturedAt: items.map(i => i.capturedAt).sort().at(-1),
  })).sort((a, b) => b.year - a.year);
}

/** The box in strips the acquirer reads at once. */
export function strips(box, res) {
  const pixels = ((box[2] - box[0]) / res) * ((box[3] - box[1]) / res) / 1e6;
  const count = Math.max(1, Math.ceil(pixels / (WATER_PHOTOS.maxMegapixels * 0.9)));
  const height = (box[3] - box[1]) / count;
  return Array.from({ length: count }, (_, i) => [box[0], Math.round(box[1] + i * height), box[2], Math.round(box[1] + (i + 1) * height)]);
}

/* a worktree has no mapping environment of its own: the checkout it was made from does */
function pixiRoot() {
  const installed = root => fs.existsSync(path.join(root, 'packages/course-geo/toolchain/.pixi/envs/mapping/conda-meta'));
  if (installed(ROOT)) return ROOT;
  const git = spawnSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: ROOT, encoding: 'utf8' });
  const main = git.status === 0 ? path.dirname(git.stdout.trim()) : ROOT;
  return installed(main) ? main : ROOT;
}

async function main() {
  const argv = process.argv.slice(2);
  const arg = name => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : null; };
  const groundId = arg('ground');
  if (!groundId) throw new Error('usage: node --env-file=<checkout>/.env tools/water-photos.mjs --ground <id> [--years 2025,2021] [--dry-run]');
  const card = JSON.parse(fs.readFileSync(path.join(ROOT, 'course-workflows', groundId, 'ground.json'), 'utf8'));
  const build = card.routings?.[0]?.build;
  if (!build) throw new Error(`${groundId}: its card names no build`);
  const box = playBox(groundId);
  const found = await flights(box);
  const wanted = arg('years') ? found.filter(f => arg('years').split(',').map(Number).includes(f.year)) : found.slice(0, WATER_PHOTOS.years);
  console.log(`${groundId}: box ${box.join(',')} (${((box[2] - box[0]) / 1000).toFixed(1)} x ${((box[3] - box[1]) / 1000).toFixed(1)} km); flights covering it: ${found.map(f => `${f.year} (${f.resolutionMetres} m, ${String(f.capturedAt).slice(0, 10)})`).join(', ')}`);
  if (!wanted.length) throw new Error(`${groundId}: no flight with the near infrared covers the play`);
  for (const flight of wanted) {
    const cache = path.join(build, 'cache/ortho');
    const windows = strips(box, flight.resolutionMetres).map((b, i, all) => `${all.length > 1 ? `water-${i + 1}` : 'water'}-${flight.year}:${b.join(',')}:${flight.resolutionMetres}:${flight.year}:${season(flight.capturedAt)}`);
    console.log(`${flight.year}: ${windows.length} window${windows.length > 1 ? 's' : ''} at ${flight.resolutionMetres} m, ${season(flight.capturedAt)}`);
    if (argv.includes('--dry-run')) continue;
    fs.mkdirSync(path.join(ROOT, cache, String(flight.year)), { recursive: true });
    const discovery = path.join(cache, `stac-${flight.collection}.json`);
    fs.writeFileSync(path.join(ROOT, discovery), JSON.stringify({ groundId, observedOn: new Date().toISOString().slice(0, 10), source: `${STAC_ENDPOINTS.imagery}search`,
      orthophoto: { collection: flight.collection, resolutionMetres: flight.resolutionMetres, items: flight.items } }, null, 1) + '\n');
    const run = spawnSync(PIXI, ['run', '--manifest-path', path.join(pixiRoot(), 'packages/course-geo/toolchain/pixi.toml'), '-e', 'mapping', '--frozen', 'python',
      path.join(ROOT, 'packages/course-geo/intake/acquire-ortho-windows.py'), '--ground', groundId, '--discovery', discovery,
      '--out-dir', path.join(cache, String(flight.year)), '--acquisition-out', `geo_data/course-v2/${groundId}/acquisition/orthophoto-water-${flight.year}.json`,
      '--max-megapixels', String(WATER_PHOTOS.maxMegapixels), ...windows.flatMap(w => ['--window', w])], { cwd: ROOT, stdio: 'inherit', env: process.env });
    if (run.status !== 0) throw new Error(`${groundId} ${flight.year}: the acquirer stopped (${run.status})`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error(error.message); process.exit(1); });
}
