/* SAND AND WORN EDGES (17 December 2026, the Detaljerad 3D review's sand phase).

   Three things a player walks past, each from samples the ground already takes:
   - `rake` (?rakerun=0): a bunker's rake marks. The teeth ran as one sheet of corduroy from lip to lip, and for
     a metre and a half inside the lip two families of grooves crossed. The sand is raked in runs: one pass of
     the rake's head round the lip, then passes across the bowl, each on its own heading and its own start, with
     smooth sand between the rim and the bowl. The teeth are quieter and go before they are two pixels wide, so
     the lip is the first thing read.
   - `wear` (?wearband=0): a path, a gravel road and a tarmac path were one tone from edge to edge. Wheels and
     feet pack two lines a stride in from the edges, loose material lies on the crown and the shoulders, and the
     packing comes and goes along the way in patches a few metres long.
   - `foot` (?stonefoot=0): a traced stone met the ground on a ruled line, darkened by a share of its own height.
     Its foot is in metres: earth and moss climb it raggedly, and in the wet lights the foot stays wetter.

   Nothing here places, moves or measures anything: surfaces, stones and their outlines are as traced. */
import { cos, float, floor, fract, fwidth, mix, oneMinus, sin, smoothstep, vec3 } from 'three/tsl';
import { SURFACE } from './surface.js';

/* Chosen once at boot. A phone keeps its earlier graph, also when it asks for high quality. */
export function wornGroundOptions(search, { phone = false } = {}) {
  if (phone) return null;
  const q = new URLSearchParams(search);
  const rake = q.get('rakerun') !== '0', wear = q.get('wearband') !== '0', foot = q.get('stonefoot') !== '0';
  return rake || wear || foot ? { rake, wear, foot } : null;
}

export const RAKE_RUNS = Object.freeze({
  tooth: 0.068, rimTooth: 0.072,
  /* one pass of the rake's head, the lanes the playing-height materials already draw */
  head: 0.58,
  /* the rim pass, metres in from the lip: in, full, and out again */
  rim: Object.freeze([0.08, 0.24, 0.5, 0.7]),
  /* the bowl's passes begin here: between the two the sand is smooth, as a rake's turn leaves it */
  bowl: Object.freeze([0.68, 0.94]),
  /* a pass leaves its neighbours' heading by up to this (radians): four degrees */
  swing: 0.07,
  /* radians of a tooth's phase a pixel: gone before a tooth is two pixels wide (it was 0.65 to 2.5) */
  resolved: Object.freeze([0.45, 1.6]),
  /* the teeth's tone and tilt (0.062 and 0.24 before), a pass's own share of them, and a lane's tone (0.056) */
  tone: 0.042, slope: 0.16, passShare: Object.freeze([0.55, 1]), lane: 0.042,
});

const hash = (k, a, b) => fract(sin(k.mul(a)).mul(b));

/** The rake's marks in a bunker. `across` is the bowl's stroke coordinate and `lane` its phase over one head
 *  (both as the ground already reckons them), `inSand` the metres in from the lip. Returns the teeth's tone and
 *  their wave a quarter on (for the tilt), the lanes' tone, and the heading the teeth tilt the light along. */
export function rakeRuns({ across, along, lane, inSand, bearing, tangent, headingSlope }) {
  const R = RAKE_RUNS;
  /* one pass of the head: the lane whose bright middle the playing-height materials draw at cos = 1 */
  const pass = floor(lane.div(2 * Math.PI).add(0.5));
  const turnOf = hash(pass, 12.9898, 43758.5453).sub(0.5).mul(2 * R.swing);
  const startOf = hash(pass, 78.233, 24634.6345);
  const share = mix(float(R.passShare[0]), float(R.passShare[1]), hash(pass, 39.3467, 11751.137));
  const bowlPhase = across.add(along.mul(turnOf)).mul(2 * Math.PI / R.tooth).add(startOf.mul(2 * Math.PI));
  const rimPhase = inSand.mul(2 * Math.PI / R.rimTooth);
  const seen = phase => oneMinus(smoothstep(R.resolved[0], R.resolved[1], fwidth(phase)));
  const inRim = smoothstep(R.rim[0], R.rim[1], inSand).mul(oneMinus(smoothstep(R.rim[2], R.rim[3], inSand)));
  const inBowl = smoothstep(R.bowl[0], R.bowl[1], inSand).mul(share);
  const rim = seen(rimPhase).mul(inRim), bowl = seen(bowlPhase).mul(inBowl);
  return {
    tone: cos(rimPhase).mul(rim).add(cos(bowlPhase).mul(bowl)),
    wave: sin(rimPhase).mul(rim).add(sin(bowlPhase).mul(bowl)),
    lanes: cos(lane).mul(oneMinus(smoothstep(0.55, 2.4, fwidth(lane)))).mul(smoothstep(R.bowl[0], R.bowl[1], inSand)),
    heading: bearing.add(tangent.mul(headingSlope.add(turnOf))),
  };
}

/* WEAR BANDS. By class: how much paler the packed lines are, how much darker the loose crown and shoulders, how
   far the packing comes and goes along the way, and the dust a line takes (tarmac is near black: a share of a
   pale grit colour shows where a multiplied tone would not). */
export const WEAR_BANDS = Object.freeze({
  /* metres in from the edge: a packed line's rise and fall, and where the crown begins. The fall and the crown
     are gentle on purpose: a way's middle is the ridge of its distance field, which ripples with the field's
     texels, and a steep edge there drew a ladder of patches along a path. */
  line: Object.freeze([0.22, 0.46, 0.62, 1.5]), crown: Object.freeze([0.7, 2.2]),
  /* gone before a pixel across the way outgrows a line: metres a pixel */
  fade: Object.freeze([0.3, 1.1]),
  /* the patches along the way live to here */
  patchFade: Object.freeze([0.8, 3.2]),
  classes: Object.freeze({
    [SURFACE.PATH]: Object.freeze({ packed: 0.12, loose: 0.07, patch: 0.20, dust: 0.05 }),
    [SURFACE.GRAVEL]: Object.freeze({ packed: 0.13, loose: 0.08, patch: 0.22, dust: 0.04 }),
    [SURFACE.DIRT]: Object.freeze({ packed: 0.10, loose: 0.07, patch: 0.20, dust: 0.03 }),
    [SURFACE.ASPHALT]: Object.freeze({ packed: 0.07, loose: 0.03, patch: 0.07, dust: 0.11 }),
  }),
  /* the detail texture's metre-scale channel (B) averages this (turf-light.mjs cutWear) */
  patchMean: 0.4705,
  grit: Object.freeze([0.36, 0.35, 0.33]),
});

/** One way's wear. `inWay` is the metres in from its edge, `pixel` the metres a pixel covers across that edge,
 *  `footprint` the pixel's own size, `broad`, `far` and `near` the ground's shared detail taps, `weight` the class's cover.
 *  Returns what the ground's colour is multiplied by, and the grit it takes (colour and share). */
export function wearBand(sid, { inWay, pixel, footprint, broad, far, near, weight }) {
  const W = WEAR_BANDS, K = W.classes[sid];
  if (!K) return null;
  const seen = oneMinus(smoothstep(W.fade[0], W.fade[1], pixel));
  const patchSeen = oneMinus(smoothstep(W.patchFade[0], W.patchFade[1], footprint));
  /* the packing comes and goes: the broad blotch and the metre-scale one, about their channel's mean. Not the near
     tap: its 11 m repeat laid a ladder of patches along a straight path. */
  const patch = broad.b.sub(W.patchMean).mul(2.4).add(far.b.sub(W.patchMean).mul(1.5)).clamp(-0.6, 0.6);
  const line = smoothstep(W.line[0], W.line[1], inWay).mul(oneMinus(smoothstep(W.line[2], W.line[3], inWay)));
  const crown = smoothstep(W.crown[0], W.crown[1], inWay);
  const shoulder = oneMinus(smoothstep(0.04, W.line[0] + 0.1, inWay));
  const packed = line.mul(patch.mul(0.5).add(0.75).clamp(0.45, 1)).mul(seen);
  const loose = crown.mul(0.75).add(shoulder.mul(0.6)).mul(seen);
  /* loose material is its stones: it takes the near clumps, packed ground does not */
  const stones = near.g.sub(0.5136).mul(0.5).mul(loose);
  const tone = float(1).add(packed.mul(K.packed)).sub(loose.mul(K.loose)).add(stones.mul(K.loose * 2))
    .add(patch.mul(K.patch * 0.5).mul(patchSeen).mul(oneMinus(line.mul(0.5))));
  return {
    tone: mix(float(1), tone, weight),
    grit: vec3(...W.grit), gritShare: packed.mul(K.dust).add(shoulder.mul(seen).mul(K.dust * 0.6)).mul(weight),
  };
}

/* A STONE'S FOOT, in metres up from where it stands. */
export const STONE_FOOT = Object.freeze({
  /* earth and moss climb to here, raggedly by this much of it; the contact shade reaches this far */
  skirt: 0.26, ragged: 0.85, shade: 0.22, shadeDepth: 0.1,
  earth: Object.freeze([0.27, 0.24, 0.17]), moss: Object.freeze([0.2, 0.29, 0.125]),
  /* in the wet lights the foot keeps this much more of the wet than the stone's top */
  wetFoot: 1.9,
});

/** The foot of a stone: `metres` up from its seat, `blotch` and `fine` two detail reads (0..1).
 *  Returns the share of earth and moss, their colour, and the contact shade the stone is multiplied by. */
export function stoneFoot({ metres, blotch, fine }) {
  const F = STONE_FOOT;
  const reach = float(F.skirt).mul(float(1).add(blotch.sub(0.5).mul(2 * F.ragged)).max(0.12));
  const skirt = oneMinus(smoothstep(reach.mul(0.25), reach, metres.add(fine.sub(0.5).mul(0.05))));
  const shade = mix(float(1 - F.shadeDepth), float(1), smoothstep(-0.02, F.shade, metres));
  return {
    share: skirt.mul(0.7),
    colour: mix(vec3(...F.earth), vec3(...F.moss), smoothstep(0.42, 0.7, blotch)),
    shade,
    wet: mix(float(F.wetFoot), float(1), smoothstep(0, F.shade * 1.6, metres)),
  };
}
