/* Compare the geometry actually handed to the detailed atlas/deck and sheet
   builders with Lätt 3D's Canvas calls, in each routing's own frame. */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { decodePreparedWater } from '../apps/golf/src/engine/prepared-water.mjs';
import { waterModesDisagree, MODES_AGREE, nearPlay, reachableInSimulator } from './map-shores-bake.mjs';
import { waterReach, waterDryGround } from '../apps/golf/src/engine/water-reach.mjs';
import { buildStreamWater } from '../apps/golf/src/engine/stream-water.mjs';
import { makeLocalProjector, requireEpsg3006Collection } from '../packages/course-geo/mapping/compile-grid-course.mjs';
import { buildMapCourse } from '../apps/golf/src/map/map-course.mjs';
import { MAP_COLOURS } from '../apps/golf/src/map/map-paint.mjs';
import { buildGroundSurfaceFeatures } from '../apps/golf/src/engine/surface-features.mjs';
import { SURFACE } from '../apps/golf/src/engine/surface.js';
import { detailedDecks, detailedWaterRings } from '../apps/golf/course-detailed-draw-inputs.mjs';
import { applyTracedWater } from '../packages/course-pack/traced-water.mjs';
import { lineDistance } from '../packages/course-geo/mapping/crossing-review.mjs';
import { paintTiles } from './course-paint-calls.mjs';
import { facilityReceipt } from './bake-map-buildings.mjs';
import { raiseClubBuilding, replacedBy } from '../apps/golf/src/map/map-club-buildings.mjs';
import { treeDrawProof, readTreeRaster } from './course-tree-draw-proof.mjs';
import { palettePicture, paletteSamples, pictureSampler } from '../apps/golf/src/map/map-far-forest.mjs';
import { ringSD } from '../apps/golf/src/engine/geom.js';

const hash = rings => createHash('sha256').update(JSON.stringify(rings)).digest('hex');
const ringsOf = feature => [feature.ring, ...(feature.innerRings ?? [])];

function indexCalls(tiles) {
  const paths = new WeakMap(), calls = new Map();
  for (const tile of tiles) for (const buffer of ['colour', 'mask']) {
    const operations = tile[buffer];
    const lastWater = operations.findLastIndex(c => c.colour === '#f00' || c.method === 'image');
    for (const [index, call] of operations.entries()) {
      if (!call.rings) continue;
      if (!paths.has(call.rings)) paths.set(call.rings, hash(call.rings));
      const key = paths.get(call.rings);
      if (!calls.has(key)) calls.set(key, []);
      calls.get(key).push({ ...call, buffer, afterWater: index > lastWater });
    }
  }
  return calls;
}

// Check the dated source against the published pack and the actual player geometry.
export function surveyedChannelDrawProof(survey, sourceFrame, vectors, map) {
  const local = makeLocalProjector(sourceFrame);
  const errors = [], checked = [];
  const rings = items => new Set(items.map(points => hash(points)));
  const wet = rings(map.features.water.filter(b => b.surveyedChannel).map(b => b.ring));
  const wetland = rings(map.features.wetland);
  const detailedWetland = rings(vectors.veg?.wetland ?? []);
  const mapLines = new Set(map.features.streams.map(s => s.id));
  for (const feature of requireEpsg3006Collection(survey, 'reviewed channel reaches')) {
    const { id, properties, geometry } = feature;
    const type = properties.observation?.type;
    const reaches = (vectors.streams ?? []).filter(s => s.id === id);
    if (reaches.length !== 1 || reaches[0].sourceWayId !== properties.sourceWayId || reaches[0].observation?.type !== type) {
      errors.push(id + ': photographed reach missing, repeated or differently classified in the pack');
      continue;
    }
    const reach = reaches[0], open = type === 'observed-open-water';
    if (!['observed-open-water', 'vegetated-channel', 'no-distinct-open-water'].includes(type)) {
      errors.push(id + ': unknown photographed channel treatment');
      continue;
    }
    checked.push(id);
    // Flat finite control ground isolates the drawn horizontal extent from lake masking and missing terrain.
    const mesh = buildStreamWater([reach], () => 0);
    if (mapLines.has(id) || Boolean(reach.contextOnly) === open || Boolean(mesh.indices.length) !== open) errors.push(id + ': a player draws the wrong channel treatment');
    if (type === 'no-distinct-open-water') {
      const expected = geometry?.type === 'LineString' ? geometry.coordinates.map(local) : [];
      if (expected.length < 2 || expected.length !== reach.line.length ||
        expected.some(([x, z], i) => Math.hypot(x - reach.line[i][0], z - reach.line[i][1]) > .02))
        errors.push(id + ': published dry interval moved off the photographed reach');
      continue;
    }
    const banks = geometry?.type === 'MultiLineString' ? geometry.coordinates.map(pair => pair.map(local)) : [];
    if (banks.length < 2 || hash(reach.reviewedBanks ?? []) !== hash(banks)) {
      errors.push(id + ': published channel banks differ from the dated survey');
      continue;
    }
    const points = [...banks.map(b => b[0]), ...banks.map(b => b[1]).reverse()];
    const key = hash(points.map(p => map.frame.toWorld(...p)));
    if (wet.has(key) !== open || (!open && (!wetland.has(key) || !detailedWetland.has(hash(points)))))
      errors.push(id + ': surveyed bank polygon missing or assigned the wrong player material');
    if (open && (mesh.positions.length !== 9 * banks.length || banks.some(([a, b], k) => {
      const i = k * 9;
      return Math.hypot(a[0] - mesh.positions[i], a[1] - mesh.positions[i + 2]) > .01 ||
        Math.hypot(b[0] - mesh.positions[i + 6], b[1] - mesh.positions[i + 8]) > .01;
    }))) errors.push(id + ': Detailed water strip differs from the photographed banks');
  }
  return { checked, errors };
}

export function routingTreeDrawProof({ map, meta, vectors, publicRoot, facility, heightAtWorld, deriveTreePlacement, survey, treePlots }) {
  map.landcover = readTreeRaster(publicRoot, meta.landcover);
  map.mown = readTreeRaster(publicRoot, meta.mownSurface);
  const placementFile = path.join(publicRoot, 'models/map-tree-placement', meta.slug + '.json');
  if (!deriveTreePlacement && fs.existsSync(placementFile)) map.treePlacementRecord = JSON.parse(fs.readFileSync(placementFile));
  return treeDrawProof({ map, vectors, publicRoot, facility, heightAtWorld, survey, treePlots });
}

export function routingDrawProof({ meta, geo, vectors, model, ground, course, traced, heightAtWorld, inventory = [],
  sourceFrame, channelSurvey, publicRoot, buildings, facility, survey = null, treePlots, deriveTreePlacement = false, paint = paintTiles }) {
  const errors = [], byHole = Object.fromEntries(model.holes.map(h => [h.n, []]));
  const map = buildMapCourse({ meta, geo, vectors, ground, course });
  const channels = channelSurvey ? surveyedChannelDrawProof(channelSurvey, sourceFrame, vectors, map) : null;
  if (channels) errors.push(...channels.errors);
  const targets = [], detailed = buildGroundSurfaceFeatures({ holes: vectors.holes, model: vectors });
  const known = new Map();
  for (const feature of detailed) {
    for (const rings of [...(feature.rings ?? []).map(r => [r]), ...(feature.polygons ?? []).map(p => p.rings)]) {
      const key = hash(rings);
      if (!known.has(key)) known.set(key, []);
      known.get(key).push(feature);
    }
  }
  function target({ id, kind, hole = null, rings, width = null, colour = null }) {
    const at = rings[0][0];
    const nearest = hole ?? model.holes.reduce((best, h) => {
      const distance = lineDistance(at, h.line);
      return distance < best.distance ? { hole: h.n, distance } : best;
    }, { distance: Infinity }).hole;
    const worldRings = rings.map(r => r.map(p => map.frame.toWorld(...p)));
    targets.push({ id, kind, rings: worldRings, key: hash(worldRings), width, colour });
    byHole[nearest].push({ id, kind, ownership: hole === null ? 'ground feature, nearest line' : 'source hole' });
  }
  const surfaces = (id, rings, surface, hole) => known.get(hash(rings))?.some(f =>
    f.surface === surface && (hole ? f.hole === hole : f.sourceId === id));
  const requireId = vectors.drawRecordVersion >= 1;
  for (const h of model.holes) {
    const pack = vectors.holes.find(p => p.n === h.n);
    const authored = new Set(h.bunkers.map(b => hash(ringsOf(b))));
    for (const b of pack?.bunkers ?? []) if (!authored.has(hash(ringsOf(b)))) errors.push(`h${h.n}: unsupported sand footprint in pack at ${b.ring?.[0]}`);
    for (const b of h.bunkers) {
      const id = b.sourceFeatureId, rings = ringsOf(b), fp = hash(rings);
      if (!id) { errors.push(`h${h.n}: source bunker missing stable ID`); continue; }
      const matches = pack?.bunkers.filter(p => hash(ringsOf(p)) === fp) ?? [];
      const mapHole = map.holes.find(p => p.n === h.n), projected = rings.map(r => r.map(p => map.frame.toWorld(...p)));
      if (!mapHole?.bunkers.some((r, i) => hash([r, ...mapHole.bunkerIslands[i]]) === hash(projected)))
        errors.push(`${id}: map bunker has no matching footprint and islands on hole ${h.n}`);
      if (matches.length !== 1 || (requireId && matches[0].id !== id) || !surfaces(id, rings, SURFACE.SAND, h.n))
        errors.push(`${id}: missing or displaced detailed sand on hole ${h.n}`);
      target({ id, kind: 'bunker', hole: h.n, rings });
    }
  }
  const mapped = new Set(model.scenery.mappedFeatures?.map(f => f.id));
  for (const f of vectors.scenery?.mappedFeatures ?? []) if (['hardstanding', 'waste_sand'].includes(f.kind) && !mapped.has(f.id))
    errors.push(`${f.id}: unsupported ${f.kind} in pack`);
  for (const f of model.scenery.mappedFeatures ?? []) {
    if (!['hardstanding', 'waste_sand'].includes(f.kind)) continue;
    const actual = vectors.scenery?.mappedFeatures?.find(p => p.id === f.id);
    // Read the source model independently of either renderer. Unspecified yard
    // material has the shared gravel display; only surveyed asphalt uses road.
    const asphalt = f.material === 'asphalt';
    const surface = f.kind === 'waste_sand' ? SURFACE.WASTE : asphalt ? SURFACE.ASPHALT : SURFACE.GRAVEL;
    const colour = f.kind === 'waste_sand' ? MAP_COLOURS.waste : asphalt ? MAP_COLOURS.road : MAP_COLOURS.gravel;
    if (!actual || actual.hole !== f.hole || !surfaces(f.id, f.rings, surface, null))
      errors.push(`${f.id}: detailed surface missing or changed its owner or island rings`);
    target({ id: f.id, kind: f.kind, hole: f.hole ?? null, rings: f.rings, colour });
  }
  const wet = applyTracedWater(model.water, traced);
  const byOuter = new Map(vectors.water.map(b => [hash([b.ring]), b]));
  const expectedWater = new Set(wet.map(b => hash([b.ring])));
  for (const b of vectors.water) if (!expectedWater.has(hash([b.ring]))) errors.push(`unsupported water footprint in pack at ${b.ring[0]}`);
  for (const b of wet) {
    const id = b.id ?? b.sourceFeatureId, rings = ringsOf(b), actual = byOuter.get(hash([b.ring]));
    if (!actual || (requireId && actual.id !== id) || actual.level !== b.level || hash(detailedWaterRings(actual)) !== hash(rings))
      errors.push(`${id}: detailed water missing or changed its level, geometry or dry islands`);
    target({ id, kind: 'water', rings });
  }
  const deckInputs = detailedDecks(vectors, (x, z) => heightAtWorld(...map.frame.toWorld(x, z)));
  const observed = new Set(inventory.map(b => b.id));
  for (const b of vectors.infra.bridges ?? []) if (!observed.has(b.id)) errors.push(`${b.id}: drawn deck without crossing evidence`);
  for (const b of inventory) {
    const actual = vectors.infra?.bridges?.find(x => x.id === b.id);
    const centre = [b.at[0] - sourceFrame.easting, sourceFrame.northing - b.at[1]];
    const drawn = deckInputs.find(d => d.id === b.id);
    if (!drawn?.vertices || !drawn.ring?.length || lineDistance(centre, actual.line) > Math.max(2, actual.w) || (b.width != null && b.width !== actual.w)
        || (b.style !== 'unknown' && actual.kind !== b.style)) {
      errors.push(`${b.id}: observed deck missing or misplaced in detailed draw input`);
      continue;
    }
    target({ id: b.id, kind: 'bridge', rings: [actual.ring ?? actual.line], width: actual.ring ? null : actual.w });
  }
  const pictures = publicRoot ? readWaterPictures(publicRoot, ground.groundId) : {};
  const calls = indexCalls(paint(map, targets.map(t => t.rings[0][0]), pictures));
  for (const target of targets) {
    const items = calls.get(target.key) ?? [], { kind, id } = target;
    const has = (buffer, colour, method = 'fill') => items.some(c => c.buffer === buffer && c.colour === colour && c.method === method
      && (method === 'fill' ? c.rule === 'evenodd' : c.width === target.width));
    if (kind === 'bridge') {
      const method = target.width ? 'stroke' : 'fill';
      if (!has('colour', MAP_COLOURS.bridge, method)) errors.push(`${id}: map does not paint the deck at its measured width and position`);
      if (!items.some(c => c.buffer === 'mask' && c.method === method && c.colour === '#0ff' && c.operation === 'multiply'
          && c.afterWater && (method === 'fill' ? c.rule === 'evenodd' : c.width === target.width)))
        errors.push(`${id}: map water covers the deck or its material mask has no measured deck cut`);
    } else {
      const colour = target.colour ?? { water: MAP_COLOURS.water, bunker: MAP_COLOURS.sand }[kind];
      if (!has('colour', colour)) errors.push(`${id}: map colour missing the ${kind} footprint or its islands`);
      if (kind !== 'hardstanding' && !has('mask', kind === 'water' ? '#f00' : '#00f'))
        errors.push(`${id}: map material mask missing the ${kind} footprint or its islands`);
    }
  }
  const building = publicRoot && (buildings || facility) ? buildingDrawProof({ ground, map, publicRoot, heightAtWorld, record: buildings, receipt: facility }) : null;
  if (building) {
    errors.push(...building.errors);
    for (const b of building.masses) byHole[b.hole].push({ id: b.id, kind: 'building mass', ownership: 'ground feature, nearest line' });
  }
  const water = publicRoot ? preparedWaterDrawProof({ meta, vectors, publicRoot, pictures, frame: map.frame,
    heightAt: (x, z) => heightAtWorld(...map.frame.toWorld(x, z)) }) : null;
  if (water) errors.push(...water.errors);
  let trees = null;
  if (publicRoot) {
    trees = routingTreeDrawProof({ map, meta, vectors, publicRoot, facility, heightAtWorld, deriveTreePlacement, survey, treePlots });
    errors.push(...trees.errors);
  }
  return { errors, byHole, records: targets.length, building, water, trees, ...(channels ? { channels } : {}), identity: requireId ? 'published IDs' : 'legacy exact whole geometry against source IDs',
    islands: targets.reduce((n, t) => n + t.rings.length - 1, 0) };
}

export function buildingDrawProof({ ground, map, publicRoot, heightAtWorld, record, receipt }) {
  const expected = facilityReceipt(ground.groundId, { ground, frame: map.frame }, publicRoot);
  const errors = [], masses = [];
  if (!expected || !record || record.frame !== ground.frame.fingerprint) return { errors: ['missing club building draw record in current frame'], masses };
  const replaced = replacedBy(record.replaces);
  for (const id of expected.replaces.ids) {
    const footprint = map.features.structures.find(s => s.id === id);
    if (!footprint || !replaced(footprint)) errors.push(`${id}: footprint remains under its replacement or is missing`);
  }
  if (hash(record.replaces) !== hash(expected.replaces)) errors.push('replacement footprint IDs or positions differ from detailed GLB receipt');
  for (const building of expected.buildings) {
    const actual = record.buildings.find(b => b.id === building.id);
    if (!actual) {
      errors.push(`${building.id}: map building is missing from the detailed GLB comparison`);
      continue;
    }
    const fields = new Set([...Object.keys(building), ...Object.keys(actual)]);
    const changed = [...fields].filter(key => JSON.stringify(actual[key]) !== JSON.stringify(building[key]));
    if (changed.length) {
      /* a figure is named with both readings, so a reproduced last digit can be told from a moved building */
      const named = changed.map(key => typeof building[key] === 'number' || typeof actual[key] === 'number'
        ? `${key} (map ${actual[key]}, GLB ${building[key]})` : key);
      errors.push(`${building.id}: map building differs from detailed GLB in ${named.join(', ')}`);
      continue;
    }
    if (!raiseClubBuilding(actual, heightAtWorld).length) {
      errors.push(`${building.id}: map building has no drawable faces at the sampled terrain heights`);
      continue;
    }
    const point = actual.feet[4];
    const nearest = map.holes.reduce((best, h) => {
      const distance = lineDistance(point, h.line);
      return distance < best.distance ? { hole: h.n, distance } : best;
    }, { distance: Infinity }).hole;
    masses.push({ id: actual.id, hole: nearest, footprintIds: receipt.facilities.find(f => f.id === actual.id)?.sourceBuildingIds ?? [] });
  }
  if (record.buildings.length !== expected.buildings.length) errors.push('map draws an extra or missing building mass');
  const simplified = new Set(expected.buildings.map(b => b.id));
  const nonBuildings = receipt.facilities.filter(f => !simplified.has(f.id)).map(f => f.id);
  return { errors, masses, nonBuildings };
}

/* This is the detailed boot's recorded post-measurement input, including its
   actual lake levels and island exclusions. The map shore atlas has a different
   level record. Their agreement cannot be inferred from using one source pack. */
export const MISSING_WATER_PREPARATION = 'published detailed water preparation missing';

export function registeredWaterBytes(publicRoot, ref) {
  if (!ref.url) return { error: 'registered detailed water has no file' };
  const file = path.join(publicRoot, ref.url);
  if (!fs.existsSync(file)) return { error: 'registered detailed water file missing: ' + ref.url };
  const bytes = fs.readFileSync(file);
  if (bytes.length !== ref.bytes || createHash('sha256').update(bytes).digest('hex') !== ref.sha256)
    return { error: 'registered detailed water bytes changed: ' + ref.url };
  return { bytes };
}

export function preparedWaterDrawProof({ meta, vectors, publicRoot, pictures, frame, heightAt }) {
  const ref = meta.preparedWater;
  if (!ref && meta.preparedWaterUnsupported) return { errors: [], status: 'published live-water fallback', lakes: null };
  if (!ref) return { errors: [MISSING_WATER_PREPARATION], status: 'missing preparation', lakes: 0 };
  const { bytes, error } = registeredWaterBytes(publicRoot, ref);
  if (error) return { errors: [error], preparationIssue: error, lakes: 0 };
  const prepared = decodePreparedWater(zlib.inflateRawSync(bytes), ref.identity);
  const known = JSON.parse(prepared.inputs).knownBodies, byShape = new Map(known.map(w => [hash([w.ring]), w]));
  const errors = [], reaches = [], lakes = pictures.shores?.lakes ?? [];
  const islandSamples = { dry: 0, belowResolution: 0, wet: 0 };
  const flatAt = pictureSampler({ picture: pictures.land.water, ...pictures.land });
  const sprites = new Map(lakes.filter(l => l.layouts.includes(meta.slug)).map(l => [[l.points, ...l.first].join('|'), l]));
  const near = nearPlay(vectors.holes), dry = waterDryGround(vectors);
  for (const w of vectors.water) {
    const source = byShape.get(hash([w.ring])), key = [w.ring.length, ...w.ring[0]].join('|');
    if (!source || hash(source.holes ?? []) !== hash(w.innerRings ?? [])) errors.push(`water at ${w.ring[0]} absent or changed islands in detailed prepared data`);
    if (!source) continue;
    for (const ring of source.holes ?? []) {
      const { at, clearance } = interiorSample(ring);
      if (!at || clearance <= Math.max(pictures.land.spacing, prepared.waterBed.spacing)) { islandSamples.belowResolution++; continue; }
      const [x, z] = frame.toWorld(...at), lake = sprites.get(key), bed = prepared.waterBed;
      let alpha = flatAt(x, z);
      if (lake) {
        const col = Math.round((at[0] - lake.x0) / lake.cell), row = Math.round((at[1] - lake.z0) / lake.cell);
        if (col >= 0 && col < lake.cols && row >= 0 && row < lake.rows) {
          if (pictures.shores.picture.at(lake.bank[0] + col, lake.bank[1] + row)) alpha = 0;
          if (pictures.shores.picture.at(lake.wet[0] + col, lake.wet[1] + row)) alpha = 1;
        }
      }
      if (alpha || bed.inWater(x, z)) {
        errors.push(`island at ${at.map(n => n.toFixed(1))} inside ${w.ring[0]}: map or detailed water covers mapped dry land`);
        islandSamples.wet++;
      } else islandSamples.dry++;
    }
    if (!sprites.has(key)) {
      if (!reachableInSimulator(w, vectors.infra)) continue;
      const reach = waterReach({ ring: w.ring, level: source.level, heightAt, near, islands: source.holes ?? [], dry });
      if (!reach?.wet.includes(1)) continue;
    }
    reaches.push({ first: source.ring[0], points: source.ring.length, level: source.level });
  }
  for (const fault of waterModesDisagree({ slug: meta.slug, reaches, lakes })) errors.push(`lake at ${fault.first}: ${fault.why}`);
  return { errors, lakes: reaches.length, outlineOnly: known.length - reaches.length, islandSamples,
    fieldFlatsKeptDry: prepared.flatWater.refusedOnField?.length ?? 0,
    wetlandFlatsKeptDry: prepared.flatWater.refusedOnWetland?.length ?? 0, nearMetres: MODES_AGREE.nearMetres, farMetres: MODES_AGREE.farMetres };
}

/* A reproducible interior point with a measured margin from the traced bank.
   A narrow island below the source cell size still requires its vector cutout. */
function interiorSample(ring) {
  const x = ring.map(p => p[0]), z = ring.map(p => p[1]);
  const x0 = Math.min(...x), x1 = Math.max(...x), z0 = Math.min(...z), z1 = Math.max(...z);
  let at = null, clearance = 0;
  for (let r = 0; r < 11; r++) for (let c = 0; c < 11; c++) {
    const p = [x0 + (c + 0.5) * (x1 - x0) / 11, z0 + (r + 0.5) * (z1 - z0) / 11];
    const inside = -ringSD(...p, ring);
    if (inside > clearance) { at = p; clearance = inside; }
  }
  return { at, clearance };
}

function readWaterPictures(publicRoot, groundId) {
  const read = ref => {
    const bytes = fs.readFileSync(path.join(publicRoot, ref.file));
    if (createHash('sha256').update(bytes).digest('hex') !== ref.sha256) throw new Error(`${ref.file}: map picture/atlas digest mismatch`);
    return bytes;
  };
  const decode = ref => {
    const info = palettePicture(read(ref));
    return paletteSamples(info, zlib.inflateSync(Buffer.concat(info.data)));
  };
  const entry = JSON.parse(fs.readFileSync(path.join(publicRoot, 'models/map-land.json'))).grounds[groundId];
  return { land: { water: decode(entry.water), x0: entry.x0, z0: entry.z0, spacing: entry.spacing },
    shores: entry.shores ? { picture: decode(entry.shores.picture), lakes: Object.values(JSON.parse(read(entry.shores.lakes))) } : null };
}
