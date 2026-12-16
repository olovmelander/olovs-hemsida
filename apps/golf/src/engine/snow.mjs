/* WINTER (docs/visual-winter-2026-11-06.md): the map's Vinter on the simulator.
 *
 * Snow settles over the ground, thinner on steep faces and a little thinner on
 * mown turf so a course still reads under it, lies on what faces the sky in a
 * conifer's crown, and covers a frozen lake; the sea stays open. Broadleaves go
 * bare: their leaf cards are not drawn and their impostors are baked from the
 * wood alone (main.js). How much snow lies is one uniform (paintedSnow), set by
 * the light (painted-world-palette.mjs `snow`) or by Nu (light-now.mjs), so
 * nothing is rebuilt when it changes. ?snow=0 draws no snow in any light.
 */
import { float, vec3, vec4, mix, smoothstep, saturate } from 'three/tsl';
import { paintedSnow } from './painted-world-lighting.mjs';
import { SURFACE } from './surface.js';

// Keep a phone's existing snow graph, including when high quality is forced.
export function winterFinish(search, { phone, enabled }) {
  if (!enabled || phone) return null;
  const q = new URLSearchParams(search);
  const pack = q.get('snowpack') !== '0', rim = q.get('snowrim') !== '0', ice = q.get('iceedge') !== '0';
  return pack || rim || ice ? { pack, rim, ice } : null;
}

// Short, rolled grass holds a smoother, denser layer of snow. The original
// gloss ramp reaches almost the same value on the collar and the green.
// Use the very same anti-aliased cut weights the ground already draws.
export const SNOW_PACK = Object.freeze({
  [SURFACE.SEMI]: .014, [SURFACE.FAIRWAY]: .05, [SURFACE.TEE]: .076,
  [SURFACE.FRINGE]: .036, [SURFACE.GREEN]: .19,
});

export function packedSnow(classes, weights, distances) {
  return classes.reduce((sum, id, i) => {
    if (!SNOW_PACK[id]) return sum;
    // Let loose snow collect just inside the green as well. Keep the
    // exact cut boundary and never extend its weight onto the collar.
    const density = id === SURFACE.GREEN
      ? smoothstep(0, 1.65, distances[i]).mul(.48).add(.52)
      : float(1);
    return sum.add(weights[i].mul(SNOW_PACK[id]).mul(density));
  }, float(0));
}

export const SNOW = Object.freeze({
  /* the snow's albedo, linear: a little blue, under the brightest a lit lawn reaches four times over */
  albedo: Object.freeze([0.80, 0.84, 0.90]),
  /* how much settles: wild ground nearly all, mown turf less (a course reads under it), sand and hard ground most */
  settle: Object.freeze({ wild: 0.97, mown: 0.86, bare: 0.92 }),
  /* the terrain normal's height over which a face holds snow: a 45 degree bank sheds most of it */
  slope: Object.freeze([0.6, 0.86]),
  /* Full snow lies on crown tops. Upward-tilted needles lower in the same crown catch a dusting.
     Lowering the full-snow threshold turned a whole stand of pines white in the 6 November study. */
  crown: Object.freeze({
    facing: Object.freeze([0.5, 0.95]), share: 0.6,
    needleFacing: Object.freeze([0.12, 0.62]), needleShare: 0.18,
  }),
  /* the ice on a frozen lake: snow on it, wind-scoured into a darker grey-blue in patches */
  ice: Object.freeze({ snow: Object.freeze([0.78, 0.83, 0.89]), scoured: Object.freeze([0.5, 0.6, 0.68]) }),
  /* a roof holds snow up to a 60 degree pitch, and most of it: the eaves' drip lines and its seams show */
  roof: Object.freeze([0.4, 0.7]), roofShare: 0.9,
  /* the conifers: they keep their needles, and hold the snow */
  conifers: Object.freeze(['tall', 'gran', 'martall']),
});

/** Broadleaves lose their leaves in winter; a conifer keeps its needles. */
export const isBroadleaf = key => !SNOW.conifers.includes(key);

/* ?snow=0 is the before: every light as it was, winter included, with no snow drawn */
let SNOW_ON = true;
export function setSnowDrawn(on) { SNOW_ON = !!on; }
export const snowDrawn = () => SNOW_ON;

/**
 * Snow laid over a ground colour. `turf` 1 on grass, 0 on sand and hard ground;
 * `gloss` the surface's own gloss (a green 0.42, a fairway 0.28, rough 0.06) when
 * the finish has it; `blotch` the finish's broad blotch, about 0, which breaks
 * the snow's edge on slopes and the tone of a field of it.
 */
export function snowOnGround({ colour, normal, turf = float(1), gloss = null, blotch = float(0), fine = float(0), pack = null, recess = null }) {
  if (!SNOW_ON) return colour;
  const mown = gloss ? smoothstep(0.1, 0.38, gloss) : float(0);
  const settle = mix(float(SNOW.settle.bare), mix(float(SNOW.settle.wild), float(SNOW.settle.mown), mown), turf);
  const holds = smoothstep(SNOW.slope[0], SNOW.slope[1], normal.y.add(blotch.mul(0.4)));
  const amount = saturate(paintedSnow.mul(settle).mul(holds));
  /* wind-sculpted drifts + fine granular snow sparkle so winter snow reads crisp rather than flat putty */
  const drift = blotch.mul(0.14).add(fine.mul(0.06));
  const coolHollow = mix(vec3(0.95, 0.98, 1.04), vec3(1.02, 1.01, 0.99), smoothstep(-0.35, 0.35, blotch));
  // Change only the snow in the blend. The summer colour, rakes and lay
  // stay buried, and the same slope still governs where the snow holds.
  let snow = vec3(...SNOW.albedo).mul(coolHollow).mul(float(1).add(drift));
  if (pack) {
    const scoured = pack.mul(float(1).sub(blotch.mul(1.25)));
    snow = snow.mul(vec3(1).sub(vec3(1.1, 1, .78).mul(scoured)));
  }
  if (recess) snow = snow.mul(vec3(1).sub(vec3(1.28, 1, .57).mul(recess)));
  return mix(colour, snow, amount);
}

/**
 * How much of the ground's own lay the snow hides: the tilt a mown pass or a
 * bunker's rake gives the light (ground-material-core.mjs `materialSlope`). The
 * snow lies over the blades, so where it lies whole they tilt nothing; a bank too
 * steep to hold it keeps its grass's lay. Without this, a low winter sun lit the
 * snow on a fairway in the passes' stripes (Ängsö 1, 15 December: `?mow=0` took
 * the fan away). The colour under the snow is snowOnGround's, and unchanged.
 */
export function snowHidesLay(normal) {
  if (!SNOW_ON) return float(0);
  return saturate(paintedSnow.mul(smoothstep(SNOW.slope[0], SNOW.slope[1], normal.y)));
}

/** Snow on the faces of a conifer's crown that look up, over its lit colour; `light` is what lights the crown. */
export function snowOnCrown({ colour, normal, light, key, dabs = float(0) }) {
  if (!SNOW_ON || isBroadleaf(key)) return colour;
  const top = smoothstep(...SNOW.crown.facing, normal.y.add(dabs.mul(2)));
  const needles = smoothstep(...SNOW.crown.needleFacing, normal.y).mul(SNOW.crown.needleShare);
  return mix(colour, vec3(...SNOW.albedo).mul(light), paintedSnow.mul(top.max(needles)).mul(SNOW.crown.share));
}

/** Snow on a roof, or anything built that faces the sky, over its colour (vec4, alpha passed through). */
export function snowOnRoof(colour, normal) {
  if (!SNOW_ON) return colour;
  const holds = smoothstep(SNOW.roof[0], SNOW.roof[1], normal.y);
  return vec4(mix(colour.rgb, vec3(...SNOW.albedo), paintedSnow.mul(holds).mul(SNOW.roofShare)), colour.a);
}

/** A frozen lake's colour under `light` (its sky's and sun's light on level ground), patchy with `blotch` 0..1. */
export function iceColour({ light, blotch, shore = null }) {
  const scoured = smoothstep(0.58, 0.8, blotch);
  let ice = mix(vec3(...SNOW.ice.snow), vec3(...SNOW.ice.scoured), scoured.mul(0.6));
  if (shore) {
    // Thin snow over shore ice. Use the existing wind scours to break up
    // the band, which would otherwise trace an even line around the lake.
    const edge = float(1).sub(smoothstep(0, blotch.mul(3.2).add(.45), shore));
    ice = ice.mul(vec3(1).sub(vec3(.24, .16, .055).mul(edge).mul(blotch.add(.4))));
  }
  return ice.mul(light);
}

/** How frozen the lakes are: all of the snow's share, none in a light without snow. */
export const lakeFrozen = () => (SNOW_ON ? paintedSnow : float(0));
