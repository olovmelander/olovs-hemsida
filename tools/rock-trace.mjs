#!/usr/bin/env node
/* A ground's rock beside play, traced from its photos and its laser (14 December 2026, owner request: "how do we
   get the rock formations to be seen on the detailed 3d and light 3d?", then "Rock with boulders", and "If you find
   a good way for that we need to be able to trace and have it in the pipeline etc.").

   node tools/rock-trace.mjs --ground <id> [--photos-root <checkout with the private caches>] [--laser-root <checkout with the tree cache's COPC>] [--out <dir>]
                                                       trace; sheets and blind sheets in --out
   node tools/rock-trace.mjs --ground <id> --record --reviewer "<who, on what>"     the look, recorded: the record
   node tools/rock-trace.mjs --ground <id> --second <verdicts.json>                 the blind look (ring-reviewer)
   node tools/rock-trace.mjs --ground <id> --resolve <sheet>="why" | --fault <sheet>="what"   its doubts answered
   node tools/rock-trace.mjs --ground <id> --check [--looked]   the record holds (--looked: before the packs)

   Rock was grey ground paint, where a builder had drawn it (Johannesberg's nine islands, Ängsö's five), and nothing
   stood on it: a blind reviewer read Johannesberg's islands as "a flat, smeared grey patch with no relief". This
   traces it as the water is traced: the photos decide where bare rock shows (grey and bare in every leaf-on year,
   calibrated on the ground's own turf and ways), the laser gives a stone its height where it measures one, and the
   ground mapped as something else is never rock. packages/course-geo/mapping/trace-rock.py does the photo work and
   says how; this file gathers the job from the published ground, turns the result into each layout's frame, and
   keeps the looks. What the looks find is not rock (a yard's stacks, a burn heap) goes in the ground's decisions,
   geo_data/course-v2/<ground>/rock/rock-decisions.json `notRock` (rockDecisionsOf), and is dry ground to the trace.

   THE RECORD (geo_data/course-v2/<ground>/rock/traced-rock.json) holds the rock areas and the stones, in EPSG:3006
   and in each layout's frame, the calibration, and two looks kept sheet by sheet (a sheet is a 128 m tile with rock
   beside play): the first look, and the blind second look by the ring reviewer, whose doubts bind. A trace that
   moves a tile's rock owes a look at that tile only. Every pack takes the record in compile-pack.mjs
   (traced-rock.mjs): its areas are the layout's rock, and its stones stand in both modes. The builder's own rock
   that no traced area holds is kept as it was. */
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { groundFrames, groundPhotos, packVectors } from './water-trace.mjs';
import { waterDryGround } from '../apps/golf/src/engine/water-reach.mjs';
import { mappedLineHalfWidth } from '../apps/golf/src/engine/surface-features.mjs';
import { PIXI } from '../packages/course-geo/toolchain/mapping-environment.mjs';
import { compilePack } from '../packages/course-pack/compile-pack.mjs';
import { readPack, inflateStream } from '../packages/course-pack/lib.mjs';
import { carrySecondLook, keepUnnamedSheets, secondLook, secondLookErrors } from '../packages/course-geo/mapping/ring-review.mjs';
import { tracedRockPath, tracedRockFor, packRockOf } from '../packages/course-pack/traced-rock.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(ROOT, 'apps/golf/public');
const json = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const pub = file => json(path.join(PUBLIC, file));
const sha256 = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const r2 = v => Math.round(v * 100) / 100;

/* Where rock is traced: within this of a hole line, its stones within the trees' near zone (90 m). */
export const ROCK_TRACE = Object.freeze({ rockMetres: 110, stoneMetres: 90, tileMetres: 128 });

/** Each layout's vectors as its builder's model compiles them, without any traced rock: the seeds are the
 * builder's, never the published pack's (which draws the trace it was emitted with). */
export function groundLayouts(groundId, buildRoot = ROOT) {
  const entries = pub('courses/v2-index.json').courses.filter(entry => entry.groundId === groundId);
  if (!entries.length) throw new Error(`${groundId}: no published layout`);
  const ground = pub(pub(entries[0].manifest.url).groundManifest.url);
  const frames = groundFrames(groundId, ground);
  const cardFile = path.join(ROOT, 'course-workflows', groundId, 'ground.json');
  const card = fs.existsSync(cardFile) ? json(cardFile) : null;
  const layouts = entries.map(({ slug }) => {
    const build = card?.routings?.find(l => l.slug === slug)?.build;
    const modelFile = build && path.join(buildRoot, build, 'course-model.json');
    if (!modelFile || !fs.existsSync(modelFile)) throw new Error(`${groundId}: ${slug}'s builder model is not named by its card (course-workflows/${groundId}/ground.json routings[].build)`);
    const model = json(modelFile);
    const heightfields = json(path.join(buildRoot, build, 'heightfields.json'));
    const vectors = JSON.parse(inflateStream(readPack(compilePack({ model, heightfields, slug })).sv));
    return { slug, build, model, vectors };
  });
  return { ground, frames, layouts };
}

const ringOf = item => (Array.isArray(item) ? item : item?.ring);
const boxOf = pts => pts.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [Infinity, Infinity, -Infinity, -Infinity]);
const segDist = (px, py, [ax, ay], [bx, by]) => {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
};
const lineDist = (x, y, line) => { let best = Infinity; for (let i = 1; i < line.length; i++) best = Math.min(best, segDist(x, y, line[i - 1], line[i])); return best; };

/** The job the photo tool reads: photos, tiles beside play, the hole lines, the ground mapped as something else,
 * the ground's own turf and ways for the calibration, the builder's rock, and the laser's ground where cached. */
export async function rockJob(groundId, { photosRoot, laserRoot, out }) {
  const { ground, frames, layouts } = groundLayouts(groundId);
  const en = ring => ring.map(([x, z]) => frames.toEN(x, z).map(r2));
  const lines = [], practice = [], dryAreas = [], dryLines = [], buildings = [], water = [], ditches = [], turf = [], bareAreas = [], bareLines = [], seeds = [];
  /* each list once over the layouts: a ring two layouts share is one ring (and a way is both dry and a bare reference) */
  const seen = new Map();
  const once = (list, value) => {
    const key = JSON.stringify(value);
    if (!seen.has(list)) seen.set(list, new Set());
    if (!seen.get(list).has(key)) { seen.get(list).add(key); list.push(value); }
  };
  for (const { slug, model, vectors } of layouts) {
    for (const hole of vectors.holes ?? []) if (hole.line?.length >= 2) once(lines, en(hole.line));
    /* play is the practice ground too, as the trees' near zone is: the range and the practice greens (Tjusta's
       outcrop island between its range and its practice green, the blind look of 14 December) */
    const sc = vectors.scenery ?? {};
    const range = Array.isArray(sc.range?.[0]?.[0]) ? sc.range : Array.isArray(sc.range) && sc.range.length ? [sc.range] : [];
    for (const item of [...range, ...(sc.practiceGreens ?? [])]) { const ring = ringOf(item); if (ring?.length >= 3) once(practice, en(ring)); }
    const dry = waterDryGround(vectors);
    for (const { ring } of dry.areas) once(dryAreas, { ring: en(ring) });
    /* and the ground mapped bare that is not rock: sand (a pit, a heap, open sand) and farmland ploughed bare */
    for (const item of vectors.veg?.sand ?? []) { const ring = ringOf(item); if (ring?.length >= 3) once(dryAreas, { ring: en(ring) }); }
    const yards = vectors.surround?.yard;
    for (const item of Array.isArray(yards) && !Number.isFinite(yards[0]?.[0]) ? yards : yards ? [yards] : []) {
      const ring = ringOf(item);
      if (ring?.length >= 3) once(dryAreas, { ring: en(ring) });
    }
    for (const item of vectors.infra?.landuse ?? []) {
      const ring = ringOf(item);
      if (ring?.length >= 3 && /farmland|farmyard|allotments|construction/.test(item.kind ?? item.landuse ?? '')) once(dryAreas, { ring: en(ring) });
    }
    /* a road keeps a wider margin than a path, whatever width it is tagged with (its shoulder; Tjusta's public road,
       tagged 4 m wide and mapped 1.5 m off its asphalt, was traced along its shoulder) */
    const roadLines = new Set((vectors.infra?.roads ?? []).map(road => JSON.stringify(road.line)));
    for (const { line, half } of dry.lines) once(dryLines, { line: en(line), half, ...(roadLines.has(JSON.stringify(line)) ? { road: true } : {}) });
    /* a bridge's or a pier's deck is as grey as rock (the white footbridge between Johannesberg's ponds) */
    for (const item of [...(vectors.infra?.bridges ?? []), ...(vectors.infra?.piers ?? [])]) {
      const ring = ringOf(item);
      if (ring?.length >= 3 && Array.isArray(ring[0])) once(dryAreas, { ring: en(ring) });
      else if (item?.line?.length >= 2) once(dryLines, { line: en(item.line), half: mappedLineHalfWidth(item, 1.5) });
    }
    /* the bare reference is open hard ground: car parks (below) and roads. A track is often grass and a path runs
       under crowns, and with them a summer photo's ways read as green as its turf (Tjusta and Johannesberg, 2025) */
    for (const road of vectors.infra?.roads ?? []) if (road.line?.length >= 2) {
      const half = mappedLineHalfWidth(road, road.kind === 'trunk' ? 8 : /gravel|compacted|ground|unpaved/.test(road.surface || '') ? 2.4 : 3);
      once(bareLines, { line: en(road.line), half });
    }
    for (const w of vectors.water ?? []) if (!w.stream && w.ring?.length >= 3) once(water, en(w.ring));
    /* a ditch's or a stream's line: its channel is never rock, and flat bare ground along it is its bank (the spoil of
       its cleaning, Tjusta 14 December), not an outcrop */
    for (const stream of vectors.streams ?? []) if (stream?.line?.length >= 2) once(ditches, { line: en(stream.line), half: Math.max(0.5, (Number.isFinite(stream.w) ? stream.w : 1) / 2) });
    for (const hole of vectors.holes ?? []) {
      if (hole.green?.ring?.length >= 3) once(turf, en(hole.green.ring));
      for (const ring of hole.fairway?.rings ?? []) if (ring?.length >= 3) once(turf, en(ring));
      for (const pad of hole.tees?.pads ?? []) if (pad.ring?.length >= 3) once(turf, en(pad.ring));
    }
    for (const lot of vectors.infra?.parking ?? []) if (lot.ring?.length >= 3) once(bareAreas, en(lot.ring));
    /* a building's eaves, walls and the shade at its foot are never rock: the photo tool keeps a margin round each */
    for (const building of vectors.infra?.buildings ?? []) if (building.ring?.length >= 3) once(buildings, en(building.ring));
    (model.vegetation?.rock ?? []).forEach((item, index) => {
      const ring = ringOf(item);
      if (!(ring?.length >= 3)) return;
      const enRing = en(ring);
      if (seeds.some(s => JSON.stringify(s.ring) === JSON.stringify(enRing))) { seeds.find(s => JSON.stringify(s.ring) === JSON.stringify(enRing)).layouts[slug] = index; return; }
      seeds.push({ id: `${groundId}-seed${String(seeds.length + 1).padStart(2, '0')}`, ring: enRing, layouts: { [slug]: index } });
    });
  }
  /* the ground's own judgement: what the looks found is not rock */
  const notRock = (rockDecisionsOf(groundId).notRock ?? []).map(d => ({ id: d.id, ring: d.ring }));
  for (const { ring } of notRock) once(dryAreas, { ring });
  const photos = groundPhotos(groundId, [photosRoot, ROOT].filter(Boolean));
  if (!photos.length) throw new Error(`${groundId}: no 4-band photo found under ${photosRoot ?? ROOT} (the water tracer's photos, orthophoto-*.json)`);
  /* tiles of 128 m on the EPSG:3006 grid, wherever play's rock zone meets a photo */
  const T = ROCK_TRACE.tileMetres, R = ROCK_TRACE.rockMetres;
  const [w, s, e, n] = boxOf(lines.flat());
  const cover = photos.map(p => p.bounds);
  const tiles = [];
  for (let x = Math.floor((w - R) / T) * T; x < e + R; x += T) for (let y = Math.floor((s - R) / T) * T; y < n + R; y += T) {
    const box = [x, y, x + T, y + T];
    if (!cover.some(b => b[0] < box[2] && box[0] < b[2] && b[1] < box[3] && box[1] < b[3])) continue;
    const cx = x + T / 2, cy = y + T / 2;
    if (!lines.some(line => lineDist(cx, cy, line) <= R + T * 0.71)
      && !practice.some(ring => lineDist(cx, cy, [...ring, ring[0]]) <= R + T * 0.71)) continue;
    tiles.push({ id: `t${x}_${y}`, box });
  }
  const laser = readLaserGround(groundId, [laserRoot, photosRoot, ROOT].filter(Boolean), tiles, out);
  return {
    job: { groundId, out, photos: photos.map(p => ({ id: p.id, year: String(p.year), leafState: p.leafState, file: p.file, bounds: p.bounds, resolution: p.resolution, sha256: p.sha256 })),
      tiles, near: { lines, practice, rockMetres: R, stoneMetres: ROCK_TRACE.stoneMetres }, dry: { areas: dryAreas, lines: dryLines, buildings }, water, ditches,
      reference: { turf, bareAreas, bareLines }, seeds, notRock, laser },
    ground, frames, layouts,
  };
}

/* The laser's ground returns over the tiles, from the ground's tree cache (trees.json cacheDir/copc), written once
   to the output as float32 offsets from the tiles' south-west corner. None, and the stones keep their rule. */
export function readLaserGround(groundId, roots, tiles, out) {
  const configFile = path.join(ROOT, 'course-workflows', groundId, 'trees.json');
  if (!fs.existsSync(configFile) || !tiles.length) return null;
  const config = json(configFile);
  const copcDir = roots.map(root => path.join(root, config.cacheDir, 'copc')).find(dir => fs.existsSync(dir));
  if (!copcDir) return null;
  const [w, s, e, n] = tiles.reduce((b, t) => [Math.min(b[0], t.box[0]), Math.min(b[1], t.box[1]), Math.max(b[2], t.box[2]), Math.max(b[3], t.box[3])], [Infinity, Infinity, -Infinity, -Infinity]);
  const file = path.join(out, 'laser-ground.f32');
  const meta = { file, originEasting: w, originNorthing: s, box: [w, s, e, n], items: config.laser.items };
  const metaFile = file + '.json';
  if (fs.existsSync(file) && fs.existsSync(metaFile) && JSON.stringify(json(metaFile).box) === JSON.stringify(meta.box)
    && json(metaFile).top && fs.existsSync(json(metaFile).top.file)) return { ...meta, ...json(metaFile), file };
  const node = spawnSync(process.execPath, [path.join(ROOT, 'tools/rock-trace-laser.mjs'), JSON.stringify({ copcDir, campaigns: path.join(ROOT, config.laser.campaigns), items: config.laser.items, box: meta.box, out: file })], { stdio: 'inherit' });
  if (node.status !== 0) throw new Error(`${groundId}: the laser's ground could not be read from ${copcDir}`);
  return { ...meta, ...json(metaFile), file };
}

/* Always through pixi (Windows' application control refuses the environment's GDAL run bare). A worktree borrows
   the environment of the checkout whose caches it reads, or BANVY_MAPPING_ROOT's. */
export function mappingPython(photosRoot) {
  const installed = root => root && fs.existsSync(path.join(root, 'packages/course-geo/toolchain/.pixi/envs/mapping/conda-meta'));
  const root = [ROOT, photosRoot, process.env.BANVY_MAPPING_ROOT].find(installed) ?? ROOT;
  return [PIXI, ['run', '--manifest-path', path.join(root, 'packages/course-geo/toolchain/pixi.toml'), '-e', 'mapping', '--frozen', 'python', '-I']];
}

/** A stone in a layout's frame: [x, z, length, width, height, heading], the heading turned into the frame. */
function stoneInFrame(stone, frames) {
  const [x, z] = frames.fromEN(stone.e, stone.n);
  const [x2, z2] = frames.fromEN(stone.e + Math.cos(stone.heading), stone.n + Math.sin(stone.heading));
  return [r2(x), r2(z), stone.length, stone.width, stone.height, Math.round(Math.atan2(z2 - z, x2 - x) * 1000) / 1000];
}

/** The proposal: the trace in EPSG:3006 and in every layout's frame, with the builder's rock no area holds. */
function proposed(groundId, trace, job, frames, layouts) {
  const toPack = ring => ring.map(([e, n]) => frames.fromEN(e, n).map(r2));
  const merged = new Set(trace.areas.flatMap(a => a.seeds));
  const layoutsOut = {};
  for (const { slug } of layouts) {
    const kept = job.seeds.filter(seed => slug in seed.layouts && !merged.has(seed.id)).map(seed => ({ ring: toPack(seed.ring), seed: seed.id }));
    layoutsOut[slug] = {
      areas: [...trace.areas.map(a => ({ ring: toPack(a.ring), ...(a.innerRings.length ? { innerRings: a.innerRings.map(toPack) } : {}) })), ...kept],
      stones: trace.stones.map(stone => stoneInFrame(stone, frames)),
    };
  }
  return {
    schemaVersion: 1, groundId, layouts: Object.keys(layoutsOut),
    rule: { ...ROCK_TRACE, photo: trace.params }, calibration: trace.calibration, newest: trace.newest, usedYears: trace.usedYears,
    photos: job.photos.map(p => ({ id: p.id, year: p.year, leafState: p.leafState, sha256: p.sha256 })),
    laser: job.laser ? { items: job.laser.items, groundReturns: trace.laser?.groundReturns ?? null } : null,
    seeds: trace.seeds, ...(job.notRock?.length ? { notRock: job.notRock.map(d => d.id) } : {}),
    areas: trace.areas, stones: trace.stones, sheets: trace.sheets, byLayout: layoutsOut,
  };
}

async function runTrace(groundId, { photosRoot, laserRoot, out }) {
  fs.mkdirSync(out, { recursive: true });
  const { job, frames, layouts } = await rockJob(groundId, { photosRoot, laserRoot, out });
  const jobFile = path.join(out, 'job.json');
  fs.writeFileSync(jobFile, JSON.stringify(job));
  const [python, pre] = mappingPython(photosRoot);
  const run = spawnSync(python, [...pre, path.join(ROOT, 'packages/course-geo/mapping/trace-rock.py'), jobFile], { stdio: 'inherit', cwd: ROOT });
  if (run.status !== 0) throw new Error(`${groundId}: the rock trace failed`);
  const trace = json(path.join(out, 'trace.json'));
  const proposal = proposed(groundId, trace, job, frames, layouts);
  fs.writeFileSync(path.join(out, 'proposal.json'), JSON.stringify(proposal));
  const record = readRecord(groundId);
  const moved = sheetsToLookAt(proposal, record?.look);
  console.log(JSON.stringify({ groundId, areas: proposal.areas.length, stones: proposal.stones.length, sheets: proposal.sheets.length,
    toLookAt: moved, sheetFolder: path.relative(ROOT, path.join(out, 'sheets')), blind: path.relative(ROOT, path.join(out, 'blind')) }, null, 1));
}

export const readRecord = groundId => {
  const file = path.join(ROOT, tracedRockPath(groundId));
  return fs.existsSync(file) ? json(file) : null;
};

/** The ground's judgement on its rock (geo_data/course-v2/<ground>/rock/rock-decisions.json): `notRock` rings in
 * EPSG:3006 that the trace may not take (a yard's stacks, a burn heap: man-made clutter the photos and the laser read
 * as rock), each with its id, the day it was decided and why. Judgement goes here, never into a result. */
export const rockDecisionsPath = groundId => `geo_data/course-v2/${groundId}/rock/rock-decisions.json`;
export function rockDecisionsOf(groundId) {
  const file = path.join(ROOT, rockDecisionsPath(groundId));
  const decisions = fs.existsSync(file) ? json(file) : { notRock: [] };
  for (const d of decisions.notRock ?? []) {
    if (!(typeof d.id === 'string' && Array.isArray(d.ring) && d.ring.length >= 3 && /^\d{4}-\d{2}-\d{2}$/.test(d.decidedOn ?? '') && typeof d.why === 'string' && d.why.length >= 20)) {
      throw new Error(`${groundId}: rock decision ${d.id ?? '?'} needs an id, a ring of three points or more, decidedOn and why`);
    }
  }
  return decisions;
}
const outOf = groundId => path.join(ROOT, 'output/rock-trace', groundId);

/** The sheets a look has not seen as they are now. */
export function sheetsToLookAt(proposal, look) {
  return proposal.sheets.filter(sheet => look?.sheets?.[sheet.id] !== sheet.signature).map(sheet => sheet.id);
}

function recordLook(groundId, reviewer, out = outOf(groundId)) {
  if (!(typeof reviewer === 'string' && reviewer.length >= 12)) throw new Error('--reviewer "<who, on what>" is required');
  const proposal = json(path.join(out, 'proposal.json'));
  const previous = readRecord(groundId);
  const ids = new Set(proposal.sheets.map(s => s.id));
  const moved = sheetsToLookAt(proposal, previous?.second ? { sheets: previous.second.seen } : null);
  const look = { reviewer, reviewedOn: new Date().toISOString().slice(0, 10), sheets: Object.fromEntries(proposal.sheets.map(s => [s.id, s.signature])) };
  const second = previous?.second ? { ...carrySecondLook(previous.second, moved, ids), seen: Object.fromEntries(Object.entries(previous.second.seen ?? {}).filter(([id, sig]) => ids.has(id) && proposal.sheets.find(s => s.id === id)?.signature === sig)) } : null;
  const record = { ...proposal, look, ...(second ? { second } : {}) };
  writeRecord(groundId, record);
  console.log(JSON.stringify({ groundId, looked: Object.keys(look.sheets).length, blindOwed: proposal.sheets.filter(s => second?.seen?.[s.id] !== s.signature).map(s => s.id) }, null, 1));
}

function writeRecord(groundId, record) {
  const file = path.join(ROOT, tracedRockPath(groundId));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(record, null, 0) + '\n');
}

/** The blind look: the ring reviewer's verdicts on the blind sheets it saw (names, and their sha256 when given). */
function recordSecond(groundId, verdictsFile, out = outOf(groundId)) {
  const record = readRecord(groundId);
  if (!record?.look) throw new Error(`${groundId}: record the first look before the second`);
  const verdicts = json(verdictsFile);
  const folder = path.join(out, 'blind');
  const named = verdicts.sheets ?? [];
  if (!named.length) throw new Error('the rock second look must name the sheets it actually saw');
  for (const name of named) {
    const file = path.join(folder, name);
    if (path.basename(name) !== name || !name.endsWith('.png') || !fs.existsSync(file)) throw new Error('missing current blind rock sheet ' + name);
    if (verdicts.sheetSha256 && verdicts.sheetSha256[name] !== sha256(file)) throw new Error('blind rock sheet changed since the look: ' + name);
  }
  const ids = new Set(record.sheets.map(s => s.id));
  const second = keepUnnamedSheets(secondLook(verdicts, ids, record.second ?? null), record.second ?? null, new Set(named.map(name => name.replace(/\.png$/, ''))));
  const seen = { ...(record.second?.seen ?? {}) };
  for (const name of named) { const id = name.replace(/\.png$/, ''); const sheet = record.sheets.find(s => s.id === id); if (sheet) seen[id] = sheet.signature; }
  record.second = { ...second, seen, unseen: record.sheets.filter(s => seen[s.id] !== s.signature).map(s => s.id) };
  writeRecord(groundId, record);
  console.log(JSON.stringify({ groundId, seen: Object.keys(seen).length, unseen: record.second.unseen, doubts: Object.keys(record.second.doubts) }, null, 1));
}

function answer(groundId, id, kind, text) {
  const record = readRecord(groundId);
  if (!(typeof text === 'string' && text.length >= 20)) throw new Error('an answer needs 20 characters or more of evidence');
  const doubt = record?.second?.doubts?.[id];
  const cannot = record?.second?.cannotTell?.[id];
  if (!doubt && !cannot) throw new Error(`the second look has no doubt on ${id}`);
  /* a rock look keys both by sheet: one answer, which must speak to both, answers a sheet's doubt and its cannot-tell */
  if (doubt) Object.assign(doubt, { resolution: null, fault: null, [kind]: text });
  if (cannot) { record.second.cannotTellAnswers ??= {}; record.second.cannotTellAnswers[id] = { resolution: null, fault: null, [kind]: text }; }
  writeRecord(groundId, record);
}

/** What keeps a ground's rock record from standing: its looks, its doubts, and every pack drawing it. */
export function rockRecordProblems(groundId, { packs = true } = {}) {
  const record = readRecord(groundId);
  if (!record) return [];
  const errors = [];
  const ids = new Set(record.sheets.map(s => s.id));
  for (const sheet of record.sheets) if (record.look?.sheets?.[sheet.id] !== sheet.signature) errors.push(`${groundId}: rock sheet ${sheet.id} has not been looked at as it is; trace, look and --record`);
  if (!record.second) errors.push(`${groundId}: the traced rock has had no blind second look; give the ring reviewer its blind sheets and record them with --second`);
  else {
    for (const sheet of record.sheets) if (record.second.seen?.[sheet.id] !== sheet.signature) errors.push(`${groundId}: the blind look has not seen rock sheet ${sheet.id} as it is`);
    errors.push(...secondLookErrors(`${groundId} rock`, record, ids));
    for (const [id, reason] of Object.entries(record.second.cannotTell ?? {})) {
      const said = record.second.cannotTellAnswers?.[id];
      if (![said?.resolution, said?.fault].some(t => typeof t === 'string' && t.length >= 20)) errors.push(`${groundId} rock: the blind look could not tell ${id} (${reason}); answer it with --resolve or --fault`);
    }
  }
  if (packs) {
    const index = pub('courses/index.json');
    for (const slug of record.layouts) {
      const entry = (index.courses ?? index).find(c => c.slug === slug);
      if (!entry) { errors.push(`${groundId}: ${slug} is not published`); continue; }
      const drawn = packRockOf(packVectors(entry.packUrl));
      const wanted = tracedRockFor(record, slug);
      if (JSON.stringify(drawn?.stones ?? []) !== JSON.stringify(wanted.stones)) errors.push(`${groundId}: ${slug}'s pack does not stand the traced stones; emit its pack again`);
    }
  }
  return errors;
}

async function main() {
  const argv = process.argv.slice(2);
  const arg = name => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : null; };
  const groundId = arg('ground');
  if (!groundId) throw new Error('usage: node tools/rock-trace.mjs --ground <id> [--photos-root <dir>] [--laser-root <dir>] [--out <dir>] | --record --reviewer "..." | --second <json> | --resolve id="..." | --fault id="..." | --check [--looked]');
  const out = path.resolve(arg('out') ?? outOf(groundId));
  if (argv.includes('--record')) return recordLook(groundId, arg('reviewer'), out);
  if (arg('second')) return recordSecond(groundId, arg('second'), out);
  /* one call may carry both kinds: every --resolve and every --fault is written before it returns */
  let answered = 0;
  for (let i = 0; i < argv.length; i++) if (argv[i] === '--resolve' || argv[i] === '--fault') {
    const [id, ...rest] = argv[i + 1].split('=');
    answer(groundId, id, argv[i] === '--resolve' ? 'resolution' : 'fault', rest.join('=').replace(/^"|"$/g, ''));
    answered++;
  }
  if (answered) return console.log(`${groundId}: answered ${answered}`);
  if (argv.includes('--check')) {
    const errors = rockRecordProblems(groundId, { packs: !argv.includes('--looked') });
    console.log(errors.length ? errors.join('\n') : `${groundId}: the traced rock holds`);
    process.exitCode = errors.length ? 1 : 0;
    return;
  }
  const root = name => (arg(name) ? path.resolve(arg(name)) : null);
  return runTrace(groundId, { photosRoot: root('photos-root'), laserRoot: root('laser-root'), out });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
