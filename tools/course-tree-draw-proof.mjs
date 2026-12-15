/* Real measured trees and stand representatives within the existing 90 m play
   corridor. Compare the detailed planter's accepted records to Lätt 3D's actual
   shuffled instance buffer at full near LOD. Report the low-quality thinning
   separately. Far lattice trees and billboards are outside this view. */
import fs from 'node:fs';
import { measureLandmarks } from './tree-pipeline/landmarks.mjs';
import { isMeasuredTree, isSurveyedFairwayTree } from '../packages/course-v2/object-registry.mjs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createHash } from 'node:crypto';
import { parseChunkEnvelope } from '../packages/course-v2/chunk.mjs';
import { decodeStandField } from '../packages/course-v2/stand-field.mjs';
import { rasterizeGroundAtlas } from '../apps/golf/src/engine/atlas.js';
import { detailedAtlasFeatures } from '../apps/golf/course-detailed-draw-inputs.mjs';
import { SURFACE } from '../apps/golf/src/engine/surface.js';
import { ringSD, smooth, withinRing } from '../apps/golf/src/engine/geom.js';
import { teePadSurfaceOwners } from '../apps/golf/src/engine/tee-surface-ownership.mjs';
import { fitLine } from '../apps/golf/src/engine/exact-class-sdf.mjs';
import { buildGroundSurfaceFeatures } from '../apps/golf/src/engine/surface-features.mjs';
import { createTreeRules, plantTile, TREE_FLOATS } from '../apps/golf/src/map/map-trees.mjs';
import { planV2Vegetation, measuredTrunkSpot, trunkGround, trunkSeatReach } from '../apps/golf/src/engine/v2-vegetation.mjs';
import { landcoverSampler, unpackNibbles } from '../apps/golf/src/engine/landcover.mjs';
import { lineDistance } from '../packages/course-geo/mapping/crossing-review.mjs';
import placementCrowns from '../apps/golf/src/data/tree-placement-crowns.mjs';

export function readTreeRaster(publicRoot, ref) {
  if (!ref) return null;
  const r = JSON.parse(fs.readFileSync(path.join(publicRoot, ref.url)));
  return { ...r, cells: unpackNibbles(zlib.inflateRawSync(Buffer.from(r.b64, 'base64')), r.nx * r.nz) };
}
function layer(publicRoot, ref, id) {
  if (!ref) return null;
  const bytes = fs.readFileSync(path.join(publicRoot, ref.url));
  if (bytes.length !== ref.bytes || createHash('sha256').update(bytes).digest('hex') !== ref.sha256) throw new Error(`${ref.url}: vegetation chunk digest mismatch`);
  const { header, encodedPayload, codec } = parseChunkEnvelope(bytes);
  if (header.id !== id || header.kind !== ref.kind) throw new Error(`${ref.url}: wrong tile or layer`);
  return { header, payload: codec === 'deflate-raw' ? zlib.inflateRawSync(encodedPayload) : encodedPayload };
}

export function readObjectRecords(publicRoot, tile) {
  const objects = layer(publicRoot, tile.layers.objects, tile.id);
  return objects ? JSON.parse(objects.payload).records : [];
}
const played = new Set([SURFACE.GREEN, SURFACE.FRINGE, SURFACE.TEE, SURFACE.SAND, SURFACE.WASTE,
  SURFACE.FAIRWAY, SURFACE.SEMI, SURFACE.PATH, SURFACE.ASPHALT, SURFACE.GRAVEL, SURFACE.DIRT]);
const className = new Map(Object.entries(SURFACE).map(([name, value]) => [value, name.toLowerCase()]));
const key = (x, z) => `${Math.fround(x)},${Math.fround(z)}`;
const digest = items => createHash('sha256').update(items.sort().join('\n')).digest('hex');
const bbox = ring => {
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, z] of ring) { box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], z); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], z); }
  return box;
};
const nearBox = (x, z, [x0, z0, x1, z1], pad) => x >= x0 - pad && x <= x1 + pad && z >= z0 - pad && z <= z1 + pad;

/* A facility keeps trees off its footprint: `excludeVegetation` in the shared campus receipts, `vegetationExclusion` in
   Ängsö's own (scenery/angso-facilities.mjs). */
export const clearsTrees = f => Boolean(f.excludeVegetation || f.vegetationExclusion);

/* The player's species order (ghibli-tree-assets.mjs GHIBLI_SPECIES, which imports three; tree-draw-proof.test.mjs holds
   the two equal). */
export const PLAYER_SPECIES = Object.freeze(['gran', 'tall', 'björk', 'al', 'ek']);

/* Each species' crown at template scale as the high-quality player places it (main.js SPECIES: `placement.base`, the
   drawn Hero crown's underside, from the woodland library's record of the catalogue's first variant). */
export function playerCrownBases(publicRoot, groundId) {
  const catalogue = JSON.parse(fs.readFileSync(path.join(publicRoot, 'models/trees',
    groundId === 'visby' ? 'realistic-visby.json' : 'realistic-v2.json'), 'utf8'));
  return PLAYER_SPECIES.map(key => {
    const entry = catalogue.species.find(s => s.key === key);
    const crown = placementCrowns[entry?.variants[0]?.tiers.hero?.sha256];
    if (!crown) throw new Error(`${key}: no placement crown for the catalogue's first Hero variant`);
    return { base: crown.base, height: crown.height };
  });
}

/* Ängsö's own campus keeps more trees out than its footprints (scenery/angso.js isFacilityTreeObstruction, 15 December):
   a trunk within 0.3 m of a building or on the campus paving, and a crown that hangs within its radius and 0.25 m of a
   building, lower than its roof top while the tree stands above its floor. Each building's floor and roof are its GLB
   node's bounds (positions in the receipt's own frame, held absolute in RH2000). Only a receipt in that form, with
   `vegetationExclusion` on its facilities, takes the rule: the shared campus receipts' players keep the footprint alone. */
export function ownCampusTreeRule({ facility, publicRoot, groundId, crownBases = null }) {
  const own = facility?.facilities?.filter(f => 'vegetationExclusion' in f) ?? [];
  if (!own.length) return null;
  crownBases ??= playerCrownBases(publicRoot, groundId);
  const bytes = fs.readFileSync(path.join(publicRoot, facility.asset.url));
  if (bytes.readUInt32LE(0) !== 0x46546c67) throw new Error(`${facility.asset.url}: not a GLB`);
  const gltf = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString('utf8'));
  const nodeIndex = new Map(gltf.nodes.map((node, index) => [node.name, index]));
  const heights = name => {
    let floor = Infinity, roof = -Infinity;
    const walk = index => {
      const node = gltf.nodes[index];
      if (node.matrix || node.translation || node.rotation || node.scale) throw new Error(`GLB node ${node.name} carries a transform`);
      if (node.mesh !== undefined) for (const primitive of gltf.meshes[node.mesh].primitives) {
        const accessor = gltf.accessors[primitive.attributes.POSITION];
        if (accessor.normalized) throw new Error(`GLB node ${node.name}: quantized positions`);
        floor = Math.min(floor, accessor.min[1]); roof = Math.max(roof, accessor.max[1]);
      }
      for (const child of node.children ?? []) walk(child);
    };
    if (!nodeIndex.has(name)) throw new Error(`the GLB has no node ${name}`);
    walk(nodeIndex.get(name));
    return { floor, roof };
  };
  const buildings = own.filter(f => f.vegetationExclusion ?? ['building', 'shelter', 'canopy'].includes(f.kind)).map(f => {
    if (f.placement !== 'absolute-rh2000') throw new Error(`${f.id}: placement ${f.placement} is not replayed`);
    return { id: f.id, ring: f.footprintLocal, box: bbox(f.footprintLocal), ...heights(f.nodeName) };
  });
  const paving = own.flatMap(f => (f.groundSurfaceRingsLocal ?? []).map((ring, index) => ({ id: `${f.id}-ground-${index}`, ring, box: bbox(ring) })));
  const near = (item, x, z, margin) => nearBox(x, z, item.box, margin) && ringSD(x, z, item.ring) <= margin;
  /* x, z in the receipt's frame (the pack's); y the ground under the trunk; height and radius in metres */
  return (x, z, { y, height, radius, species }) => {
    const wall = buildings.find(b => near(b, x, z, .3)) ?? paving.find(p => near(p, x, z, .1));
    if (wall) return `campus exclusion ${wall.id}`;
    const crown = crownBases[species];
    const crownBottom = y - .25 + crown.base * height / crown.height;
    const roof = buildings.find(b => crownBottom < b.roof && y + height > b.floor && near(b, x, z, radius + .25));
    return roof ? `campus exclusion ${roof.id} roof` : null;
  };
}

export function treeDrawProof({ map, vectors, publicRoot, facility, heightAtWorld, plant = plantTile, placementRecord, survey = null, treePlots = [] }) {
  const rules = createTreeRules(map, placementRecord), { easting, northing } = map.ground.frame.origin;
  const routeBoxes = map.holes.map(h => ({ h, box: bbox(h.line) }));
  const owners = teePadSurfaceOwners(vectors.holes);
  const aprons = vectors.holes.flatMap(h => [{ ring: h.green.ring, pad: 13, inside: 3, weight: 0.85 },
    ...h.tees.pads.filter(t => owners.has(t)).map(t => ({ ring: t.ring, pad: 7, inside: 1, weight: 0.7 }))]);
  for (const a of aprons) a.box = bbox(a.ring);
  // A facility keeps vegetation out of its footprint, and out of each place beside its walls that an evidence
  // record shows to be its roof (vegetationExclusionsLocal), as the ground's scenery module does at boot.
  const feet = (facility?.facilities ?? []).filter(clearsTrees).flatMap(f => [{ ...f, box: bbox(f.footprintLocal) },
    ...(f.vegetationExclusionsLocal ?? []).map(e => ({ id: `${f.id} ${e.record}`, footprintLocal: e.ring, box: bbox(e.ring) }))]);
  // A record named so is left out wherever its trunk would be seated, as the ground's scenery module leaves it out.
  const withheld = new Set((facility?.facilities ?? []).filter(clearsTrees)
    .flatMap(f => (f.vegetationExclusionsLocal ?? []).map(e => e.record)));
  // and what Ängsö's own campus keeps out besides (ownCampusTreeRule), tested where the trunk is drawn
  const campusRule = ownCampusTreeRule({ facility, publicRoot, groundId: map.ground.groundId });
  const campusReason = (x, z, tree) => campusRule ? campusRule(...map.frame.toPack(x, z), tree) : null;
  const campusKept = tree => !campusReason(tree.x, tree.z, tree);
  const points = [...vectors.holes.flatMap(h => [...h.line, ...h.green.ring]), ...vectors.scenery.greens.flat(), ...vectors.scenery.range.flat()];
  const bounds = bbox(points), snap = n => Math.round(n / 36) * 36;
  const CORE = { x0: snap(bounds[0] - 150), z0: snap(bounds[1] - 150), x1: snap(bounds[2] + 150), z1: snap(bounds[3] + 150) };
  const infra = { ...vectors.infra };
  for (const name of ['roads', 'tracks', 'paths', 'railway']) infra[name] = (infra[name] ?? []).map(way =>
    way.line?.length > 2 ? { ...way, line: fitLine(way.line, { cornerDeg: 60, chordError: 0.05 }) } : way);
  const features = buildGroundSurfaceFeatures({ holes: vectors.holes, model: { ...vectors, infra }, smoothEdges: true });
  const raster = rasterizeGroundAtlas({ CORE, features: detailedAtlasFeatures(features), classesOnly: true });
  const mownAt = map.mown ? landcoverSampler(map.mown) : null;
  const footAt = (x, z) => feet.find(f => withinRing(x, z, f.footprintLocal, 0.2));
  // The ground a measured tree's trunk meets, read as main.js trunkGroundAt reads it.
  const groundOf = (wx, wz) => {
    const [x, z] = map.frame.toPack(wx, wz), i = Math.floor(x - CORE.x0), j = Math.floor(z - CORE.z0);
    if (i < 0 || j < 0 || i >= raster.bounds.w || j >= raster.bounds.h) return null;
    return trunkGround(raster.classes[j * raster.bounds.w + i], mownAt?.(x, z) === 1);
  };
  const exclude = (wx, wz, record) => {
    const [x, z] = map.frame.toPack(wx, wz), i = Math.floor(x - CORE.x0), j = Math.floor(z - CORE.z0);
    if (i < 0 || j < 0 || i >= raster.bounds.w || j >= raster.bounds.h) return 'outside detailed atlas';
    const surface = raster.classes[j * raster.bounds.w + i];
    const fairwayTree = surface === SURFACE.FAIRWAY && isSurveyedFairwayTree(record);
    if (!fairwayTree && played.has(surface)) return `detailed atlas ${className.get(surface)}`;
    if (!fairwayTree && mownAt?.(x, z) === 1) return 'photographic mowing mask';
    const foot = footAt(x, z);
    if (foot) return `campus exclusion ${foot.id}`;
    // The apron keeps trees a rule placed off greens' and tees' surrounds; a
    // measured tree is judged by the exact surfaces above (main.js onPlayedSurface).
    if (fairwayTree || isMeasuredTree(record)) return null;
    const apron = aprons.find(a => nearBox(x, z, a.box, a.pad) && (1 - smooth(a.inside, a.pad, ringSD(x, z, a.ring))) * a.weight > 0.05);
    return apron ? 'detailed green or tee apron' : null;
  };
  const byHole = Object.fromEntries(map.holes.map(h => [h.n, { individual: 0, stand: 0, detailedOnly: 0, mapOnly: 0, identities: [], mapIdentities: [] }]));
  const errors = [], differences = [], seats = [];
  const observed = { detailed: [], map: [] };
  const plots = Object.fromEntries(treePlots.map(({ id, includeCrowns }) => [id, { detailed: [], map: [], ...(includeCrowns ? {detailedLow: []} : {}) }]));
  let tiles = 0, woodlandThinned = 0, standThinned = 0, mapCount = 0;
  for (const t of map.ground.tiles.filter(t => t.lod === 0 && (t.layers.objects || t.layers.stands))) {
    const node = { id: t.id, x0: t.bounds.minEasting - easting, z0: northing - t.bounds.maxNorthing, size: t.bounds.maxEasting - t.bounds.minEasting };
    const nearby = routeBoxes.filter(r => nearBox(node.x0 + node.size / 2, node.z0 + node.size / 2, r.box, 90 + node.size / 2));
    const radius = survey?.radiusMetres ?? 0;
    const controls = survey?.controls.filter(p => nearBox(p.easting, p.northing,
      [t.bounds.minEasting, t.bounds.minNorthing, t.bounds.maxEasting, t.bounds.maxNorthing], radius)) ?? [];
    // Structural samples include crowns that overhang the plot from another tile.
    const intersecting = treePlots.filter(({ bbox: [west, south, east, north], includeCrowns }) => includeCrowns ||
      (t.bounds.minEasting <= east && t.bounds.maxEasting >= west && t.bounds.minNorthing <= north && t.bounds.maxNorthing >= south));
    // The detailed player keeps every trunk out of a facility's footprint, near play
    // or not (main.js isFacilityInterior), so a tile under a footprint is read too.
    const corners = [[node.x0, node.z0], [node.x0 + node.size, node.z0 + node.size]].map(([x, z]) => map.frame.toPack(x, z));
    const tileBox = [Math.min(corners[0][0], corners[1][0]), Math.min(corners[0][1], corners[1][1]),
      Math.max(corners[0][0], corners[1][0]), Math.max(corners[0][1], corners[1][1])];
    const campus = feet.some(f => f.box[0] <= tileBox[2] + 0.2 && f.box[2] >= tileBox[0] - 0.2
      && f.box[1] <= tileBox[3] + 0.2 && f.box[3] >= tileBox[1] - 0.2);
    if (!nearby.length && !controls.length && !intersecting.length && !campus) continue;
    const recordDraw = (mode, id, x, z, height, crownRadius, keptLow = false, original = null, difference = null) => {
      const e = easting + x, n = northing - z;
      for (const plot of intersecting) if (nearBox(e, n, plot.bbox, plot.includeCrowns ? crownRadius : 0)) {
        const provenance = id ? {kind: 'individual', id} : {
          kind: 'stand', id: t.id + '/stand/' + key(x, z),
          cell: [Math.floor((easting + (original?.x ?? x) - t.bounds.minEasting) / stand.section.cellMetres),
            Math.floor((t.bounds.maxNorthing - northing + (original?.z ?? z)) / stand.section.cellMetres)]
        };
        const draw = { easting: e, northing: n, height, radius: crownRadius, ...provenance,
          ...(plot.includeCrowns && difference ? { detailedExclusion: difference } : {}) };
        plots[plot.id][mode].push(draw);
        if (keptLow && plot.includeCrowns) plots[plot.id].detailedLow.push(draw);
      }
      if (controls.some(p => Math.hypot(e - p.easting, n - p.northing) <= radius))
        observed[mode].push({ id: id ?? t.id + '/stand/' + key(x, z), class: 'tree', stand: !id, easting: e, northing: n });
    };
    tiles++;
    const owner = (x, z) => {
      let nearest = null, dist = 90;
      for (const { h, box } of nearby) {
        if (!nearBox(x, z, box, 90)) continue;
        const d = lineDistance([x, z], h.line);
        if (d < dist) { nearest = h.n; dist = d; }
      }
      return nearest;
    };
    const objects = readObjectRecords(publicRoot, t), s = layer(publicRoot, t.layers.stands, t.id);
    const stand = s ? { payload: s.payload, section: s.header.standField } : null;
    const objectAt = new Map(objects.filter(o => o.class === 'tree').map(o => [key(o.easting - easting, northing - o.northing), o.id]));
    const byId = new Map(objects.map(o => [o.id, o]));
    const input = { tiles: [{ id: t.id, bounds: t.bounds, objects, stands: stand && decodeStandField(stand.payload, stand.section) }] };
    // The detailed planter's seats: a measured crown off open ground, its trunk beside
    // the ground it leans over, or on kept ground where measured (measuredTrunkSpot).
    // A seat where measured is recorded too: the map's own rule keeps trees off its
    // fairway rings and mown ground, and the record makes it draw that tree as well.
    const tileSeats = new Map();
    const seatAt = (x, z, record) => {
      // Past the atlas this replay cannot read the ground the player reads (main.js
      // falls back to its analytic classifier there), so it seats nothing there.
      if (!isMeasuredTree(record) || exclude(x, z, record) === 'outside detailed atlas') return null;
      const seat = measuredTrunkSpot(x, z, trunkSeatReach(record), groundOf);
      // main.js cuts a tree that stands in a facility's footprint after planting it, and one its facility names
      if (!seat || footAt(...map.frame.toPack(...seat)) || withheld.has(record.id)) return null;
      tileSeats.set(key(x, z), { id: record.id, tile: t.id, at: [Math.fround(x), Math.fround(z)], seat });
      return seat;
    };
    const placement = { mapper: { toWorld: (e, n) => [e - easting, northing - n] }, groundHeightAt: heightAtWorld, excludeAt: exclude, seatAt,
      species: rules.species, defaultSpecies: rules.defaultSpecies, shoreDistanceAt: rules.shoreDistanceAt };
    // main.js leaves a planned tree out where the campus would stand in it, after planting it (the plan is frozen)
    const planned = planV2Vegetation(input, placement).instances, detailed = campusRule ? planned.filter(campusKept) : planned;
    for (const { id, seat } of tileSeats.values()) objectAt.set(key(...seat), id);
    seats.push(...tileSeats.values());
    const low = new Set(planV2Vegetation(input, { ...placement, lowQuality: true }).instances.filter(campusKept).map(tree => key(tree.x, tree.z)));
    const detailedPositions = intersecting.some(p => p.includeCrowns) ? new Set(detailed.map(tree => key(tree.x, tree.z))) : null;
    const packed = [];
    const data = plant({ node, ground: map.ground, rules, objects, stand, groundAt: heightAtWorld,
      onPacked: controls.length || intersecting.length ? (tree, index) => { packed[index] = tree; } : null });
    const light = new Map();
    for (let k = 0; k < data.length; k += TREE_FLOATS) {
      const x = data[k], z = data[k + 2], hole = owner(x, z);
      const shape = rules.catalogue.species[data[k + 6]];
      const drawn = { y: data[k + 1], height: data[k + 5] * shape.templateHeight, radius: data[k + 4] * shape.templateRadius, species: data[k + 6] };
      if (controls.length || intersecting.length) {
        const instance = packed[k / TREE_FLOATS];
        const id = instance ? instance.id : objectAt.get(key(x, z));
        const difference = detailedPositions && !detailedPositions.has(key(x, z))
          ? (exclude(instance?.x ?? x, instance?.z ?? z, byId.get(id)) ?? 'missing from detailed placement') : null;
        recordDraw('map', id, x, z, drawn.height, drawn.radius, false, instance, difference);
      }
      // Away from play the comparison is not kept tree by tree, but a map tree standing
      // in a facility the detailed player keeps clear is still recorded for omission.
      const foot = hole == null && feet.length ? footAt(...map.frame.toPack(x, z)) : null;
      const offPlay = hole != null ? null : foot ? `campus exclusion ${foot.id}` : campusReason(x, z, drawn);
      if (offPlay) {
        const pos = key(x, z);
        differences.push({ id: objectAt.get(pos) ?? `${t.id}/stand/${pos}`, tile: t.id, hole: null,
          mode: 'map only or different height/species', at: [x, z], reason: offPlay });
      }
      if (hole != null) {
        const pos = key(x, z), id = objectAt.get(pos) ?? `${t.id}/stand/${pos}`;
        light.set(pos, { id, x, z, hole, height: data[k + 5], species: data[k + 6], drawn });
        byHole[hole].mapIdentities.push(id);
        mapCount++;
      }
    }
    for (const tree of detailed) {
      if (controls.length || intersecting.length) recordDraw('detailed', tree.kind === 'individual' ? tree.id : null, tree.x, tree.z, tree.height, tree.radius, low.has(key(tree.x, tree.z)));
      const hole = owner(tree.x, tree.z);
      if (hole == null) continue;
      const pos = key(tree.x, tree.z), id = tree.id ?? `${t.id}/stand/${pos}`, l = light.get(pos), totals = byHole[hole];
      totals[tree.kind]++;
      totals.identities.push(id);
      if (!low.has(pos)) { if (tree.kind === 'stand') standThinned++; else woodlandThinned++; }
      if (l && l.species === tree.species && Math.abs(l.height * rules.catalogue.species[l.species].templateHeight - tree.height) < 0.01) light.delete(pos);
      else {
        totals.detailedOnly++;
        differences.push({ id, tile: t.id, hole, mode: 'detailed only or different height/species', at: [tree.x, tree.z] });
      }
    }
    for (const l of light.values()) {
      byHole[l.hole].mapOnly++;
      differences.push({ id: l.id, tile: t.id, hole: l.hole, mode: 'map only or different height/species', at: [l.x, l.z], reason: exclude(l.x, l.z, byId.get(l.id)) ?? campusReason(l.x, l.z, l.drawn) ?? 'height, species or position' });
    }
  }
  for (const [hole, counts] of Object.entries(byHole)) {
    counts.recordSha256 = digest(counts.identities); delete counts.identities;
    counts.mapRecordSha256 = digest(counts.mapIdentities); delete counts.mapIdentities;
    if (counts.detailedOnly || counts.mapOnly) errors.push(`h${hole}: near tree draw differs, ${counts.detailedOnly} detailed only, ${counts.mapOnly} map only or changed`);
  }
  const landmarks = {};
  if (survey) for (const [mode, drawn] of Object.entries(observed)) {
    const positive = survey.controls.filter(c => c.expect === 'tree');
    const negative = survey.controls.filter(c => c.expect === 'no-tree');
    landmarks[mode] = [...measureLandmarks(positive, drawn.filter(t => !t.stand), survey.radiusMetres),
      ...measureLandmarks(negative, drawn, survey.radiusMetres)];
    for (const row of landmarks[mode]) if (!row.ok)
      errors.push(row.id + ': ' + mode + ' player ' + (row.expect === 'tree' ? 'omits the surveyed individual tree' : 'draws a tree on the open control'));
  }
  return { errors, ...(survey ? { landmarks } : {}), ...(treePlots.length ? { plots } : {}), inputs: map.treePlacementInputs, tiles, mapCount, woodlandThinned, standThinned, byHole, differences, seats, corridorMetres: 90 };
}
