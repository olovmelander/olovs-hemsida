/* Shared surface sampling and terrain material ownership.
 * The player supplies painted shading; isolated studies supply their own finish.
 * Keeping class/SDF transitions here prevents duplicate surface implementations. */

import { RANGE_PASS_METRES, RANGE_TONE } from './range-mowing.mjs';
import * as THREE from 'three/webgpu';
import {
  float, vec2, vec3, attribute, texture, positionWorld, cameraPosition,
  mix, smoothstep, clamp, abs, sin, oneMinus, fwidth, dFdx, dFdy,
  saturate, step, max, vec4, select, floor, normalize, cameraViewMatrix, cos, normalWorld,
} from 'three/tsl';

import { SURFACE, surfaceTransitionWidthMetres } from './surface.js';
import { groundReliefTier } from './ground-surface-relief.mjs';
import { TURF_LOOK, flipStripes, tourGradeOf, tourTurf } from './turf-look.mjs';
import { courseSurfaceFinish } from './course-surface-materials.mjs';
import { cutLight, cutResponse, cutWear } from './turf-light.mjs';
import { RAKE_RUNS, WEAR_BANDS, rakeRuns, wearBand } from './worn-ground.mjs';
import { packedSnow } from './snow.mjs';

const MIGRATED = [
  SURFACE.SEMI, SURFACE.FAIRWAY, SURFACE.FRINGE, SURFACE.GREEN,
  SURFACE.TEE, SURFACE.SAND, SURFACE.PATH, SURFACE.ASPHALT,
  SURFACE.GRAVEL, SURFACE.DIRT, SURFACE.MUD, SURFACE.ROCK,
  SURFACE.WETLAND, SURFACE.SHORE, SURFACE.WASTE,
];
const PREVIEW_NATURAL = [SURFACE.ROUGH, SURFACE.FOREST, SURFACE.HEATH];

const STYLE_WIDTH = 32;
const STYLE_ROWS = 4;

/* Per-class mow phase, rebuilt in the shader from linearly-filtered coordinates:
   [k_sdf, k_route, k_diag] in radians per metre. Greens and collars are cut in
   rings around their own edge (the old overlays' -ringSD * k, which the SDF is),
   tees diagonally in world space, fairway and semi along the route. Storing the
   coordinate and multiplying per fragment is what keeps a 1.5 m green stripe
   crisp in a 1 m raster -- a baked phase byte aliases AND tears at every wrap. */
const MOW_SOURCE = {
  [SURFACE.GREEN]: [4.19, 0, 0],
  [SURFACE.FRINGE]: [2.9, 0, 0],
  [SURFACE.TEE]: [0, 0, 2.86],
  [SURFACE.FAIRWAY]: [0, 0.95, 0],
  [SURFACE.SEMI]: [0, 1.05, 0],
};

/* The overlays this material replaced did NOT shade from the terrain's SHADE
   table -- they carried their own literals in shadeGreen/shadeCollar/shadeSemi,
   and the two disagree. Driving everything from SHADE therefore gave greens
   gloss 0.54 where the mown overlay used 0.42, which reads as a washed-out,
   plasticky putting surface under sun instead of a deep one. These are the
   overlay's own numbers, restored. They live HERE and not in SHADE, because
   SHADE also shades every terrain vertex and the whole mesh path: editing it
   would move pixels far outside the atlas. */
const SHADE_OVERRIDE = {
  [SURFACE.GREEN]: [2.85, 0.13, 0.42, 0.85],
  [SURFACE.FRINGE]: [2.0, 0.30, 0.34, 0.80],
  [SURFACE.SEMI]: [1.15, 0.62, 0.17, 0.45],
};

const HARD_SURFACES = new Set([SURFACE.PATH, SURFACE.ASPHALT, SURFACE.GRAVEL, SURFACE.DIRT, SURFACE.ROCK]);
/* THE HARD GROUND, AS IT LIES. Mud is bare wet soil, not turf: it took the
   turf's finish -- its yellow-green lift in the sun and the grass's sheen -- as
   a meadow does. With `hardGround` it is hard ground, as dirt beside it is, and
   all of it (paths, roads, gravel, soil, rock and mud) lies at ground level
   under the grass's contact line (CUT_HEIGHT_MM). ?hardground=0 is the before. */
const HARD_GROUND = new Set([...HARD_SURFACES, SURFACE.MUD, SURFACE.WASTE]);
const PAVED_SURFACES = [SURFACE.PATH, SURFACE.ASPHALT, SURFACE.GRAVEL];

const pavedClassWeight = id => PAVED_SURFACES.reduce(
  (weight, sid) => weight.add(oneMinus(step(0.5, abs(id.sub(sid))))), float(0));

// Paving uses the palette's linear albedo once, like the road and authored
// facility materials. Retain the established colour response of turf and sand.
export function groundSurfaceAlbedo(base, pavingWeight, naturalLinearShare = 0) {
  const natural = mix(base.mul(base), base, naturalLinearShare);
  return mix(natural, base, pavingWeight);
}
/* These classes take their colour from the same procedural near/far ground
   tint instead of a flat palette row. Rough is included explicitly here so
   both the class-SDF and compatibility pair-SDF materials follow one rule. */
const GROUND_TINT_CLASSES = new Set([
  SURFACE.ROUGH, SURFACE.FOREST, SURFACE.HEATH,
  SURFACE.WETLAND, SURFACE.SHORE,
]);

function classColours(C) {
  return {
    [SURFACE.ROUGH]: C.rough, [SURFACE.FOREST]: C.forest,
    [SURFACE.HEATH]: C.heath,
    [SURFACE.SEMI]: C.semi, [SURFACE.FAIRWAY]: C.fair,
    [SURFACE.FRINGE]: C.fringe, [SURFACE.GREEN]: C.green,
    [SURFACE.TEE]: C.tee, [SURFACE.SAND]: C.sand,
    /* compacted gravel, pale: the path class lies under every road and cart
       path ribbon, and the trodden-earth brown it used to be read as a dark
       overlay wider than the road it belonged to */
    [SURFACE.PATH]: C.gravel || C.hard, [SURFACE.ASPHALT]: C.aspL,
    [SURFACE.GRAVEL]: C.gravel || C.hard, [SURFACE.DIRT]: C.soil,
    [SURFACE.MUD]: C.mud || C.wet.map(v => v * 0.72), [SURFACE.ROCK]: C.rock,
    [SURFACE.WETLAND]: C.wet, [SURFACE.SHORE]: C.shore,
    [SURFACE.WASTE]: C.waste || C.shore || C.sand,
  };
}

/* A class's colour as the class-SDF ground lays it before its finish: the
   palette's, lifted by its cut tone (CUT_TONE at `lift`, in display terms
   through `toneExponent`); null for the classes the ground tint paints. The
   ground's own colours and the grass round the ball (near-grass.mjs) take it. */
export const isGroundTintClass = sid => GROUND_TINT_CLASSES.has(sid);
export function groundClassColour(C, SHADE, sid, { lift = 0, toneExponent = 1, hardGround = false } = {}) {
  if (GROUND_TINT_CLASSES.has(sid)) return null;
  const tone = Math.pow(1 + ((CUT_TONE[sid] ?? 1) - 1) * lift, toneExponent);
  return classStyle(C, SHADE, sid, { hardGround }).colour.map(v => v * tone);
}

/* One class's complete material row: the same four rows the style texture
   carries, as plain numbers, so the per-class SDF material can bake them as
   constants instead of fetching them per fragment. */
export function classStyle(C, SHADE, sid, { hardGround = false } = {}) {
  const colours = classColours(C);
  const c = colours[sid] || C.rough;
  const shade = SHADE_OVERRIDE[sid] || SHADE[sid] || SHADE[SURFACE.ROUGH];
  const mowSource = MOW_SOURCE[sid] || [0, 0, 0];
  return Object.freeze({
    colour: Object.freeze([c[0], c[1], c[2]]),
    shade: Object.freeze([shade[0], shade[1], shade[2], shade[3]]),
    meta: Object.freeze([
      1,
      sid === SURFACE.SAND ? 1 : 0,
      (hardGround ? HARD_GROUND : HARD_SURFACES).has(sid) ? 1 : 0,
      GROUND_TINT_CLASSES.has(sid) ? 1 : 0,
    ]),
    mow: Object.freeze([mowSource[0], mowSource[1], mowSource[2]]),
  });
}

/* Diagnostic labels, never authored material colours. Hand-spaced rather than
   a hue walk: a golden-ratio walk put rough and forest twenty degrees apart,
   and a harness classifying desaturated pixels by hue could not tell them
   apart. The classes that meet on a golf hole get the most separated hues;
   rough is achromatic so it reads as "nothing claimed". */
const SURFACE_DEBUG_COLOURS = {
  [SURFACE.ROUGH]: [0.55, 0.55, 0.55],
  [SURFACE.SEMI]: [0.95, 0.90, 0.20],
  [SURFACE.FAIRWAY]: [0.20, 0.45, 0.95],
  [SURFACE.FRINGE]: [0.95, 0.30, 0.90],
  [SURFACE.GREEN]: [0.20, 0.95, 0.75],
  [SURFACE.TEE]: [0.95, 0.55, 0.15],
  [SURFACE.SAND]: [0.95, 0.95, 0.85],
  [SURFACE.PATH]: [0.45, 0.30, 0.15],
  [SURFACE.FOREST]: [0.85, 0.15, 0.15],
  [SURFACE.HEATH]: [0.60, 0.20, 0.60],
  [SURFACE.SHORE]: [0.70, 0.60, 0.40],
  [SURFACE.WETLAND]: [0.15, 0.70, 0.70],
  [SURFACE.ROCK]: [0.35, 0.35, 0.50],
  [SURFACE.ASPHALT]: [0.20, 0.20, 0.22],
  [SURFACE.GRAVEL]: [0.60, 0.40, 0.85],
  [SURFACE.DIRT]: [0.55, 0.35, 0.20],
  [SURFACE.MUD]: [0.30, 0.25, 0.20],
  [SURFACE.WASTE]: [0.85, 0.75, 0.50],
};

export function surfaceDebugColour(surfaceId) {
  const fixed = SURFACE_DEBUG_COLOURS[surfaceId];
  if (fixed) return [...fixed];
  const hue = (surfaceId * 0.61803398875) % 1;
  const sector = hue * 6;
  const x = 0.22 + 0.73 * (1 - Math.abs(sector % 2 - 1));
  return sector < 1 ? [0.95, x, 0.22]
    : sector < 2 ? [x, 0.95, 0.22]
      : sector < 3 ? [0.22, 0.95, x]
        : sector < 4 ? [0.22, x, 0.95]
          : sector < 5 ? [x, 0.22, 0.95]
            : [0.95, 0.22, x];
}

export function createGroundStyleData(C, SHADE, { includeNatural = false } = {}) {
  /* Row 0: linear colour + atlas-active flag.
     Row 1: detail scale, bump, gloss, mow strength.
     Row 2: active, sand weight, hard-surface weight, ground-tint weight.
     Row 3: mow phase source coefficients [k_sdf, k_route, k_diag]. */
  const data = new Float32Array(STYLE_WIDTH * STYLE_ROWS * 4);
  for (const sid of includeNatural ? [...MIGRATED, ...PREVIEW_NATURAL] : MIGRATED) {
    const style = classStyle(C, SHADE, sid);
    data.set([...style.colour, 1], sid * 4);
    data.set(style.shade, (STYLE_WIDTH + sid) * 4);
    data.set(style.meta, (STYLE_WIDTH * 2 + sid) * 4);
    if (MOW_SOURCE[sid]) {
      data.set([...style.mow, 0], (STYLE_WIDTH * 3 + sid) * 4);
    }
  }
  return Object.freeze({ data, width: STYLE_WIDTH, height: STYLE_ROWS });
}

function makeStyleTexture(C, SHADE, options) {
  const { data, width, height } = createGroundStyleData(C, SHADE, options);
  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.FloatType);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

function makeSurfaceDebugPaletteTexture() {
  const data = new Float32Array(STYLE_WIDTH * 4);
  for (let surfaceId = 0; surfaceId < STYLE_WIDTH; surfaceId++) {
    data.set([...surfaceDebugColour(surfaceId), 1], surfaceId * 4);
  }
  const tex = new THREE.DataTexture(data, STYLE_WIDTH, 1, THREE.RGBAFormat, THREE.FloatType);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

const decodeSurfaceDistance = sample => sample.r.mul(16).sub(8);

/* Surface ids must remain nearest-filtered integers, but their 1 m raster must
   not become the visible outline of a fairway or green. Reconstruct the signed
   distance with a small cross filter before applying the material transition.
   The centre-heavy kernel removes one-texel staircase corners without moving a
   reviewed edge by more than the source grid can actually resolve. */
function filteredSurfaceDistance(fieldTexture, uvAtlas, texel, centreFields) {
  const centre = decodeSurfaceDistance(centreFields).mul(0.5);
  const horizontal = decodeSurfaceDistance(texture(fieldTexture, uvAtlas.sub(vec2(texel.x, 0))))
    .add(decodeSurfaceDistance(texture(fieldTexture, uvAtlas.add(vec2(texel.x, 0)))))
    .mul(0.125);
  const vertical = decodeSurfaceDistance(texture(fieldTexture, uvAtlas.sub(vec2(0, texel.y))))
    .add(decodeSurfaceDistance(texture(fieldTexture, uvAtlas.add(vec2(0, texel.y)))))
    .mul(0.125);
  return centre.add(horizontal).add(vertical);
}

/* THE PAIR FIELD IS NOT A DISTANCE FIELD, and filtering it as one draws a ring
   round every bunker.

   `fieldData`'s signed distance is signed by which of a texel's TWO classes has
   priority, so it describes ONE edge -- the edge between that pair. The pair
   changes across the raster: two neighbouring texels deep inside the same
   fairway read -8 (the nearest other class is the bunker, which outranks
   fairway) and +8 (it is the semi, which does not). Both are true, both render
   fairway on their own, and both describe eight metres of untouched grass. But
   linear filtering between them sweeps the whole way through zero, the
   transition smoothstep sees a crossing, and the shader paints a full-strength
   edge in the pair's higher-priority class -- sand. That is the pale
   stair-stepped ring every bunker wore about eight metres out, on every course
   and in BOTH ground paths. On one synthetic bunker 108 texel pairs carry the
   flip; the same watershed runs through greens, tees and paths.

   A filtered distance is only meaningful while the fragment could genuinely lie
   inside the blend of the edge its nearest texel names. At a real cut that
   texel reads 0.5 to about 1.3 m; past `start` nothing but a pair mismatch can
   still move the weight, so the texel's own sign is the whole answer and taking
   it removes the manufactured edge without touching a reviewed one. Where two
   texels genuinely disagree the result is a hard one-texel step in the weight
   between two texels that render the SAME class, which is invisible by
   construction.

   The guard is never tighter than the pixel footprint, so a distant edge keeps
   the wide screen-space ramp that antialiases it. It is measured against the
   FOOTPRINT and not against the transition width, because `fwidth` of the field
   is itself inflated at the discontinuity -- scaling the guard by it would
   relax the guard exactly where it is needed. */
export const SURFACE_PAIR_GUARD = Object.freeze({
  startTexels: 1.3, endTexels: 2.5, startFootprints: 2, endFootprints: 4,
});

/** The guard's two thresholds in metres, for a raster of `res` m texels seen at
 *  a pixel footprint of `footprintMetres` m. Shared by the shader and the probe
 *  so the two can never disagree about where a blend stops being meaningful. */
export function surfacePairGuardMetres(res, footprintMetres = 0) {
  return {
    start: Math.max(SURFACE_PAIR_GUARD.startTexels * res, SURFACE_PAIR_GUARD.startFootprints * footprintMetres),
    end: Math.max(SURFACE_PAIR_GUARD.endTexels * res, SURFACE_PAIR_GUARD.endFootprints * footprintMetres),
  };
}

const smoothstep01 = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The primary class's share at one fragment, in plain numbers. `filtered` is
 *  the linearly reconstructed distance, `nearest` the stored value of the texel
 *  the ids were read from, both in metres. */
export function surfacePairWeight({ filtered, nearest, halfWidth, res, footprintMetres = 0 }) {
  const blended = smoothstep01(-halfWidth, halfWidth, filtered);
  const { start, end } = surfacePairGuardMetres(res, footprintMetres);
  const interior = smoothstep01(start, end, Math.abs(nearest));
  return blended + ((nearest >= 0 ? 1 : 0) - blended) * interior;
}

/* One class's mow stripe: sin() of its own coordinate, faded out where the
   stripe has become finer than the fragment can resolve. Two classes' bands are
   cross-faded as BANDS and never as phases or coefficients -- a fairway's route
   frequency averaged with a bunker's zero is a chirp, and averaging two phases
   draws a third cut that neither class has. */
function mowBand(phase) {
  return sin(phase).mul(oneMinus(smoothstep(0.55, 1.7, fwidth(phase))));
}

/* Sampling exactly at a texel centre makes the bilinear weights (1, 0, 0, 0),
   so the stored value of the texel the NEAREST-filtered ids came from costs one
   tap and no second texture. Snapped from the material's OWN uv, so the guard
   and the id lookup can never land on different texels. */
function nearestSurfaceDistance(fieldTexture, uvAtlas, texel) {
  const size = vec2(float(1).div(texel.x), float(1).div(texel.y));
  return decodeSurfaceDistance(texture(fieldTexture, floor(uvAtlas.mul(size)).add(0.5).div(size)));
}

/* `weight` is the primary class's share. `deepSecondary` is 1 where the guard
   has taken over AND the texel's own class is the SECONDARY of its pair -- the
   fairway whose nearest other class is a bunker six metres away. Only that
   fragment may take its mow coordinate from the secondary; everywhere else the
   reviewed rule (the primary's cut, the secondary side fading with its own band
   strength) is left exactly as it was. */
function guardedPairWeight({ fieldTexture, uvAtlas, texel, filtered, halfWidth, res, wp }) {
  const nearest = nearestSurfaceDistance(fieldTexture, uvAtlas, texel);
  const footprint = fwidth(wp).length();
  const start = max(float(SURFACE_PAIR_GUARD.startTexels * res), footprint.mul(SURFACE_PAIR_GUARD.startFootprints));
  const end = max(float(SURFACE_PAIR_GUARD.endTexels * res), footprint.mul(SURFACE_PAIR_GUARD.endFootprints));
  const interior = smoothstep(start, end, abs(nearest));
  const ownIsPrimary = step(0, nearest);
  return {
    weight: mix(smoothstep(halfWidth.negate(), halfWidth, filtered), ownIsPrimary, interior),
    deepSecondary: interior.mul(oneMinus(ownIsPrimary)),
  };
}

export function makeGround({ atlas, DETAIL, SANDN, uSun, C, SHADE, surfaceGloss = false }, shading) {
  /* The atlas supplies its own colour, so implicit vertex multiplication must
     stay off. Natural ground retains its established colour response; paving
     uses linear albedo once, avoiding near-black asphalt and parking areas. */
  const m = new THREE.MeshStandardNodeMaterial({ metalness: 0, vertexColors: false });
  const aDet = attribute('aDet', 'float');
  const aBmp = attribute('aBmp', 'float');
  const aGls = attribute('aGls', 'float');
  const aStr = attribute('aStr', 'float');
  const aMow = attribute('aMow', 'vec2');
  const aAO = attribute('aAO', 'float');
  const vertCol = attribute('color', 'vec3');
  const wp = positionWorld.xz;

  function finish(col, det, bmp, gls, strength, band, sandWeight = float(0), hardWeight = float(0)) {
    shading.finishGround({ material: m, col, wp, DETAIL, SANDN, uSun,
      det, bmp, gls, strength, band, sandWeight, hardWeight, surfaceGloss });
    return m;
  }

  if (!atlas) return finish(shading.vertexAlbedo(vertCol), aDet, aBmp, aGls, aStr, mowBand(aMow.x.mul(aMow.y)));

  const styleTexture = makeStyleTexture(C, SHADE);
  m.userData.groundStyleTexture = styleTexture;

  const b = atlas.bounds;
  const spanX = b.x1 - b.x0, spanZ = b.z1 - b.z0;
  /* The half-texel offset aligns world-space texel centres with DataTexture
     centres. Without it every cut moves half a metre and edge probes fail. */
  const uvAtlas = vec2(
    wp.x.sub(float(b.x0)).add(b.res * 0.5).div(spanX),
    wp.y.sub(float(b.z0)).add(b.res * 0.5).div(spanZ),
  );
  const inBounds = step(0, uvAtlas.x).mul(step(uvAtlas.x, 1))
    .mul(step(0, uvAtlas.y)).mul(step(uvAtlas.y, 1));
  const ids = texture(atlas.texID, uvAtlas);
  const fields = texture(atlas.texF, uvAtlas);
  const primId = ids.r.mul(255);
  const secId = ids.g.mul(255);
  const texel = vec2(1 / b.w, 1 / b.h);
  const sdf = filteredSurfaceDistance(atlas.texF, uvAtlas, texel, fields);
  /* Half a source texel is the honest minimum uncertainty of a centre-sampled
     raster. Blending over that footprint gives cut grass a soft natural edge;
     screen derivatives widen it further when the course recedes. */
  const edgeWidth = fwidth(sdf).max(b.res * 0.55);
  const pair = guardedPairWeight({
    fieldTexture: atlas.texF, uvAtlas, texel, filtered: sdf, halfWidth: edgeWidth, res: b.res, wp,
  });
  const primaryWeight = pair.weight;

  const styleUv = (id, row) => vec2(id.add(0.5).div(STYLE_WIDTH), float((row + 0.5) / STYLE_ROWS));
  const primColor = texture(styleTexture, styleUv(primId, 0));
  const secColor = texture(styleTexture, styleUv(secId, 0));
  const primShade = texture(styleTexture, styleUv(primId, 1));
  const secShade = texture(styleTexture, styleUv(secId, 1));
  const primMeta = texture(styleTexture, styleUv(primId, 2));
  const secMeta = texture(styleTexture, styleUv(secId, 2));
  /* Non-migrated texels have active=0 and therefore retain groundAt's procedural
     vertex colour. Migrated class colours receive the separate horizon AO once. */
  const atlasColor = mix(secColor.rgb, primColor.rgb, primaryWeight).mul(aAO);
  const atlasActive = mix(secMeta.r, primMeta.r, primaryWeight).mul(inBounds);
  const base = mix(vertCol, atlasColor, atlasActive);
  const pavingWeight = mix(pavedClassWeight(secId), pavedClassWeight(primId), primaryWeight).mul(inBounds);
  const col = groundSurfaceAlbedo(base, pavingWeight, shading.vertexLinearShare);
  const shade = mix(secShade, primShade, primaryWeight);
  const det = mix(aDet, shade.r, atlasActive);
  const bmp = mix(aBmp, shade.g, atlasActive);
  const gls = mix(aGls, shade.b, atlasActive);
  const strength = mix(aStr, shade.a, atlasActive);
  const sandWeight = mix(secMeta.g, primMeta.g, primaryWeight).mul(inBounds);
  const hardWeight = mix(secMeta.b, primMeta.b, primaryWeight).mul(inBounds);
  /* Mow phase from the PRIMARY class's coordinate source. The route byte holds
     0.25 m steps and the SDF 6 cm ones; both filter linearly, so sin() lands on
     a smooth coordinate per fragment. Phases from two classes must never be
     mixed across an edge -- they are different cuts -- so the secondary side
     simply fades with its band strength.
     Deep inside a class, though, the primary can be a bunker six metres away
     and its coefficients are all zero: taking them switched a fairway's stripes
     off in a patch round every bunker, bounded by the same watershed the guard
     exists for. There the fragment shows exactly one class, and it is the one
     whose cut this is. */
  const routeDist = fields.g.mul(255 / 4);
  /* the green's own ring coordinate: distance to its edge, unclamped, so the
     rings run all the way to the middle instead of stopping at the SDF's 8 m */
  const ringDist = fields.a.mul(255 * 0.16);
  /* Where the route byte saturates (the range, scenery turf far from any hole
     line) there is no meaningful mow direction: zero the phase so those surfaces
     read as flat cut, as their overlays did, instead of a fixed sin() tint. */
  const routeValid = oneMinus(step(0.999, fields.g));
  const diag = wp.x.sub(wp.y).mul(0.70710678);
  const classBand = id => mowBand((k => ringDist.mul(k.r)
    .add(routeDist.mul(k.g).mul(routeValid))
    .add(diag.mul(k.b)))(texture(styleTexture, styleUv(id, 3))));
  const atlasBand = mix(classBand(primId), classBand(secId), pair.deepSecondary);
  const band = mix(mowBand(aMow.x.mul(aMow.y)), atlasBand, inBounds);
  return finish(col, det, bmp, gls, strength, band, sandWeight, hardWeight);
}

/* The BVCH terrain has its own vertex texture and geometric normals, so it
   cannot reuse makeGround's legacy per-vertex colour attributes. It can reuse
   the same 1 m surface atlas, palette and mowing coordinates, though. This
   decorator keeps the one-draw WebGPU/WebGL2 terrain batch while making the
   provisional raw DTM read as the same golf course instead of a green slab. */
/* The per-class SDF material. One exact signed distance per non-rough class
   arrives in the atlas's RGBA8 SDF textures; rough is their complement. Each
   class becomes a normalized weight and the weights blend COMPLETE material
   rows -- colour, detail scale, bump, gloss, mow strength, sand/hard metadata
   -- that are constants of the decoration, never fetched. No id is ever
   sampled, so no id is ever filtered, and a three-way junction or a 3 m
   fringe band is just three or five weights that sum to one.

   Mowing is the one thing not blended by parameter: each class's band is
   evaluated on ITS OWN coordinate source and the resulting stripe intensity
   is cross-faded by weight, because a green's rings and a fairway's route
   bands are different cuts and averaging their phases would draw a third. */
/* V2TerrainLiveAdapter reads this non-enumerable identity only for the reviewed
   zero-v2-surface path. It proves that the material submitted in preflight is
   sampling the same complete GPK atlas the adapter inspected, rather than an
   unrelated decorator that merely happens to compile. */
function bindV2SurfaceAuthority(decorator, atlas) {
  Object.defineProperty(decorator, 'v2SurfaceAuthority', { value: atlas });
  return decorator;
}

/* One sampler for both v2 surface representations. Keeping this outside the
   class-SDF branch prevents a compatibility atlas from silently falling back
   to flat C.rough over most of a course even when main.js supplied the same
   near/far tint textures used by the full Puttom material. */
/* The tint's colour in rgb and the ground's relief in alpha (ground-relief.mjs),
   read from the one texel; outside both rasters the flat colour, and open ground. */
export function groundTintColour(tint, wp, fallbackColour) {
  const tintSample = (layer, fadeMetres) => {
    const tb = layer.bounds;
    const uv = vec2(
      wp.x.sub(float(tb.x0)).div(tb.x1 - tb.x0),
      wp.y.sub(float(tb.z0)).div(tb.z1 - tb.z0),
    );
    const edge = uv.x.min(oneMinus(uv.x)).min(uv.y).min(oneMinus(uv.y));
    const inside = smoothstep(0, fadeMetres / (tb.x1 - tb.x0), edge);
    return { colour: texture(layer.texture, uv), inside };
  };
  let colour = vec4(...fallbackColour, 128 / 255);
  if (tint?.far) {
    const far = tintSample(tint.far, tint.far.fadeMetres ?? 600);
    colour = mix(colour, far.colour, far.inside);
  }
  if (tint?.near) {
    const near = tintSample(tint.near, tint.near.fadeMetres ?? 300);
    colour = mix(colour, near.colour, near.inside);
  }
  return colour;
}

/* THE GROUND'S OWN LIGHT. The tint's alpha is 128 + 127 s (ground-relief.mjs):
   sheltered ground (s < 0: a hollow, the foot of a slope, open ground beside a
   wood) takes less of the sky, whatever is laid on it, and natural ground there
   stays lusher; natural ground on an exposed crest (s > 0) dries toward straw.
   Mown turf is watered, and keeps its colour on a crest. */
const RELIEF_SHELTER_DARK = 0.35;
const RELIEF_LUSH = [-0.05, 0.03, -0.05], RELIEF_DRY = [0.08, 0.035, -0.07];
export function applyGroundRelief(litBase, alpha, natural) {
  const s = alpha.mul(255).sub(128).div(127).clamp(-1, 1);
  const shelter = s.negate().max(0), exposure = s.max(0);
  return litBase.mul(oneMinus(shelter.mul(RELIEF_SHELTER_DARK)))
    .mul(vec3(1).add(vec3(...RELIEF_LUSH).mul(shelter.mul(natural))))
    .mul(vec3(1).add(vec3(...RELIEF_DRY).mul(exposure.mul(natural))));
}

/* Natural ground grades into its neighbour over metres and keeps its physical
   ramp. Every other class is a CUT or a laid surface, and a cut is a line. */
const SOFT_EDGE_SURFACES = new Set([SURFACE.FOREST, SURFACE.HEATH, SURFACE.SHORE, SURFACE.WETLAND,
  SURFACE.ROCK, SURFACE.DIRT, SURFACE.MUD]);
/* a mower leaves a line a few centimetres wide; never thinner than this however
   close the camera comes, and never thinner than the pixel that has to draw it */
export const CUT_EDGE_FLOOR_METRES = 0.03;
/* and never wider than this, however far off the pixel: inside the fields' 4 m
   reach, so a class's weight is 0 where its field has saturated */
export const EDGE_REACH_METRES = 3;

/* HEIGHT OF CUT, AS TONE. A mown line reads as real because the two sides are
   different HEIGHTS of grass, and taller grass shades itself: measured on nine
   reference renders (Trackman, EA PGA Tour) the taller cut sits at 0.70-0.73x
   the luminance of the shorter one at fairway->rough and 0.82-0.92x at
   green->collar. This palette separated its five turf classes by HUE alone --
   painted display luma rough 110, semi 107, fairway 105, fringe 95, green 94 --
   so even an exact contour had almost nothing to be the edge OF.

   The ratios are DISPLAY luminance against today's colour, and they lift the
   mown cuts rather than sink the rough, because rough is the class that runs
   to the horizon: darkening it 28% would darken the world. Rough stays 1.
   Resulting steps at strength 1: rough/fairway 0.85, semi/fairway 0.90,
   fringe/green 0.92 -- deliberately short of the references, an owner's-eye
   starting point; ?cuts= scales the whole table (0 = the palette as it was). */
const CUT_TONE = Object.freeze({
  [SURFACE.GREEN]: 1.32, [SURFACE.FRINGE]: 1.21, [SURFACE.TEE]: 1.15,
  [SURFACE.FAIRWAY]: 1.23, [SURFACE.SEMI]: 1.08,
});
/* millimetres of grass standing over the ground; sand sits BELOW its surround.
   A class missing here stood 30 mm -- every hard surface did, so a path beside a
   fairway, green or tee took the contact line of a taller cut standing over
   them; with `hardGround` the hard ground stands at 0 (HARD_GROUND). */
const CUT_HEIGHT_MM = Object.freeze({
  [SURFACE.GREEN]: 4, [SURFACE.TEE]: 9, [SURFACE.FRINGE]: 10, [SURFACE.FAIRWAY]: 13, [SURFACE.SEMI]: 28,
  [SURFACE.ROUGH]: 50, [SURFACE.SAND]: -25, [SURFACE.FOREST]: 50, [SURFACE.HEATH]: 50, [SURFACE.WETLAND]: 50,
  [SURFACE.SHORE]: 20, [SURFACE.WASTE]: -10,
});
/* how high a class's ground stands under the contact line, in millimetres */
export function groundStandsMillimetres(sid, { hardGround = false } = {}) {
  return CUT_HEIGHT_MM[sid] ?? (hardGround && HARD_GROUND.has(sid) ? 0 : 30);
}
/* Width of one mown pass, metres: a fairway unit cuts ~2.5 m and tournament
   pass here is a little over one; a green is walked at 0.55 m and drawn at a metre so it
   survives a camera further off than the fringe of the green; a collar lap and a
   tee pass are one mower wide. */
const MOW_BAND_METRES = Object.freeze({ fairway: 3.2, semi: 3.2, green: 1.1, fringe: 1.1, tee: 1.1 });
/* where two passes overlap the lay is mixed: the edge of a stripe is this wide */
/* the range: a gang mower's width, a little over half the fairway's tone, and a
   line that wanders a couple of metres over a hundred -- nobody stripes a range */
const RANGE_WOBBLE_METRES = 2.2;
const MOW_OVERLAP_METRES = 0.22;
/* how much of a stripe is left seen square across it, or from straight above */
const MOW_SEEN_ACROSS = 0.7;
/* the clean-up lap round a green: one pass, laid one way, so it reads as a band */
const MOW_CLEAN_UP_METRES = 1.2;
/* light-to-dark as DISPLAY luminance either side of the class's own tone */
const MOW_AMPLITUDE = Object.freeze({
  [SURFACE.FAIRWAY]: 0.05, [SURFACE.SEMI]: 0.025, [SURFACE.GREEN]: 0.04,
  [SURFACE.FRINGE]: 0.03, [SURFACE.TEE]: 0.04,
});
/* display luminance either side of the rough's own tone */
const ROUGH_CLUMP_AMPLITUDE = 0.20;
/* THE TURF'S GRAIN (turfGrain). A class's near grain, per unit of its SHADE
   bump (rough 1.25 down to a green's 0.13): a fairway's 0.44 takes about 2.5%
   display luminance either side at 0.4-1 m, a green's under 1%; and how much
   more of the finish's broad blotch mown turf takes (2.5 times: about 3%) */
const TURF_GRAIN = 0.28, TURF_BROAD_LIFT = 1.5;
/* the detail texture's near tap, turned off the world's axes: its 11 m repeat
   no longer lines up with the others' (a rotation by atan(3/4), about 37 degrees) */
const NEAR_TAP_TURN = Object.freeze([0.8, 0.6]);
/* BARE GROUND (bareGround). Rock, soil and mud mottle in soft blotches a metre
   across (the far tap, about its channel's own mean) at about 8, 7 and 5% of
   display luminance either side, on top of the grain their SHADE bump gives
   them; their edges wander with the clumps (about 12 cm either side, up to 40) */
const BARE_MOTTLE = Object.freeze({ [SURFACE.ROCK]: 0.55, [SURFACE.DIRT]: 0.5, [SURFACE.MUD]: 0.35, [SURFACE.WASTE]: 0.35 });
const BARE_RAGGED_METRES = 0.6;
/* the detail texture's clump channel (G) averages this, both variants within 0.001 (ground-detail-texture.mjs) */
export const DETAIL_CLUMP_MEAN = 0.5136;
/* WEAR AND WET (groundWear). A tee's divots: subtle fine sand-and-seed scars
   in the tee's middle rather than broad grey patches. */
const DIVOT_CREST = [0.8, 0.86], DIVOT_SAND = 0.34, DIVOT_SHARE = 0.20;
/* the walk on and off a green: a band this far out from its edge (and a tee's),
   worn slightly paler and warmer in patches where the clumps are thinnest */
const WEAR_BAND_METRES = [0.4, 1.2, 2.6, 4.6], WEAR_TINT = Object.freeze([0.10, 0.06, -0.04]), WEAR_THIN = [0.02, 0.22];
/* damp hollows: from this much shelter (the baked relief) to full, darker and a
   little cooler, at each light's wetness (storm 1, mist 0.6) */
const DAMP_SHELTER = [0.45, 0.9], DAMP_SHADE = 0.12, DAMP_COOL = Object.freeze([-0.03, 0, 0.03]);
/* the grain's, the wear's and the bare ground's numbers, as the shader takes them (for their tests) */
export const GROUND_DETAIL = Object.freeze({ TURF_GRAIN, TURF_BROAD_LIFT, NEAR_TAP_TURN, BARE_MOTTLE, BARE_RAGGED_METRES,
  DIVOT_CREST, DIVOT_SAND, DIVOT_SHARE, WEAR_BAND_METRES, WEAR_TINT, WEAR_THIN, DAMP_SHELTER, DAMP_SHADE, DAMP_COOL, ROUGH_CLUMP_AMPLITUDE });
/* how dark the bank is at the waterline, and how far up the bank it reaches */
const BANK_SHADE = 0.38, BANK_FALLOFF_METRES = 1.25;
/* The measured terrain owns the bunker faces. The distance field locates only
   the cut edge and its crisp turf-overhang contact shadow. */
export const SAND_BOWL = Object.freeze({ step: 0.6,
  lipHeight: 0.14, lipShade: 0.45, lipShadowMax: 0.95, fade: Object.freeze([0.25, 1.2]),
  /* the lip's band (BUNKER_LIP_SHADE) on the lit far face and under the sunward lip */
  farLip: 0.52, sunLip: 1.48,
  /* natural warm cream-gold Nordic bunker sand, never chalky or pinkish-grey */
  warm: Object.freeze([1.02, 0.93, 0.77]) });
/* the bunker lip's band at its edge: darker, warm turf-root & damp sand shade */
const BUNKER_LIP_SHADE = [0.16, 0.22, 0.32];
/* a path's edges take up to this share of the ground beside it; its middle is this much paler */
const GROWN_EDGE_SURFACES = [SURFACE.PATH, SURFACE.GRAVEL, SURFACE.DIRT];
const PATH_EDGE_GRASS = 0.68, PATH_WORN_LIFT = 0.09;
const CONTACT_CASTERS = new Set([SURFACE.GREEN, SURFACE.TEE, SURFACE.FRINGE, SURFACE.FAIRWAY, SURFACE.SEMI, SURFACE.SAND]);

function createClassSdfDecorator({ atlas, DETAIL, C, SHADE, debugMode, tint = null, graphicsPolish, surfaceRelief, uSun = null, cutTone = 0, mowStrength = 0, mowFade = 'across', surfaceGloss = false, surfaceEdges = false, groundRelief = false, acrossEdges = false, stripeReach = false, hardGround = false, turfGrain = false, groundWear = false, bareGround = false, sandBowl = false, turf = null, turfBump = true, surfaceMaterials = null }, shading) {
  const channels = atlas.data.channels;
  /* EXACT fields (exact-class-sdf.mjs) follow the vectors to a couple of
     centimetres, so their cut classes are drawn ONE PIXEL wide. The physical
     widths in surface.js were chosen for fields compiled from a binary mask,
     whose 25 cm waver a narrow ramp would show; on an exact field they are
     0.3-0.6 m of blur with nothing left to hide (measured on the GPU: 10-90%
     blend 0.41-0.53 m stock, 0.05-0.09 m one pixel, same contour). */
  const exactEdges = atlas.data.exactEdges === true;
  const classes = [...channels, SURFACE.ROUGH];
  const roughIndex = classes.length - 1;
  const styles = classes.map(sid => classStyle(C, SHADE, sid, { hardGround }));
  const widths = classes.map(sid => surfaceTransitionWidthMetres(sid));
  const standsOf = sid => groundStandsMillimetres(sid, { hardGround });
  const debugColours = classes.map(sid => surfaceDebugColour(sid));
  const swizzle = ['r', 'g', 'b', 'a'];
  return material => {
    material.userData.graphicsPolish = graphicsPolish && debugMode === 'off';
    material.userData.surfaceRelief = debugMode === 'off' ? surfaceRelief : 'off';
    /* Sampled at the LEGACY world position for the same reason the pair
       material is: the descriptor's samplingFrame says which world the raster
       was drawn in, and for the migration preview that is the pack's own. */
    const wp = positionWorld.xz;
    const b = atlas.bounds;
    const uvAtlas = vec2(
      wp.x.sub(float(b.x0)).div(b.x1 - b.x0),
      wp.y.sub(float(b.z0)).div(b.z1 - b.z0),
    );
    const inBounds = step(0, uvAtlas.x).mul(step(uvAtlas.x, 1))
      .mul(step(0, uvAtlas.y)).mul(step(uvAtlas.y, 1));
    const samples = atlas.texSdf.map(tex => texture(tex, uvAtlas));
    const fieldSdfs = channels.map((_, index) => samples[index >> 2][swizzle[index & 3]].mul(8).sub(4));
    /* THE DETAIL TAPS, SHARED (turfGrain). The ground read the detail texture
       seven times a pixel -- the range's wobble, a pass's wander, two clump taps
       here, and three blotches in the finish -- each at its own scale, with its
       other three channels thrown away. Four taps give all seven: the broad
       blotch's tap carries the range's wobble in the same channel (a wobble of
       13 m instead of 27), the far clump tap is the finish's middle blotch (1.1 m
       for 0.9), and the near clump tap's blade channel its fine one (2.2 cm for
       1.8). The near tap is turned off the world's axes, so its 11 m repeat no
       longer lines up with the others'. ?turfgrain=0 is the before. */
    const taps = exactEdges && turfGrain ? {
      broad: texture(DETAIL, wp.mul(0.012)),
      wander: texture(DETAIL, wp.mul(0.017)),
      near: texture(DETAIL, vec2(wp.x.mul(NEAR_TAP_TURN[0]).sub(wp.y.mul(NEAR_TAP_TURN[1])),
        wp.x.mul(NEAR_TAP_TURN[1]).add(wp.y.mul(NEAR_TAP_TURN[0]))).mul(0.09)),
      far: texture(DETAIL, wp.mul(0.031).add(vec2(0.37, 0.61))),
    } : null;
    /* the rough's clumps: the difference of the near and far taps, zero-mean
       (without the shared taps, the before's two, each read once) */
    let nearNode = null, farNode = null, clumpNode = null;
    const nearTap = () => (nearNode ??= taps ? taps.near : texture(DETAIL, wp.mul(0.09)));
    const farTap = () => (farNode ??= taps ? taps.far : texture(DETAIL, wp.mul(0.031).add(vec2(0.37, 0.61))));
    const clumpAt = () => (clumpNode ??= nearTap().g.sub(farTap().g));
    /* BARE GROUND'S EDGE. Rock, soil and mud broke off along their mapped line
       like a cut; bare ground frays into the grass round it. Their fields move
       with the clumps (?bareground=0 is the before). */
    const bareIndices = exactEdges && bareGround ? channels.flatMap((sid, index) => (BARE_MOTTLE[sid] ? [index] : [])) : [];
    const sdfs = bareIndices.length
      ? fieldSdfs.map((sdf, index) => (bareIndices.includes(index) ? sdf.add(clumpAt().mul(BARE_RAGGED_METRES)) : sdf))
      : fieldSdfs;
    /* One pixel's footprint on the ground, from the WORLD POSITION and not from
       the distance: fwidth of a bilinearly filtered field is piecewise constant
       per texel and jumps at every texel border. */
    // The nearest view can resolve small variations in cut length. Feather
    // both sides symmetrically, retaining the surveyed zero crossing and
    // sharing the same width between adjoining cuts.
    const edgeFloor = turf && taps ? taps.near.g.mul(.068).add(CUT_EDGE_FLOOR_METRES) : CUT_EDGE_FLOOR_METRES;
    const pixelHalf = exactEdges ? fwidth(wp).length().mul(0.7).max(edgeFloor) : null;
    /* ACROSS THE EDGE. That footprint is the pixel's WHOLE extent, and seen low
       it is tens of metres deep down the view however few centimetres it spans
       across it. So an edge running away from the camera -- a fairway's side
       seen from its tee -- was smeared over the pixel's depth, and once that
       passed the fields' 4 m reach every class's ramp still stood above zero at
       its saturated -4 m: from about 120 m off the tee each lent the far ground
       a share of its colour, 26-29% each at 200 m, sand and asphalt and green
       alike (ground-edges.test.mjs). An edge needs the
       pixel measured ACROSS it: the field's own change over the pixel, the whole
       footprint only where the edge runs across the view. The fields are exact
       distances, sloped 1 across their edges whichever texel, so a bilinear
       slope's step at a texel border is a sliver of a width that the floor holds
       near the camera anyway. Never wider than the whole footprint (the before)
       nor than EDGE_REACH_METRES. The contact line, the damp bank, the rake, the
       lip and a path's grown edges fade by the same pixel across their own edge.
       ?groundedges=0 is the before. */
    const pixelAcross = exactEdges && acrossEdges ? sdfs.map(sdf => fwidth(sdf)) : null;
    const halfOf = pixelAcross
      ? pixelAcross.map(slope => slope.mul(0.7).max(edgeFloor).min(pixelHalf.min(EDGE_REACH_METRES))) : null;
    /* A CUT class is a mown or a laid surface. Its edge is a line WHATEVER lies
       beside it: the first version of this kept "the wider of the pair" for
       every pair, so a road running along forest floor took the forest's 0.45 m
       ramp and came out crisp on its rough side and a metre of smear on the
       other (Lidingo, from above). Only natural against natural -- or against
       rough -- is a soft ramp. Rough is neither: it is what is left over. */
    const isCut = index => exactEdges && index !== roughIndex && !SOFT_EDGE_SURFACES.has(classes[index]);
    let classRaws;
    if (exactEdges) {
      /* No pairing is needed to know any of this. A cut is one pixel against
         anything, so it never asks what it meets; a natural class only asks
         whether a cut lies within a metre of the fragment, which is one max()
         over the cut distances; and natural against natural blends over ONE
         common ramp, the widest any of them has, which is symmetric by
         construction. The leader/runner-up chain below does the same job for
         fields that need it and costs ten nested selects per channel: measured
         on the RTX 3070 it took the terrain material's compile from 1.7 s to
         4.9 s, three seconds of every boot, and a phone compiles slower. */
      const cutDistances = sdfs.filter((_, index) => isCut(index));
      const nearestCut = cutDistances.length
        ? cutDistances.reduce((a, b) => max(a, b)) : float(-8);
      const meetsCut = smoothstep(-1.5, -0.5, nearestCut);
      const softRamp = Math.max(...classes.map((sid, index) => (isCut(index) ? 0 : widths[index])));
      if (halfOf) {
        classRaws = sdfs.map((sdf, index) => {
          const half = halfOf[index];
          const width = isCut(index) ? half : mix(max(float(softRamp), half), half, meetsCut);
          return smoothstep(width.negate(), width, sdf);
        });
      } else {
        const softWidth = mix(max(float(softRamp), pixelHalf), pixelHalf, meetsCut);
        classRaws = sdfs.map((sdf, index) => {
          const width = isCut(index) ? pixelHalf : softWidth;
          return smoothstep(width.negate(), width, sdf);
        });
      }
    } else {
      const widthOf = index => float(widths[index]);
      const roughWidthNode = widthOf(roughIndex);
      /* A pair blends over the WIDER of its two widths, on both sides: with
         asymmetric widths one class fades before the other has risen and the
         sliver between reads as rough. Which class each one meets is found per
         fragment from the two largest distances -- the nearest other class of
         the leader is the runner-up, of everyone else it is the leader -- and
         when the runner-up is far (nothing else within a metre) the leader is
         meeting rough and takes rough's width. */
      let best = sdfs[0];
      let bestWidth = widthOf(0);
      let second = float(-8);
      let secondWidth = roughWidthNode;
      for (let index = 1; index < sdfs.length; index++) {
        const sdf = sdfs[index];
        const width = widthOf(index);
        const leads = sdf.greaterThan(best);
        const runsUp = sdf.greaterThan(second).and(leads.not());
        const nextSecond = select(leads, best, select(runsUp, sdf, second));
        const nextSecondWidth = select(leads, bestWidth, select(runsUp, width, secondWidth));
        best = select(leads, sdf, best);
        bestWidth = select(leads, width, bestWidth);
        second = nextSecond;
        secondWidth = nextSecondWidth;
      }
      const leaderMeets = select(second.greaterThan(float(-1)), secondWidth, roughWidthNode);
      /* physical half-width per class, widened only when the screen needs it */
      classRaws = sdfs.map((sdf, index) => {
        const meets = select(sdf.greaterThanEqual(best), leaderMeets, bestWidth);
        const width = fwidth(sdf).mul(0.75).max(max(float(widths[index]), meets));
        return smoothstep(width.negate(), width, sdf);
      });
    }
    let classSum = classRaws[0];
    for (let index = 1; index < classRaws.length; index++) classSum = classSum.add(classRaws[index]);
    /* Rough is what no class claims: 1 - the sum of the class weights, never
       -max(sdf). The complement of the DISTANCES is zero on every boundary
       between two mown classes -- both distances are zero there -- and would
       hand rough a third of every green edge. The complement of the WEIGHTS
       is zero there, and rises only where every class has genuinely faded. */
    const roughRaw = saturate(float(1).sub(classSum));
    const raws = [...classRaws, roughRaw];
    const inverse = float(1).div(max(classSum, float(1)));
    /* outside the surface window every fragment is rough */
    const weights = raws.map((raw, index) => index === roughIndex
      ? raw.mul(inverse).mul(inBounds).add(oneMinus(inBounds))
      : raw.mul(inverse).mul(inBounds));
    const blend3 = pick => weights.reduce((acc, weight, index) => {
      const term = vec3(...pick(index)).mul(weight);
      return acc ? acc.add(term) : term;
    }, null);
    const blend4 = pick => weights.reduce((acc, weight, index) => {
      const term = vec4(...pick(index)).mul(weight);
      return acc ? acc.add(term) : term;
    }, null);

    if (debugMode === 'weights') {
      material.colorNode = vec3(0, 0, 0);
      material.emissiveNode = blend3(index => debugColours[index]);
      material.roughnessNode = float(1);
      material.metalness = 0;
      /* categorical, not photographic: a harness reads these pixels back and
         classifies them, so neither tone mapping nor fog may recolour them */
      material.toneMapped = false;
      material.fog = false;
      material.userData.surfaceDebugMode = debugMode;
      material.userData.surfaceRepresentation = 'class-sdf-v1';
      material.userData.surfaceChannels = [...channels];
      material.userData.terrainPreviewTextures = [];
      return material;
    }

    /* Rough is the one class that reaches beyond the course: on a world
       graph it runs to the horizon, where the legacy rings painted forest
       floor, fields, gardens and rock per vertex. The tint rasters carry that
       same classification (main.js builds them from the same functions), a
       near one at fine spacing and a far one to the horizon; outside both the
       flat rough colour remains. */
    /* A raster's edge is a square drawn on the ground unless the hand-over is
       gradual; groundTintColour fades near -> far -> the fallback colour. */
    const roughTint = groundTintColour(tint, wp, styles[roughIndex].colour);
    const roughColour = roughTint.rgb;
    /* The surroundings' classes -- forest floor, heath, wetland, shore -- are
       painted by the tint outside the surface window, from the same rings and
       the same imagery. Inside it they must be painted the same way, or the
       window's edge is a square where a flat class colour meets a tinted one:
       measured, a near-black forest floor against a mottled green one. */
    // The finish defines how a display-space cut ratio maps into linear colour.
    const toneExponent = shading.toneExponent;
    const lift = (exactEdges ? cutTone : 0) * shading.cutLift;
    const gradeOf = sid => (turf && exactEdges ? tourGradeOf(sid) : null);
    const colourNodes = classes.map(sid => {
      const own = GROUND_TINT_CLASSES.has(sid) ? roughColour : vec3(...groundClassColour(C, SHADE, sid, { lift, toneExponent, hardGround }));
      /* the tour grade (turf-look.mjs), the same the blades round the ball take */
      return gradeOf(sid) ? own.mul(vec3(...gradeOf(sid))) : own;
    });
    const base = weights.reduce((acc, weight, index) => {
      const term = colourNodes[index].mul(weight);
      return acc ? acc.add(term) : term;
    }, null);
    const shade = blend4(index => styles[index].shade);
    const meta = blend4(index => styles[index].meta);

    const fields = texture(atlas.texF, uvAtlas);
    /* an exact boot atlas stores the SIGNED distance across the hole in R (128 on
       the line); published chunks store the unsigned one, 255 = no route */
    const lateral = atlas.data.mowDirections
      ? fields.r.mul(255).sub(128).mul(atlas.data.lateralStepMetres) : null;
    const routeDistance = lateral ? lateral.abs() : fields.r.mul(255 * atlas.data.routeStepMetres);
    const ringDistance = fields.g.mul(255 * atlas.data.ringStepMetres);
    const routeValid = lateral ? float(1) : oneMinus(step(0.999, fields.r));
    const diagonal = wp.x.sub(wp.y).mul(0.70710678);
    let mowNode, materialSlope = null, cutLay = null;
    if (exactEdges && mowStrength > 0 && atlas.data.mowDirections) {
      /* THE MOWING, AS IT IS DONE. A stripe is grass laid toward you or away from
         you, and this engine drew it as a soft sine wave at +/-2-4% in the
         realistic look and half that in the painted one -- present in the code,
         absent from the picture -- with the green cut in RINGS from its edge to
         its middle, which is how nobody mows a green.
           fairway  passes ALONG the hole, alternating straight across its whole
                    width off the SIGNED lateral coordinate, so they neither
                    mirror about the middle nor wrap round the ends of the line
           semi     one quieter pass beside the fairway, on the same coordinate
           green    straight passes one way, 35 degrees off the hole so they
                    never line up with the fairway's, and a clean-up lap round
                    the edge -- the only ring a green has
           collar   its perimeter laps
           tee      straight passes along the tee's own axis
         The first version of this drew each pass as ONE flat tone with a
         one-pixel edge, and it read as vector art: lanes on a running track. A
         mown pass is none of those things. Its edge is where two passes overlap,
         a hand's width of mixed lay (MOW_OVERLAP_METRES, never under a pixel); its
         tone wanders along its length with the grass (one low tap of the detail
         texture); and how much of it shows depends on where you stand -- strongest
         looking down the passes, where the laid blades face or turn from you,
         weakest across them and from straight above. A pattern finer than the
         pixel fades out before it can moire -- the pixel measured ACROSS the
         passes, where the pattern changes. Its whole footprint is its depth down a
         fairway seen from the tee, tens of metres, which faded the stripes out
         30-80 m from the tee while a pixel still spanned centimetres across them
         (mowFade 'iso', ?mowfade=iso, is that before). A pass's coordinate is a
         world distance along a known bearing, so its footprint is the two screen
         steps of the world position projected on that bearing; differentiating
         the coordinate itself would drag in the bearing's own texel-to-texel
         turns, multiplied by hundreds of metres of world position. */
      const footprint = fwidth(wp).length();
      const stepX = dFdx(wp), stepY = dFdy(wp);
      const reachAlong = bearing => (mowFade === 'iso' ? footprint : abs(stepX.dot(bearing)).add(abs(stepY.dot(bearing))));
      const pass = (coordinate, k, reach = footprint) => {
        const pixel = reach.mul(k);
        const edge = max(pixel.mul(0.9), float(MOW_OVERLAP_METRES * k));
        return clamp(sin(coordinate.mul(k)).div(edge), -1, 1).mul(oneMinus(smoothstep(0.55, 1.7, pixel)));
      };
      const raw = vec2(fields.b, fields.a).mul(255).sub(127.5).div(127);
      const length = raw.length().max(0.001);
      const dir = raw.div(length);
      /* a vector whose length has left 1 is two holes' bearings blended across an
         ownership line: plain turf over that texel, not the blend */
      const settled = oneMinus(abs(length.sub(1)).mul(10)).clamp(0, 1);
      const along = wp.dot(dir);
      const across = wp.y.mul(dir.x).sub(wp.x.mul(dir.y));
      const greenCoordinate = across.mul(0.8192).sub(along.mul(0.5736));
      /* the bearings those coordinates grow along: across the hole (the signed
         lateral distance grows the same way), and the green's, 35 degrees off it */
      const acrossBearing = vec2(dir.y.negate(), dir.x);
      const acrossReach = reachAlong(acrossBearing);
      const greenReach = reachAlong(acrossBearing.mul(0.8192).sub(dir.mul(0.5736)));
      const cleanUp = oneMinus(smoothstep(MOW_CLEAN_UP_METRES - 0.2, MOW_CLEAN_UP_METRES + 0.2, ringDistance));
      /* THE RANGE: its texels carry their axis at half length (atlas.js,
         RANGE_DIRECTION_LENGTH). Passes ALONG that axis off the world coordinate,
         bent by one low tap of the detail texture. Everywhere else 'ranged' is
         exactly 0 and the mix returns the hole's own passes untouched. */
      const ranged = oneMinus(abs(length.sub(0.5)).mul(10)).clamp(0, 1);
      /* the LOW channel (B, the macro variation): R is the blade speckle, a new
         value every 0.33 m at this scale, which jittered the range's passes */
      const wobble = (taps ? taps.broad.b : texture(DETAIL, wp.mul(0.006)).b).sub(0.5).mul(2 * RANGE_WOBBLE_METRES);
      const rangePass = pass(across.add(wobble), Math.PI / RANGE_PASS_METRES, acrossReach).mul(RANGE_TONE);
      /* THE PASSES' REACH. The lateral byte holds 31.75 m either side of the line
         (atlas.js) and saturates beyond it, where a pass was one flat tone: a
         whole stripe's light or dark laid over the rest of a wider fairway, and
         over any fairway no hole's line reached. The passes fade to the turf's own
         tone over the last four metres. ?stripereach=0 is the before. */
      const lateralLimit = 127 * atlas.data.lateralStepMetres;
      const inReach = stripeReach ? oneMinus(smoothstep(lateralLimit - 4, lateralLimit - 0.25, lateral.abs())) : null;
      const lateralPass = k => (inReach ? pass(lateral, k, acrossReach).mul(inReach) : pass(lateral, k, acrossReach));
      const patterns = {
        [SURFACE.FAIRWAY]: mix(lateralPass(Math.PI / MOW_BAND_METRES.fairway), rangePass, ranged),
        [SURFACE.SEMI]: mix(lateralPass(Math.PI / MOW_BAND_METRES.semi), rangePass, ranged),
        [SURFACE.GREEN]: mix(pass(greenCoordinate, Math.PI / MOW_BAND_METRES.green, greenReach), float(0.5), cleanUp),
        /* the collar's laps follow its edge every way round: no one bearing */
        [SURFACE.FRINGE]: pass(ringDistance, Math.PI / MOW_BAND_METRES.fringe),
        [SURFACE.TEE]: pass(across, Math.PI / MOW_BAND_METRES.tee, acrossReach),
      };
      /* where you stand: the horizontal part of the view direction against the
         hole's bearing -- 0 from straight above or square across, 1 down the hole */
      const toCamera = cameraPosition.sub(positionWorld).normalize();
      const downThePasses = abs(toCamera.x.mul(dir.x).add(toCamera.z.mul(dir.y)));
      const seen = mix(float(MOW_SEEN_ACROSS), float(1), smoothstep(0.1, 0.8, downThePasses));
      /* THE TOUR TURF (turf-look.mjs): a pass laid away from you is light and one laid toward
         you dark, so the passes swap as you turn round; a green's passes run 35 degrees off */
      const toCameraXZ = vec2(toCamera.x, toCamera.z);
      const greenPasses = vec2(acrossBearing.mul(0.8192).sub(dir.mul(0.5736)).y.negate(), acrossBearing.mul(0.8192).sub(dir.mul(0.5736)).x);
      const flips = turf ? { hole: flipStripes(toCameraXZ, dir), green: flipStripes(toCameraXZ, greenPasses) } : null;
      // A freshly laid pass tilts the average blade normal a few degrees.
      // Use the unflipped, filtered cut here so the highlight stays attached
      // to the grass when the camera crosses a pass or turns around.
      if (turf && material.normalNode) {
        const share = sid => {
          const i = classes.indexOf(sid);
          return i < 0 ? float(0) : weights[i].mul(patterns[sid]);
        };
        const holeLay = share(SURFACE.FAIRWAY).mul(.046).add(share(SURFACE.SEMI).mul(.027))
          .add(share(SURFACE.TEE).mul(.032));
        const greenLay = share(SURFACE.GREEN).mul(.018).mul(oneMinus(cleanUp));
        materialSlope = dir.mul(holeLay).add(greenPasses.mul(greenLay)).mul(max(settled, ranged)).mul(mowStrength);
        cutLay = materialSlope;
      }
      const amplitudeOf = sid => (turf ? TURF_LOOK.stripes[sid] : MOW_AMPLITUDE[sid]);
      /* the grass is not uniform along a pass */
      const wander = (taps ? taps.wander.g : texture(DETAIL, wp.mul(0.017)).g).mul(0.7).add(0.65);
      /* a DISPLAY amplitude: x2.2 of linear colour painted, x1.1 realistic */
      const toLinear = (shading.toneExponent) * mowStrength;
      let mow = null;
      classes.forEach((sid, index) => {
        if (!patterns[sid]) return;
        /* a collar's laps run every way round, so where you stand takes nothing
           from them; a straight pass has a direction and does depend on it */
        let directional = sid === SURFACE.FRINGE ? float(1)
          : seen.mul(sid === SURFACE.FAIRWAY || sid === SURFACE.SEMI ? max(settled, ranged) : settled);
        if (flips && sid !== SURFACE.FRINGE) directional = directional.mul(sid === SURFACE.GREEN ? flips.green : flips.hole);
        const term = patterns[sid].mul(amplitudeOf(sid) * toLinear).mul(weights[index]).mul(directional);
        mow = mow ? mow.add(term) : term;
      });
      /* paintedGround applies 0.55 of what it is handed; hand it the whole */
      mowNode = (mow || float(0)).mul(wander).div(shading.mowDivisor);
    } else {
      let mow = null;
      classes.forEach((sid, index) => {
        const k = styles[index].mow;
        if (!k[0] && !k[1] && !k[2]) return;
        const phase = ringDistance.mul(k[0])
          .add(routeDistance.mul(k[1]).mul(routeValid))
          .add(diagonal.mul(k[2]));
        const bandAA = oneMinus(smoothstep(0.55, 1.7, fwidth(phase)));
        const term = sin(phase).mul(bandAA).mul(styles[index].shade[3]).mul(weights[index]);
        mow = mow ? mow.add(term) : term;
      });
      mowNode = (mow || float(0)).mul(0.045);
    }
    const pavingWeight = weights.reduce((sum, weight, index) =>
      PAVED_SURFACES.includes(classes[index]) ? sum.add(weight) : sum, float(0));
    let litBase = groundSurfaceAlbedo(base, pavingWeight, shading.atlasLinearShare);
    if (exactEdges && cutTone > 0) {
      /* THE CONTACT LINE. The taller cut stands over the shorter one and throws a
         thin shade onto ITS OWN side of the edge: for a caster class the line
         lives where that class's distance is just negative, decays as
         exp(d / L), is scaled by how much taller the ground there stands, and
         fades out as one pixel outgrows it -- a line thinner than a pixel is
         shimmer, not shade. A bunker sits 25 mm under its surround, so the same
         rule draws the lip's shadow on the grass round the sand. */
      const footprint = fwidth(wp).length();
      const standing = weights.reduce((acc, weight, index) => {
        const term = weight.mul(standsOf(classes[index]));
        return acc ? acc.add(term) : term;
      }, null);
      const falloff = float(0.11).max(footprint.mul(1.2));
      let contact = float(0);
      channels.forEach((sid, index) => {
        if (!CONTACT_CASTERS.has(sid)) return;
        const rise = standing.sub(CUT_HEIGHT_MM[sid]);
        const amount = smoothstep(1, 5, rise).mul(float(0.07).add(saturate(rise.div(35)).mul(0.08))).mul(cutTone);
        if (pixelAcross) {
          /* the line's width and its fade by the pixel across this caster's edge */
          const pixel = pixelAcross[index].min(footprint);
          contact = contact.max(sdfs[index].min(0).div(float(0.11).max(pixel.mul(1.2))).exp().mul(oneMinus(weights[index])).mul(amount)
            .mul(oneMinus(smoothstep(0.12, 0.5, pixel))));
        } else contact = contact.max(sdfs[index].min(0).div(falloff).exp().mul(oneMinus(weights[index])).mul(amount));
      });
      litBase = litBase.mul(oneMinus(pixelAcross ? contact : contact.mul(oneMinus(smoothstep(0.12, 0.5, footprint)))));
    }
    let snowRecess = null;
    if (exactEdges && cutTone > 0) {
      const footprint = fwidth(wp).length();
      const display = shading.toneExponent;
      /* THE ROUGH IS GRASS, NOT A WASH. Its colour comes from a 6 m raster, so up
         close a hectare of it was one smooth gradient -- the thing that made the
         scene read as a painted backdrop once the cuts were crisp and the
         fairways striped. Uncut grass stands in CLUMPS a metre or two across,
         darker where it is dense and shades itself. The DIFFERENCE of two taps
         of the detail texture, on the tint-coloured classes only (meta.a): a
         difference is zero-mean whatever the channel's own mean is -- the first
         version subtracted 0.5 from a sum and darkened every hectare of rough
         by 3.3% -- and the texture's features are a metre across at a scale of
         0.09, not at the 0.43 first tried, where they averaged away into the mip
         chain and nothing showed at all. That same chain takes this to flat grey
         with distance, so it cannot shimmer. */
      const clump = clumpAt();
      litBase = litBase.mul(float(1).add(clump.mul(ROUGH_CLUMP_AMPLITUDE * display * cutTone).mul(meta.a)));
      if (taps) {
        /* THE MOWN TURF'S GRAIN. A fairway was its flat colour and its stripes:
           the finish's three blotches moved it by 1.2, 0.5 and 0.4% of display
           luminance, under what the eye sees, so the finest thing on it was the
           rough's metre-wide clumps beside it. Every class that is not the
           rough's own paint takes the same clumps at its SHADE bump -- a
           fairway's 0.44 about 2.5% either side, a green's 0.13 under 1%, sand
           and paths their own -- and the mip chain takes them to flat grey with
           distance, so they cannot shimmer. */
        litBase = litBase.mul(float(1).add(clump.mul(TURF_GRAIN * display * cutTone).mul(shade.y).mul(oneMinus(meta.a))));
      }
      if (bareIndices.length) {
        /* BARE GROUND. Rock, soil and mud were one flat colour, and as hard ground
           took a third of the finish's blotch: stickers laid on the grass. They
           mottle in soft blotches a metre across, as a painter lays broken
           ground: the far tap alone, about its channel's mean. The clumps' finer
           half made a speckle, noise across a patch from the hole view. */
        const bare = bareIndices.reduce((acc, index) => {
          const term = weights[index].mul(BARE_MOTTLE[channels[index]]);
          return acc ? acc.add(term) : term;
        }, null);
        litBase = litBase.mul(float(1).add(farTap().g.sub(DETAIL_CLUMP_MEAN).mul(display * cutTone).mul(bare)));
      }
      /* THE BANK IS DAMP. Water met the ground as a sticker: the sheet's edge, then
         dry turf at full brightness. Wet soil and wet grass are darker, and only
         for a stride or two. From the exact distance to the drawn waterline; not
         on paving, and gone before a pixel outgrows it. */
      if (atlas.data.bankSlot !== null && atlas.data.bankSlot !== undefined) {
        const slot = atlas.data.bankSlot;
        const shore = samples[slot >> 2][swizzle[slot & 3]].mul(255 * atlas.data.bankStepMetres);
        const pixel = pixelAcross ? fwidth(shore).min(footprint) : footprint;
        const damp = shore.div(BANK_FALLOFF_METRES).negate().exp().mul(BANK_SHADE * cutTone)
          .mul(oneMinus(pavingWeight)).mul(oneMinus(smoothstep(0.6, 2.5, pixel)));
        litBase = litBase.mul(oneMinus(damp));
      }
      /* Rake teeth leave fine grooves across a stroke. The line curves
         gently in world metres and keeps running beyond the four-metre
         range of the lip field. Only the mapped sand receives it. */
      const sandIndex = channels.indexOf(SURFACE.SAND);
      /* Projected pixel width across the surveyed lip. */
      const sandPixel = sandIndex >= 0 && pixelAcross ? pixelAcross[sandIndex].min(footprint) : footprint;
      /* how squarely the nearest lip faces the sun (the hollow, below): the lip's band takes it */
      let lipFacing = null;
      if (sandIndex >= 0) {
        const inSand = sdfs[sandIndex].max(0);
        const bearing = vec2(.8, .6), tangent = vec2(-.6, .8);
        const turn = wp.dot(tangent).mul(.39);
        const across = wp.dot(bearing).add(sin(turn).mul(.38));
        /* Tour-raked bunker sand: concentric rim pass along the bunker contour (inSand)
           blending smoothly into sweeping interior rake strokes with crisp normal furrows. */
        const rimWeight = oneMinus(smoothstep(.65, 2.1, inSand)).mul(smoothstep(.08, .24, inSand));
        const sweepPhase = across.mul(2 * Math.PI / .068);
        const rimPhase = inSand.mul(2 * Math.PI / .072);
        const sweepResolved = oneMinus(smoothstep(.65, 2.5, fwidth(sweepPhase)));
        const rimResolved = oneMinus(smoothstep(.65, 2.5, fwidth(rimPhase)));
        const sweepStroke = across.mul(2 * Math.PI / RAKE_RUNS.head).add(cos(turn.mul(.48)).mul(1.4));
        /* THE RAKE'S RUNS (worn-ground.mjs): one pass round the lip, then passes across the bowl, each on its
           own heading, with smooth sand between. ?rakerun=0 is the one sheet of crossing grooves. */
        const run = shading.wornGround?.rake ? rakeRuns({ across, along: wp.dot(tangent), lane: sweepStroke, inSand,
          bearing, tangent, headingSlope: cos(turn).mul(.38 * .39) }) : null;
        const grooveTone = run ? run.tone : mix(cos(sweepPhase).mul(sweepResolved), cos(rimPhase).mul(rimResolved), rimWeight);
        const grooveWave = run ? run.wave : mix(sin(sweepPhase).mul(sweepResolved), sin(rimPhase).mul(rimResolved), rimWeight);
        const rakeWeight = weights[sandIndex].mul(cutTone);
        if (surfaceMaterials) {
          // Broad rake-head lanes (concentric around the lip, sweeping across the bowl)
          // remain subtly readable from approach distance after individual teeth mip out.
          const rimStroke = inSand.mul(2 * Math.PI / .52);
          const strokeVal = run ? run.lanes : mix(
            cos(sweepStroke).mul(oneMinus(smoothstep(.55, 2.4, fwidth(sweepStroke)))),
            cos(rimStroke).mul(oneMinus(smoothstep(.55, 2.4, fwidth(rimStroke)))),
            rimWeight,
          );
          const bowlDamp = smoothstep(.6, 2.4, inSand).mul(-.035);
          const compaction = strokeVal.mul(run ? RAKE_RUNS.lane : .056).add(clumpAt().mul(.15)).add(bowlDamp);
          litBase = litBase.mul(float(1).add(compaction.mul(weights[sandIndex])));
        }
        litBase = litBase.mul(float(1).add(grooveTone.mul((run ? RAKE_RUNS.tone : .062) * display).mul(rakeWeight)));
        if (turf && material.normalNode) {
          const rakeSlope = (run ? run.heading : bearing.add(tangent.mul(cos(turn).mul(.38 * .39))))
            .mul(grooveWave.mul(run ? RAKE_RUNS.slope : .24).mul(rakeWeight));
          materialSlope = materialSlope ? materialSlope.add(rakeSlope) : rakeSlope;
        }
        if (sandBowl && uSun) {
          const B = SAND_BOWL;
          /* the sand field's slope on the ground, from two more taps of its own
             channel `step` metres along x and z: smooth across texels and the
             same from every angle (screen steps stair-stepped at each texel
             and blew up at grazing views) */
          const tex = atlas.texSdf[sandIndex >> 2], channel = swizzle[sandIndex & 3];
          const du = vec2(B.step / (b.x1 - b.x0), 0), dv = vec2(0, B.step / (b.z1 - b.z0));
          const sdfAt = offset => texture(tex, uvAtlas.add(offset))[channel].mul(8).sub(4);
          const raw = fieldSdfs[sandIndex];
          const toEdge = vec2(sdfAt(du).sub(raw), sdfAt(dv).sub(raw)).div(B.step);
          const L = normalize(uSun);
          /* the lip's crescent: where the edge lies toward the sun, nearer than the lip's shadow reaches */
          const sunXZ = vec2(L.x, L.z), sunFlat = sunXZ.length().max(1e-4);
          const facing = toEdge.div(toEdge.length().max(1e-4)).dot(sunXZ.div(sunFlat)).negate().max(0);
          lipFacing = facing;
          const reachLip = float(B.lipHeight).mul(sunFlat).div(L.y.max(0.05)).min(B.lipShadowMax);
          const lipShadow = oneMinus(smoothstep(reachLip.mul(facing).mul(0.6), reachLip.mul(facing).add(0.05), inSand))
            .mul(smoothstep(0, 0.25, facing)).mul(B.lipShade);
          const near = oneMinus(smoothstep(B.fade[0], B.fade[1], sandPixel)).mul(weights[sandIndex]).mul(cutTone);
          if (shading.winterFinish?.rim) {
            // The same surveyed lip and its existing sun-facing crescent.
            // The snow has filled the teeth, but the bowl still sees less sky.
            const shelter = oneMinus(smoothstep(.15, 2.4, inSand)).mul(facing).mul(.16);
            const roll = smoothstep(0, .4, inSand).mul(.58).add(.42);
            snowRecess = weights[sandIndex].mul(.076).add(shelter.add(lipShadow.mul(.18)).mul(roll).mul(near));
          }
          litBase = litBase.mul(oneMinus(lipShadow.mul(near)));
          /* and a warmer, less papery sand at every distance: from above at noon the bunkers read as white paper */
          litBase = litBase.mul(mix(vec3(1), vec3(...B.warm), weights[sandIndex].mul(cutTone)));
        }
      }
      if (surfaceEdges) {
        /* THE LIP OF A BUNKER. Where the turf breaks off into the sand, the face
           is sand and soil in the lip's own shade: a warm, darker band a hand or
           two wide inside the sand's edge, as a painter draws it. The grass side
           already takes the lip's contact shade (above). Gone before a pixel
           outgrows it. ?surfaceedges=0 is the before, for this and the paths. */
        if (sandIndex >= 0) {
          const lip = oneMinus(smoothstep(0.03, 0.4, sdfs[sandIndex].max(0))).mul(weights[sandIndex])
            .mul(oneMinus(smoothstep(0.12, 0.45, sandPixel))).mul(cutTone);
          /* with the hollow, the band is deepest under the sunward lip and light on the lit far face:
             an even ring round a bright middle read as a cushion */
          const lipBand = lipFacing ? lip.mul(mix(float(SAND_BOWL.farLip), float(SAND_BOWL.sunLip), lipFacing)) : lip;
          litBase = litBase.mul(oneMinus(lipBand.mul(vec3(...BUNKER_LIP_SHADE))));
          if (surfaceMaterials) {
            // Root fibres and exposed soil sit directly under the cut edge.
            // Use only the inside of the surveyed lip; the grass stays intact.
            const edge = oneMinus(smoothstep(.02, .16, sdfs[sandIndex].max(0)));
            const roots = edge.mul(weights[sandIndex]).mul(oneMinus(smoothstep(.07, .42, sandPixel)))
              .mul(nearTap().g.mul(.42).add(.52)).mul(cutTone);
            litBase = mix(litBase, vec3(...(C.soil || C.rough)).mul(.52), roots);
          }
        }
        /* A PATH IS WORN IN ITS MIDDLE AND GROWN IN AT ITS EDGES. Feet and carts
           keep the middle bare and a little paler; grass creeps in from both
           sides in the colour of the ground beside it, raggedly -- the rough's own
           clumps move the line, so it wanders as the grass does. */
        const nearAll = oneMinus(smoothstep(0.3, 1.2, footprint)).mul(cutTone);
        const wearBands = !!(shading.wornGround?.wear && taps);
        for (const sid of GROWN_EDGE_SURFACES) {
          const index = channels.indexOf(sid);
          if (index < 0) continue;
          const inPath = sdfs[index].max(0);
          /* a path's edges run with it: the pixel across them */
          const near = pixelAcross ? oneMinus(smoothstep(0.3, 1.2, pixelAcross[index].min(footprint))).mul(cutTone) : nearAll;
          const grown = oneMinus(smoothstep(0.06, 0.45, inPath.add(clump.mul(0.6)))).mul(PATH_EDGE_GRASS).mul(weights[index]).mul(near);
          /* with the wear bands the middle's lift is theirs (below) */
          const worn = smoothstep(0.4, 1.0, inPath).mul(wearBands ? 0 : PATH_WORN_LIFT).mul(weights[index]).mul(near);
          litBase = mix(litBase.mul(float(1).add(worn)), roughColour, grown);
        }
        /* WEAR BANDS (worn-ground.mjs): the packed lines a stride in from a way's edges, the loose crown and
           shoulders, and the patches along it, on paths, gravel, dirt and tarmac. ?wearband=0 is the before. */
        if (wearBands) {
          for (const key of Object.keys(WEAR_BANDS.classes)) {
            const sid = Number(key), index = channels.indexOf(sid);
            if (index < 0) continue;
            const band = wearBand(sid, { inWay: sdfs[index].max(0), pixel: pixelAcross ? pixelAcross[index].min(footprint) : footprint,
              footprint, broad: taps.broad, far: taps.far, near: taps.near, weight: weights[index].mul(cutTone) });
            litBase = mix(litBase.mul(band.tone), groundSurfaceAlbedo(band.grit, float(0), shading.atlasLinearShare), band.gritShare);
          }
        }
      }
      if (groundWear) {
        /* A TEE IS DIVOTED. Every tee on the course was unmarked turf. Where the
           near clumps crest highest, in the tee's middle, the turf is scarred:
           bare soil under a sand-and-seed mix, a hand or two across. The mip
           chain lowers the crests below the threshold with distance (none once
           the tap's texel passes 35 cm), so the scars go before they could
           shimmer. ?groundwear=0 is the before, for this, the greens' traffic
           and the damp. */
        const teeIndex = channels.indexOf(SURFACE.TEE);
        if (teeIndex >= 0) {
          const crest = nearTap().g;
          const scar = smoothstep(DIVOT_CREST[0], DIVOT_CREST[1], crest).mul(smoothstep(0.5, 1.5, sdfs[teeIndex]))
            .mul(weights[teeIndex]).mul(DIVOT_SHARE * cutTone).min(1);
          const soil = C.soil || C.rough, sand = C.sand || soil;
          /* the scar's colour as the ground's own colours reach litBase */
          const scarColour = groundSurfaceAlbedo(vec3(...soil.map((v, i) => v + (sand[i] - v) * DIVOT_SAND)), float(0), shading.atlasLinearShare);
          litBase = mix(litBase, scarColour, scar);
        }
        /* THE WALK ON AND OFF A GREEN. Players cross the collar and the ground
           round it at the same few places a round; the turf a metre or four out
           from a green's (and a tee's) edge is worn thin, paler and yellower, in
           patches where the clumps are thinnest. From the exact distance to
           those edges. */
        const greenIndex = channels.indexOf(SURFACE.GREEN);
        const onPad = [greenIndex, teeIndex].filter(index => index >= 0)
          .reduce((acc, index) => acc.add(weights[index]), float(0));
        const band = smoothstep(WEAR_BAND_METRES[0], WEAR_BAND_METRES[1], ringDistance)
          .mul(oneMinus(smoothstep(WEAR_BAND_METRES[2], WEAR_BAND_METRES[3], ringDistance)))
          .mul(oneMinus(onPad).max(0)).mul(oneMinus(meta.g.max(meta.b))).mul(smoothstep(WEAR_THIN[0], WEAR_THIN[1], clump.negate()))
          .mul(cutTone);
        litBase = litBase.mul(vec3(1).add(vec3(...WEAR_TINT).mul(band.mul(display))));
        /* A WET HOLLOW. In the storm and the mist, ground that the baked relief
           finds sheltered -- a hollow, a slope's foot, open ground beside a wood --
           is damp: darker and a little cooler, patchily with the clumps. Nothing
           in any other light. */
        const shelter = roughTint.a.mul(255).sub(128).div(127).clamp(-1, 1).negate().max(0);
        const damp = smoothstep(DAMP_SHELTER[0], DAMP_SHELTER[1], shelter).mul(shading.wetness ?? float(0))
          .mul(float(0.75).add(clump.mul(1.2)).clamp(0, 1)).mul(oneMinus(pavingWeight)).mul(cutTone);
        litBase = litBase.mul(oneMinus(damp.mul(DAMP_SHADE * display))).mul(vec3(1).add(vec3(...DAMP_COOL).mul(damp)));
      }
    }
    /* THE TOUR TURF (turf-look.mjs): the turf's own grain and its bump, by class. ?turf=painted is the before */
    let fineFinish = null;
    if (turf && exactEdges && material.normalNode) {
      const light = shading.turfLight;
      if (light?.wear || light?.nap) {
        const cut = cutResponse(classes, weights);
        if (light.wear && taps) litBase = litBase.mul(cutWear(cut, taps.near, taps.far));
        if (light.nap) {
          // Give some of the contrast of the painted passes to the light.
          mowNode = mowNode.mul(oneMinus(cut.mul(.12)));
          litBase = litBase.mul(cutLight(cut, uSun, material.normalNode, fwidth(wp).length(), cutLay, groundRelief ? roughTint.a : null));
        }
      }
      let dir = null;
      if (atlas.data.mowDirections) {
        const raw = vec2(fields.b, fields.a).mul(255).sub(127.5).div(127);
        const length = raw.length();
        dir = select(length.greaterThan(0.2), raw.div(length.max(1e-3)), vec2(1, 0));
      }
      if (surfaceMaterials) {
        fineFinish = courseSurfaceFinish({ classes, weights, wp, dir, map: surfaceMaterials,
          normal: material.normalNode });
      }
      const tour = tourTurf({ classes, weights, wp, dir, detail: turf, normal: material.normalNode, display: shading.toneExponent });
      if (fineFinish) {
        // The baked swatch owns the surface inside its mapped footprint.
        // Retain legacy hard-ground detail and bump where a class has no swatch.
        litBase = litBase.mul(mix(tour.lit, fineFinish.pigment, fineFinish.share));
        material.normalNode = turfBump ? normalize(mix(tour.normal, fineFinish.normal, fineFinish.share)) : fineFinish.normal;
      } else {
        litBase = litBase.mul(tour.lit);
        if (turfBump) material.normalNode = tour.normal;
      }
      if (materialSlope) {
        /* the snow lies over the blades: where it lies whole, a pass or a rake tilts no light */
        const lay = shading.snowHidesLay ? materialSlope.mul(oneMinus(shading.snowHidesLay(normalWorld))) : materialSlope;
        const n = normalize(material.normalNode);
        const tilt = cameraViewMatrix.mul(vec4(lay.x, 0, lay.y, 0)).xyz;
        material.normalNode = normalize(n.add(tilt.sub(n.mul(n.dot(tilt)))));
      }
    }
    /* ?groundrelief=0 is the before: the relief is baked, and not read */
    if (groundRelief) litBase = applyGroundRelief(litBase, roughTint.a, meta.a);
    /* the finish takes its blotches from the shared taps, and mown turf (neither
       the rough's paint, sand nor hard ground) takes more of the broad one */
    const finishTaps = taps ? { taps: { a: taps.broad.b, b: taps.far.g, c: taps.near.r },
      broadLift: oneMinus(meta.g.max(meta.b).max(meta.a)).mul(TURF_BROAD_LIFT) } : {};
    const pack = exactEdges && shading.winterFinish?.pack ? packedSnow(classes, weights, fieldSdfs) : null;
    shading.finishV2({ material, litBase, wp, DETAIL, uSun, mow: mowNode, pack, recess: snowRecess,
      shade, meta, graphicsPolish, surfaceRelief, seasonal: meta.a, surfaceGloss, ...finishTaps });
    if (shading.lieContact) material.colorNode = material.colorNode.mul(shading.lieContact.transmission());
    if (fineFinish && material.roughnessNode) {
      material.userData.courseSurfaceSwatches = true;
      const dry = fineFinish.roughness.sub((shading.wetness ?? float(0)).mul(.12));
      material.roughnessNode = mix(material.roughnessNode, dry, fineFinish.coverage.mul(.82));
    }
    material.metalness = 0;
    /* the atlas owns its textures; nothing was created here to dispose */
    material.userData.terrainPreviewTextures = [];
    material.userData.surfaceDebugMode = debugMode;
    material.userData.surfaceRepresentation = 'class-sdf-v1';
    material.userData.surfaceChannels = [...channels];
    material.userData.groundEdges = { across: !!pixelAcross, stripeReach: !!(exactEdges && mowStrength > 0 && atlas.data.mowDirections && stripeReach),
      hardGround };
    material.userData.wornGround = { rake: !!(exactEdges && cutTone > 0 && shading.wornGround?.rake), wear: !!(exactEdges && cutTone > 0 && surfaceEdges && shading.wornGround?.wear && taps) };
    material.userData.groundDetail = { turfGrain: !!taps, groundWear: !!(exactEdges && cutTone > 0 && groundWear), bareGround: bareIndices.length > 0,
      tourTurf: !!(turf && exactEdges) };
    return material;
  };
}

export function createV2GroundMaterialDecorator({ atlas, DETAIL, C, SHADE, debugMode = 'off', tint = null, graphicsPolish = false, surfaceRelief = 'off', uSun = null, cutTone = 0, mowStrength = 0, mowFade = 'across', surfaceGloss = false, surfaceEdges = false, groundRelief = false, acrossEdges = false, stripeReach = false, hardGround = false, turfGrain = false, groundWear = false, bareGround = false, sandBowl = false, turf = null, turfBump = true, surfaceMaterials = null }, shading) {
  if (!(cutTone >= 0 && cutTone <= 2)) throw new TypeError('cutTone must lie in 0..2');
  if (!(mowStrength >= 0 && mowStrength <= 2)) throw new TypeError('mowStrength must lie in 0..2');
  if (!['across', 'iso'].includes(mowFade)) throw new TypeError(`unknown mowing fade: ${mowFade}`);
  if (!['off', 'weights'].includes(debugMode)) throw new TypeError(`unknown surface debug mode: ${debugMode}`);
  if (typeof graphicsPolish !== 'boolean') throw new TypeError('graphicsPolish must be a boolean');
  groundReliefTier(surfaceRelief);
  if (!graphicsPolish) surfaceRelief = 'off';
  if (shading.requiresSun && !uSun) throw new TypeError('the painted ground needs the sun uniform');
  if (atlas?.data?.representation === 'class-sdf-v1') {
    if (!atlas.texSdf?.length || !atlas.texF || !atlas.data.channels?.length) {
      throw new TypeError('the per-class v2 terrain material requires SDF textures and a channel palette');
    }
    return bindV2SurfaceAuthority(
      createClassSdfDecorator({ atlas, DETAIL, C, SHADE, debugMode, tint, graphicsPolish, surfaceRelief, uSun, surfaceGloss, groundRelief, hardGround }, shading),
      atlas,
    );
  }
  if (atlas?.exactEdges) {
    /* The boot atlas carries exact per-class fields beside its class raster.
       They are drawn by the class-SDF material; the AUTHORITY stays the atlas
       the live adapter inspected, because it is that atlas's own outline. */
    const exact = atlas.exactEdges;
    const view = {
      bounds: atlas.bounds, texSdf: exact.texSdf, texF: exact.texF,
      data: { channels: exact.channels, routeStepMetres: exact.routeStepMetres,
        ringStepMetres: exact.ringStepMetres, lateralStepMetres: exact.lateralStepMetres,
        bankSlot: exact.bankSlot, bankStepMetres: exact.bankStepMetres,
        exactEdges: true, mowDirections: true },
    };
    return bindV2SurfaceAuthority(
      createClassSdfDecorator({ atlas: view, DETAIL, C, SHADE, debugMode, tint, graphicsPolish, surfaceRelief, uSun, cutTone, mowStrength, mowFade, surfaceGloss, surfaceEdges, groundRelief, acrossEdges, stripeReach, hardGround, turfGrain, groundWear, bareGround, sandBowl, turf, turfBump, surfaceMaterials }, shading),
      atlas,
    );
  }
  if (!atlas?.texID || !atlas?.texF) throw new TypeError('the v2 terrain material requires a ground atlas');
  const styleTexture = makeStyleTexture(C, SHADE, { includeNatural: true });
  const debugPaletteTexture = debugMode === 'weights' ? makeSurfaceDebugPaletteTexture() : null;
  return bindV2SurfaceAuthority(material => {
    material.userData.graphicsPolish = graphicsPolish && debugMode === 'off';
    material.userData.surfaceRelief = debugMode === 'off' ? surfaceRelief : 'off';
    /* Sampled with the LEGACY world position, deliberately, even though the
       mesh under it is drawn rotated out of EPSG:3006. The two v2 artefacts are
       not in the same frame: the terrain tiles are real grid-north DTM, but the
       surface atlas is the pack's own legacy vectors rasterised onto the tile
       lattice by compile-puttom-surface-preview.mjs with a translation and
       nothing else. So a green sits in this raster at its LEGACY coordinate,
       and reading it there is what puts the pack's green on the ground that is
       genuinely under it. Measured: addressed this way 14 of 18 green centres
       land on green, addressed through the bridge only 3 of 18. */
    const wp = positionWorld.xz;
    const b = atlas.bounds;
    const uvAtlas = vec2(
      /* v2 bounds already start half a sample before the first texel centre.
         Adding another half sample here shifted every surface 0.5 m. */
      wp.x.sub(float(b.x0)).div(b.x1 - b.x0),
      wp.y.sub(float(b.z0)).div(b.z1 - b.z0),
    );
    const inBounds = step(0, uvAtlas.x).mul(step(uvAtlas.x, 1))
      .mul(step(0, uvAtlas.y)).mul(step(uvAtlas.y, 1));
    const ids = texture(atlas.texID, uvAtlas);
    const fields = texture(atlas.texF, uvAtlas);
    const primaryId = ids.r.mul(255);
    const secondaryId = ids.g.mul(255);
    /* The PAIR field: one distance per texel, to the edge between that texel's
       two classes. Fed the boot atlas (`?edges=pair`) it is a chamfer grown from
       the 1 m class raster, NOT from the vectors -- this comment used to say "a
       25 cm grid", which was true of the first published tiles and of nothing
       since -- so its contour follows the raster, and no pair field can hold a
       collar narrower than ~5 m. The default is the per-class exact field above. */
    const sdf = decodeSurfaceDistance(fields);
    const edgeWidth = fwidth(sdf).mul(0.75).max(0.22);
    const pair = guardedPairWeight({
      fieldTexture: atlas.texF, uvAtlas, texel: vec2(1 / b.w, 1 / b.h),
      filtered: sdf, halfWidth: edgeWidth, res: b.res, wp,
    });
    const primaryWeight = pair.weight;
    const styleUv = (id, row) => vec2(id.add(0.5).div(STYLE_WIDTH), float((row + 0.5) / STYLE_ROWS));
    const primaryColor = texture(styleTexture, styleUv(primaryId, 0));
    const secondaryColor = texture(styleTexture, styleUv(secondaryId, 0));
    const primaryShade = texture(styleTexture, styleUv(primaryId, 1));
    const secondaryShade = texture(styleTexture, styleUv(secondaryId, 1));
    const primaryMeta = texture(styleTexture, styleUv(primaryId, 2));
    const secondaryMeta = texture(styleTexture, styleUv(secondaryId, 2));
    if (debugPaletteTexture) {
      const primaryDebug = texture(
        debugPaletteTexture, vec2(primaryId.add(0.5).div(STYLE_WIDTH), 0.5),
      );
      const secondaryDebug = texture(
        debugPaletteTexture, vec2(secondaryId.add(0.5).div(STYLE_WIDTH), 0.5),
      );
      /* The pair weights are normalized by construction. Rendering them through
         an emissive categorical palette removes lighting, scenery material and
         geometric-normal variation from surface-boundary review. */
      const debugColor = mix(secondaryDebug.rgb, primaryDebug.rgb, primaryWeight);
      material.colorNode = vec3(0, 0, 0);
      material.emissiveNode = mix(vec3(0.015, 0.015, 0.015), debugColor, inBounds);
      material.roughnessNode = float(1);
      material.metalness = 0;
      material.toneMapped = false;
      material.fog = false;
      material.userData.surfaceDebugMode = debugMode;
      material.userData.surfaceRepresentation = 'pair-sdf-v1';
      material.userData.terrainPreviewTextures = [styleTexture, debugPaletteTexture];
      return material;
    }
    const active = mix(secondaryMeta.r, primaryMeta.r, primaryWeight).mul(inBounds);
    const roughTint = groundTintColour(tint, wp, C.rough);
    const roughColor = roughTint.rgb;
    /* Meta.a is the shared ground-tint flag. This makes rough, forest, heath,
       wetland and shore use exactly the same procedural colour source as the
       Puttom class-SDF path while preserving the pair atlas as the sole
       (provisional) surface authority. */
    const primaryClassColor = mix(primaryColor.rgb, roughColor, primaryMeta.a);
    const secondaryClassColor = mix(secondaryColor.rgb, roughColor, secondaryMeta.a);
    const classColor = mix(secondaryClassColor, primaryClassColor, primaryWeight);
    const base = mix(roughColor, classColor, active);
    const roughShade = vec3(
      SHADE[SURFACE.ROUGH][0], SHADE[SURFACE.ROUGH][1], SHADE[SURFACE.ROUGH][2],
    );
    const classShade = mix(secondaryShade.rgb, primaryShade.rgb, primaryWeight);
    const shade = mix(roughShade, classShade, active);
    const strength = mix(float(0), mix(secondaryShade.a, primaryShade.a, primaryWeight), active);
    const meta = mix(secondaryMeta, primaryMeta, primaryWeight).mul(inBounds);

    const routeDistance = fields.g.mul(255 / 4);
    const ringDistance = fields.a.mul(255 * 0.16);
    const routeValid = oneMinus(step(0.999, fields.g));
    const diagonal = wp.x.sub(wp.y).mul(0.70710678);
    /* the primary's cut, except deep inside a class whose primary is a bunker
       metres away -- see makeGround's note on the same watershed */
    const classBand = id => mowBand((k => ringDistance.mul(k.r)
      .add(routeDistance.mul(k.g).mul(routeValid))
      .add(diagonal.mul(k.b)))(texture(styleTexture, styleUv(id, 3))));
    const mow = mix(classBand(primaryId), classBand(secondaryId), pair.deepSecondary)
      .mul(strength).mul(0.045);
    const pavingWeight = mix(pavedClassWeight(secondaryId), pavedClassWeight(primaryId), primaryWeight).mul(inBounds);
    const albedo = groundSurfaceAlbedo(base, pavingWeight, shading.atlasLinearShare);
    const litBase = groundRelief ? applyGroundRelief(albedo, roughTint.a, meta.a.add(oneMinus(inBounds)).min(1)) : albedo;
    shading.finishV2({ material, litBase, wp, DETAIL, uSun, mow,
      shade, meta, graphicsPolish, surfaceRelief, seasonal: meta.a.add(oneMinus(inBounds)), surfaceGloss });
    material.metalness = 0;
    material.userData.terrainPreviewTextures = [styleTexture];
    material.userData.surfaceDebugMode = debugMode;
    material.userData.surfaceRepresentation = 'pair-sdf-v1';
    return material;
  }, atlas);
}
