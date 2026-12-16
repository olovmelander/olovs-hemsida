/* Ground and close grass share the course palette, weather and cut response. */
import { float, vec3, texture, mix, smoothstep, saturate, normalWorld, oneMinus } from 'three/tsl';
import { windSheenAt, WIND_SHEEN } from './one-wind.mjs';
import { paintedDirect, paintedSeason, paintedTurfStrength, paintedGrassSheen, paintedWet } from './painted-world-lighting.mjs';
import { makeGround as makeGroundCore, createV2GroundMaterialDecorator as createV2DecoratorCore } from './ground-material-core.mjs';
import { snowOnGround, snowHidesLay } from './snow.mjs';
export { groundSurfaceAlbedo, classStyle, surfaceDebugColour, createGroundStyleData, SURFACE_PAIR_GUARD, surfacePairGuardMetres, surfacePairWeight } from './ground-material-core.mjs';

/* A fairway's gloss in SHADE: the sheen every turf took before surfaces had their own */
export const FAIRWAY_GLOSS = 0.28;
/* autumn's ochre on the grass (Höst): what the rough, and what grows in it, is multiplied by */
export const SEASON_OCHRE = Object.freeze([1.14, .93, .75]);

/* `taps`: the three blotches' samples when the caller already holds them (the
   class-SDF ground shares its detail taps, ground-material-core.mjs); `broadLift`:
   how much more of the broad blotch a pixel takes (mown turf, there), about the
   detail texture's own mean in that channel, so the turf keeps its tone on average */
export const DETAIL_BROAD_MEAN = 0.4705;
/* the wind on the grass (one-wind.mjs windSheenAt); ?windsheen=0 is the before */
let WIND_SHEEN_ON = true;
export function setWindSheen(on) { WIND_SHEEN_ON = !!on; }
/* THE TOUR TURF (turf-look.mjs): turf takes the light as grass does, not a painter's
   two-tone band; this share of the band's hue swing and darkening is taken off. ?turf=painted is the before */
export const TOUR_TURF_FINISH = Object.freeze({ flatten: 0.8 });
let TOUR_TURF_ON = false;
export function setTourTurf(on) { TOUR_TURF_ON = !!on; }
export function paintedGround({ base, wp, DETAIL, uSun, mow = float(0), turf = float(1), seasonal = float(0), gloss = null, sand = null, taps = null, broadLift = null, laid: laidAt = null, pack = null, recess = null }) {
  const blotchA = (taps ? taps.a : texture(DETAIL, wp.mul(0.012)).b).sub(0.5);
  const blotchB = (taps ? taps.b : texture(DETAIL, wp.mul(0.038)).g).sub(0.5);
  const blotchC = (taps ? taps.c : texture(DETAIL, wp.mul(0.11)).r).sub(0.5);
  /* EACH SURFACE TAKES THE LIGHT ITS OWN WAY. SHADE gives every surface a gloss
     -- a green 0.42, a fairway 0.28, rough 0.06 -- and this finish dropped it,
     so a green, cut to a few millimetres and rolled, caught the sun exactly as
     knee-high rough did. With `gloss` the sheen scales with the surface's own
     gloss against a fairway's (a fairway is unchanged; a green takes half as
     much again, rough a fifth), and the meadow's blotches calm to under half on
     the finest cuts. Without it (?surfacegloss=0) the finish is the before. */
  const glossy = gloss ? gloss.div(FAIRWAY_GLOSS).clamp(0.2, 1.6) : null;
  const calm = gloss ? oneMinus(smoothstep(0.28, 0.42, gloss).mul(0.55)) : null;
  /* turf is blotched like a meadow; gravel and sand keep a quieter grain */
  let blotch = blotchA.mul(0.18).add(blotchB.mul(0.08)).add(blotchC.mul(0.035));
  if (broadLift) blotch = blotch.add(blotchA.add(0.5 - DETAIL_BROAD_MEAN).mul(broadLift.mul(0.18)));
  blotch = blotch.mul(mix(float(0.35), float(1), turf));
  if (calm) blotch = blotch.mul(calm);
  const wrap = saturate(normalWorld.dot(uSun).mul(0.5).add(0.5));
  const band = mix(float(.55), smoothstep(0.30, 0.80, wrap), paintedDirect);
  /* the sunlit band goes yellow-green, the way a painter warms a lit meadow;
     the shade stays blue-green. Only TURF takes the hue swing: a grey road
     under the warm band turned brown, and sand went orange */
  const turfTone = mix(vec3(0.91, 0.97, 1.06), vec3(1.04, 1.02, 0.94), band);
  const flatTone = mix(vec3(0.90, 0.91, 0.95), vec3(1.03, 1.03, 1.02), band);
  let tone = mix(flatTone, turfTone, turf);
  if (TOUR_TURF_ON) tone = mix(tone, vec3(1), turf.mul(TOUR_TURF_FINISH.flatten));
  /* the palette carries the chroma now; the finish only shapes it */
  // Uncut surroundings acquire an ochre undertone in autumn; mown playing
  // surfaces keep their distinct sage/moss hues and readable mowing pattern.
  const seasonTone = mix(vec3(1), vec3(...SEASON_OCHRE), paintedSeason.mul(seasonal).mul(turf));
  let c = base.mul(float(1).add(blotch).add(mow.mul(0.55))).mul(tone).mul(seasonTone)
    .mul(mix(float(1), paintedTurfStrength, turf));
  if (TOUR_TURF_ON) {
    // Keep rich chlorophyll depth on mown cuts; allow only subtle dry straw in uncut seasonal rough.
    const luminance = c.dot(vec3(.2126, .7152, .0722));
    const straw = mix(vec3(1.01, 1.00, .96), vec3(1.08, 1.00, .86), seasonal);
    c = mix(c, vec3(luminance).mul(straw), turf.mul(mix(float(.035), float(.08), seasonal)));
  }
  if (WIND_SHEEN_ON) {
    /* long grass lays over most: the rough all of it, a fairway about a third, a green nothing */
    const length = gloss ? oneMinus(smoothstep(0.08, 0.40, gloss)) : float(1);
    const laid = (laidAt ?? windSheenAt(wp)).mul(turf).mul(length);
    c = c.mul(mix(vec3(1), vec3(...WIND_SHEEN.tint).mul(1 + WIND_SHEEN.gain), laid));
  }
  // Broad grass reflections use the standard light/shadow response, so the
  // sun catches the turf at grazing angles and tree shadows still occlude it.
  // Reuse the existing blotch/mowing samples; no glints, normal map or pass.
  /* winter's snow over all of it, thinner on mown turf and steep faces (snow.mjs) */
  c = snowOnGround({ colour: c, normal: normalWorld, turf, gloss, blotch: blotchA, fine: blotchC, pack, recess });
  if (TOUR_TURF_ON && gloss) {
    // Grass is a microfiber velvet, never glossy plastic: keep roughness high enough
    // to eliminate white sky/sun mirror blowout while preserving subtle dew/wet sheen.
    const shortCut = smoothstep(.06, .43, gloss);
    const cutRoughness = mix(float(.96), float(.78), shortCut)
      .add(blotchB.mul(.05)).sub(mow.mul(.04))
      .sub(paintedGrassSheen.mul(shortCut).mul(.05))
      .sub(paintedWet.mul(shortCut).mul(.12)).clamp(.64, .98);
    let roughness = mix(float(.95), cutRoughness, turf);
    if (sand) {
      const sandRoughness = float(.90).add(blotchB.mul(.06)).sub(paintedWet.mul(.12));
      roughness = mix(roughness, sandRoughness, sand);
    }
    return { colorNode: c, roughnessNode: roughness };
  }
  const sheenRoughness = float(.59).add(blotchA.mul(.12)).sub(mow.mul(.35)).clamp(.52,.68);
  const sheen = glossy ? paintedGrassSheen.mul(turf).mul(glossy) : paintedGrassSheen.mul(turf);
  return { colorNode: c, roughnessNode: mix(float(.96),sheenRoughness,sheen) };
}

export const PAINTED_SHADING = {
  toneExponent: 2.2, cutLift: 1, mowDivisor: 0.55,
  vertexLinearShare: 1, atlasLinearShare: 1, requiresSun: true,
  /* how wet the ground lies in this light: its hollows damp (storm, mist) */
  wetness: paintedWet,
  /* how much of the mown passes' and the rake's tilt of the light winter's snow hides (snow.mjs) */
  snowHidesLay,
  vertexAlbedo: colour => colour,
  finishGround({ material, col, wp, DETAIL, uSun, gls, strength, band, sandWeight, hardWeight, surfaceGloss = false }) {
    Object.assign(material, paintedGround({ base: col, wp, DETAIL, uSun,
      mow: band.mul(strength.min(1.8)).mul(0.05), turf: oneMinus(sandWeight.max(hardWeight)),
      gloss: surfaceGloss ? gls : null, sand: sandWeight }));
  },
  finishV2({ material, litBase, wp, DETAIL, uSun, mow, meta, seasonal, shade, surfaceGloss = false, taps = null, broadLift = null, pack = null, recess = null }) {
    Object.assign(material, paintedGround({ base: litBase, wp, DETAIL, uSun, mow,
      turf: oneMinus(meta.g.max(meta.b)), seasonal, gloss: surfaceGloss ? shade.z : null, sand: meta.g, taps, broadLift, pack, recess }));
  },
};

export function makeGround(options) {
  return makeGroundCore(options, PAINTED_SHADING);
}

export function createV2GroundMaterialDecorator(options) {
  return createV2DecoratorCore(options, { ...PAINTED_SHADING, turfLight: options.turfLight, lieContact: options.lieContact,
    winterFinish: options.winterFinish, wornGround: options.wornGround });
}
