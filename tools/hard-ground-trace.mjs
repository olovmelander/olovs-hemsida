#!/usr/bin/env node
/* A ground's hard ground round the club, traced from its photos and its laser (14 December 2026, owner request: "In
   Johannesberg, i think the ground around the clubhouse and parkinglots look quite off. Can we trace and solve that?",
   then "And the parkinglots and roads paths around the clubhouse and the driving range").

   node tools/hard-ground-trace.mjs --ground <id> [--photos-root <checkout with the private caches>] [--laser-root <checkout with the tree cache's COPC>] [--out <dir>]
                                                       trace; sheets and blind sheets in --out
   node tools/hard-ground-trace.mjs --ground <id> --record --reviewer "<who, on what>"     the look, recorded: the record
   node tools/hard-ground-trace.mjs --ground <id> --second <verdicts.json>                 the blind look (ring-reviewer)
   node tools/hard-ground-trace.mjs --ground <id> --resolve <sheet>="why" | --fault <sheet>="what"   its doubts answered
   node tools/hard-ground-trace.mjs --ground <id> --check [--looked]   the record holds (--looked: before the models)
   node tools/hard-ground-trace.mjs --ground <id> --apply [--write]    the looked record, into every layout's model

   The club's car parks, yards and ways were what a builder drew: Johannesberg's were three rough rectangles, one of
   them over a lawn, its hotel's rebuilt car park and gravel courtyard were grass, and its roads ran metres off the
   photo's. This traces them as the water and the rock are traced: the newest leaf-on photo decides where the ground
   is hard (bare, open to the sky, not warm, and read against the ground's own lawns in shade), the laser keeps crowns
   and roofs out, the ground mapped as something else is never hard, the mapped ways are moved onto the photo's, and
   each yard and each way is drawn as asphalt or gravel as its own sunlit ground looks.
   packages/course-geo/mapping/trace-hard-ground.py does the photo work and says how; this file gathers the job from
   the published ground, turns the result into each layout's frame, keeps the looks, and writes the looked record into
   the models. Judgement goes in geo_data/course-v2/<ground>/hard-ground/hard-ground-decisions.json: `zone` rings the
   club's ground reaches beyond its buildings, `notHard` rings that are not (a heap, a building site, a leaning roof),
   `warmHard` rings of tan gravel or paving (bare ground there is hard whatever its warmth, which otherwise keeps soil
   out), and `parking`:
   a point in each yard cars park in (and a ring where the yard runs on past the car park). A car park is that yard
   as traced. Reading each parked car off the photo was tried and dropped: a row of cars and their shadows is one
   dark mass, and a white car is cut in three by its windscreens. Detaljerad 3D parks cars there by its own rule.

   THE RECORD (geo_data/course-v2/<ground>/hard-ground/traced-hard-ground.json) holds the hard areas (asphalt or
   gravel), the moved and redrawn ways, the car parks, in EPSG:3006 and in each layout's frame, and two looks kept
   sheet by sheet (a sheet is a 128 m tile): the first look, and the blind second look by the ring reviewer, whose
   doubts bind. A trace that moves a tile's ground owes a look at that tile only.

   INTO THE MODELS (--apply): each layout's builder model (<build>/course-model.json) takes the areas as hardstanding
   (scenery.mappedFeatures, `prov: 'hard-ground-trace'`), the decided car parks as its parking in place of the mapped
   car parks in the club's zone (infra.parking), and its ways' moved lines and read surfaces. Both modes already draw
   all three. What it replaces is kept in the model's `hardGroundTrace` stamp, so applying again, or after a new
   trace, starts from the builder's own ground. Run it after the builder (and Johannesberg's ground-surface review),
   then `production.mjs --ground <id> --configure` and the stages. */
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { groundFrames, groundPhotos, packVectors } from './water-trace.mjs';
import { readLaserGround, mappingPython } from './rock-trace.mjs';
import { mappedLineHalfWidth } from '../apps/golf/src/engine/surface-features.mjs';
import { roadSurface } from '../apps/golf/src/engine/road-surface.mjs';
import { SURFACE } from '../apps/golf/src/engine/surface.js';
import { compilePack } from '../packages/course-pack/compile-pack.mjs';
import { readPack, inflateStream } from '../packages/course-pack/lib.mjs';
import { carrySecondLook, keepUnnamedSheets, secondLook, secondLookErrors } from '../packages/course-geo/mapping/ring-review.mjs';
import { tracedRockPath } from '../packages/course-pack/traced-rock.mjs';
import { facilityIsBuilding } from './bake-map-buildings.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(ROOT, 'apps/golf/public');
const json = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const pub = file => json(path.join(PUBLIC, file));
const sha256 = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const r2 = v => Math.round(v * 100) / 100;

export const PROV = 'hard-ground-trace';
export const hardGroundPath = groundId => `geo_data/course-v2/${groundId}/hard-ground/traced-hard-ground.json`;
export const hardGroundDecisionsPath = groundId => `geo_data/course-v2/${groundId}/hard-ground/hard-ground-decisions.json`;
const WAY_LISTS = ['paths', 'tracks', 'roads'];
const PLAY_KINDS = new Set(['practice_green', 'range_tee_pad', 'range_target_surface', 'mown_approach', 'range_bunker', 'practice_bunker', 'waste_sand', 'range_mat']);
const KNOWN_HARD = new Set(['hardstanding', 'paved_path', 'terrace', 'sports_court', 'non_turf_island']);
/* the widths the detailed course draws a mapped way at when it carries none (surface-features.mjs) */
const wayHalf = (list, item) => mappedLineHalfWidth(item, list === 'paths' ? (item?.kind === 'cycleway' ? 1.3 : 0.65)
  : list === 'tracks' ? (item?.kind === 'service' ? 1.9 : 1.7)
    : item?.kind === 'trunk' ? 8 : item?.kind === 'secondary' || item?.kind === 'tertiary' ? 3.2 : 2.7);
const ringOf = item => (Array.isArray(item) ? item : item?.ring);
const wayKey = (list, item, index) => `${list}:${item?.id ?? `#${index}`}`;
/* what a way is drawn as now, by the rule both modes draw it by */
const drawnSurface = item => ({ [SURFACE.ASPHALT]: 'asphalt', [SURFACE.GRAVEL]: 'gravel' })[roadSurface(item)] ?? 'other';

/** How far from the club's buildings, practice ground or decided zone a mapped car park may lie and still be the club's
 * (17 December). A pack maps every car park in its window, and Bro Hof's window holds Bro's village: its 54 car parks
 * 367 m to 1.9 km from the club made the zone the village's streets and yards. Every ground's club car parks lie within
 * 17 m of its buildings or practice ground (Bro Hof 4 m, Johannesberg 17, Ängsö 1, Tjusta 6). */
export const CLUB_PARKING_REACH = 300;
const segmentDistance = (p, a, b) => {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
};
const ringsApart = (a, b) => {
  let d = Infinity;
  for (const [r, s] of [[a, b], [b, a]]) for (const p of r) for (let i = 0; i < s.length; i++) d = Math.min(d, segmentDistance(p, s[i], s[(i + 1) % s.length]));
  return d;
};
/** The zone's rings: a mapped car park only within CLUB_PARKING_REACH of the club's own (all of them on a ground with no
 * club buildings, practice ground or decided zone, as before). */
export function clubZone(rings, reach = CLUB_PARKING_REACH) {
  const core = rings.filter(z => z.grow !== 'parking');
  if (!core.length) return rings;
  return rings.filter(z => z.grow !== 'parking' || core.some(c => ringsApart(z.ring, c.ring) <= reach));
}

/** A model as its builder left it: a trace applied before is taken out again (its stamp holds what it replaced). */
export function unapplied(model) {
  const out = structuredClone(model);
  if (!out.hardGroundTrace) return out;
  const { original } = out.hardGroundTrace;
  delete out.hardGroundTrace;
  out.scenery.mappedFeatures = (out.scenery.mappedFeatures ?? []).filter(f => f.prov !== PROV);
  if (!out.scenery.mappedFeatures.length && original.hadNoMappedFeatures) delete out.scenery.mappedFeatures;
  /* the builder's car parks in their own order: the kept ones as they stand, the replaced ones back at their places */
  const parking = (out.infra.parking ?? []).filter(p => p.prov !== PROV);
  for (const { index, item } of [...original.parking].sort((a, b) => a.index - b.index)) parking.splice(index, 0, item);
  out.infra.parking = parking;
  for (const [key, was] of Object.entries(original.ways)) {
    const [list, id] = key.split(':');
    const items = out.infra[list] ?? [];
    const item = id.startsWith('#') ? items[+id.slice(1)] : items.find(w => w.id === id);
    if (!item) throw new Error(`hard ground: the model's ${key} has gone since the trace was applied`);
    item.line = was.line;
    if ('surface' in was) item.surface = was.surface; else delete item.surface;
  }
  return out;
}

/** Each layout's builder model, as its builder left it, and its vectors as that model compiles them. */
export function hardGroundLayouts(groundId, buildRoot = ROOT) {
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
    const model = unapplied(json(modelFile));
    const heightfields = json(path.join(buildRoot, build, 'heightfields.json'));
    const vectors = JSON.parse(inflateStream(readPack(compilePack({ model, heightfields, slug })).sv));
    return { slug, build, modelFile, model, vectors };
  });
  return { ground, frames, layouts };
}

export function hardGroundDecisionsOf(groundId) {
  const file = path.join(ROOT, hardGroundDecisionsPath(groundId));
  const decisions = fs.existsSync(file) ? json(file) : { zone: [], notHard: [], warmHard: [], parking: [] };
  const said = d => typeof d.id === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.decidedOn ?? '') && typeof d.why === 'string' && d.why.length >= 20;
  const ring = r => Array.isArray(r) && r.length >= 3;
  for (const kind of ['zone', 'notHard', 'warmHard']) for (const d of decisions[kind] ?? []) {
    if (!(said(d) && ring(d.ring))) throw new Error(`${groundId}: hard-ground decision ${d.id ?? '?'} needs an id, a ring of three points or more, decidedOn and why`);
  }
  for (const d of decisions.parking ?? []) {
    if (!(said(d) && Array.isArray(d.at) && d.at.length === 2 && d.at.every(Number.isFinite) && (d.ring === undefined || ring(d.ring)))) {
      throw new Error(`${groundId}: hard-ground car park ${d.id ?? '?'} needs an id, a point (at: [E, N]) in its yard, decidedOn and why (and a ring only where its yard runs on past it)`);
    }
  }
  return decisions;
}

/** The club's own facilities (the ground's facility record), in its pack frame, or none: each footprint, whether it
 * is a building, the ground the campus paves itself, and the mapped car parks (indices into the model's parking) it
 * stands in for. A `site` (a car park's hardstanding, a terrace, a yard: Ängsö's record has them) is the club's ground,
 * so it reaches the zone; it is no roof. Its footprint is a frame (Ängsö's south site's is 35,458 m², of which the campus
 * paves 3,632 m²), so only its `groundSurfaceRingsLocal` are hard ground mapped already, which the trace leaves alone;
 * the rest of the frame is traced as any ground by the club (15 December: taken whole, the frame hid the roads and paths
 * round the clubhouse lawn; traced as open ground, the trace replaced the two car parks the campus stands in for, and
 * the campus, which checks them, fell back whole).
 *
 * A record in the ground's grid (`epsg3006-local-rh2000`: metres east and south of a grid origin, as Bro Hof's and
 * Tjusta's are) is turned into the pack's frame through the ground's frames. Read only in the model's own frame, Bro
 * Hof's castle, pavilion and halfway houses were no club at all (17 December), and the zone was the car parks of the
 * whole window, Bro's village among them. A record without kinds tells a building from a site piece (a courtyard, a
 * terrace, the range's mats) by its id, as the map's bake does (`facilityIsBuilding`). */
export function facilityFootprints(groundId, model, frames = null) {
  const file = path.join(PUBLIC, 'models', groundId, 'facilities-v1.json');
  if (!fs.existsSync(file)) return [];
  const record = json(file);
  const cf = record.coordinateFrame ?? {};
  let local;
  if (cf.kind === 'epsg3006-local-rh2000' && frames) {
    const easting = cf.originEasting ?? cf.originEpsg3006?.easting, northing = cf.originNorthing ?? cf.originEpsg3006?.northing;
    if (!Number.isFinite(easting) || !Number.isFinite(northing)) return [];
    local = ring => ring.map(([x, z]) => frames.fromEN(easting + x, northing - z));
  } else {
    const o = cf.originWgs84;
    if (!o || o.lat !== model.origin?.lat || o.lon !== model.origin?.lon) return [];
    local = ring => ring;
  }
  return (record.facilities ?? []).filter(f => Array.isArray(f.footprintLocal) && f.footprintLocal.length >= 3)
    .map(f => ({ ring: local(f.footprintLocal), building: f.kind ? f.kind !== 'site' : facilityIsBuilding(f), parking: f.sourceParkingIndices ?? [],
      paved: f.kind === 'site' ? (f.groundSurfaceRingsLocal ?? []).filter(r => Array.isArray(r) && r.length >= 3).map(local) : [] }));
}

export function hardGroundJob(groundId, { photosRoot, laserRoot, out }) {
  const { frames, layouts } = hardGroundLayouts(groundId);
  const en = ring => ring.map(([x, z]) => frames.toEN(x, z).map(r2));
  const seen = new Map();
  const once = (name, list, value) => {
    const key = JSON.stringify(value);
    if (!seen.has(name)) seen.set(name, new Set());
    if (!seen.get(name).has(key)) { seen.get(name).add(key); list.push(value); }
  };
  const decisions = hardGroundDecisionsOf(groundId);
  const zone = [], buildings = [], play = [], turf = [], water = [], waterLines = [], sand = [], rock = [], knownHard = [], parking = [], ways = [];
  /* a campus that draws the club's own car parks has said where its cars park, as a decided point does */
  let campusParks = false;
  for (const { model, vectors } of layouts) {
    const sc = vectors.scenery ?? {}, infra = vectors.infra ?? {};
    const facilities = facilityFootprints(groundId, model, frames), standsFor = new Set(facilities.flatMap(f => f.parking));
    campusParks ||= standsFor.size > 0;
    for (const { ring, building, paved } of facilities) {
      once('zone-f', zone, { ring: en(ring), grow: 'club' });
      if (building) once('b', buildings, { ring: en(ring) });
      for (const p of paved) once('k', knownHard, { ring: en(p) });
    }
    const range = Array.isArray(sc.range?.[0]?.[0]) ? sc.range : Array.isArray(sc.range) && sc.range.length ? [sc.range] : [];
    for (const item of [...range, ...(sc.practiceGreens ?? [])]) { const ring = ringOf(item); if (ring?.length >= 3) { once('zone-p', zone, { ring: en(ring), grow: 'practice' }); once('p', play, { ring: en(ring) }); } }
    for (const b of infra.buildings ?? []) if (b.ring?.length >= 3) once('b', buildings, { ring: en(b.ring) });
    for (const hole of vectors.holes ?? []) {
      if (hole.green?.ring?.length >= 3) { once('p', play, { ring: en(hole.green.ring) }); once('t', turf, { ring: en(hole.green.ring) }); }
      for (const ring of hole.fairway?.rings ?? []) if (ring?.length >= 3) { once('p', play, { ring: en(ring) }); once('t', turf, { ring: en(ring) }); }
      for (const pad of hole.tees?.pads ?? []) if (pad.ring?.length >= 3) { once('p', play, { ring: en(pad.ring) }); once('t', turf, { ring: en(pad.ring) }); }
      for (const b of hole.bunkers ?? []) { const ring = ringOf(b); if (ring?.length >= 3) once('p', play, { ring: en(ring), innerRings: (b.innerRings ?? []).map(en) }); }
    }
    for (const key of ['greens', 'tees', 'fairways', 'bunkers']) for (const item of sc[key] ?? []) { const ring = ringOf(item); if (ring?.length >= 3) once('p', play, { ring: en(ring) }); }
    for (const f of sc.mappedFeatures ?? []) {
      const list = PLAY_KINDS.has(f.kind) ? play : KNOWN_HARD.has(f.kind) ? knownHard : null;
      if (list && f.rings?.[0]?.length >= 3) once(list === play ? 'p' : 'k', list, { ring: en(f.rings[0]), innerRings: f.rings.slice(1).map(en) });
    }
    for (const w of vectors.water ?? []) if (!w.stream && w.ring?.length >= 3) once('w', water, { ring: en(w.ring) });
    for (const s of vectors.streams ?? []) if (s?.line?.length >= 2) once('wl', waterLines, { line: en(s.line), half: Math.max(0.5, (Number.isFinite(s.w) ? s.w : 1) / 2) });
    for (const item of vectors.veg?.sand ?? []) { const ring = ringOf(item); if (ring?.length >= 3) once('s', sand, { ring: en(ring) }); }
    for (const item of vectors.veg?.rock ?? []) { const ring = ringOf(item); if (ring?.length >= 3) once('r', rock, { ring: en(ring), innerRings: (item.innerRings ?? []).map(en) }); }
    /* a car park a facility stands in for is the facility's, never one the trace replaces; nor is a car park on grass
     * (Ängsö's motorhomes on the range's east lawn, caravans there on the 2019 photo), which is no hard ground for the
     * trace to see, and no sample of bare ground either */
    (infra.parking ?? []).forEach((lot, index) => { if (lot.ring?.length >= 3) { if (!standsFor.has(index) && lot.surface !== 'grass') once('k-park', parking, { key: `parking:${lot.id ?? `#${index}`}`, ring: en(lot.ring) }); once('zone-k', zone, { ring: en(lot.ring), grow: 'parking' }); } });
    for (const list of WAY_LISTS) (infra[list] ?? []).forEach((item, index) => {
      if (item?.line?.length >= 2) once('way', ways, { key: wayKey(list, item, index), id: item.id ?? null, kind: item.kind ?? null, half: wayHalf(list, item), line: en(item.line), bareReference: list === 'roads', drawnSurface: drawnSurface(item) });
    });
  }
  /* the traced rock is rock to this trace, as the packs draw it */
  const rockFile = path.join(ROOT, tracedRockPath(groundId));
  if (fs.existsSync(rockFile)) for (const a of json(rockFile).areas ?? []) rock.push({ ring: a.ring, innerRings: a.innerRings ?? [] });
  /* each grown by its own reach in the photo tool (clubMetres, practiceMetres, parkingMetres); a decided ring as it is */
  const zoneRings = clubZone([...zone, ...(decisions.zone ?? []).map(d => ({ ring: d.ring, grow: 'decided' }))]);
  const photos = groundPhotos(groundId, [photosRoot, ROOT].filter(Boolean));
  if (!photos.length) throw new Error(`${groundId}: no 4-band photo found under ${photosRoot ?? ROOT} (the water tracer's photos, orthophoto-*.json)`);
  if (!zoneRings.length) throw new Error(`${groundId}: no club zone: the ground has no facility record, practice ground or car park, and its hard-ground decisions name no zone`);
  /* the laser over the zone's window, grown by the follow */
  const pts = zoneRings.flatMap(z => z.ring);
  const reach = 60 + 150 + 16;
  const box = [Math.min(...pts.map(p => p[0])) - reach, Math.min(...pts.map(p => p[1])) - reach, Math.max(...pts.map(p => p[0])) + reach, Math.max(...pts.map(p => p[1])) + reach]
    .map((v, i) => (i < 2 ? Math.floor(v / 128) * 128 : Math.ceil(v / 128) * 128));
  const laser = readLaserGround(groundId, [laserRoot, photosRoot, ROOT].filter(Boolean), [{ id: 'window', box }], out);
  return {
    job: { groundId, out, photos: photos.map(p => ({ id: p.id, year: String(p.year), leafState: p.leafState, file: p.file, bounds: p.bounds, sha256: p.sha256 })),
      zone: zoneRings, exclude: { buildings, play, turf, water, waterLines, sand, rock, knownHard, notHard: (decisions.notHard ?? []).map(d => ({ ring: d.ring })) },
      warmHard: (decisions.warmHard ?? []).map(d => ({ ring: d.ring })),
      parking, ways, laser, campusParks, parkingDecided: (decisions.parking ?? []).map(d => ({ id: d.id, at: d.at, ...(d.ring ? { ring: d.ring } : {}) })),
      decisions: { zone: (decisions.zone ?? []).map(d => d.id), notHard: (decisions.notHard ?? []).map(d => d.id), warmHard: (decisions.warmHard ?? []).map(d => d.id), parking: (decisions.parking ?? []).map(d => d.id) } },
    frames, layouts,
  };
}

/** The proposal: the trace in EPSG:3006 and in every layout's frame. */
function proposed(groundId, trace, job, frames, layouts) {
  const toPack = ring => ring.map(([e, n]) => frames.fromEN(e, n).map(r2));
  const byLayout = {};
  for (const { slug, vectors } of layouts) {
    const keys = new Set(WAY_LISTS.flatMap(list => (vectors.infra?.[list] ?? []).map((item, index) => wayKey(list, item, index))));
    const parkingKeys = new Set((vectors.infra?.parking ?? []).map((lot, index) => `parking:${lot.id ?? `#${index}`}`));
    byLayout[slug] = {
      areas: trace.areas.map(a => ({ id: a.id, material: a.material, rings: [toPack(a.ring), ...a.innerRings.map(toPack)] })),
      parking: trace.lots.filter(lot => lot.found).map(lot => ({ id: lot.id, ring: toPack(lot.ring), surface: lot.surface })),
      replacedParking: trace.replacedParking.filter(key => parkingKeys.has(key)),
      ways: trace.ways.filter(w => keys.has(w.key)).map(w => ({ key: w.key, line: w.moved ? toPack(w.line) : null, ...(w.surface ? { surface: w.surface } : {}) })),
    };
  }
  return {
    schemaVersion: 1, groundId, layouts: Object.keys(byLayout),
    rule: trace.params, calibration: trace.calibration, newest: trace.newest, older: trace.older,
    photos: job.photos.map(p => ({ id: p.id, year: p.year, leafState: p.leafState, sha256: p.sha256 })),
    laser: job.laser ? { items: job.laser.items } : null, decisions: job.decisions, zone: trace.zone,
    areas: trace.areas, ways: trace.ways, lots: trace.lots, replacedParking: trace.replacedParking,
    sheets: trace.sheets, byLayout,
  };
}

const outOf = groundId => path.join(ROOT, 'output/hard-ground-trace', groundId);
export const readRecord = groundId => {
  const file = path.join(ROOT, hardGroundPath(groundId));
  return fs.existsSync(file) ? json(file) : null;
};
function writeRecord(groundId, record) {
  const file = path.join(ROOT, hardGroundPath(groundId));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(record) + '\n');
}
export function sheetsToLookAt(proposal, look) {
  return proposal.sheets.filter(sheet => look?.sheets?.[sheet.id] !== sheet.signature).map(sheet => sheet.id);
}

async function runTrace(groundId, { photosRoot, laserRoot, out }) {
  fs.mkdirSync(out, { recursive: true });
  const { job, frames, layouts } = hardGroundJob(groundId, { photosRoot, laserRoot, out });
  const jobFile = path.join(out, 'job.json');
  fs.writeFileSync(jobFile, JSON.stringify(job));
  const [python, pre] = mappingPython(photosRoot);
  const run = spawnSync(python, [...pre, path.join(ROOT, 'packages/course-geo/mapping/trace-hard-ground.py'), jobFile], { stdio: 'inherit', cwd: ROOT });
  if (run.status !== 0) throw new Error(`${groundId}: the hard-ground trace failed`);
  const trace = json(path.join(out, 'trace.json'));
  const proposal = proposed(groundId, trace, job, frames, layouts);
  fs.writeFileSync(path.join(out, 'proposal.json'), JSON.stringify(proposal));
  const record = readRecord(groundId);
  console.log(JSON.stringify({ groundId, areas: proposal.areas.length, squareMetres: Math.round(proposal.areas.reduce((s, a) => s + a.squareMetres, 0)),
    ways: proposal.ways.filter(w => w.moved).length, redrawn: proposal.ways.filter(w => w.surface).map(w => `${w.key} ${w.surface}`),
    carParks: proposal.lots.filter(l => l.found).length, carParksMissing: proposal.lots.filter(l => !l.found).map(l => l.decision),
    replacedParking: proposal.replacedParking, sheets: proposal.sheets.length,
    toLookAt: sheetsToLookAt(proposal, record?.look), sheetFolder: path.relative(ROOT, path.join(out, 'sheets')), blind: path.relative(ROOT, path.join(out, 'blind')) }, null, 1));
}

function recordLook(groundId, reviewer, out = outOf(groundId)) {
  if (!(typeof reviewer === 'string' && reviewer.length >= 12)) throw new Error('--reviewer "<who, on what>" is required');
  const proposal = json(path.join(out, 'proposal.json'));
  const previous = readRecord(groundId);
  const ids = new Set(proposal.sheets.map(s => s.id));
  const moved = sheetsToLookAt(proposal, previous?.second ? { sheets: previous.second.seen } : null);
  const look = { reviewer, reviewedOn: new Date().toISOString().slice(0, 10), sheets: Object.fromEntries(proposal.sheets.map(s => [s.id, s.signature])) };
  const second = previous?.second ? { ...carrySecondLook(previous.second, moved, ids), seen: Object.fromEntries(Object.entries(previous.second.seen ?? {}).filter(([id, sig]) => ids.has(id) && proposal.sheets.find(s => s.id === id)?.signature === sig)) } : null;
  writeRecord(groundId, { ...proposal, look, ...(second ? { second } : {}) });
  console.log(JSON.stringify({ groundId, looked: Object.keys(look.sheets).length, blindOwed: proposal.sheets.filter(s => second?.seen?.[s.id] !== s.signature).map(s => s.id) }, null, 1));
}

function recordSecond(groundId, verdictsFile, out = outOf(groundId)) {
  const record = readRecord(groundId);
  if (!record?.look) throw new Error(`${groundId}: record the first look before the second`);
  const verdicts = json(verdictsFile);
  const named = verdicts.sheets ?? [];
  if (!named.length) throw new Error('the hard-ground second look must name the sheets it actually saw');
  for (const name of named) {
    const file = path.join(out, 'blind', name);
    if (path.basename(name) !== name || !name.endsWith('.png') || !fs.existsSync(file)) throw new Error('missing current blind hard-ground sheet ' + name);
    if (verdicts.sheetSha256 && verdicts.sheetSha256[name] !== sha256(file)) throw new Error('blind hard-ground sheet changed since the look: ' + name);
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
  if (doubt) Object.assign(doubt, { resolution: null, fault: null, [kind]: text });
  if (cannot) { record.second.cannotTellAnswers ??= {}; record.second.cannotTellAnswers[id] = { resolution: null, fault: null, [kind]: text }; }
  writeRecord(groundId, record);
}

export const hardGroundLooked = record => Boolean(record?.look && record.second && (record.sheets ?? []).every(sheet =>
  record.look.sheets?.[sheet.id] === sheet.signature && record.second.seen?.[sheet.id] === sheet.signature));
export const recordStamp = record => createHash('sha256').update(JSON.stringify({ byLayout: record.byLayout, sheets: record.sheets })).digest('hex').slice(0, 16);

/** A builder model with a layout's traced hard ground in it (a model that carries an older trace is first taken
 * back to the builder's own ground). Pure: returns a new model. */
export function applyHardGround(model, layout, stamp) {
  const out = unapplied(model);
  const original = { parking: [], ways: {}, hadNoMappedFeatures: !out.scenery.mappedFeatures };
  const replaced = new Set(layout.replacedParking);
  const parking = [];
  (out.infra.parking ?? []).forEach((lot, index) => {
    if (replaced.has(`parking:${lot.id ?? `#${index}`}`)) original.parking.push({ index, item: lot });
    else parking.push(lot);
  });
  out.infra.parking = [...parking, ...layout.parking.map(lot => ({ id: lot.id, ring: lot.ring, surface: lot.surface, prov: PROV }))];
  out.scenery.mappedFeatures = [...(out.scenery.mappedFeatures ?? []), ...layout.areas.map(a => ({ id: a.id, kind: 'hardstanding', material: a.material, rings: a.rings, prov: PROV }))];
  for (const { key, line, surface } of layout.ways) {
    const [list, id] = key.split(':');
    const items = out.infra[list] ?? [];
    const item = id.startsWith('#') ? items[+id.slice(1)] : items.find(w => w.id === id);
    if (!item) throw new Error(`hard ground: the model has no ${key}`);
    original.ways[key] = { line: item.line, ...('surface' in item ? { surface: item.surface } : {}) };
    if (line) item.line = line;
    if (surface) item.surface = surface;
  }
  out.hardGroundTrace = { id: stamp, areas: layout.areas.length, carParks: layout.parking.length,
    ways: layout.ways.filter(w => w.line).length, redrawn: layout.ways.filter(w => w.surface).length, original };
  return out;
}

function applyRecord(groundId, write) {
  const record = readRecord(groundId);
  if (!record) throw new Error(`${groundId}: no traced hard ground (${hardGroundPath(groundId)})`);
  if (!hardGroundLooked(record)) throw new Error(`${groundId}: the traced hard ground has not had both its looks at every sheet as it is (--check --looked)`);
  const problems = hardGroundProblems(groundId, { models: false });
  if (problems.length) throw new Error(problems.join('\n'));
  const stamp = recordStamp(record);
  const card = json(path.join(ROOT, 'course-workflows', groundId, 'ground.json'));
  for (const slug of record.layouts) {
    const build = card.routings.find(l => l.slug === slug)?.build;
    const file = path.join(ROOT, build, 'course-model.json');
    const raw = fs.readFileSync(file, 'utf8');
    const model = JSON.parse(raw);
    if (model.hardGroundTrace?.id === stamp) { console.log(`${path.relative(ROOT, file)}: carries ${stamp}`); continue; }
    const next = applyHardGround(model, record.byLayout[slug], stamp);
    const t = next.hardGroundTrace;
    console.log(`${path.relative(ROOT, file)}: ${write ? 'applied' : 'would apply'} ${stamp} (${t.areas} hard areas, ${t.carParks} car parks, ${t.ways} ways moved, ${t.redrawn} redrawn as their ground reads, ${t.original.parking.length} mapped car parks replaced)`);
    if (write) fs.writeFileSync(file, JSON.stringify(next) + (raw.endsWith('\n') ? '\n' : ''));
  }
}

/** What keeps a ground's hard-ground record from standing: its looks, its doubts, and every model carrying it. */
export function hardGroundProblems(groundId, { models = true } = {}) {
  const record = readRecord(groundId);
  if (!record) return [];
  const errors = [];
  const ids = new Set(record.sheets.map(s => s.id));
  for (const lot of record.lots ?? []) if (!lot.found) errors.push(`${groundId}: hard-ground car park ${lot.decision} names no traced yard; move its point onto the yard, or take it out`);
  for (const sheet of record.sheets) if (record.look?.sheets?.[sheet.id] !== sheet.signature) errors.push(`${groundId}: hard-ground sheet ${sheet.id} has not been looked at as it is; trace, look and --record`);
  if (!record.second) errors.push(`${groundId}: the traced hard ground has had no blind second look; give the ring reviewer its blind sheets and record them with --second`);
  else {
    for (const sheet of record.sheets) if (record.second.seen?.[sheet.id] !== sheet.signature) errors.push(`${groundId}: the blind look has not seen hard-ground sheet ${sheet.id} as it is`);
    errors.push(...secondLookErrors(`${groundId} hard ground`, record, ids));
    for (const [id, reason] of Object.entries(record.second.cannotTell ?? {})) {
      const said = record.second.cannotTellAnswers?.[id];
      if (![said?.resolution, said?.fault].some(t => typeof t === 'string' && t.length >= 20)) errors.push(`${groundId} hard ground: the blind look could not tell ${id} (${reason}); answer it with --resolve or --fault`);
    }
  }
  if (models) {
    const stamp = recordStamp(record);
    const card = json(path.join(ROOT, 'course-workflows', groundId, 'ground.json'));
    for (const slug of record.layouts) {
      const build = card.routings.find(l => l.slug === slug)?.build;
      const file = build && path.join(ROOT, build, 'course-model.json');
      if (!file || !fs.existsSync(file)) { errors.push(`${groundId}: ${slug}'s builder model is not found`); continue; }
      if (json(file).hardGroundTrace?.id !== stamp) errors.push(`${groundId}: ${slug}'s model does not carry the traced hard ground ${stamp}; run --apply --write, then production.mjs --configure`);
    }
    /* and every published pack draws it: its areas as hardstanding, its car parks as the parking */
    const index = pub('courses/index.json');
    for (const slug of record.layouts) {
      const entry = (index.courses ?? index).find(c => c.slug === slug);
      if (!entry) { errors.push(`${groundId}: ${slug} is not published`); continue; }
      const vectors = packVectors(entry.packUrl);
      const drawn = new Set((vectors.scenery?.mappedFeatures ?? []).filter(f => f.kind === 'hardstanding').map(f => f.id));
      const parked = new Set((vectors.infra?.parking ?? []).map(lot => lot.id));
      const layout = record.byLayout[slug];
      if (!layout.areas.every(a => drawn.has(a.id)) || !layout.parking.every(lot => parked.has(lot.id))) errors.push(`${groundId}: ${slug}'s pack does not draw the traced hard ground; emit its pack again`);
    }
  }
  return errors;
}

async function main() {
  const argv = process.argv.slice(2);
  const arg = name => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : null; };
  const groundId = arg('ground');
  if (!groundId) throw new Error('usage: node tools/hard-ground-trace.mjs --ground <id> [--photos-root <dir>] [--laser-root <dir>] [--out <dir>] | --record --reviewer "..." | --second <json> | --resolve id="..." | --fault id="..." | --check [--looked] | --apply [--write]');
  const out = path.resolve(arg('out') ?? outOf(groundId));
  if (argv.includes('--record')) return recordLook(groundId, arg('reviewer'), out);
  if (arg('second')) return recordSecond(groundId, arg('second'), out);
  if (argv.includes('--apply')) return applyRecord(groundId, argv.includes('--write'));
  let answered = 0;
  for (let i = 0; i < argv.length; i++) if (argv[i] === '--resolve' || argv[i] === '--fault') {
    const [id, ...rest] = argv[i + 1].split('=');
    answer(groundId, id, argv[i] === '--resolve' ? 'resolution' : 'fault', rest.join('=').replace(/^"|"$/g, ''));
    answered++;
  }
  if (answered) return console.log(`${groundId}: answered ${answered}`);
  if (argv.includes('--check')) {
    const errors = hardGroundProblems(groundId, { models: !argv.includes('--looked') });
    console.log(errors.length ? errors.join('\n') : `${groundId}: the traced hard ground holds`);
    process.exitCode = errors.length ? 1 : 0;
    return;
  }
  const root = name => (arg(name) ? path.resolve(arg(name)) : null);
  return runTrace(groundId, { photosRoot: root('photos-root'), laserRoot: root('laser-root'), out });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
