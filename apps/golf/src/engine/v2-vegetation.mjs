/* The vegetation runtime: a published ground's object registries and stand
   fields, loaded, verified, and turned into tree instances in the legacy
   world frame -- Phase 4 of docs/puttom-v2-lidar-tree-placement-plan.md.

   Two populations come out of it and they are never mixed with the lattice:
   individuals, one instance per registry record at its measured position,
   height and crown radius; and stand trees, representative instances drawn
   from the measured stand field (canopy fraction and heights per 4 m cell)
   with an allometry fitted on this ground's own individuals. Species is a
   rendering choice made by hash, because the registry carries no species
   claim and this module must not invent one -- and a course whose woods are
   genuinely another kind of woods says so through its scenery module's
   species() rule, passed in by the caller as the `species` option (never
   imported here: this module must stay out of the flagless static closure).
   Without that hook, publishing a ground erases the course's species truth
   -- the same merge-casualty shape as Veckefjärden's forest, riprap and
   FARR. Every instance stands on the
   VISIBLE ground the terrain, camera and water share; the registry's own
   base height is compared with it and the mismatch reported, never used to
   float a tree.

   Loading is fail-closed: any chunk that is missing, unsupported, corrupt or
   that does not match its reference makes the whole load fail, and the
   caller decides whether that is a boot error (?v2=require) or a fall back
   to the legacy population everywhere (?v2=1). There is no per-tile
   fallback, by design: a gap or a duplicate is worse than the lattice.     */
import { createHttpByteFetcher, resolveV2AssetUrl } from '../../../../packages/course-v2/runtime/http.mjs';
import { verifyChunkAssetWeb } from '../../../../packages/course-v2/runtime/decode-web.mjs';
import { V2_SUPPORTED_FEATURES } from '../../../../packages/course-v2/schema.mjs';
import { STAND_FLAG_EXCLUDED, STAND_FLAG_MEASURED, STAND_FLAG_REVIEWED, decodeStandField } from '../../../../packages/course-v2/stand-field.mjs';
import { SURFACE } from './surface.js';

export const V2_VEGETATION_VERSION = 1;

/* Fitted on Puttom's 3,710 machine-reviewed individuals (least squares,
   radius against height): the crown a stand tree of a given height draws. */
export const STAND_PLANTING = Object.freeze({
  minimumFraction: 0.15,
  minimumHeightMetres: 2.5,
  allometry: Object.freeze({ interceptMetres: 2.48, slope: 0.124, minimumRadius: 1.5, maximumRadius: 6 }),
  /* stems overlap in a closed stand, so the crown-area packing is not one-to-one */
  overlapFactor: 1.1,
  lowQualityKeep: 0.55,
});

/* A MEASURED CROWN'S TRUNK. The laser places a crown's centre, not its stem: a
   crown that leans over a path, a road or the edge of a played surface has its
   centre above that ground while its trunk stands beside it (Tjusta and Bro Hof,
   7 December: crowns by the club's car park, over narrow paths and at a tee's
   edge, all present on the laser and the June photo, all refused). Such a tree
   stands on the nearest ground the course does not play, within the record's own
   stated position accuracy or half its crown's radius, whichever is larger, and
   never further than maxMetres; its crown keeps the laser's height and radius.
   The search walks rings outward and takes the first clear point in a fixed
   order, so every planter that asks the same ground the same question gets the
   same seat. */
export const TRUNK_SEAT = Object.freeze({ maxMetres: 3, stepMetres: 0.25, directions: 16 });

export function trunkSeatReach(record) {
  const accuracy = Number.isFinite(record?.horizontalAccuracyMetres) ? record.horizontalAccuracyMetres : 0;
  const half = Number.isFinite(record?.radiusMetres) ? record.radiusMetres / 2 : 0;
  return Math.min(TRUNK_SEAT.maxMetres, Math.max(accuracy, half));
}

/* `clear(x, z)` says whether a trunk may stand there; null when none within reach */
export function nearestTrunkSeat(x, z, reach, clear) {
  const rings = Math.floor(reach / TRUNK_SEAT.stepMetres + 1e-9);
  for (let ring = 1; ring <= rings; ring++) {
    const r = ring * TRUNK_SEAT.stepMetres;
    for (let k = 0; k < TRUNK_SEAT.directions; k++) {
      const angle = (k / TRUNK_SEAT.directions) * Math.PI * 2;
      const sx = x + Math.cos(angle) * r, sz = z + Math.sin(angle) * r;
      if (clear(sx, sz)) return [sx, sz];
    }
  }
  return null;
}

/* WHERE A MEASURED TREE STANDS (owner, 7 December: "if we have a clear tree
   standing there, we need to have that tree!"). The course's ground is of three
   kinds for a trunk, as `groundAt(x, z)` reads it:
   - 'open': rough, woods, fields. The tree stands where it was measured.
   - 'kept': ground the course keeps but a tree can stand on: a fairway, the
     semi-rough, the fringe, a path, a gravel or asphalt yard, a waste area,
     grass the photo shows mown. Real trees stand there (the pair on Tjusta 1's
     fairway, the trees in Bro Hof's gravel car park). The fringe and the
     semi-rough are bands the game draws round the traced surfaces (3.2 m round
     a green, 2.2 m round a tee, 4.5 m round a fairway), not traced cuts, and
     trees stand in them beside tees cut into the woods (six by Bro Hof Castle
     14's tee, 0.5-1.9 m off its edge). When open ground lies within the tree's
     reach its crown leans over from there, and its trunk stands there; when
     none does, the tree stands where it was measured.
   - 'never': a traced green, tee or bunker. No trunk stands there: the nearest
     open ground within reach, else the nearest kept ground, else none (the
     draw proof lists it, and the evidence or the outline is looked at).
   Returns [x, z] (the same point when the tree stands where measured) or null. */
const NEVER_TRUNK = new Set([SURFACE.GREEN, SURFACE.TEE, SURFACE.SAND]);
const KEPT_TRUNK = new Set([SURFACE.FAIRWAY, SURFACE.SEMI, SURFACE.FRINGE, SURFACE.PATH, SURFACE.ASPHALT, SURFACE.GRAVEL, SURFACE.DIRT, SURFACE.WASTE]);
/* the kind of ground under an exact atlas class, and whether the photo shows it mown */
export function trunkGround(surface, mown = false) {
  return NEVER_TRUNK.has(surface) ? 'never' : KEPT_TRUNK.has(surface) || mown ? 'kept' : 'open';
}

export function measuredTrunkSpot(x, z, reach, groundAt) {
  const here = groundAt(x, z);
  if (here === 'open') return [x, z];
  return nearestTrunkSeat(x, z, reach, (sx, sz) => groundAt(sx, sz) === 'open')
    ?? (here === 'kept' ? [x, z] : nearestTrunkSeat(x, z, reach, (sx, sz) => groundAt(sx, sz) === 'kept'));
}

// Ordered dithering spreads fractional representatives over adjacent cells.
// World-grid coordinates keep the pattern continuous across tile boundaries.
const STAND_ORDER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export const SPECIES_INDEX = Object.freeze({ spruce: 0, pine: 1, birch: 2 });

export function crownRadiusForHeight(heightMetres, allometry = STAND_PLANTING.allometry) {
  const radius = allometry.interceptMetres + allometry.slope * heightMetres;
  return Math.min(allometry.maximumRadius, Math.max(allometry.minimumRadius, radius));
}

/* deterministic, position-keyed, in [0, 1) */
export function hash01(a, b, salt = 0) {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(salt | 0, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function stringHash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h;
}

/**
 * EPSG:3006 <-> legacy world, through the same bridge the v2 terrain group
 * uses: grid coordinates about the legacy origin, then rotation and frame
 * scale. `bridge` is the aligned preview's bridge; `frameOrigin` the ground
 * manifest's origin.
 */
export function createFrameMapper({ bridge, frameOrigin }) {
  if (typeof bridge?.toLegacy !== 'function' || typeof bridge?.toGrid !== 'function') {
    throw new TypeError('the legacy grid bridge with toLegacy/toGrid is required');
  }
  if (!Number.isFinite(frameOrigin?.easting) || !Number.isFinite(frameOrigin?.northing)) {
    throw new TypeError('a finite ground frame origin is required');
  }
  const legacyOriginEasting = frameOrigin.easting - bridge.translateX;
  const legacyOriginNorthing = frameOrigin.northing + bridge.translateZ;
  return Object.freeze({
    legacyOriginEasting,
    legacyOriginNorthing,
    toWorld: (easting, northing) => bridge.toLegacy(easting - legacyOriginEasting, legacyOriginNorthing - northing),
    toEpsg: (x, z) => {
      const [gx, gz] = bridge.toGrid(x, z);
      return [gx + legacyOriginEasting, legacyOriginNorthing - gz];
    },
  });
}

/** Load and verify every object and stand chunk a resolved graph references. */
export async function loadV2Vegetation({
  graph,
  baseUrl,
  fetchImpl = globalThis.fetch,
  signal,
  maxConcurrent = 6,
  chunkSource = null,
  supportedFeatures = V2_SUPPORTED_FEATURES,
}) {
  if (!graph?.ground?.tiles) throw new TypeError('a resolved v2 graph is required');
  const fetchBytes = createHttpByteFetcher(fetchImpl);
  const base = new URL(baseUrl, globalThis.location?.href || 'https://banvy.invalid/').href;
  const jobs = [];
  for (const tile of graph.ground.tiles) {
    if (tile.lod !== 0) continue;
    if (tile.layers.objects) jobs.push({ tile, kind: 'objects', reference: tile.layers.objects });
    if (tile.layers.stands) jobs.push({ tile, kind: 'stands', reference: tile.layers.stands });
  }
  const results = new Map();
  let bytes = 0;
  let next = 0;
  const worker = async () => {
    while (next < jobs.length) {
      const job = jobs[next++];
      const url = resolveV2AssetUrl(job.reference.url, base);
      const verified = chunkSource ? await chunkSource.load(job.reference, { signal }) :
        await verifyChunkAssetWeb(job.reference, await fetchBytes(url, { signal, expectedBytes: job.reference.bytes }), { signal, supportedFeatures });
      bytes += job.reference.bytes;
      if (verified.header.id !== job.tile.id || verified.header.owner?.id !== graph.ground.groundId) {
        throw new Error(`${job.kind} chunk ${job.reference.url} does not belong to tile ${job.tile.id}`);
      }
      const entry = results.get(job.tile.id) || { id: job.tile.id, bounds: job.tile.bounds, objects: null, stands: null };
      if (job.kind === 'objects') {
        if (!Array.isArray(verified.content?.records)) throw new Error(`object chunk ${job.reference.url} carries no records`);
        entry.objects = verified.content.records;
      } else {
        entry.stands = decodeStandField(verified.payload, verified.header.standField);
      }
      results.set(job.tile.id, entry);
    }
  };
  await Promise.all(Array.from({ length: Math.min(maxConcurrent, Math.max(1, jobs.length)) }, worker));
  const tiles = [...results.values()].sort((left, right) => left.id.localeCompare(right.id));
  let records = 0;
  for (const tile of tiles) records += tile.objects ? tile.objects.length : 0;
  return Object.freeze({
    version: V2_VEGETATION_VERSION,
    groundId: graph.ground.groundId,
    frameOrigin: graph.ground.frame.origin,
    frameFingerprint: graph.ground.frame.fingerprint,
    tiles,
    counts: Object.freeze({
      referencedObjectTiles: jobs.filter(job => job.kind === 'objects').length,
      referencedStandTiles: jobs.filter(job => job.kind === 'stands').length,
      loadedTiles: tiles.length,
      records,
    }),
    bytes,
  });
}

/** Which legacy-world points the v2 populations own: every finest tile that published a layer. */
export function createCoverage(loaded, mapper) {
  const tiles = loaded.tiles.filter(tile => tile.objects || tile.stands);
  const scan = (easting, northing) => tiles.find(tile =>
    easting >= tile.bounds.minEasting && easting < tile.bounds.maxEasting &&
    northing >= tile.bounds.minNorthing && northing < tile.bounds.maxNorthing) || null;
  /* The finest tiles stand on one lattice, so a point's owner is one map
     read. The lattice is proved here -- every tile the same size and on
     whole steps from the first -- and the linear scan is kept for a set that
     is not, so the answer is the same either way; only its cost differs. The
     legacy lattice asked this for 286,000 candidates and each was up to 64
     box tests before it did anything else. */
  const lattice = (() => {
    if (!tiles.length) return null;
    const size = tiles[0].bounds.maxEasting - tiles[0].bounds.minEasting;
    if (!(size > 0)) return null;
    const e0 = Math.min(...tiles.map(tile => tile.bounds.minEasting));
    const n0 = Math.min(...tiles.map(tile => tile.bounds.minNorthing));
    const byCell = new Map();
    for (const tile of tiles) {
      const { minEasting, maxEasting, minNorthing, maxNorthing } = tile.bounds;
      const column = (minEasting - e0) / size, row = (minNorthing - n0) / size;
      if (Math.abs(maxEasting - minEasting - size) > 1e-6 || Math.abs(maxNorthing - minNorthing - size) > 1e-6 ||
          !Number.isInteger(column) || !Number.isInteger(row)) return null;
      const key = `${column},${row}`;
      if (byCell.has(key)) return null;
      byCell.set(key, tile);
    }
    return { size, e0, n0, byCell };
  })();
  const owner = lattice
    ? (easting, northing) => {
      const column = Math.floor((easting - lattice.e0) / lattice.size), row = Math.floor((northing - lattice.n0) / lattice.size);
      return lattice.byCell.get(`${column},${row}`) || null;
    }
    : scan;
  /* the covered tiles' box in the legacy world frame (the four corners of
     every tile through the mapper, so a rotated bridge still gets a box that
     holds them): what a ring that continues this population measures its
     distance from */
  const bounds = tiles.length ? (() => {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const tile of tiles) {
      const { minEasting, maxEasting, minNorthing, maxNorthing } = tile.bounds;
      for (const [e, n] of [[minEasting, minNorthing], [maxEasting, minNorthing], [minEasting, maxNorthing], [maxEasting, maxNorthing]]) {
        const [x, z] = mapper.toWorld(e, n);
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z;
      }
    }
    return Object.freeze({ x0, z0, x1, z1 });
  })() : null;
  return Object.freeze({
    tiles: tiles.length,
    bounds,
    /** metres outside the covered box (0 inside it) */
    distanceOutside: (x, z) => bounds
      ? Math.max(0, bounds.x0 - x, x - bounds.x1, bounds.z0 - z, z - bounds.z1)
      : Infinity,
    covers: (x, z) => {
      const [easting, northing] = mapper.toEpsg(x, z);
      return owner(easting, northing) !== null;
    },
    ownerAt: (x, z) => {
      const [easting, northing] = mapper.toEpsg(x, z);
      return owner(easting, northing);
    },
  });
}

/* The background mix where no course rule and no caller default speaks.
   main.js ALWAYS passes `defaultSpecies` now, so this literal is the fallback
   for a caller that passes none -- the unit tests, and any future embedder --
   and it is kept equal to the engine's own so the two can never draw two
   different forests over one ground. Birch leads only where something local
   says so: the shore belt here, a scrub ring or a course's measured rule in
   main.js. See defaultTreeSpecies in main.js for why the background is
   conifer-led and why this is a rendering choice rather than a measurement. */
export const DEFAULT_SPECIES_MIX = Object.freeze({ pine: 0.58, spruceThrough: 0.94 });
export const defaultSpeciesForHash = r =>
  (r < DEFAULT_SPECIES_MIX.pine ? SPECIES_INDEX.pine
    : r < DEFAULT_SPECIES_MIX.spruceThrough ? SPECIES_INDEX.spruce : SPECIES_INDEX.birch);

/* A record that names its measured type (object-registry-tree-attributes-v1:
   subtype conifer or broadleaf) draws a species OF THAT TYPE. The usual rule
   (the course's own, the shore belt, the default mix) still chooses which
   one when it already agrees with the type; when it does not, a conifer
   becomes pine or spruce by its own hash in the default mix's proportion
   (pine 0.58 : spruce 0.36) and a broadleaf becomes birch. A record without a
   type keeps today's rule untouched. Spruce and pine are the conifers of
   SPECIES_INDEX; every other index is a broadleaf. */
export const CONIFER_PINE_SHARE = DEFAULT_SPECIES_MIX.pine / DEFAULT_SPECIES_MIX.spruceThrough;
export const isConiferSpecies = index => index === SPECIES_INDEX.spruce || index === SPECIES_INDEX.pine;
/* the subtypes a record may carry from a measurement: a type, or a measured conifer species */
const MEASURED_TREE_SUBTYPES = new Set(['conifer', 'broadleaf', 'pine', 'spruce']);
export function speciesForType(type, ruleSpecies, typeHash) {
  /* a measured conifer species (object-registry-tree-species-v1) is drawn as itself */
  if (type === 'pine') return SPECIES_INDEX.pine;
  if (type === 'spruce') return SPECIES_INDEX.spruce;
  if (type === 'conifer') {
    if (isConiferSpecies(ruleSpecies)) return ruleSpecies;
    return typeHash < CONIFER_PINE_SHARE ? SPECIES_INDEX.pine : SPECIES_INDEX.spruce;
  }
  if (type === 'broadleaf') return Number.isInteger(ruleSpecies) && !isConiferSpecies(ruleSpecies) && ruleSpecies >= 0 ? ruleSpecies : SPECIES_INDEX.birch;
  return ruleSpecies;
}

/* A record marked play 'woodland' (further than the app's zone A from any
   hole line or practice area) is thinned on a low-quality device by its own
   id, at the stand field's keep share, so a phone carries about the budget the
   stand trees it replaced cost. 'near' records and records without the field
   are always drawn. Deterministic: the same records stay on every visit. */
export function keepWoodlandRecord(record, lowQuality, keep = STAND_PLANTING.lowQualityKeep) {
  if (!lowQuality || record.play !== 'woodland') return true;
  return stringHash(`${record.id}:lq`) / 4294967296 <= keep;
}

function chooseSpecies(r, shoreDistance, background = defaultSpeciesForHash) {
  if (shoreDistance !== null && shoreDistance < 28 && r < 0.7) return SPECIES_INDEX.birch;
  return background(r);
}

/**
 * Instances for the legacy world. `groundHeightAt(x, z)` is the shared
 * visible-ground sampler; `shoreDistanceAt(x, z)` may return null.
 */
export function planV2Vegetation(loaded, {
  mapper,
  groundHeightAt,
  shoreDistanceAt = () => null,
  lowQuality = false,
  verticalDatumOffsetMetres = 0,
  planting = STAND_PLANTING,
  species = null,
  defaultSpecies = null,
  /* A MEASURED CROWN IS NOT A LICENCE TO STAND ON A FAIRWAY. The registry is
     the laser's reading of a canopy; where the course's own survey says the
     ground under it is a played surface -- a green, fairway, tee, bunker or
     path -- or its orthophoto measures that ground as mown, that record is the
     later and more specific one and no tree is planted. The caller supplies the
     predicate (main.js, from the same classifier every other scatter loop has
     always used, plus the served mown-surface record where a course has one) so
     this runtime never reads a course file.
     Counted, never silent: stats.excludedByGround says how many it refused. */
  excludeAt = null,
  /* Where a refused registry record's trunk stands instead (see TRUNK_SEAT and
     measuredTrunkSpot): `seatAt(x, z, record)` returns [x, z] -- the same point
     for a tree that stands on kept ground where it was measured -- or null. The
     caller decides which records may be seated and on what ground; stats.seated
     counts them. */
  seatAt = null,
} = {}) {
  if (typeof groundHeightAt !== 'function') throw new TypeError('groundHeightAt is required');
  /* The course rule wins where one exists; the pine-led hash is only the
     default. The hook gets the same {r, x, z, h} the legacy planter feeds a
     scenery species() rule -- legacy-world coordinates and the visible ground
     height -- and must return an integer index into the engine's SPECIES
     table; anything else falls through to the default so a partial rule can
     never plant species -1. */
  const pickSpecies = (r, x, y, z) => {
    if (species) {
      const index = species({ r, x, z, h: y });
      if (Number.isInteger(index)) return index;
    }
    return chooseSpecies(r, shoreDistanceAt(x, z), defaultSpecies || defaultSpeciesForHash);
  };
  const instances = [];
  const mismatches = [];
  let individuals = 0;
  let standTrees = 0;
  let cellsPlanted = 0;
  let cellsSkipped = 0;
  let excludedByGround = 0;
  let seated = 0;
  let woodlandThinned = 0;
  for (const tile of loaded.tiles) {
    for (const record of tile.objects || []) {
      if (record.class !== 'tree') continue;
      let [x, z] = mapper.toWorld(record.easting, record.northing);
      let y = groundHeightAt(x, z);
      if (!Number.isFinite(y)) continue;
      if (excludeAt && excludeAt(x, z, record)) {
        const seat = seatAt ? seatAt(x, z, record) : null;
        const seatY = seat ? groundHeightAt(seat[0], seat[1]) : NaN;
        if (!Number.isFinite(seatY)) { excludedByGround++; continue; }
        [x, z] = seat;
        y = seatY;
        seated++;
      }
      if (!keepWoodlandRecord(record, lowQuality, planting.lowQualityKeep)) { woodlandThinned++; continue; }
      mismatches.push(Math.abs(y - (record.heightRH2000 + verticalDatumOffsetMetres)));
      const r = stringHash(record.id) / 4294967296;
      instances.push({
        x, y, z,
        height: record.objectHeightMetres,
        radius: record.radiusMetres,
        rotation: (record.headingDegrees / 180) * Math.PI,
        species: MEASURED_TREE_SUBTYPES.has(record.subtype)
          ? speciesForType(record.subtype, pickSpecies(r, x, y, z), stringHash(`${record.id}:type`) / 4294967296)
          : pickSpecies(r, x, y, z),
        kind: 'individual',
        id: record.id,
      });
      individuals++;
    }
    const field = tile.stands;
    if (!field) continue;
    const cellArea = field.cellMetres * field.cellMetres;
    const samples = field.reviewedPlanting?.samplesPerCell;
    // At full cover the finite laser grid can resolve a gap of about one sample.
    const coverLimit = samples ? samples / (samples + 1) : 0.95;
    for (let row = 0; row < field.height; row++) {
      for (let column = 0; column < field.width; column++) {
        const index = row * field.width + column;
        const flags = field.flags[index];
        if (!(flags & STAND_FLAG_MEASURED)) continue;
        if (flags & STAND_FLAG_EXCLUDED) { cellsSkipped++; continue; }
        const fraction = field.fraction[index];
        const mean = field.meanHeight[index];
        if (fraction < planting.minimumFraction || mean < planting.minimumHeightMetres) { cellsSkipped++; continue; }
        const cellEasting = tile.bounds.minEasting + column * field.cellMetres;
        const cellNorthing = tile.bounds.maxNorthing - row * field.cellMetres;
        const ce = Math.round(cellEasting), cn = Math.round(cellNorthing);
        const reviewed = flags & STAND_FLAG_REVIEWED;
        // These representatives are already a reduced population. A second
        // thinning pass cuts visible holes through the verified interior.
        if (lowQuality && !reviewed && hash01(ce, cn, 7) > planting.lowQualityKeep) { cellsSkipped++; continue; }
        const p95 = Math.max(field.p95Height[index], mean);
        const localModel = reviewed ? field.reviewedPlanting?.allometry : null;
        const allometry = localModel ?? planting.allometry;
        const radius = crownRadiusForHeight(localModel ? p95 : mean, allometry);
        const crownArea = Math.PI * radius * radius;
        // A random covering of discs with total area A covers about 1-exp(-A).
        const expected = reviewed ? -Math.log1p(-Math.min(coverLimit, fraction)) * cellArea / crownArea
          : fraction * cellArea / crownArea * planting.overlapFactor;
        const gx = Math.floor(cellEasting / field.cellMetres), gy = Math.floor(cellNorthing / field.cellMetres);
        const threshold = reviewed ? (STAND_ORDER[(gy & 3) * 4 + (gx & 3)] + .5) / 16 : hash01(ce, cn, 1);
        const count = Math.floor(expected) + (threshold < expected - Math.floor(expected) ? 1 : 0);
        if (!count) { cellsSkipped++; continue; }
        cellsPlanted++;
        for (let k = 0; k < count; k++) {
          let u = hash01(ce, cn, 11 + k * 5), v = hash01(ce, cn, 12 + k * 5);
          if (localModel) {
            // Spread representatives over equal strips around their measured cell centre.
            u = (k + 0.25 + 0.5 * u) / count;
            v = 0.25 + 0.5 * v;
            if ((gx + gy) & 1) [u, v] = [v, u];
          }
          const easting = cellEasting + u * field.cellMetres;
          const northing = cellNorthing - v * field.cellMetres;
          const [x, z] = mapper.toWorld(easting, northing);
          const y = groundHeightAt(x, z);
          if (!Number.isFinite(y)) continue;
          if (excludeAt && excludeAt(x, z)) { excludedByGround++; continue; }
          // A local model sizes the representative at its measured top. The earlier
          // planting uses the cell mean for crown size, including in reviewed woods.
          const spread = hash01(ce, cn, 13 + k * 5);
          const surfaceHeight = Math.min(p95 * 1.05, Math.max(planting.minimumHeightMetres, mean * (0.8 + 0.4 * spread)));
          const height = localModel ? p95 : reviewed ? Math.max(planting.minimumHeightMetres, p95 * (0.9 + 0.15 * spread)) : surfaceHeight;
          instances.push({
            x, y, z,
            height,
            radius: (localModel ? radius : crownRadiusForHeight(surfaceHeight, allometry)) * (0.85 + 0.3 * hash01(ce, cn, 14 + k * 5)),
            rotation: hash01(ce, cn, 15 + k * 5) * Math.PI * 2,
            species: pickSpecies(hash01(ce, cn, 16 + k * 5), x, y, z),
            kind: 'stand',
            id: null,
            /* a reviewed cell's representative: one of the many that draw a wood to its measured cover */
            ...(reviewed ? { canopyFill: true } : null),
          });
          standTrees++;
        }
      }
    }
  }
  mismatches.sort((a, b) => a - b);
  const mean = mismatches.length ? mismatches.reduce((sum, value) => sum + value, 0) / mismatches.length : null;
  return Object.freeze({
    instances,
    stats: Object.freeze({
      individuals,
      standTrees,
      cellsPlanted,
      cellsSkipped,
      /* which rule chose the species: 'course' when a scenery species() hook
         was supplied, 'default' for the pine-led hash. Reported so a gate can
         catch the hook being dropped -- the failure mode that kept this
         ground's vegetation unpublished. */
      speciesSource: species ? 'course' : 'default',
      /* refused because the course's own orthophoto says that ground is mown */
      excludedByGround,
      /* measured trees whose trunk stands beside played ground they lean over */
      seated,
      /* woodland records a low-quality device left out (keepWoodlandRecord) */
      woodlandThinned,
      baseMismatch: Object.freeze({
        samples: mismatches.length,
        meanAbsMetres: mean === null ? null : Math.round(mean * 1000) / 1000,
        p95Metres: mismatches.length ? Math.round(mismatches[Math.floor(0.95 * (mismatches.length - 1))] * 1000) / 1000 : null,
        maxMetres: mismatches.length ? Math.round(mismatches[mismatches.length - 1] * 1000) / 1000 : null,
      }),
    }),
  });
}
