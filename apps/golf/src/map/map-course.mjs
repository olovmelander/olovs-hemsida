/* One course, in the map's world.

   Everything a golfer sees comes from two things the app already publishes for
   every layout: the GPK1 pack (holes, greens, fairways, bunkers, water, forest,
   paths) and the ground manifest (the height tiles). Neither is copied or
   rebaked, so the map cannot drift from the course the simulator draws, and a
   republished course reaches the map by itself. */
import { ringCheck } from './map-roof-colours.mjs';
import { mappedWaterShapes } from './map-hazard-geometry.mjs';
import { MAP_OFFLINE_CACHE, packIdentity, savedCourseStatus } from './map-offline-status.mjs';
import { inflate } from '../engine/codec.js';
import { decodeLandcover } from '../engine/landcover.mjs';
import { resolvePublishedGraph } from '../engine/v2-graph-source.mjs';
import { createMapFrame } from './map-frames.mjs';
import { groupBunkers } from './map-measure.mjs';
import { outlineOverLand } from './map-land.mjs';
import { clubRecord } from './map-club-buildings.mjs';
import { rangeMowing } from '../engine/range-mowing.mjs';
import { isTurfRangeTarget, mappedPathSurface } from '../engine/surface-features.mjs';
import { measuredMatLine } from '../engine/range-mat-line.mjs';
import { tracedTeeLine } from './map-range-bays.mjs';
import { fittedTransportLine } from '../engine/transport-line.mjs';
import { roadSurface, parkingSurface } from '../engine/road-surface.mjs';
import { surveyedParkingSpots } from '../engine/surveyed-parking.mjs';
import { stoneOf } from '../engine/rock-stones.mjs';

/* Traced ground, by the layer the map paints it in. */
const TRACED_SURFACES = Object.freeze({
  practice_bunker: 'otherBunkers', range_bunker: 'otherBunkers',
  mown_approach: 'otherFairways', range_tee_pad: 'otherTees', range_mat: 'mats', range_target_surface: 'grass',
  paved_path: 'paved', terrace: 'paved', non_turf_island: 'bare', sports_court: 'courts',
  clubhouse_roof_section: 'roofs', roof_solar: 'solar',
});
/* Ground with islands in it: its first ring is the outline, the rest are cut out. */
const ISLANDED_SURFACES = Object.freeze({ waste_sand: 'wasteAreas', hardstanding: 'hardstandings' });
/* WHAT THE MAP KNOWS OF A PACK. Nothing on the ground may be left off the map (owner rule, 4 November), and a pack
   is where new ground arrives: Bro Hof's forecourt was a mapped kind this file did not know, and went unpainted
   until it was seen on a phone. So every published pack is held to these lists (map.test.mjs): a mapped kind, or a
   list under `infra` or `scenery`, that is not here fails the test until it is painted, or named under
   `notDrawn` with the reason it is not ground. */
export const MAP_KNOWS = Object.freeze({
  mappedKinds: Object.freeze([...Object.keys(TRACED_SURFACES), ...Object.keys(ISLANDED_SURFACES), 'practice_green', 'ditch']),
  infra: Object.freeze(['paths', 'tracks', 'roads', 'buildings', 'farB', 'parking', 'piers', 'landuse', 'reserves', 'power', 'basins', 'pitches',
    'railway', 'mappedPoints', 'barriers', 'bridges', 'drainage', 'bulkheads']),
  scenery: Object.freeze(['range', 'greens', 'tees', 'fairways', 'bunkers', 'grass', 'practiceGreens', 'mappedFeatures', 'sourceFeatures',
    'rangeFacilities', 'rangeTee', 'cartPark', 'cartParks', 'woodlandContext']),
  /* the traced rock's own lists (packages/course-pack/traced-rock.mjs): its areas are vegetation `rock` */
  rock: Object.freeze(['stones']),
  notDrawn: Object.freeze({
    'infra.preserveMappedBoundaries': 'a flag for the detailed course', 'infra.bridgePlacement': 'a placement policy', 'infra.objectPlacement': 'a placement policy',
    'infra.vegetationPlacement': 'a placement policy', 'infra.terrainPlacement': 'a placement policy',
    'infra.wayfindingPlacement': 'controls automatic physical signs in the detailed view; the map draws its navigation from the route',
    'scenery.retiredSourceFeatures': 'traces withdrawn by review', 'scenery.ownerRingHashes': 'checksums of the rings the owner approved',
  }),
});
/* Norrfällsviken's source traces that reached no other list. */
const TRACED_SOURCES = Object.freeze({
  'lm-practice-green': 'practice_green', 'lm-range-field': 'range_target_surface',
  'lm-range-shelter': 'clubhouse_roof_section', 'lm-practice-shed': 'clubhouse_roof_section',
});
/* The surroundings record's roads carry a class, not a width. */
const ROAD_WIDTHS = Object.freeze({ trunk: 10, secondary: 8, tertiary: 7, unclassified: 5, residential: 5, living_street: 4, pedestrian: 3 });

const ringOf = item => (Array.isArray(item) ? item : item?.ring);
const isPoint = point => Array.isArray(point) && Number.isFinite(point[0]) && Number.isFinite(point[1]);
const validRing = (ring, least = 3) => Array.isArray(ring) && ring.length >= least && ring.every(isPoint);

function bbox(points) {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [x, z] of points) {
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  return { x0, z0, x1, z1 };
}

/* A layout whose greens all share one drawn shape has placeholder greens, not
   mapped ones: real greens never agree on their size. Their centres can still be
   used, but their edges say nothing, and the map must not read them as fact. */
export function greensAreGeneric(rings) {
  if (rings.length < 2) return false;
  const span = ring => {
    let widest = 0;
    for (const a of ring) for (const b of ring) widest = Math.max(widest, Math.hypot(a[0] - b[0], a[1] - b[1]));
    return widest;
  };
  const first = span(rings[0]);
  return rings.every(ring => ring.length === rings[0].length && Math.abs(span(ring) - first) < 0.15);
}

/* The record main.js accepts, and only that: a half-written one must not take the
   map down with it. */
export const validSurroundings = record => (record?.version === 1 && Array.isArray(record.buildings) && record.box && record.inner ? record : null);

/* The box a far building is published as: centre, half sizes and turn. */
function buildingCorners([cx, cz, halfWidth, halfDepth, turn]) {
  const c = Math.cos(turn), s = Math.sin(turn);
  return [[-halfWidth, -halfDepth], [halfWidth, -halfDepth], [halfWidth, halfDepth], [-halfWidth, halfDepth]]
    .map(([u, v]) => [cx + u * c - v * s, cz + u * s + v * c]);
}

export function buildMapCourse({ meta, geo, vectors, ground, course, landcover = null, mown = null, surroundings = null }) {
  const frame = createMapFrame(ground.groundId, ground.frame);
  const place = point => frame.toWorld(point[0], point[1]);
  const placeAll = points => points.map(place);
  const rings = (items, least = 3) => (items ?? []).map(ringOf).filter(ring => validRing(ring, least)).map(placeAll);

  const vegetationAreas = areas => (areas ?? []).filter(area => validRing(ringOf(area))).map(area =>
    area.innerRings?.length ? { ring: placeAll(area.ring), innerRings: area.innerRings.map(placeAll) } : placeAll(ringOf(area)));

  const holes = vectors.holes.map(hole => ({
    n: hole.n,
    par: hole.par,
    index: hole.idx ?? null,
    name: hole.name ?? null,
    note: hole.note ?? null,
    lengths: hole.t ?? [],
    line: placeAll(hole.line),
    pin: place(hole.pin ?? hole.green.c),
    green: { ring: placeAll(hole.green.ring), c: place(hole.green.c) },
    /* A tee's own position and card length, one per tee colour in the course's
       tee order. The hole's line starts at the back tee, whichever is played. */
    tees: (hole.tees?.marks ?? []).filter(mark => isPoint(mark?.c))
      .map(mark => ({ point: place(mark.c), metres: mark.m ?? null })),
    fairways: rings(hole.fairway?.rings),
    teePads: rings(hole.tees?.pads),
    bunkers: rings(hole.bunkers),
    bunkerIslands: (hole.bunkers ?? []).filter(b => validRing(ringOf(b))).map(b => (b.innerRings ?? []).filter(r => validRing(r)).map(placeAll)),
    tileIds: course.holes?.find(entry => entry.number === hole.n)?.tileIds ?? [],
  }));

  const { scenery = {}, veg = {}, infra = {}, surround = {} } = vectors;
  const photographedMats = measuredMatLine(scenery.rangeFacilities);
  const tracedLine = photographedMats ? null : tracedTeeLine(scenery.rangeFacilities, (scenery.range ?? [])[0]);
  const lines = (items, { fit = false, surface = false } = {}) => (items ?? [])
    .filter(item => validRing(item?.line, 2))
    .map(item => ({ line: placeAll(fit ? fittedTransportLine(item.line) : item.line), width: Number.isFinite(item.w) ? item.w : null, kind: item.kind ?? null,
      ...(surface ? { surface: roadSurface(item) } : {}),
      ...(item.id ? { id: item.id } : {}) }));
  const streams = vectors.streams ?? [];
  const surveyedWater = streams.filter(stream => !stream.contextOnly && stream.reviewedBanks?.length >= 2).map(stream => ({
    ring: [...stream.reviewedBanks.map(pair => pair[0]), ...stream.reviewedBanks.map(pair => pair[1]).reverse()],
    surveyedChannel: true,
  }));
  const far = validSurroundings(surroundings);
  /* A yard or a hayfield is published as one ring, a clear-fell as a list of them. */
  const ringOrRings = value => (isPoint(value?.[0]) ? rings([value]) : rings(value));
  const traced = Object.fromEntries(Object.values(TRACED_SURFACES).map(name => [name, []]));
  const rangeMarkers = [], hardstandingSurfaces = [], practice = new Map();
  // Older packs list the same outer ring under practiceGreens and mappedFeatures.
  // The mapped polygon also carries its islands; keep that representation.
  for (const item of scenery.practiceGreens ?? []) {
    const ring = ringOf(item);
    if (validRing(ring)) practice.set(JSON.stringify(ring), [ring]);
  }
  const tracedLines = [], islanded = Object.fromEntries(Object.values(ISLANDED_SURFACES).map(name => [name, []]));
  const named = (scenery.sourceFeatures ?? []).filter(item => TRACED_SOURCES[item.id]).map(item => ({ ...item, kind: TRACED_SOURCES[item.id] }));
  for (const item of [...(scenery.mappedFeatures ?? []), ...named]) {
    if (item.kind === 'practice_green' || isTurfRangeTarget(item)) {
      const outlines = (item.rings ?? [item.ring]).filter(ring => validRing(ring));
      if (outlines.length) practice.set(JSON.stringify(outlines[0]), outlines);
      continue;
    }
    if (item.kind === 'ditch') tracedLines.push(item);
    const islands = islanded[ISLANDED_SURFACES[item.kind]];
    if (islands) {
      const list = (item.rings ?? []).filter(ring => validRing(ring)).map(placeAll);
      if (list.length) {
        islands.push(list);
        if (item.kind === 'hardstanding') hardstandingSurfaces.push(mappedPathSurface(item));
      }
      continue;
    }
    const layer = item.kind === 'range_target_surface' && item.material === 'dark-marker'
      ? rangeMarkers : traced[TRACED_SURFACES[item.kind]];
    if (layer) layer.push(...(item.rings ?? (item.ring ? [item.ring] : [])));
  }
  const parking = (infra.parking ?? []).filter(lot => validRing(ringOf(lot)));
  const power = [infra.power, far?.power];
  const allBuildings = [...(infra.farB ?? []), ...(far?.buildings ?? [])].filter(box => box.length >= 5 && box.slice(0, 5).every(Number.isFinite));

  const features = {
    parkedCars: (infra.parking ?? []).flatMap(lot => surveyedParkingSpots(lot, place)),
    /* the traced stones (engine/rock-stones.mjs), placed and turned as the map places the ground */
    rockStones: (vectors.rock?.stones ?? []).map(stoneOf).map(stone => {
      const [x, z] = place([stone.x, stone.z]), [tx, tz] = place([stone.x + Math.cos(stone.heading), stone.z + Math.sin(stone.heading)]);
      return { ...stone, x, z, heading: Math.atan2(tz - z, tx - x), c: [x, z] };
    }),
    landuse: [...(infra.landuse ?? []), ...(far?.landuse ?? [])].filter(item => validRing(item?.ring))
      .map(item => ({ ring: placeAll(item.ring), kind: item.kind ?? null,
        ...(item.innerRings?.length ? { innerRings: item.innerRings.filter(ring => validRing(ring)).map(placeAll) } : {}) })),
    forest: vegetationAreas([...(veg.forest ?? []), ...(veg.wood ?? [])]),
    scrub: vegetationAreas(veg.scrub),
    wetland: vegetationAreas(veg.wetland),
    openSand: vegetationAreas(veg.sand),
    ...islanded, hardstandingSurfaces,
    rock: vegetationAreas(veg.rock),
    water: [...(vectors.water ?? []), ...surveyedWater, ...(far?.water ?? []).filter(item => Number.isFinite(item.level))]
      .filter(item => validRing(item?.ring))
      .map(item => ({ ring: placeAll(item.ring), ...(item.id ? { id: item.id } : {}), sea: Boolean(item.isSea), overLand: outlineOverLand(ground.groundId, item.ring),
        ...(item.surveyedChannel ? { surveyedChannel: true } : {}),
        /* the islands the outline holds, land as the detailed course draws them (Malaren's at Bro Hof) */
        islands: (item.innerRings ?? []).filter(ring => validRing(ring)).map(placeAll),
        /* a pack's own body, known by its outline as the shores were baked from it */
        shoreKey: vectors.water?.includes(item) ? { points: item.ring.length, first: item.ring[0] } : null })),
    streams: lines(streams.filter(stream => !stream.reviewedBanks?.length && stream.waterSurfaceStatus !== 'no-distinct-open-water')),
    roads: [...lines(infra.roads, { fit: true, surface: true }),
      ...lines((far?.roads ?? []).map(road => ({ ...road, w: ROAD_WIDTHS[road.kind] ?? 5 })), { surface: true })],
    tracks: lines(infra.tracks, { fit: true, surface: true }),
    paths: lines(infra.paths, { fit: true, surface: true }),
    parking: parking.map(lot => placeAll(ringOf(lot))),
    parkingSurfaces: parking.map(parkingSurface),
    buildings: rings([...(infra.buildings ?? []), ...(far?.landmarks ?? [])]),
    /* Everything beyond the extract: thousands of boxes, kept as bare corners. */
    farBuildings: allBuildings.map(box => placeAll(buildingCorners(box))),
    /* The id names the footprint a club's own building stands in for (map-club-buildings.mjs);
       the index and the footprint's check find its measured roof (map-roof-colours.mjs). */
    structures: [...(infra.buildings ?? []).map((item, index) => ({ item, index })), ...(far?.landmarks ?? []).map(item => ({ item, index: null }))]
      .filter(({ item }) => validRing(item?.ring))
      .map(({ item, index }) => ({ ring: placeAll(item.ring), height: Number.isFinite(item.h) ? item.h : null, id: typeof item.id === 'string' ? item.id : null,
        index, check: index === null ? null : ringCheck(item.ring) })),
    range: rangeMowing(scenery, infra.buildings).map(({ ring, axis }) => {
      const origin = place(ring[0]), tip = place([ring[0][0] + axis[0], ring[0][1] + axis[1]]);
      return { ring: placeAll(ring), axis: [tip[0] - origin[0], tip[1] - origin[1]] };
    }),
    practiceGreens: [...practice.values()].map(group => group.map(placeAll)),
    practiceFlags: (scenery.mappedFeatures ?? []).filter(f => isPoint(f.practiceFlag?.c)).map(f => ({
      id: f.practiceFlag.id, c: place(f.practiceFlag.c), targetId: f.id,
    })),
    /* The other layouts on a shared ground are real grass on the same land, and
       a short layout's bunkers are only here: the 9-hole records carry none. */
    otherGreens: rings((scenery.greens ?? []).filter(item => !practice.has(JSON.stringify(ringOf(item))))),
    otherFairways: rings([...(scenery.fairways ?? []), ...traced.otherFairways]),
    otherTees: rings([...(scenery.tees ?? []), ...traced.otherTees]),
    otherBunkers: rings([...(scenery.bunkers ?? []), ...traced.otherBunkers]),
    grass: rings([...(scenery.grass ?? []), ...traced.grass]),
    /* What the simulator stands on the ground besides the course. */
    hayfields: ringOrRings(surround.hayfields),
    yards: ringOrRings(surround.yard),
    clearfells: ringOrRings(surround.clearfells),
    shallows: ringOrRings(surround.shallows),
    basins: rings(infra.basins),
    bridges: rings(infra.bridges),
    bridgeLines: lines((infra.bridges ?? []).filter(item => !validRing(item?.ring))),
    bulkheads: lines(infra.bulkheads),
    drains: lines([...(infra.drainage ?? []), ...tracedLines]),
    railways: [...lines(infra.railway, { fit: true }), ...lines(far?.railway)],
    piers: lines([...(infra.piers ?? []), ...(far?.piers ?? [])]),
    barriers: lines(infra.barriers),
    lifts: lines(far?.lifts),
    powerLines: power.flatMap(each => lines(each?.lines)),
    masts: [...power.flatMap(each => (each?.towers ?? [])), ...(far?.towers ?? []).map(item => item.c),
      ...(infra.mappedPoints ?? []).filter(item => item.tags?.man_made === 'mast').map(item => item.c)].filter(isPoint).map(place),
    poles: power.flatMap(each => each?.poles ?? [])
      .filter(isPoint).map(place),
    pitches: [...(infra.pitches ?? []), ...(far?.sports ?? [])].filter(item => validRing(item?.ring))
      .map(item => ({ ring: placeAll(item.ring), court: /tennis|padel/.test(item.sport ?? '') || item.kind === 'track' })),
    pistes: rings(far?.pistes),
    rangeMarkers: rings(rangeMarkers),
    rangePoles: (scenery.rangeFacilities?.poles ?? []).map(({ id, c, height }) => ({ id, c: place(c), height })),
    mats: rings([...traced.mats, ...(photographedMats?.mats ?? tracedLine?.mats ?? (scenery.rangeFacilities?.bays ?? []).filter(isPoint).map(([x, z]) =>
      [[x - 1.2, z - 1.2], [x + 1.2, z - 1.2], [x + 1.2, z + 1.2], [x - 1.2, z + 1.2]]))]),
    paved: rings([...traced.paved, ...(photographedMats?.paving ?? tracedLine?.paving ?? [])]),
    bareGround: rings(traced.bare),
    courts: rings(traced.courts),
    roofs: rings(traced.roofs),
    solar: rings(traced.solar),
    nets: (scenery.rangeFacilities?.nets ?? []).filter(line => validRing(line, 2)).map(placeAll),
    cartParks: [scenery.cartPark, ...(scenery.cartParks ?? [])].filter(row => row && validRing(row.line, 2)).map(row => placeAll(row.line)),
    /* Out of bounds and penalty areas, stake by stake as they stand. */
    stakes: (vectors.marking ?? []).flatMap(item => (item.pts ?? []).filter(isPoint).map(point => ({ point: place(point), colour: item.c }))),
    // Keep each run of stakes and the hole ownership of a local rule.
    // Out-of-bounds outlines may be partial, so they stay open polylines.
    obRuns: [
      ...(vectors.marking ?? []).filter(item => item.c === 'w' && validRing(item.pts, 2))
        .map(item => ({ line: placeAll(item.pts), holes: null })),
      ...(vectors.outOfBounds?.lines ?? []).filter(item => item.virtual === true && validRing(item.line, 2))
        .map(item => ({ line: placeAll(item.line), holes: item.holes ?? null })),
    ],
    outOfBounds: (vectors.outOfBounds?.lines ?? []).filter(item => item.virtual === true && validRing(item.line, 2)).map(item => placeAll(item.line)),
  };

  const played = holes.flatMap(hole => [...hole.line, ...hole.green.ring]);
  const playedTiles = new Set(holes.flatMap(hole => hole.tileIds));
  const datum = ground.frame.origin.heightRH2000;
  const heights = ground.tiles.filter(tile => playedTiles.has(tile.id)).map(tile => tile.bounds);
  return {
    slug: meta.slug,
    treePlacementInputs: { pack: meta.sha256, ground: course.groundManifest?.sha256, mown: meta.mownSurface?.sha256 ?? null,
      landcover: meta.landcover?.sha256 ?? null, campus: clubRecord(ground.groundId)?.sources?.find(s => s.path.endsWith('/facilities-v1.json'))?.sha256 ?? null },
    name: meta.name,
    club: meta.club ?? meta.name,
    par: meta.par,
    tees: meta.tees,
    geo,
    frame,
    ground,
    holes,
    features,
    hazards: {
      bunkers: groupBunkers([...holes.flatMap(hole => hole.bunkers), ...features.otherBunkers]),
      waters: mappedWaterShapes(features),
    },
    landcover,
    mown,
    woodland: scenery.woodlandContext ?? null,
    reserves: (infra.reserves ?? []).map(item => ({ ring: item.ring, bb: bbox(item.ring) })),
    bounds: bbox(played),
    greensApproximate: greensAreGeneric(holes.map(hole => hole.green.ring)),
    /* The tint runs over the land the course is actually played on. */
    heightLow: heights.length ? Math.min(...heights.map(b => b.minHeightRH2000)) - datum : 0,
    heightHigh: heights.length ? Math.max(...heights.map(b => b.maxHeightRH2000)) - datum : 60,
  };
}

export async function loadMapCourse(slug, { deferAppearance = false, savedCopy = false } = {}) {
  const { fetchLandcover, fetchPack, fetchSidecar, packRequestUrl } = await import('../loader/pack.js');
  const base = import.meta.env.BASE_URL;
  // A saved layout has its own pair of mutable roots; saving another course
  // from a newer publication cannot redirect it to unsaved geometry offline.
  const scopeRoot = url => `${url}?layout=${encodeURIComponent(slug)}`;
  const packIndex = scopeRoot(`${base}courses/index.json`);
  if (savedCopy && await savedCourseStatus(slug) !== 'ready') throw new Error('den sparade kartan behöver repareras');
  const saved = savedCopy ? await caches.open(MAP_OFFLINE_CACHE) : null;
  // Read both indexes from the same verified download. An online index can
  // already refer to a newer publication than the copy kept on this phone.
  const fetchCourseData = async (url, options) => {
    if (!saved) return fetch(url, options);
    const response = await saved.match(url);
    if (!response) throw new Error('den sparade kartan behöver repareras');
    return response;
  };
  const response = await fetchCourseData(packIndex);
  if (!response.ok) throw new Error(`banlistan kunde inte hämtas (${response.status})`);
  const manifest = await response.json();
  const meta = manifest.courses.find(entry => entry.slug === slug);
  if (!meta) throw new Error(`banan ${slug} finns inte`);
  // Reuse the pack/sidecar loaders' format and digest checks for saved bytes.
  const readAsset = async (url, sha, read) => {
    if (!saved) return read(url, sha);
    const response = await fetchCourseData(url);
    const localUrl = URL.createObjectURL(await response.blob());
    try { return await read(localUrl, sha); }
    finally { URL.revokeObjectURL(localUrl); }
  };
  /* Land cover is an appearance record: without it the forest falls back to its
     mapped outlines and the course still opens. */
  const sidecar = async (record, read, what) => {
    if (!record?.url) return null;
    try {
      return await readAsset(`${base}${record.url}?v=${record.sha256.slice(0, 16)}`, record.sha256, read);
    } catch (error) {
      console.warn(`${what}:`, error.message);
      return null;
    }
  };
  const raster = record => sidecar(record, async (url, sha) => decodeLandcover(await fetchLandcover(url, sha), inflate), 'landcover');
  const appearance = Promise.all([raster(meta.landcover), raster(meta.mownSurface)])
    .then(([landcover, mown]) => ({ landcover, mown }));
  const [pack, graph, surroundings] = await Promise.all([
    readAsset(packRequestUrl(meta), meta.sha256, fetchPack),
    resolvePublishedGraph({ slug, packMeta: meta, fetchImpl: (url, options) =>
      fetchCourseData(String(url).endsWith('/courses/v2-index.json') ? scopeRoot(url) : url, options) }),
    sidecar(meta.surroundings, (url, sha) => fetchSidecar(url, sha, 'surroundings'), 'surroundings'),
  ]);
  const vectors = JSON.parse(new TextDecoder().decode(await inflate(pack.sv)));
  const result = buildMapCourse({ meta, geo: pack.H.GEO, vectors, ground: graph.ground, course: graph.course, surroundings });
  const placements = import.meta.glob('../../public/models/map-tree-placement/*.json', { import: 'default', eager: true });
  result.treePlacementRecord = placements[`../../public/models/map-tree-placement/${slug}.json`];
  const published = [meta.landcover, meta.mownSurface, meta.surroundings].filter(Boolean);
  result.offlineRoots = [
    { href: packIndex, index: 'pack', identity: packIdentity(meta) },
    { href: scopeRoot(`${base}courses/v2-index.json`), index: 'graph', identity: graph.entry.manifest.sha256 },
  ];
  result.offlineData = [
    { href: packRequestUrl(meta), bytes: meta.bytes, sha256: meta.sha256 },
    ...published.map(file => ({ ...file, href: `${base}${file.url}?v=${file.sha256.slice(0, 16)}` })),
    ...[graph.entry.manifest, graph.course.groundManifest].map(file => ({ ...file, href: base + file.url })),
  ];
  if (deferAppearance) result.appearance = appearance;
  else Object.assign(result, await appearance);
  return result;
}
