/* The simulator's trees, on the map.

   Where a tree stands, how tall it is and which species it is are all decided by
   the same code the 3D course runs (engine/v2-vegetation.mjs) on the same published
   LiDAR tiles, under the same local rules as main.js. So a tree on the map is the
   tree in the simulator, not a similar one. It is drawn as that tree's own impostor,
   baked from the player by tools/bake-map-trees.mjs: two triangles for each. */
import { isSurveyedFairwayTree } from '../../../../packages/course-v2/object-registry.mjs';
import { hash2, ringSD } from '../engine/geom.js';
import { LANDCOVER, landcoverSampler } from '../engine/landcover.mjs';
import { planV2Vegetation, SPECIES_INDEX } from '../engine/v2-vegetation.mjs';
import { createWoodlandContextSampler, woodlandSpeciesPrior } from '../engine/woodland-context.mjs';
import { decodeStandField } from '../../../../packages/course-v2/stand-field.mjs';
import { sampleTile } from './map-height.mjs';
import catalogues from '../../public/models/map-trees.json' with { type: 'json' };

export const TREE_FLOATS = 8;
const SHORE_REACH = [12, 26];

/* main.js's default, and the courses' own species rules. Copied rather than
   imported for the reason map-frames.mjs gives: a scenery module is part of the
   engine, and importing Veckefjärden's brought all of three.js with it. The same
   hands kept the numbers: map.test.mjs compares each with its original. */
const defaultTreeSpecies = r => (r < 0.58 ? SPECIES_INDEX.pine : r < 0.94 ? SPECIES_INDEX.spruce : SPECIES_INDEX.birch);
export const SPECIES_RULES = Object.freeze({
  tjusta: ({ r, x, z, extended = false }) => {
    const oak = extended ? 4 : 2, alder = extended ? 3 : 2;
    const farm = Math.hypot(x + 15, z + 95) < 260;
    const conifers = farm ? 0.3 : 0.72;
    if (r < conifers) return r < conifers * 0.58 ? 0 : 1;
    const b = (r - conifers) / (1 - conifers);
    return b < (farm ? 0.3 : 0.1) ? oak : b < (farm ? 0.42 : 0.28) ? alder : 2;
  },
  angso: ({ r, h, extended = false }) => {
    if (h < 3) return r < 0.72 ? (extended && r < 0.4 ? 3 : 2) : 0;
    return r < 0.36 ? 0 : r < 0.68 ? 1 : (extended && r > 0.86 ? 4 : 2);
  },
  veckefjarden: ({ r, x, z, h, ringSD: signedDistance, RES, extended = false }) => {
    for (const rr of RES) {
      if (x < rr.bb.x0 || x > rr.bb.x1 || z < rr.bb.z0 || z > rr.bb.z1) continue;
      if (signedDistance(x, z, rr.ring) < 0) return extended ? (r < 0.5 ? 3 : r < 0.78 ? 2 : 0) : (r < 0.78 ? 2 : 0);
    }
    return h > 46 ? (r < 0.66 ? 0 : 1) : r < 0.44 ? 0 : r < 0.80 ? 1 : 2;
  },
  visby: ({ r, h }) => {
    if (h < 2.5) return r < 0.52 ? 1 : r < 0.94 ? 2 : 0;
    return r < 0.74 ? 1 : r < 0.94 ? 2 : 0;
  },
});

/* Courses that use alder and oak need their pictures both online and offline. */
export const speciesCount = slug => (/^(?:angso|tjusta|veckefjarden)/.test(slug) ? 5 : 3);

// The phone and the comparison keep the previous atlas for the shared
// pine and birch. Use the same selection for online tiles and offline packs.
const phoneMap = () => globalThis.matchMedia?.('(pointer: coarse) and (hover: none)').matches
  && Math.min(globalThis.screen?.width ?? Infinity, globalThis.screen?.height ?? Infinity) <= 768;

export const catalogueFor = (groundId, search = globalThis.location?.search ?? '', phone = phoneMap()) => {
  const named = Object.values(catalogues.catalogues).find(entry => entry.grounds?.includes(groundId));
  const catalogue = named ?? catalogues.catalogues.realistic;
  if (!phone && new URLSearchParams(search).get('mapwoodland') !== '0') return catalogue;
  const species = catalogue.species.slice();
  for (const tree of catalogue.before ?? []) species[tree.species] = tree;
  return { ...catalogue, species };
};

export function createTreeRules(course, placementRecord = course.treePlacementRecord) {
  const catalogue = catalogueFor(course.ground.groundId);
  const extended = catalogue.species.length > 3;
  const { easting, northing, heightRH2000 } = course.ground.frame.origin;
  const datum = heightRH2000 + course.frame.verticalDatumOffsetMetres;
  const hook = SPECIES_RULES[course.ground.groundId] ?? null;
  const woodlandAt = createWoodlandContextSampler(course.woodland, { toEpsg: (x, z) => [x + easting, northing - z] });
  const RES = course.reserves;
  const landAt = landcoverSampler(course.landcover);
  const mownAt = course.mown ? landcoverSampler(course.mown) : null;
  const current = placementRecord?.version === 1 && course.treePlacementInputs && Object.entries(course.treePlacementInputs)
    .every(([k, digest]) => placementRecord.inputs?.[k] === digest);
  const corrections = current ? placementRecord.exclude : null;
  /* a measured crown the detailed planter stood beside the played ground it leans
     over: [origin x, origin z, seat x, seat z] per tile, as the bake recorded them */
  const seatsByTile = current && placementRecord.seats ? placementRecord.seats : null;
  const tileSeats = node => {
    const rows = seatsByTile?.[node.id];
    return rows?.length ? new Map(rows.map(([x, z, sx, sz]) => [`${Math.fround(x)},${Math.fround(z)}`, [sx, sz]])) : null;
  };

  // Check each playing surface so a verified fairway tree still respects an overlapping green or bunker.
  const played = [...course.holes.flatMap(hole => [...hole.fairways, hole.green.ring, ...hole.teePads, ...hole.bunkers]),
    ...course.features.otherFairways, ...course.features.otherGreens, ...course.features.otherTees, ...course.features.otherBunkers];
  const fairways = new Set([...course.holes.flatMap(h => h.fairways), ...course.features.otherFairways]);
  const playedSurfaces = [...played.map(ring => [ring]), ...(course.features.practiceGreens ?? [])]
    .map(([ring, ...islands]) => {
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
      for (const [x, z] of ring) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
      return { ring, islands, fairway: fairways.has(ring), x0, z0, x1, z1 };
    });

  const species = ({ r, x, z, h }) => {
    const [px, pz] = course.frame.toPack(x, z);
    const prior = woodlandSpeciesPrior({ r, context: woodlandAt(x, z) });
    const own = hook?.({ r, x: px, z: pz, h: h + datum, ringSD, RES, extended });
    if (prior === 2 && extended && own >= 2) return own;
    const chosen = prior ?? own;
    return Number.isInteger(chosen) ? (chosen < catalogue.species.length ? chosen : 2) : chosen;
  };

  return {
    catalogue,
    species: hook || course.woodland ? species : null,
    defaultSpecies: defaultTreeSpecies,
    shoreDistanceAt(x, z) {
      for (const reach of SHORE_REACH) {
        for (let k = 0; k < 8; k++) {
          const [px, pz] = course.frame.toPack(x + Math.cos(k * 0.785) * reach, z + Math.sin(k * 0.785) * reach);
          if (landAt(px, pz) === LANDCOVER.WATER) return reach;
        }
      }
      return null;
    },
    excludeFor(node) {
      const omitted = corrections?.[node.id];
      const absent = omitted?.length ? new Set(omitted.map(([x, z]) => `${x},${z}`)) : null;
      const seated = tileSeats(node);
      const near = playedSurfaces.filter(item => item.x1 >= node.x0 - 2 && item.x0 <= node.x0 + node.size + 2
        && item.z1 >= node.z0 - 2 && item.z0 <= node.z0 + node.size + 2);
      return (x, z, record) => {
        const at = `${Math.fround(x)},${Math.fround(z)}`;
        if (absent?.has(at) || (record && seated?.has(at))) return true;
        let onSurveyedFairway = false;
        for (const item of near) {
          const distance = ringSD(x, z, item.ring);
          if (distance >= 1.2 || item.islands.some(inner => ringSD(x, z, inner) < -1.2)) continue;
          if (!item.fairway || distance >= 0 || !isSurveyedFairwayTree(record)) return true;
          onSurveyedFairway = true;
        }
        if (onSurveyedFairway) return false;
        if (mownAt) {
          const [px, pz] = course.frame.toPack(x, z);
          return mownAt(px, pz) === 1;
        }
        return false;
      };
    },
    seatFor(node) {
      const seated = tileSeats(node);
      return seated ? (x, z) => seated.get(`${Math.fround(x)},${Math.fround(z)}`) ?? null : null;
    },
  };
}

/* One tile's trees, in the map's world, packed for the GPU: x, ground, z, yaw, then
   crown scale, height scale, species and tone. */
export function plantTile({ node, heights, stand, objects, ground, rules, groundAt = null, onPacked = null }) {
  const { easting, northing } = ground.frame.origin;
  const loaded = {
    tiles: [{
      id: node.id,
      objects: objects ?? null,
      stands: stand ? decodeStandField(stand.payload, stand.section) : null,
      bounds: { minEasting: node.x0 + easting, maxNorthing: northing - node.z0 },
    }],
  };
  const { instances } = planV2Vegetation(loaded, {
    mapper: { toWorld: (e, n) => [e - easting, northing - n] },
    groundHeightAt: groundAt ?? ((x, z) => sampleTile(heights, (x - node.x0) / node.size, (z - node.z0) / node.size)),
    shoreDistanceAt: rules.shoreDistanceAt,
    species: rules.species,
    defaultSpecies: rules.defaultSpecies,
    excludeAt: rules.excludeFor(node),
    seatAt: rules.seatFor?.(node) ?? null,
  });
  const templates = rules.catalogue.species;
  /* Shuffled, so a far tile can draw the first few and still be the same wood. */
  const order = instances.map((_, k) => k);
  for (let k = order.length - 1; k > 0; k--) {
    const swap = Math.floor(hash2(k, node.x0 + node.z0 * 3) * (k + 1));
    [order[k], order[swap]] = [order[swap], order[k]];
  }
  const out = new Float32Array(instances.length * TREE_FLOATS);
  order.forEach((index, k) => {
    const tree = instances[index], shape = templates[tree.species] ?? templates[0];
    if (onPacked) onPacked(tree, k);
    out.set([tree.x, tree.y, tree.z, tree.rotation, tree.radius / shape.templateRadius, tree.height / shape.templateHeight,
      Math.min(tree.species, templates.length - 1), hash2(tree.x * 7, tree.z * 3)], k * TREE_FLOATS);
  });
  return out;
}

export { canopyAlpha } from './map-canopy.mjs';

const STRAIGHT_COLOURS = typeof location !== 'undefined' && new URLSearchParams(location.search).get('treeedges') === 'before';

/* The baked pictures: colour and normals per species, as bitmaps a texture array
   takes. A tree that fails to load leaves the map its painted canopy. */
export async function loadTreeAtlases(catalogue, count, fetchFile) {
  const decode = async (file, premultiplyAlpha) => {
    const bytes = await fetchFile(file);
    return createImageBitmap(new Blob([bytes], { type: 'image/webp' }), { premultiplyAlpha, colorSpaceConversion: 'none' });
  };
  const wanted = catalogue.species.slice(0, count);
  const [colours, normals] = await Promise.all([
    /* Premultiplied as decoded: the shader takes the colours as premultiplied and divides by coverage, and
       WebGL ignores UNPACK_PREMULTIPLY_ALPHA_WEBGL for an ImageBitmap, so a straight bitmap reached the GPU
       straight and every partly covered texel came out brightened: near birch crowns drawn pale lime with
       glowing rims (the blind review, Bro Hof Stadium 2 and Castle 18, 27 November). ?treeedges=before. */
    Promise.all(wanted.map(entry => decode(entry.colour, STRAIGHT_COLOURS ? 'none' : 'premultiply'))),
    Promise.all(wanted.map(entry => decode(entry.normal, 'none'))),
  ]);
  const shapes = Array.from({ length: 6 }, (_, k) => {
    const entry = wanted[Math.min(k, wanted.length - 1)];
    return [entry.radius, entry.centreY, entry.height];
  });
  return { colours, normals, shapes, frameSize: catalogue.species[0].frameSize };
}
