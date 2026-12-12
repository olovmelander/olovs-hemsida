/* The green grid's beads in numbers, with no three.js: where each runs, how fast, its
   size and its colour. ui/green-beads.mjs draws them (Detaljerad 3D and Spela); the map
   (map-greengrid.mjs, which has no three.js) runs its own by the same pace and phase,
   which map.test.mjs holds to greenBead. See green-beads.mjs for why the bead changed. */

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

export const GREEN_BEADS = Object.freeze({
  /* across, up close, in metres, by the slope's baseScale: slimmer than the old bead's 9 cm,
     which, drawn whole at last, lay on the green near the eye as a blot */
  width: 0.065,
  /* its height, a share of its width, and its length, in widths: 3.2 + 19.4 x slope (the old
     bead's 2.5, drawn out into a dash) */
  tall: 0.45,
  /* its foot over the ground, in metres: the grid lines' own lift */
  foot: 0.03,
  stretch: Object.freeze([3.2, 19.4]),
  /* at least this share of the view's height across: 5 px of a 1080-row view. At 8 px
     (the first try) they hid the grid under a field of pale grains (owner, 7 December) */
  viewShare: 0.0046,
  /* never more than these shares of its cell across and along: a dash, the grid first */
  maxWidth: 0.2,
  maxLength: 0.6,
  /* near level ground a bead keeps this share of its size, growing to all of it as the
     slope rises from the first to the second figure, so the breaks stand out */
  quiet: Object.freeze([0.005, 0.015, 0.55]),
  /* it grows over the first and shrinks over the last share of its run */
  plateau: 0.2,
  /* a step toward white (none: a bead keeps its slope's colour, as the legend shows it),
     and the edge's brightness against the face's */
  lighten: 0,
  rim: 0.7,
  opacity: 0.96,
});

/* The bead until 7 December: a fixed size (radius, the mode's own), a sin^1.6 run, and
   its offset by the depth buffer's sign (into the ground under reversed depth). */
export const GREEN_BEADS_BEFORE = Object.freeze({ radius: 0.062, opacity: 0.94 });

/** The look the page asks for: ?greengrid=before keeps the old bead at the mode's own radius. */
export function greenBeadsLook(search = '', beforeRadius = GREEN_BEADS_BEFORE.radius, beforeOpacity = GREEN_BEADS_BEFORE.opacity) {
  return new URLSearchParams(search).get('greengrid') === 'before'
    ? { radius: beforeRadius, opacity: beforeOpacity }
    : GREEN_BEADS;
}

/** One bead for a cell: where it runs, how fast, and its phase (a ripple along each contour). */
export function greenBead({ cx, cz, cy, slope, dirX, dirZ, cell, color }) {
  const elevCycle = (cy * 1.35) % 1.0;
  const fallLineCoord = ((cx * dirX + cz * dirZ) * 0.22) % 1.0;
  return {
    cx, cz, cy, vx: dirX, vz: dirZ,
    angle: Math.atan2(dirX, dirZ),
    slope,
    speed: clamp(slope * 14.0 + 0.35, 0.38, 1.6),
    phase: ((elevCycle + fallLineCoord) % 1.0 + 1.0) % 1.0,
    cell,
    travelDist: cell * 1.15,
    baseScale: clamp(0.85 + slope * 5.0, 0.80, 1.30),
    color,
  };
}

const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** The share of its size a bead has at u (0..1) along its run. */
export function beadEnvelope(u, look = GREEN_BEADS) {
  if (look.radius) return Math.pow(Math.sin(u * Math.PI), 1.6);
  return smooth(0, look.plateau, u) * smooth(0, look.plateau, 1 - u);
}

/** The share of its size a bead keeps by its slope: less near level ground. */
export function beadPresence(slope, look = GREEN_BEADS) {
  if (look.radius || !look.quiet) return 1;
  const [low, high, least] = look.quiet;
  return least + (1 - least) * smooth(low, high, slope);
}

/** A bead's full size in metres, [across, tall, along]. span: the view's height in metres
    at the bead (0 without a camera, which keeps the close-up size). */
export function beadSize(bead, look = GREEN_BEADS, span = 0) {
  if (look.radius) {
    const d = 2 * look.radius * bead.baseScale;
    return [d * 0.72, d * 0.38, d * (1.8 + bead.slope * 14.0)];
  }
  const presence = beadPresence(bead.slope, look);
  const across = Math.min(Math.max(look.width * bead.baseScale, look.viewShare * span), look.maxWidth * bead.cell);
  const along = Math.min(across * (look.stretch[0] + look.stretch[1] * bead.slope), look.maxLength * bead.cell);
  return [across * presence, across * look.tall * presence, along * presence];
}

/** A bead's colour: its slope's colour, and a step toward white if the look asks for one. */
export function beadColour(colour, look = GREEN_BEADS) {
  const share = look.radius ? 0 : look.lighten;
  return colour.map(c => c + (1 - c) * share);
}
