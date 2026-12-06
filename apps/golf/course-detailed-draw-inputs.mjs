/* The detailed player still constructs these draw buffers inside its browser
   boot. Run its checked-in CPU geometry blocks on the same pack and heights.
   No WebGL/WebGPU scene, shader, DOM, or reimplementation of the deck mesh.
   Like the existing canopy classifier probe, fail if the entry point moves. */
import fs from 'node:fs';
import { Script, createContext } from 'node:vm';
import * as THREE from 'three';
import { bridgeOutlineFromLine } from './src/engine/water-bulkheads.mjs';
import { inRing, ringBBox } from './src/engine/geom.js';
import { SURFACE } from './src/engine/surface.js';
import { fitFeatures } from './src/engine/exact-class-sdf.mjs';

const read = file => fs.readFileSync(new URL('./src/' + file, import.meta.url), 'utf8');
const main = read('main.js'), atlas = read('engine/atlas.js');

function between(source, first, last) {
  const start = source.indexOf(first), end = source.indexOf(last, start + first.length);
  if (start < 0 || end < 0) throw new Error(`detailed draw probe needs updating: ${first} ... ${last}`);
  return source.slice(start, end);
}
const triangles = between(main, 'function triangulate(ring)', 'function subdivide(');
const deck = between(main, 'const V = [], K = [], deckCoords = [], timbers = [], rendered = [];', 'if (V.length)');
const water = between(main.slice(main.indexOf('reachWaters(M.water, (x, z) => terrainH')), 'const reach = w.reach ?? null;', 'if (!faces.length) continue;');
const fitStart = atlas.indexOf('export function createGroundAtlas(');
const fitted = between(atlas.slice(fitStart), 'const fitted = ', 'if (fitted) options');
const config = between(atlas, 'const CUT_SURFACES =', 'const TOOTHED_SURFACES =') + between(atlas, 'const TOOTHED_SURFACES =', ';') + ';';
const context = createContext({ THREE, inRing, ringBBox, bridgeOutlineFromLine, fitFeatures, SURFACE });
const functions = new Script(`(function () {
  ${triangles}
  ${config}
  return {
    decks(M, meshH) {
      const footprints = [], mappedDeckFootprints = { add: ring => footprints.push(ring) };
      const L = () => [0, 0, 0]; // vertex positions and material kind are independent of colour conversion
      ${deck}
      return rendered.map((r, i) => ({ ...r, ring: footprints[i], vertices: V.length / 3 }));
    },
    water(w) {
      ${water}
      return faces.length ? [outline, ...islands] : [];
    },
    atlas(options) {
      const edges = 'exact';
      ${fitted}
      return fitted.features;
    },
  };
})()`, { filename: 'detailed-draw-inputs-from-main-and-atlas.mjs' }).runInContext(context);

export const detailedDecks = functions.decks;
export const detailedWaterRings = functions.water;
export const detailedAtlasFeatures = features => functions.atlas({ features });
