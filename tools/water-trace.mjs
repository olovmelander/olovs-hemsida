#!/usr/bin/env node
/* Every water body a ground publishes, traced again from the evidence (5 December 2026, owner request:
   "solve water generation properly [...] so every water body is accurately shaped and sits seamlessly in the
   terrain. And it must be implemented and used in the pipeline").

   node tools/water-trace.mjs --ground <id> [--photos-root <checkout with the private caches>] [--out <dir>]
                                 [--body <id,id>]                 trace; sheets and blind sheets in --out
   node tools/water-trace.mjs --ground <id> --record --reviewer "<who, on what>"     the look, recorded: the record
   node tools/water-trace.mjs --ground <id> --second <verdicts.json>                 the blind look (ring-reviewer)
   node tools/water-trace.mjs --ground <id> --resolve <id>="why" | --fault <id>="what"   each of its doubts answered
   node tools/water-trace.mjs --ground <id> --check [--looked]   the record holds (--looked: before the packs)
   node tools/water-trace.mjs --ground <id> --at <body>[~NN] x,y [x,y ...]   a sheet's (or shore tile's) pixels in EPSG:3006, for a decision's ring

   A doubt is answered best by a decision in geo_data/course-v2/<ground>/water/water-decisions.json (`notWater`
   rings the trace may not take, `keepSeed` bodies left as their builder drew them), and a trace again.

   The pipeline's rule for outlines is that the photo is the truth for an outline and the laser for heights
   (docs/pipeline-v2-lessons.md). Water had kept whatever each ground's builder took: OpenStreetMap sketches
   traced in 30-90 m steps, laser plates, a hand ring, the break geometry; and the runtime's reach then grew
   each sketch over the ground below its level, onto fairways and up ditches. So the shape is now measured, once,
   for every body of every ground, by one tool:

   - THE SEEDS are the bodies the ground publishes (every layout's pack, matched on the ground), so nothing on the
     ground is lost and each traced ring keeps the identity the packs know it by;
   - THE LEVEL is the runtime's own (`shoreLevel`, as main.js and the map's bake read it, off the published ground);
   - THE PHOTO decides where the water is: each of the ground's 4-band photos is calibrated on its own pixels, on
     open water the laser proves (the flat plate at the level, well inside a seed) against dry land it proves (ground
     half a metre above the level near the water), and every pixel is given a probability of water;
   - THE LASER bounds it: no water on ground more than 0.3 m above the level, the bank, and water grows only over
     ground at the water's own height, measured where the photo sees the waterline;
   - THE GROUND MAPPED DRY bounds it too (`waterDryGround`, the runtime's own rule): fairways, greens, tees, bunkers,
     paths, roads, car parks and buildings become water only where the evidence agrees against the drawing;
   - ONE WATER, ONE BODY: pieces of a lake its builder cut up are traced whole as one body (`piecesOfOneWater`).

   The details, and what each rule was found by, are in packages/course-geo/mapping/trace-water.py and
   docs/water-tracing-2026-12-05.md.

   packages/course-geo/mapping/trace-water.py does the photo work; this file gathers the job from the published
   ground and checks the result against the runtime: the level the boot will read off each traced ring, and how
   much of the runtime's reach would still lie past it. It writes the trace and its sheets to --out (default
   output/water-trace/<ground>/); a look at the sheets, recorded, admits it to the ground's record. */
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { parseChunkEnvelope } from '../packages/course-v2/chunk.mjs';
import { PIXI } from '../packages/course-geo/toolchain/mapping-environment.mjs';
import { shoreLevel } from '../apps/golf/src/engine/water-level.mjs';
import { waterDryGround, waterReach } from '../apps/golf/src/engine/water-reach.mjs';
import { discoveryInputs, discoveryProblems, retainSurveyAnswers, updateSurveyAnswers } from './water-survey.mjs';
import { writeExecution } from './course-reference-execution.mjs';
import { laserPlateLevel, LASER_PLATE_COURSES } from '../apps/golf/src/engine/water-plate-level.mjs';
import { createMapFrame } from '../apps/golf/src/map/map-frames.mjs';
import { decodeTileHeights, sampleTile } from '../apps/golf/src/map/map-height.mjs';
import { buildTileTree } from '../apps/golf/src/map/map-lod.mjs';
import { nearPlay, reachableInSimulator, simulatorLevel } from './map-shores-bake.mjs';
import { boundaryHolds, carrySecondLook, decodeShape, lookHolds, shapeAtLook, recordText, ringSignature, secondLook, secondLookErrors } from '../packages/course-geo/mapping/ring-review.mjs';
import { compilePack } from '../packages/course-pack/compile-pack.mjs';
import { readPack, inflateStream } from '../packages/course-pack/lib.mjs';
import { ringKey, tracedWaterPath } from '../packages/course-pack/traced-water.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(ROOT, 'apps/golf/public');

/* How the trace is bounded, in metres. The margin is how far past a seed the photo is read: a sketch lies up to
   a quarter of its segment off the shore (water-reach.mjs's band), and a pond the sketch missed half of needs more. */
export const WATER_TRACE = Object.freeze({
  marginMetres: [15, 40],        // round a seed, from a pond's to a lake's
  marginShare: 0.3,              // of the seed's own size (the root of its area)
  finestMetres: 0.25,            // the photo's grid, where the window is small enough
  windowPixels: 6e6,             // the most a window may hold; a larger one is read coarser
  heightMetres: 0.5,             // the published ground's grid under the window (the 1 m tiles, bilinear)
  /* one water, one body: a builder that cut a lake into pieces (Tjusta's, at fixed northings) gave each piece a seed,
     and each piece traces the whole lake. Pieces whose seeds lie in each other's traces, at one water height, are
     one body, drawn once with the trace of its largest piece; the others are merged into it and drawn no more. */
  pieceInsideShare: 0.8,         // of a seed's inside within the other trace
  pieceHeightMetres: 0.1,        // the water heights the pieces were traced at agree this well: laser tiles flown on other days
                                 // flatten one water up to a hand apart (Bro Hof's Mälaren shore, 0.99 and 1.12 m)
  widenShare: 3,                 // water that runs into its window's edge is traced again in a window this much wider ...
  widenPasses: 2,                // ... this many times at most,
  widenMetres: 240,              // ... with a margin of at most this; past it the trace stands cut, and says so
});

const json = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const pub = file => json(path.join(PUBLIC, file));
const chunkOf = reference => {
  const envelope = parseChunkEnvelope(fs.readFileSync(path.join(PUBLIC, reference.url)));
  return { header: envelope.header, payload: envelope.codec === 'deflate-raw' ? zlib.inflateRawSync(envelope.encodedPayload) : envelope.encodedPayload };
};

/** The published ground of a ground, as heights in its world frame (x east, z south, metres from its origin). */
export function worldGround(ground, datum) {
  const { root } = buildTileTree(ground);
  const decoded = new Map();
  const heightsOf = node => {
    if (!decoded.has(node.id)) { const { header, payload } = chunkOf(node.layers.terrain); decoded.set(node.id, decodeTileHeights(payload, header.grid, 0).heights); }
    return decoded.get(node.id);
  };
  return (x, z) => {
    let node = root, finest = null;
    while (node) {
      const u = (x - node.x0) / node.size, v = (z - node.z0) / node.size;
      if (!(u >= 0 && u <= 1 && v >= 0 && v <= 1)) break;
      finest = node; node = node.children[(v >= 0.5 ? 2 : 0) + (u >= 0.5 ? 1 : 0)];
    }
    return finest ? sampleTile(heightsOf(finest), (x - finest.x0) / finest.size, (z - finest.z0) / finest.size) + datum : NaN;
  };
}

/** A layout's vectors, as its pack carries them. */
export function packVectors(packUrl) {
  const pack = fs.readFileSync(path.join(PUBLIC, packUrl));
  const hb = pack.readUInt32LE(4), header = JSON.parse(pack.subarray(8, 8 + hb).toString());
  const start = 8 + hb + header.HF0.bytes + header.HF1.bytes;
  return JSON.parse(zlib.inflateRawSync(pack.subarray(start, start + header.VEC.bytes)).toString());
}

/** A ground's frames: pack <-> world (map-frames.mjs) and world <-> EPSG:3006 (the ground's origin; z runs south). */
export function groundFrames(groundId, ground) {
  const frame = createMapFrame(groundId, ground.frame);
  const { easting, northing } = ground.frame.origin;
  const toEN = (x, z) => { const [wx, wz] = frame.toWorld(x, z); return [easting + wx, northing - wz]; };
  const fromEN = (e, n) => frame.toPack(e - easting, northing - n);
  return { frame, toEN, fromEN, worldOf: (e, n) => [e - easting, northing - n] };
}

const r2 = v => Math.round(v * 100) / 100;
const ringArea = ring => { let a = 0; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += (ring[j][0] + ring[i][0]) * (ring[j][1] - ring[i][1]); return Math.abs(a) / 2; };
const centre = ring => { const [w, s, e, n] = boxOf(ring); return [(w + e) / 2, (s + n) / 2]; };
const boxOf = pts => pts.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [Infinity, Infinity, -Infinity, -Infinity]);
const overlaps = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
const sha256 = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');

/** The ground's 4-band photos, as its acquisition records name them, found in a checkout's private caches. */
export function groundPhotos(groundId, photosRoot) {
  const roots = Array.isArray(photosRoot) ? photosRoot : [photosRoot];
  const dir = path.join(ROOT, 'geo_data/course-v2', groundId, 'acquisition');
  if (!fs.existsSync(dir)) return [];
  const files = new Map();
  const walk = (folder, depth) => {
    if (depth > 4 || !fs.existsSync(folder)) return;
    for (const item of fs.readdirSync(folder, { withFileTypes: true })) {
      const full = path.join(folder, item.name);
      if (item.isDirectory()) { if (!/^(copc|chm|looks|ring-sheets|sand-audit|tiles|canopy)/i.test(item.name)) walk(full, depth + 1); }
      else if (/\.tif$/i.test(item.name)) { if (!files.has(item.name)) files.set(item.name, []); files.get(item.name).push(full); }
    }
  };
  for (const root of roots) for (const item of fs.readdirSync(root, { withFileTypes: true })) if (item.isDirectory() && /build$/.test(item.name)) walk(path.join(root, item.name, 'cache'), 0);
  const photos = [];
  for (const name of fs.readdirSync(dir).filter(f => /^orthophoto-.*\.json$/.test(f)).sort()) {
    const record = json(path.join(dir, name));
    for (const window of record.windows ?? []) {
      if (!(window.bands?.length >= 4) || window.bands[3] !== 'NIR') continue;
      const found = (files.get(window.rasterFile) ?? []).find(file => fs.statSync(file).size === window.bytes);
      if (!found) continue;
      photos.push({ id: window.id, record: name, file: found, sha256: window.sha256, bytes: window.bytes, bounds: window.boundsEpsg3006,
        resolution: window.resolutionMetres, year: +String(window.vintage).slice(0, 4), leafState: window.leafState ?? null,
        capturedAt: window.sources?.map(s => s.capturedAt).filter(Boolean).sort().at(-1) ?? null });
    }
  }
  return photos;
}

/** Every body the ground's layouts publish, once, with the runtime's level and the layouts' keys for it. The seeds
 * are the rings each layout's builder made, read from its model (`<build>/course-model.json`, which every pack is
 * compiled from), never from the published pack: that draws the trace of whichever record it was emitted with, and
 * a trace started from it would walk, and a builder's changed ring would keep the old one's key. A body the record
 * already holds keeps its id. */
export function groundBodies(groundId, record = null, buildRoot = ROOT) {
  const entries = pub('courses/v2-index.json').courses.filter(entry => entry.groundId === groundId);
  if (!entries.length) throw new Error(`${groundId}: no published layout`);
  const ground = pub(pub(entries[0].manifest.url).groundManifest.url);
  const frames = groundFrames(groundId, ground);
  const height = worldGround(ground, frames.frame.verticalDatumOffsetMetres);
  const heightEN = (e, n) => height(...frames.worldOf(e, n));
  const bodies = [], dry = { areas: [], lines: [] }, streams = [], slugs = [], vectorsBySlug = new Map();
  const known = [...(record?.bodies ?? []), ...(record?.untraced ?? [])];
  const card = fs.existsSync(path.join(ROOT, 'course-workflows', groundId, 'ground.json')) ? json(path.join(ROOT, 'course-workflows', groundId, 'ground.json')) : null;
  for (const { slug } of entries) {
    const build = card?.routings?.find(l => l.slug === slug)?.build;
    const modelFile = build && path.join(buildRoot, build, 'course-model.json');
    if (!modelFile || !fs.existsSync(modelFile)) throw new Error(`${groundId}: ${slug}'s builder model is not named by its card (course-workflows/${groundId}/ground.json routings[].build)`);
    const model = json(modelFile);
    const builderWater = model.water ?? [];
    // The dry turf, approaches and ditches must describe the same build as these water seeds.
    const heightfields = json(path.join(buildRoot, build, 'heightfields.json'));
    const vectors = JSON.parse(inflateStream(readPack(compilePack({ model, heightfields, slug })).sv));
    vectorsBySlug.set(slug, vectors);
    const infra = vectors.infra ?? {};
    /* a measured ground (Visby, Lidingö, Tortuna) stands each body at its pack's level, on the laser's ground as it is,
       uncarved (main.js waterBeds, audit-water-levels.mjs) */
    const measured = infra.terrainPlacement === 'measured-only';
    slugs.push(slug);
    const probe = (x, z) => heightEN(...frames.toEN(x, z));
    const near = nearPlay(vectors.holes ?? []);
    const mapped = waterDryGround(vectors);
    for (const { ring } of mapped.areas) dry.areas.push(ring.map(p => frames.toEN(...p).map(r2)));
    for (const { line, half } of mapped.lines) dry.lines.push({ line: line.map(p => frames.toEN(...p).map(r2)), half });
    /* the ditches and streams, drawn by their own lines (stream-water.mjs): a trace does not run on along them */
    for (const s of vectors.streams ?? []) if (s.line?.length >= 2) streams.push({ line: s.line.map(p => frames.toEN(...p).map(r2)), half: (s.w ?? s.widthMetres ?? 2) / 2 });
    builderWater.forEach(water => {
      if (water.stream || !(water.ring?.length >= 3)) return;
      const key = ringKey(water.ring);
      /* the record's body: by its builder ring's key, and else where it lies (a builder that changed a ring: the body
         keeps its id, and takes the new ring's key) */
      /* the same water: each ring holds half of the other (a lake's box centre may lie on its land) */
      const en = water.ring.map(p => frames.toEN(...p));
      const like = (r, ring) => r?.length >= 3 && shareInside(ring, r) >= 0.5 && shareInside(r, ring) >= 0.5;
      const free = b => !bodies.some(x => x.id === b.id && x.layouts[slug]);
      const was = known.find(b => b.layouts?.[slug]?.seedKey === key)
        ?? known.find(b => free(b) && like(b.layouts?.[slug]?.ring, water.ring))
        ?? known.find(b => free(b) && b.layouts?.[slug] && [b.ring, b.seed?.ring].some(r => like(r, en)));
      const seed = water.ring.map(p => frames.toEN(...p).map(r2));
      const islands = (water.innerRings ?? []).map(ring => ring.map(p => frames.toEN(...p).map(r2)));
      const layout = { seedKey: key };
      const [cx, cy] = centre(seed), area = ringArea(seed);
      const same = bodies.find(b => (was?.id && b.id === was.id) || (!b.layouts[slug] && Math.hypot(b.centre[0] - cx, b.centre[1] - cy) < 2 && Math.abs(b.area - area) < 0.05 * area));
      if (same) { same.layouts[slug] = layout; return; }
      /* the level as the runtime reads it off the seed: once the pack draws the trace, the runtime reads its level off
         that, and a trace that took its level from it would move each time it was traced, and void its looks */
      const levelRing = water.ring;
      const shore = !measured && reachableInSimulator(water, infra) ? shoreLevel({ ring: levelRing, heightAt: probe, near }) : null;
      const fallback = shore || measured ? null : simulatorLevel({ ring: levelRing, level: water.level, probe, plate: LASER_PLATE_COURSES.has(slug) });
      bodies.push({
        id: was?.id ?? null, layouts: { [slug]: layout }, seed, islands, centre: [r2(cx), r2(cy)], area: r2(area), measured,
        level: r2(shore?.level ?? fallback?.level ?? water.level), levelMethod: shore?.method ?? (fallback ? 'simulator' : 'pack'),
        overlap: shore?.overlap ?? null, near: water.ring.some(([x, z]) => near(x, z)), isSea: !!water.isSea, isLake: !!water.isLake,
      });
    });
  }
  /* a piece the record merged into another body is drawn by no pack: it is a body still, from its record */
  for (const piece of known.filter(b => b.status === 'merged' && !bodies.some(x => x.id === b.id))) {
    bodies.push({ id: piece.id, layouts: Object.fromEntries(Object.entries(piece.layouts).map(([slug, l]) => [slug, { seedKey: l.seedKey }])),
      seed: piece.seed.ring, islands: piece.seed.islands ?? [], centre: centre(piece.seed.ring).map(r2), area: r2(ringArea(piece.seed.ring)),
      level: piece.level, levelMethod: 'record', overlap: null, near: piece.near, isSea: piece.isSea, isLake: true });
  }
  // a body new to the record is numbered after the last
  let next = Math.max(0, ...known.map(b => +(String(b.id).match(/-w(\d+)$/)?.[1] ?? 0))) + 1;
  for (const body of bodies) body.id ??= `${groundId}-w${String(next++).padStart(2, '0')}`;
  return { ground, frames, heightEN, bodies, dry, streams, entries, slugs, vectorsBySlug };
}

/** The window round a body that the photos are read over, clipped to the photos, and its grid. */
export function bodyWindow(body, photos, wider = null, observedRegions = []) {
  const [w, s, e, n] = boxOf([...body.seed, ...observedRegions.flat()]);
  const margin = wider ?? Math.min(WATER_TRACE.marginMetres[1], Math.max(WATER_TRACE.marginMetres[0], WATER_TRACE.marginShare * Math.sqrt(body.area)));
  const want = [w - margin, s - margin, e + margin, n + margin];
  const seen = photos.filter(photo => overlaps(photo.bounds, want));
  if (!seen.length) return null;
  const cover = seen.reduce((b, p) => [Math.min(b[0], p.bounds[0]), Math.min(b[1], p.bounds[1]), Math.max(b[2], p.bounds[2]), Math.max(b[3], p.bounds[3])], [Infinity, Infinity, -Infinity, -Infinity]);
  const box = [Math.max(want[0], cover[0]), Math.max(want[1], cover[1]), Math.min(want[2], cover[2]), Math.min(want[3], cover[3])];
  if (!(box[2] - box[0] > 4 && box[3] - box[1] > 4)) return null;
  const area = (box[2] - box[0]) * (box[3] - box[1]);
  const res = Math.max(WATER_TRACE.finestMetres, Math.ceil(Math.sqrt(area / WATER_TRACE.windowPixels) * 4) / 4);
  const snap = v => Math.floor(v / res) * res;
  const e0 = snap(box[0]), n0 = snap(box[1]);
  const cols = Math.ceil((box[2] - e0) / res), rows = Math.ceil((box[3] - n0) / res);
  // a side the photos did not cut can be widened (west, south, east, north)
  return { e0, n0, n1: n0 + rows * res, res, cols, rows, margin, photos: seen.map(p => p.id), whole: box.every((v, i) => v === want[i]),
    open: box.map((v, i) => v === want[i]) };
}

/** The published ground under a window, on its own grid (cell centres, rows from the north), for the photo tool. */
function heightGrid(heightEN, win) {
  const step = Math.max(WATER_TRACE.heightMetres, win.res);
  const cols = Math.ceil(win.cols * win.res / step) + 1, rows = Math.ceil(win.rows * win.res / step) + 1;
  const out = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const h = heightEN(win.e0 + c * step, win.n1 - r * step);
    out[r * cols + c] = Number.isFinite(h) ? h : NaN;
  }
  return { step, cols, rows, data: out };
}

/* Always through pixi: run bare, the environment's GDAL is refused by Windows' application control. A worktree
   borrows the environment of the checkout whose caches it reads, when it has none of its own. */
function mappingPython(photosRoot) {
  const installed = root => fs.existsSync(path.join(root, 'packages/course-geo/toolchain/.pixi/envs/mapping/conda-meta'));
  const root = installed(ROOT) ? ROOT : installed(photosRoot) ? photosRoot : ROOT;
  return [PIXI, ['run', '--manifest-path', path.join(root, 'packages/course-geo/toolchain/pixi.toml'), '-e', 'mapping', '--frozen', 'python']];
}

/** What the runtime makes of a traced ring: the level the boot reads off it, and the reach it would still add. */
export function runtimeOf(ring, heightEN, frames, layoutVectors) {
  /* a measured ground draws the pack's level over the laser's ground as it is: no level is read, no reach added */
  if (layoutVectors.infra?.terrainPlacement === 'measured-only') return { level: null, outsideSquareMetres: null, measured: true };
  const probe = (x, z) => heightEN(...frames.toEN(x, z));
  const pack = ring.map(([e, n]) => frames.fromEN(e, n));
  const near = nearPlay(layoutVectors.holes ?? []);
  const shore = shoreLevel({ ring: pack, heightAt: probe, near });
  if (!shore) return { level: null, outsideSquareMetres: null };
  const reach = waterReach({ ring: pack, level: shore.level, surface: shore.shoreMetres ?? shore.surfaceMetres ?? NaN, heightAt: probe, near, dry: waterDryGround(layoutVectors) });
  return { level: r2(shore.level), overlap: shore.overlap, outsideSquareMetres: reach ? Math.round(reach.stats.outsideWetSquareMetres) : null };
}

const today = () => new Date().toISOString().slice(0, 10);
const closed = ring => [...ring, ring[0]];
/* a body drawn in pieces (cut by a bridge's deck, or a creek that leaves its seed and comes back) is looked at whole */
const polygonOf = ({ ring, islands }) => [closed(ring), ...(islands ?? []).map(closed)];
const featureOf = body => ({ id: body.id, geometry: body.parts?.length ? { type: 'MultiPolygon', coordinates: [polygonOf(body), ...body.parts.map(polygonOf)] }
  : { type: 'Polygon', coordinates: polygonOf(body) } });

/* A large body is looked at along its shore in tiles (trace-water.py shore_tiles, <id>~NN.png), and a look of it is held
   tile by tile, each tile's stretch of the body as the look saw it. Held as a whole, a lake's share is more than a tile
   holds: 0.5% of Mälaren is 20,000 m², and the reed bed redrawn in its 18th tile was 76 m², so a line redrawn in one
   tile asked for no look (Bro Hof, 5 December 2026). */
const twiceArea = ring => ring.reduce((sum, [x, y], i) => { const [u, v] = ring[(i + 1) % ring.length]; return sum + (x - ring[0][0]) * (v - ring[0][1]) - (u - ring[0][0]) * (y - ring[0][1]); }, 0);
/** A ring cut to a tile's window [west, south, east, north] (Sutherland–Hodgman): a concave ring keeps zero-width
 * bridges along the window's sides, which add nothing to its area or centroid. */
function clipRing(ring, [e0, n0, e1, n1]) {
  let points = ring;
  for (const [axis, bound, side] of [[0, e0, 1], [0, e1, -1], [1, n0, 1], [1, n1, -1]]) {
    const inside = p => (p[axis] - bound) * side >= 0, next = [];
    for (let i = 0; i < points.length && points.length; i++) {
      const a = points[i], b = points[(i + 1) % points.length];
      if (inside(a)) next.push(a);
      if (inside(a) !== inside(b)) {
        const t = (bound - a[axis]) / (b[axis] - a[axis]);
        next.push(axis ? [a[0] + t * (b[0] - a[0]), bound] : [bound, a[1] + t * (b[1] - a[1])]);
      }
    }
    points = next;
  }
  return points;
}
/** A body's stretch inside a tile, as a ring is signed (ringSignature); null where the tile holds none of it. */
function tileFeature(body, window) {
  const geometry = featureOf(body).geometry;
  const polygons = (geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates)
    .map(rings => rings.map(ring => clipRing(ring, window)).filter((ring, k) => k === 0 || (ring.length >= 3 && twiceArea(ring))))
    .filter(([outer]) => outer.length >= 3 && Math.abs(twiceArea(outer)) > 1e-6);
  return polygons.length ? { id: body.id, geometry: { type: 'MultiPolygon', coordinates: polygons } } : null;
}
export function tileSignature(body, window) {
  const feature = tileFeature(body, window);
  return feature ? ringSignature(feature) : null;
}

// A lossless boundary at the original look prevents cumulative drift between successive proposals.
// Always use MultiPolygon coordinates so that adding or losing an island or a disconnected piece requires a look.
function shorelineFeature(body, window) {
  if (window) return tileFeature(body, window);
  const feature = featureOf(body);
  return feature.geometry.type === 'MultiPolygon' ? feature : {
    id: body.id, geometry: { type: 'MultiPolygon', coordinates: [feature.geometry.coordinates] },
  };
}

function shapeStillHolds(encoded, feature) {
  if (encoded === undefined) return true; // legacy look, matched against its stored body at the next trace
  if (encoded === null || !feature) return encoded === null && !feature;
  if (encoded === shapeAtLook(feature)) return true;
  const before = decodeShape(encoded), after = feature.geometry.coordinates;
  return Array.isArray(before) && before.length === after.length && before.every((rings, i) =>
    rings.length === after[i].length && rings.every((ring, j) => boundaryHolds(ring, after[i][j])));
}

function seenShape(look, body, previous, window = null, entry = null) {
  const anchored = window ? entry?.shape : look?.shapes?.[body.id];
  if (anchored !== undefined || !previous) return anchored;
  const feature = shorelineFeature(previous, window);
  return feature ? shapeAtLook(feature) : null;
}

function tileHolds(entry, body, previous) {
  const now = tileFeature(body, entry.window);
  return (entry.seen === null ? now === null : now && lookHolds(entry.seen, ringSignature(now)))
    && shapeStillHolds(seenShape(null, body, previous, entry.window, entry), now);
}
/** The shore tiles a trace drew for a body, each as its window [west, south, east, north]. */
export function tilesDrawn(out, id) {
  const file = path.join(out, 'tiles', `${id}.json`);
  if (!fs.existsSync(file)) return {};
  return Object.fromEntries(Object.entries(json(file)).map(([tile, w]) => [tile, [w.e0, w.n1 - w.rows * w.res, w.e0 + w.cols * w.res, w.n1].map(r2)]));
}
/** A blind look's verdicts with what it said of a body's shore tiles (`<id>~NN`) carried to the body (`<id>`), each
 * naming its tile: the record keeps doubts by body, and a doubt filed on a tile was dropped as a ring it did not know
 * (Ängsö's Mälaren, 15 December 2026). What it said of the body's own sheet comes first; a key that is no body's,
 * nor any body's tile, is left as it was (a ring of another build on the same sheets). */
export function verdictsByBody(verdicts, ids) {
  const carry = said => {
    const out = {};
    for (const [key, text] of Object.entries(said ?? {})) {
      const tile = /^(.*)(~\d+)$/.exec(key), id = tile && !ids.has(key) && ids.has(tile[1]) ? tile[1] : key;
      const line = id === key ? text : `On ${tile[2]}: ${text}`;
      out[id] = out[id] === undefined ? line : id === key ? `${line} | ${out[id]}` : `${out[id]} | ${line}`;
    }
    return out;
  };
  return { ...verdicts, doubts: carry(verdicts.doubts), cannotTell: carry(verdicts.cannotTell) };
}
const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** The sheets of a body a look has not seen as it is now: its own (the id), where the body moved as a whole, and each
 * shore tile whose stretch of the line moved, or that is new (`drawn`: the tiles a trace just drew, by name and window;
 * without them, the tiles the look recorded). A look recorded before tiles were held saw every tile of the ring it saw. */
export function sheetsOwed(look, body, drawn = null, previous = null) {
  const seen = look?.seen?.[body.id], now = ringSignature(featureOf(body));
  const recorded = Object.entries(look?.tiles ?? {}).filter(([tile]) => tile.startsWith(`${body.id}~`));
  const holds = shapeStillHolds(seenShape(look, body, previous), shorelineFeature(body));
  const owed = lookHolds(seen, now) && holds ? [] : [body.id];
  if (!drawn) return [...owed, ...recorded.filter(([, entry]) => !tileHolds(entry, body, previous)).map(([tile]) => tile)];
  const before = !recorded.length && holds && sameJson(seen, now);
  for (const [tile, window] of Object.entries(drawn)) {
    const entry = recorded.find(([, e]) => sameJson(e.window, window))?.[1];
    if (entry ? !tileHolds(entry, body, previous) : !before) owed.push(tile);
  }
  // a tile the line has left, whose stretch moved, has no sheet now: the body's own sheet shows it
  if (!owed.includes(body.id) && recorded.some(([, e]) => !Object.values(drawn).some(w => sameJson(w, e.window)) && !tileHolds(e, body, previous))) owed.unshift(body.id);
  return owed;
}
/** A look's tiles for these bodies: a tile whose stretch held keeps what that look saw (or the line could creep a tile
 * at a time, each step under what asks for a look); every other tile is what this look sees. */
function tilesSeen(look, bodies, out, oldBodies) {
  return Object.fromEntries(bodies.flatMap(body => Object.entries(tilesDrawn(out, body.id)).map(([tile, window]) => {
    const entry = Object.entries(look?.tiles ?? {}).find(([name, e]) => name.startsWith(`${body.id}~`) && sameJson(e.window, window))?.[1];
    const previous = oldBodies.get(body.id);
    const feature = tileFeature(body, window);
    const current = feature ? shapeAtLook(feature) : null;
    return [tile, entry && tileHolds(entry, body, previous)
      ? { ...entry, shape: seenShape(look, body, previous, window, entry) ?? current }
      : { window, seen: feature ? ringSignature(feature) : null, shape: current }];
  })).sort(([a], [b]) => (a < b ? -1 : 1)));
}

const recordFile = groundId => path.join(ROOT, tracedWaterPath(groundId));
const surveyFile = groundId => path.join(path.dirname(recordFile(groundId)), 'near-play-water.json');
export const readWaterSurvey = groundId => fs.existsSync(surveyFile(groundId)) ? json(surveyFile(groundId)) : null;
export const readRecord = groundId => (fs.existsSync(recordFile(groundId)) ? json(recordFile(groundId)) : null);
const decisionsOf = groundId => {
  const file = path.join(ROOT, 'geo_data/course-v2', groundId, 'water/water-decisions.json');
  return fs.existsSync(file) ? json(file) : { keepSeed: {}, notWater: [] };
};

/** Empty or partial blind imports must never discharge a moved shore or tile. */
export function checkBlindWaterSheets(required, verdicts, folder) {
  const sheets = verdicts.sheets;
  if (!Array.isArray(sheets) || !sheets.length || new Set(sheets).size !== sheets.length) {
    throw new Error('the water second look must name the sheets it actually saw');
  }
  for (const name of sheets) {
    if (typeof name !== 'string' || path.basename(name) !== name || !name.endsWith('.png')) throw new Error('invalid blind water sheet name');
    const file = path.join(folder, name);
    if (!fs.existsSync(file)) throw new Error('missing current blind water sheet ' + name);
    if (verdicts.sheetSha256 && verdicts.sheetSha256[name] !== sha256(file)) throw new Error('blind water sheet changed since the look: ' + name);
  }
  const unseen = required.filter(name => !sheets.includes(name));
  if (unseen.length) throw new Error('blind water sheets still unseen: ' + unseen.join(', '));
}

/** The traced bodies a look must have seen as they are now. */
export function waterToLookAt(record) {
  return (record?.bodies ?? []).filter(b => b.status === 'traced' && sheetsOwed(record.look, b).length).map(b => b.id);
}

/** Why a ground's water record does not hold: a look owed, a doubt open, or a pack that does not draw it. */
export function waterRecordProblems(groundId, { packs = true, proposal = null, out = null, checkSurvey = true } = {}) {
  const record = readRecord(groundId);
  if (!record) return proposal ? [`${groundId}: the water is traced and not yet looked at; look at its sheets and record it (--record)`] : [];
  const errors = [], ids = new Set(record.bodies.map(b => b.id));
  const acceptedSurvey = readWaterSurvey(groundId);
  if (checkSurvey && acceptedSurvey) errors.push(...nearPlayWaterProblems(groundId, record, acceptedSurvey));
  /* a trace again, against the record: what it moved is looked at again before it is drawn */
  if (proposal) {
    const measured = out && path.join(out, 'near-play-water.json');
    const proposedSurvey = measured && fs.existsSync(measured) ? json(measured) : null;
    if (!proposedSurvey) errors.push(groundId + ': full proposal lacks its near-play water search; run --discover on the full trace');
    else if (proposedSurvey.inputsSha256 !== acceptedSurvey?.inputsSha256) {
      const inputs = discoveryInputs(ROOT, groundId, proposal, groundBodies(groundId, record));
      const pending = discoveryProblems(groundId, proposal, proposedSurvey, inputs.inputsSha256);
      if (pending.length) errors.push(...pending);
      else errors.push(groundId + ': near-play water search is ready to attach to the reviewed ground');
    }
    const moved = proposal.bodies.flatMap(b => sheetsOwed(record.look, b, out ? tilesDrawn(out, b.id) : null, record.bodies.find(old => old.id === b.id)));
    const gone = record.bodies.filter(b => !proposal.bodies.some(p => p.id === b.id)).map(b => b.id);
    if (moved.length || gone.length) errors.push(`${groundId}: the trace again moved ${[...moved, ...gone].join(', ')} from the record; look at their sheets and record it (--record)`);
  }
  if (!record.look || !/^\d{4}-\d{2}-\d{2}$/.test(record.look.reviewedOn ?? '') || !(record.look.reviewer?.length >= 12)) errors.push(`${groundId}: the traced water has no recorded look`);
  const owed = waterToLookAt(record);
  if (owed.length) errors.push(`${groundId}: ${owed.length} traced bodies are new or moved since the look (${owed.slice(0, 6).join(', ')}); look at their sheets and record it`);
  // water has no older gate to fall back on: the blind look must have seen every traced body as it is drawn
  if (!record.second) errors.push(`${groundId}: the traced water has had no blind second look; give the ring reviewer its blind sheets and record them with --second`);
  else if (record.second.unseen?.length) errors.push(`${groundId}: the blind second look has not seen ${record.second.unseen.join(', ')} as they are now; give the ring reviewer their blind sheets and record them with --second`);
  if (record.look?.blindSheetsOwed?.length) errors.push('blind water sheets still unseen: ' + record.look.blindSheetsOwed.join(', '));
  errors.push(...secondLookErrors(`${groundId} water`, record, ids));
  if (!packs) return errors;
  const layouts = pub('courses/index.json').courses;
  for (const slug of record.layouts) {
    const meta = layouts.find(course => course.slug === slug);
    if (!meta) { errors.push(`${groundId}: ${slug} is not published`); continue; }
    const drawn = new Set((packVectors(meta.packUrl).water ?? []).filter(w => !w.stream && w.ring?.length >= 3).map(w => ringKey(w.ring)));
    const accounted = new Set();
    for (const body of [...record.bodies, ...(record.untraced ?? [])]) {
      const layout = body.layouts?.[slug];
      if (!layout) continue;
      if (body.status === 'merged') {
        if (drawn.has(layout.seedKey)) errors.push(`${groundId}: ${slug} still draws ${body.id}, a piece of ${body.into}; emit the pack again`);
        continue;
      }
      const wants = body.status === 'traced' ? [layout.ring, ...(layout.parts ?? []).map(p => p.ring)].map(ringKey) : [layout.seedKey];
      if (!wants.every(want => drawn.has(want))) errors.push(`${groundId}: ${slug} does not draw ${body.id} as the record has it; emit the pack again`);
      for (const want of wants) accounted.add(want);
    }
    const strangers = [...drawn].filter(key => !accounted.has(key));
    if (strangers.length) errors.push(`${groundId}: ${slug} draws ${strangers.length} water bodies the record does not name; trace the ground again`);
  }
  return errors;
}

const insideEN = (ring, [x, y]) => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};
/** How much of a ring lies inside another, on a 20 by 20 grid over its box. */
const shareInside = (seed, ring) => {
  const [w, so, e, n] = boxOf(seed), step = Math.max(e - w, n - so) / 20, points = [];
  for (let x = w + step / 2; x < e; x += step) for (let y = so + step / 2; y < n; y += step) if (insideEN(seed, [x, y])) points.push([x, y]);
  return points.length ? points.filter(p => insideEN(ring, p)).length / points.length : 0;
};

/** Pieces of one water: traced bodies at one water height, one's seed or its own trace lying in the other's trace.
 * By the body each group is drawn as, the ids merged into it. */
export function piecesOfOneWater(bodies, traces) {
  const ids = bodies.map(b => b.id).filter(id => traces.get(id)?.status === 'traced');
  const seedOf = new Map(bodies.map(b => [b.id, b.seed])), area = new Map(bodies.map(b => [b.id, b.area]));
  /* the share of a seed's inside (a grid of 400 points over it; its vertices lie on the shore) in the other trace */
  /* one way is enough: a small piece's own window may cut the lake its seed lies in (Tjusta's 10th, the south end of
     a lake 170 m long) */
  const same = (a, b) => Math.abs(traces.get(a).waterMetres - traces.get(b).waterMetres) <= WATER_TRACE.pieceHeightMetres
    && [[a, b], [b, a]].some(([x, y]) => shareInside(seedOf.get(x), traces.get(y).ring) >= WATER_TRACE.pieceInsideShare
      /* or its own trace: a seed that takes in a bank the other trace rightly leaves out still traces the same water
         (Johannesberg's 12th, whose ring held the sand bank west of its lobe: 78% of the seed, 99% of the trace) */
      || shareInside(traces.get(x).ring, traces.get(y).ring) >= WATER_TRACE.pieceInsideShare);
  const group = new Map(ids.map(id => [id, id]));
  const root = id => (group.get(id) === id ? id : root(group.get(id)));
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) if (same(ids[i], ids[j])) group.set(root(ids[j]), root(ids[i]));
  const groups = new Map();
  for (const id of ids) groups.set(root(id), [...(groups.get(root(id)) ?? []), id]);
  const merged = new Map();
  for (const members of groups.values()) {
    if (members.length < 2) continue;
    // drawn with a trace no window cut, of the largest piece
    const cut = id => (traces.get(id).windowTouch > 0 ? 1 : 0);
    const [into, ...rest] = [...members].sort((a, b) => cut(a) - cut(b) || area.get(b) - area.get(a));
    merged.set(into, rest);
  }
  return merged;
}

/** The record a trace proposes, before anyone has looked at it: the bodies traced, kept or left, in every layout's frame. */
function proposedRecord({ groundId, slugs, frames, bodies, photos, result, decisions }) {
  const byId = new Map(result.bodies.map(b => [b.id, b]));
  const pieces = piecesOfOneWater(bodies, byId), mergedInto = new Map([...pieces].flatMap(([into, rest]) => rest.map(id => [id, into])));
  const pack = ring => ring.map(([e, n]) => frames.fromEN(e, n).map(r2));
  const traced = [], untraced = [];
  for (const body of bodies) {
    const got = byId.get(body.id);
    const keep = decisions.keepSeed?.[body.id];
    const seedLayouts = Object.fromEntries(Object.entries(body.layouts).map(([slug, l]) => [slug, { seedKey: l.seedKey }]));
    if (mergedInto.has(body.id) && !keep) {
      untraced.push({ id: body.id, status: 'merged', into: mergedInto.get(body.id), why: `a piece of the water ${mergedInto.get(body.id)} is traced whole`,
        level: body.level, near: body.near, isSea: body.isSea, seed: { ring: body.seed, islands: body.islands }, layouts: seedLayouts });
      continue;
    }
    if (!got || got.status !== 'traced' || keep) {
      untraced.push({ id: body.id, status: keep ? 'seed-kept' : body.isSea ? 'sea' : (got?.status ?? 'beyond-photo'),
        why: keep ?? (body.isSea ? "the sea's shore is where the ground meets its plane (coastal-water.mjs), never a traced ring" : null) ?? got?.why ?? 'no photo of the ground covers it',
        level: body.level, near: body.near, isSea: body.isSea, seed: { ring: body.seed, islands: body.islands }, layouts: seedLayouts });
      continue;
    }
    const layouts = {};
    const inLayout = ({ ring: en, islands: isles }) => {
      const ring = pack(en), innerRings = isles.map(pack);
      return { ring, ...(innerRings.length ? { innerRings } : {}), area: r2(ringArea(ring) - innerRings.reduce((s, r) => s + ringArea(r), 0)) };
    };
    for (const [slug, l] of Object.entries(body.layouts)) {
      layouts[slug] = { seedKey: l.seedKey, ...inLayout(got), ...(got.parts?.length ? { parts: got.parts.map(inLayout) } : {}) };
    }
    const { status, ring, islands, parts, index, key, layouts: _, ...evidence } = got;
    traced.push({ id: body.id, status: 'traced', level: body.level, levelMethod: body.levelMethod, near: body.near,
      seed: { ring: body.seed, islands: body.islands }, ring, islands, ...(parts?.length ? { parts: parts.map(p => ({ ring: p.ring, islands: p.islands })) } : {}),
      evidence, layouts, ...(pieces.has(body.id) ? { pieces: pieces.get(body.id) } : {}) });
  }
  return { schemaVersion: 1, groundId, layouts: slugs, tracedOn: today(), tool: 'tools/water-trace.mjs', rule: { ...result.rule, ...WATER_TRACE },
    photos: photos.map(p => ({ id: p.id, year: p.year, leafState: p.leafState, capturedAt: p.capturedAt, sha256: p.sha256 })),
    calibration: result.calibration, decisions, bodies: traced, untraced,
    /* photo water no body reaches: one that lies in another body's trace is that body's water already */
    candidates: result.candidates.filter(c => !result.bodies.some(b => b.status === 'traced' && [b, ...(b.parts ?? [])].some(p => shareInside(c.ring, p.ring) >= 0.5))) };
}

/** The checkout a worktree was made from, or null. */
function mainCheckout() {
  const git = spawnSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: ROOT, encoding: 'utf8' });
  const common = git.status === 0 ? git.stdout.trim() : '';
  return common && path.basename(common) === '.git' ? path.dirname(common) : null;
}

async function trace({ groundId, photosRoot, out, only }) {
  fs.mkdirSync(path.join(out, 'heights'), { recursive: true });
  /* a worktree has none of the private caches: it reads the checkout it was made from, and the worktrees made from
     that, where a ground's own sitting fetched them (Upsala's, 27 November). A photo is matched by its record's file
     name and size, and admitted by its checksum. */
  const main = mainCheckout();
  const worktrees = main && fs.existsSync(path.join(main, '.claude/worktrees'))
    ? fs.readdirSync(path.join(main, '.claude/worktrees'), { withFileTypes: true }).filter(d => d.isDirectory()).map(d => path.join(main, '.claude/worktrees', d.name)) : [];
  const photos = groundPhotos(groundId, [...new Set([photosRoot, ...(main ? [main] : []), ...worktrees])]);
  if (main && !fs.existsSync(path.join(photosRoot, 'packages/course-geo/toolchain/.pixi'))) photosRoot = main;
  if (!photos.length) throw new Error(`${groundId}: no 4-band photo of the ground in ${photosRoot}'s caches; fetch them (the ground's run-ortho-intake) first`);
  const hashes = path.join(out, 'photo-hashes.json');
  const knownHashes = fs.existsSync(hashes) ? json(hashes) : {};
  for (const photo of photos) {
    const stamp = `${photo.file}|${fs.statSync(photo.file).mtimeMs}`;
    if (knownHashes[stamp] !== photo.sha256) {
      if (sha256(photo.file) !== photo.sha256) throw new Error(`${photo.file}: its checksum is not the one its record names`);
      knownHashes[stamp] = photo.sha256;
    }
  }
  fs.writeFileSync(hashes, JSON.stringify(knownHashes, null, 1));

  const record = readRecord(groundId), decisions = decisionsOf(groundId);
  const { frames, heightEN, bodies, dry, streams, slugs, vectorsBySlug } = groundBodies(groundId, record);
  const observed = decisions.observedWater ?? [];
  for (const decision of observed) {
    if (!bodies.some(body => body.id === decision.id)) throw new Error('an observed water region has no matching body');
    for (const source of [decision.reference, decision.comparison]) {
      if (!source?.capturedAt || !photos.some(p => p.id === source.id && p.sha256 === source.sha256 && p.capturedAt === source.capturedAt)) {
        throw new Error(decision.id + ': the dated water observation photo changed or is missing');
      }
    }
    const cap = decision.maxReferenceNir, { wet, dry: banks } = decision.controls ?? {};
    if (!decision.reason || decision.reference.capturedAt === decision.comparison.capturedAt || !Number.isFinite(cap)
      || !(wet?.length && banks?.length && wet.every(p => p.nir <= cap) && banks.every(p => p.nir > cap))
      || !decision.regions?.length) throw new Error(decision.id + ': unresolved controls for the observed water');
  }
  const [python, pre] = mappingPython(photosRoot);
  /* a body whose water runs into its window's edge, where the photos go on, is traced again in a wider window: the
     whole ground again, since the photos are calibrated on every window (Ängsö's 7th met its window on a plate) */
  const wider = new Map();
  /* the photos are calibrated once a trace: a wider window's pass keeps the first pass's models */
  let result, calibrated = null;
  for (let pass = 0; ; pass++) {
    /* --body traces some bodies; the photos are calibrated on all of them all the same */
    const job = { groundId, photos, bodies: [], dry, streams, out, trace: only ? [...only] : null, calibrated };
    for (const body of bodies) {
      /* a ring the trace may not take; with `holes`, the water inside them it may (a marsh round its pool) */
      const notWater = (decisions.notWater ?? []).filter(d => d.id === body.id).map(d => ({ ring: d.ring, holes: d.holes ?? [] }));
      /* the sea is not traced: its shore is where the ground meets its plane, inside a coast's own field
         (coastal-water.mjs SEA_SHORE), and its ring the window it is drawn in */
      const observedWater = observed.filter(d => d.id === body.id);
      const win = body.isSea ? null : bodyWindow(body, photos, wider.get(body.id), observedWater.flatMap(d => d.regions));
      if (!win) { job.bodies.push({ ...body, window: null, notWater }); continue; }
      const grid = heightGrid(heightEN, win);
      const file = `heights/${body.id}.f32`;
      fs.writeFileSync(path.join(out, file), Buffer.from(grid.data.buffer));
      job.bodies.push({ ...body, window: win, notWater, observedWater, heights: { file, step: grid.step, cols: grid.cols, rows: grid.rows } });
    }
    fs.writeFileSync(path.join(out, 'job.json'), JSON.stringify(job));
    console.log(`${groundId}: ${bodies.length} bodies on ${slugs.join(', ')}, ${job.bodies.filter(b => b.window).length} under the photos (${photos.length} photos: ${[...new Set(photos.map(p => p.year))].join(', ')})${wider.size ? `; wider windows for ${[...wider.keys()].join(', ')}` : ''}`);
    const run = spawnSync(python, [...pre, path.join(ROOT, 'packages/course-geo/mapping/trace-water.py'), '--job', path.join(out, 'job.json')], { stdio: 'inherit' });
    if (run.status !== 0) throw new Error(`trace-water.py stopped (${run.status})`);
    result = json(path.join(out, 'result.json'));
    calibrated ??= { models: result.models, calibration: result.calibration };
    const margins = new Map(job.bodies.filter(b => b.window).map(b => [b.id, b.window.margin]));
    const widen = result.bodies.filter(b => b.status === 'traced' && b.windowTouch > 0 && margins.get(b.id) < WATER_TRACE.widenMetres);
    if (!widen.length || pass >= WATER_TRACE.widenPasses) break;
    for (const b of widen) wider.set(b.id, Math.min(WATER_TRACE.widenMetres, margins.get(b.id) * WATER_TRACE.widenShare));
  }
  for (const body of result.bodies) if (body.status === 'traced' && body.windowTouch > 0) body.flags.push('cut-by-window');

  const layoutByBody = new Map(bodies.map(body => [body.id, Object.keys(body.layouts)[0]]));
  for (const body of result.bodies) {
    if (body.status !== 'traced') continue;
    body.runtime = runtimeOf(body.ring, heightEN, frames, vectorsBySlug.get(layoutByBody.get(body.id)));
    // the level the boot will read off the trace, against the seed's that the trace was bounded by
    if (body.runtime.level != null && Math.abs(body.runtime.level - body.level) > 0.1) body.flags.push('level-moved');
  }
  const proposed = proposedRecord({ groundId, slugs, frames, bodies: only ? bodies.filter(b => only.has(b.id)) : bodies, photos, result, decisions });
  if (!only) surveyNearPlay(groundId, out, proposed, [python, pre]);
  fs.writeFileSync(path.join(out, 'traced-water.json'), recordText(proposed));
  /* a merged piece is drawn by no pack: its sheet stays for the first look, which checks the merge, and leaves the blind */
  for (const piece of proposed.untraced.filter(b => b.status === 'merged')) {
    for (const file of fs.readdirSync(path.join(out, 'blind')).filter(f => f === `${piece.id}.png` || f.startsWith(`${piece.id}~`))) fs.rmSync(path.join(out, 'blind', file), { force: true });
    fs.rmSync(path.join(out, 'tiles', `${piece.id}.json`), { force: true });
  }
  const moved = proposed.bodies.flatMap(b => sheetsOwed(record?.look, b, tilesDrawn(out, b.id), record?.bodies.find(old => old.id === b.id)));
  console.log(JSON.stringify({ traced: proposed.bodies.length, untraced: proposed.untraced.map(b => `${b.id}: ${b.status}`),
    candidates: proposed.candidates.length, flagged: proposed.bodies.filter(b => b.evidence.flags.length).map(b => `${b.id}: ${b.evidence.flags.join(' ')}`),
    toLookAt: moved, sheets: path.relative(ROOT, path.join(out, 'sheets')), blind: path.relative(ROOT, path.join(out, 'blind')) }, null, 1));
}

/** A full trace already paid for the flight calibrations. Survey the playable corridors once, after all shore windows. */
function surveyNearPlay(groundId, out, proposal, [python, pre]) {
  const current = groundBodies(groundId, readRecord(groundId));
  const jobFile = path.join(out, 'job.json'), job = json(jobFile), fitted = json(path.join(out, 'result.json'));
  requireWholeWaterTrace(groundId, job, proposal, current.bodies);
  const byId = new Map(current.bodies.map(body => [body.id, body]));
  if (job.bodies.some(b => JSON.stringify([b.seed, b.islands]) !== JSON.stringify([byId.get(b.id).seed, byId.get(b.id).islands])))
    throw new Error(groundId + ': changed shore seeds; rerun the full water trace');
  if (fitted.groundId !== groundId || JSON.stringify(proposal.calibration) !== JSON.stringify(fitted.calibration))
    throw new Error(groundId + ': stored flight calibration differs; rerun the full water trace');
  const inputs = discoveryInputs(ROOT, groundId, proposal, current);
  const identity = p => [p.id, p.sha256, p.capturedAt].join('|');
  const photos = new Set(job.photos.map(identity)), declared = new Set(inputs.sourcePhotos.map(p => p.join('|')));
  if (photos.size !== declared.size || [...photos].some(key => !declared.has(key)) ||
      proposal.photos.length !== job.photos.length || proposal.photos.some(p => !photos.has(identity(p))))
    throw new Error(groundId + ': traced and declared dated photos differ; restore the registered rasters and rerun the full water trace');
  const knownHashes = fs.existsSync(path.join(out, 'photo-hashes.json')) ? json(path.join(out, 'photo-hashes.json')) : {};
  for (const photo of job.photos) {
    const stat = fs.statSync(photo.file);
    if (stat.size !== photo.bytes || (knownHashes[photo.file + '|' + stat.mtimeMs] !== photo.sha256 && sha256(photo.file) !== photo.sha256))
      throw new Error(groundId + ': dated input changed: ' + photo.id);
  }
  const file = path.join(out, 'near-play-inputs.json');
  fs.writeFileSync(file, JSON.stringify(inputs));
  const run = spawnSync(python, [...pre, path.join(ROOT, 'packages/course-geo/mapping/water_discovery.py'), '--job', jobFile, '--discover', file], { stdio: 'inherit' });
  if (run.error || run.status !== 0) throw new Error(groundId + ': near-play water search failed: ' + (run.error?.message ?? run.status));
  const result = retainSurveyAnswers(json(path.join(out, 'near-play-water.json')), readWaterSurvey(groundId));
  if (result.inputsSha256 !== inputs.inputsSha256) throw new Error(groundId + ': near-play survey returned stale evidence');
  result.calibrationModelsSha256 = createHash('sha256').update(JSON.stringify(fitted.models)).digest('hex');
  for (const item of result.components) {
    const samples = item.heightSampleEN.map(p => current.heightEN(...p)).filter(Number.isFinite).sort((a, b) => a - b);
    const q = f => samples[Math.round(f * (samples.length - 1))];
    item.groundHeightSamples = samples.length;
    item.groundP90MinusP10M = samples.length ? r2(q(.9) - q(.1)) : null;
    delete item.heightSampleEN;
  }
  fs.writeFileSync(path.join(out, 'near-play-water.json'), recordText(result));
  return result;
}

export function nearPlayWaterProblems(groundId, record = readRecord(groundId), survey = readWaterSurvey(groundId)) {
  const expected = survey ? discoveryInputs(ROOT, groundId, record, groundBodies(groundId, record)).inputsSha256 : null;
  return discoveryProblems(groundId, record, survey, expected);
}

/** Recording replaces the entire ground file, including the first and second looks. A targeted trace is diagnostic. */
export function requireWholeWaterTrace(groundId, job, proposed, currentBodies) {
  const recovery = `run node tools/water-trace.mjs --ground ${groundId} without --body, then review and record the full trace`;
  if (!job || job.groundId !== groundId || proposed.groundId !== groundId)
    throw new Error(`${groundId}: missing or mismatched water trace job; ${recovery}`);
  if (job.trace != null)
    throw new Error(`${groundId}: --record would replace the whole water record with a targeted trace (${job.trace.join(', ')}); ${recovery}`);
  const expected = new Set(currentBodies.map(body => body.id));
  for (const [label, rows] of [['job', job.bodies], ['proposal', [...proposed.bodies, ...proposed.untraced]]]) {
    const actual = new Set(rows.map(body => body.id));
    const missing = [...expected].filter(id => !actual.has(id));
    const unexpected = [...actual].filter(id => !expected.has(id));
    if (missing.length || unexpected.length || actual.size !== rows.length)
      throw new Error(`${groundId}: water ${label} does not cover the current bodies (${rows.length} records, ${expected.size} expected; missing ${missing.join(', ') || 'none'}; unexpected ${unexpected.join(', ') || 'none'}); ${recovery}`);
  }
}

/** The first look, recorded: the proposed trace becomes the ground's record. A body whose look still held keeps what
 * that look saw, as the ring review keeps it, and the second look's answers stay with the bodies that did not move. */
function recordLook(groundId, out, reviewer) {
  if (!(reviewer?.length >= 12)) throw new Error('--reviewer "<who, on what>" is needed');
  const proposed = json(path.join(out, 'traced-water.json')), previous = readRecord(groundId);
  const jobFile = path.join(out, 'job.json');
  const current = groundBodies(groundId, previous);
  requireWholeWaterTrace(groundId, fs.existsSync(jobFile) ? json(jobFile) : null, proposed, current.bodies);
  const measured = path.join(out, 'near-play-water.json');
  const survey = fs.existsSync(measured) ? json(measured) : null;
  if (!survey || survey.inputsSha256 !== discoveryInputs(ROOT, groundId, proposed, current).inputsSha256)
    throw new Error(groundId + ': missing or stale full near-play water search; run --discover on the full trace before recording');
  const ids = new Set(proposed.bodies.map(b => b.id));
  const oldBodies = new Map((previous?.bodies ?? []).map(b => [b.id, b]));
  const owed = new Map(proposed.bodies.map(b => [b.id, previous ? sheetsOwed(previous.look, b, tilesDrawn(out, b.id), oldBodies.get(b.id)) : [b.id]]));
  const moved = proposed.bodies.filter(b => owed.get(b.id).length).map(b => b.id);
  const seen = Object.fromEntries(proposed.bodies.map(b => [b.id, !previous || lookHolds(previous.look.seen[b.id], ringSignature(featureOf(b)))
    ? previous?.look.seen[b.id] ?? ringSignature(featureOf(b)) : ringSignature(featureOf(b))]));
  const shapes = Object.fromEntries(proposed.bodies.map(body => {
    const feature = shorelineFeature(body);
    const earlier = seenShape(previous?.look, body, oldBodies.get(body.id));
    return [body.id, earlier && !owed.get(body.id).includes(body.id) ? earlier : shapeAtLook(feature)];
  }));
  const tiles = tilesSeen(previous?.look, proposed.bodies, out, oldBodies);
  const second = carrySecondLook(previous?.second, moved, ids);
  /* a body moved in some of its tiles only is owed a look at those tiles: what the blind look could not tell on the
     others still stands */
  for (const id of moved) if (second && previous?.second?.cannotTell?.[id] && !owed.get(id).includes(id)) second.cannotTell[id] = previous.second.cannotTell[id];
  const pending = new Set(previous?.look?.blindSheetsOwed ?? []);
  const available = fs.readdirSync(path.join(out, 'blind')).filter(name => name.endsWith('.png'));
  const blindSheetsOwed = previous?.second
    ? available.filter(name => pending.has(name) || [...owed.values()].some(list => list.includes(name.slice(0, -4))))
    : available;
  const look = { reviewer, reviewedOn: today(), seen, shapes, ...(Object.keys(tiles).length ? { tiles } : {}) };
  if (blindSheetsOwed.length) look.blindSheetsOwed = blindSheetsOwed;
  const record = { ...proposed, look, ...(second ? { second } : {}) };
  fs.mkdirSync(path.dirname(recordFile(groundId)), { recursive: true });
  writeExecution(surveyFile(groundId), retainSurveyAnswers(survey, readWaterSurvey(groundId)));
  fs.writeFileSync(recordFile(groundId), recordText(record));
  return record;
}

async function main() {
  const argv = process.argv.slice(2);
  const arg = (name, fallback = null) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : fallback; };
  const pairs = name => Object.fromEntries(argv.flatMap((a, i) => { if (a !== `--${name}`) return []; const [id, ...said] = argv[i + 1].split('='); return [[id, said.join('=')]]; }));
  const groundId = arg('ground');
  if (!groundId) throw new Error('usage: node tools/water-trace.mjs --ground <id> [--photos-root <dir>] [--out <dir>] [--body id,id] | --discover [--attach] | --survey-answers <json> | --record --reviewer "<who, on what>" | --second <verdicts.json> | --resolve id="why" | --fault id="what" | --check [--looked]');
  const out = path.resolve(arg('out', path.join(ROOT, 'output/water-trace', groundId)));
  if (arg('at')) {
    /* a sheet's pixel (any panel, as the sheet is stored) in EPSG:3006: trace-water.py sheet() draws each panel at one
       scale, after a 22 px title, with 8 px between panels */
    const [bodyId, tile] = arg('at').split('~');
    const body = json(path.join(out, 'job.json')).bodies.find(b => b.id === bodyId);
    if (!body?.window) throw new Error(`${bodyId}: no window in ${path.relative(ROOT, out)}/job.json; trace the ground first`);
    /* a shore tile (<id>~NN, blind/) is drawn as a sheet of its own window, which the trace wrote to tiles/<id>.json */
    const tiles = path.join(out, 'tiles', `${bodyId}.json`);
    const window = tile ? (fs.existsSync(tiles) ? json(tiles)[arg('at')] : null) : body.window;
    if (!window) throw new Error(`${arg('at')}: no such shore tile in ${path.relative(ROOT, tiles)}; trace the ground again`);
    const { e0, n1, res, cols, rows } = window, big = Math.max(cols, rows);
    const scale = big > 900 ? Math.min(1, 900 / big) : Math.min(4, 600 / big), width = Math.max(1, Math.trunc(cols * scale));
    const pixels = argv.slice(argv.indexOf('--at') + 2).filter(a => /^\d+(\.\d+)?,\d+(\.\d+)?$/.test(a));
    console.log(JSON.stringify(pixels.map(p => {
      const [x, y] = p.split(',').map(Number), px = x % (width + 8);
      return [r2(e0 + (px / scale) * res), r2(n1 - ((y - 22) / scale) * res)];
    })));
    return;
  } else if (arg('survey-answers')) {
    if (argv.includes('--discover')) throw new Error('Attach the survey first, then resolve its measured components with --survey-answers');
    const active = readRecord(groundId), survey = readWaterSurvey(groundId);
    if (!active || !survey || survey.inputsSha256 !== discoveryInputs(ROOT, groundId, active, groundBodies(groundId, active)).inputsSha256)
      throw new Error('Attach the current full survey before resolving near-play water');
    const next = updateSurveyAnswers(active, survey, json(path.resolve(arg('survey-answers'))));
    writeExecution(surveyFile(groundId), next);
    const problems = discoveryProblems(groundId, active, next, next.inputsSha256);
    console.log(JSON.stringify({ groundId, problems }, null, 1));
    process.exitCode = problems.length ? 1 : 0;
    return;
  } else if (argv.includes('--discover')) {
    const proposal = json(path.join(out, 'traced-water.json'));
    const survey = surveyNearPlay(groundId, out, proposal, mappingPython(path.resolve(arg('photos-root', mainCheckout() ?? ROOT))));
    let reviewed = proposal;
    if (argv.includes('--attach')) {
      const active = readRecord(groundId);
      if (!active || discoveryInputs(ROOT, groundId, active, groundBodies(groundId, active)).inputsSha256 !== survey.inputsSha256)
        throw new Error(groundId + ': accepted shores or photos differ from the full proposal; review the trace and use --record');
      writeExecution(surveyFile(groundId), survey);
      reviewed = active;
    }
    const problems = discoveryProblems(groundId, reviewed, survey, survey.inputsSha256);
    console.log(JSON.stringify({ groundId, measuredM2: survey.measuredM2, corridorM2: survey.corridorM2, components: survey.components, problems }, null, 1));
    process.exitCode = problems.length ? 1 : 0;
    return;
  } else if (argv.includes('--record')) {
    const record = recordLook(groundId, out, arg('reviewer'));
    console.log(`${tracedWaterPath(groundId)}: ${record.bodies.length} traced, ${record.untraced.length} kept as they were; emit the packs (${record.layouts.join(', ')}) to draw them`);
  } else if (arg('second') || argv.includes('--resolve') || argv.includes('--fault')) {
    const record = readRecord(groundId);
    if (!record) throw new Error(`${groundId}: record the first look before a second`);
    const ids = new Set(record.bodies.map(b => b.id));
    if (arg('second')) {
      const owed = waterToLookAt(record);
      if (owed.length) throw new Error(`${groundId}: the first look has not seen ${owed.join(', ')} as they are now`);
      const verdicts = verdictsByBody(json(path.resolve(arg('second'))), ids), previous = record.second ?? null;
      const required = record.look.blindSheetsOwed ?? (previous?.unseen ?? [...ids]).map(id => id + '.png');
      checkBlindWaterSheets(required, verdicts, path.join(out, 'blind'));
      record.second = secondLook(verdicts, ids, previous);
      delete record.look.blindSheetsOwed;
      /* a body looked at again (its sheet, or its shore tiles <id>~NN.png) is what this look says of it: an earlier
         "cannot tell" goes unless it is said again (Ribbingsfors's lake, told on its tiles) */
      const sheets = (verdicts.sheets ?? []).map(String);
      const seenNow = new Set(sheets.map(f => f.replace(/(~\d+)?\.png$/, '')));
      /* ...unless the look saw only some of its tiles (the ones a trace moved), which says nothing of the others: what
         an earlier look said of the body stays, and what this one says of those tiles is added to it (Bro Hof's ~18) */
      const tilesOf = id => Object.keys(record.look?.tiles ?? {}).filter(tile => tile.startsWith(`${id}~`));
      const partly = id => !sheets.includes(`${id}.png`) && tilesOf(id).some(tile => !sheets.includes(`${tile}.png`));
      for (const id of [...seenNow].filter(partly)) {
        const on = sheets.filter(f => f.startsWith(`${id}~`)).map(f => f.slice(id.length).replace(/\.png$/, '')).join(', ');
        const was = previous?.doubts?.[id], said = verdicts.doubts?.[id];
        if (was && said) record.second.doubts[id] = { reason: `${was.reason} | Looked at again on ${on}: ${said}`, resolution: null, fault: null };
        else if (was) record.second.doubts[id] = was;
        const before = previous?.cannotTell?.[id], now = verdicts.cannotTell?.[id];
        if (before) record.second.cannotTell[id] = now ? `${before} | On ${on}: ${now}` : before;
        seenNow.delete(id);
      }
      for (const id of Object.keys(record.second.cannotTell)) if (seenNow.has(id) && !verdicts.cannotTell?.[id]) delete record.second.cannotTell[id];
    }
    for (const [name, field] of [['resolve', 'resolution'], ['fault', 'fault']]) for (const [id, said] of Object.entries(pairs(name))) {
      const doubt = record.second?.doubts?.[id];
      if (!doubt) throw new Error(`the second look has no doubt on ${id}`);
      Object.assign(doubt, { resolution: null, fault: null, [field]: said });
    }
    fs.writeFileSync(recordFile(groundId), recordText(record));
  } else if (!argv.includes('--check')) {
    await trace({ groundId, photosRoot: path.resolve(arg('photos-root', ROOT)), out, only: arg('body') ? new Set(arg('body').split(',')) : null });
    return;
  }
  /* --looked: the record and its looks, against the trace just made, before any pack is emitted (the rebuild's water
     step); without it, also that every layout's published pack draws the record (the quality step, the test) */
  const looked = argv.includes('--looked'), proposed = path.join(out, 'traced-water.json');
  const errors = waterRecordProblems(groundId, looked ? { packs: false, proposal: fs.existsSync(proposed) ? json(proposed) : null, out } : {});
  console.log(JSON.stringify({ ground: groundId, record: fs.existsSync(recordFile(groundId)) ? tracedWaterPath(groundId) : 'none', errors }, null, 1));
  process.exitCode = errors.length ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error(error.message); process.exit(1); });
}
