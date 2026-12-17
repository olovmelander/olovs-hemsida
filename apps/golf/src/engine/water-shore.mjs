import { ringSDIndexed, distToLineIndexed } from './ring-index.mjs';

/* Triangulation pieces may share internal cut edges. Shore depth and foam are
 * measured against the source water boundary, including island shores, before
 * partitioning. This CPU attribute feeds the same material on both backends.
 * Explicit source lines can omit map/tile clipping edges that are not shores. */
/* A LAKE CLIPPED BY ITS EXTRACT IS NOT SHORED BY THE CLIP (17 December, owner report: a straight line
 * across Malaren where its tone changes, seen from Bro Hof's 15th). A pack's lake that runs past the
 * course window is cut along the window, and the flat water the ground found carries it on past the cut;
 * read as a shore, the cut drew the pale shallows band down a dead-straight line in open water (the sea's
 * own window had this rule since 27 November: main.js SEA_WINDOW). An edge of the ring that runs along
 * an axis, on the ring's own bounding box, for at least `minimumMetres`, is such a cut: no surveyed
 * shore is straight, level with a grid axis and the outermost line of its water for 64 m. Returns the
 * shoreline without its cuts (as `water.shoreline`), or null where the ring has none. */
export function clippedShoreline(ring, innerRings = [], { minimumMetres = 64 } = {}) {
  if (!Array.isArray(ring) || ring.length < 3) return null;
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [x, z] of ring) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  const on = (a, b) => Math.abs(a - b) < 1e-6;
  const n = ring.length, cut = new Uint8Array(n);
  let cuts = 0;
  for (let i = 0; i < n; i++) {
    const p = ring[i], q = ring[(i + 1) % n];
    const along = (on(p[0], q[0]) && (on(p[0], x0) || on(p[0], x1))) || (on(p[1], q[1]) && (on(p[1], z0) || on(p[1], z1)));
    if (along && Math.hypot(q[0] - p[0], q[1] - p[1]) >= minimumMetres) { cut[i] = 1; cuts++; }
  }
  if (!cuts) return null;
  /* the shore is the outline minus its cuts, as chains starting after a cut */
  const lines = [];
  const start = cut.indexOf(1);
  let chain = null;
  for (let k = 1; k <= n; k++) {
    const i = (start + k) % n;
    if (cut[i]) { if (chain && chain.length > 1) lines.push({ line: chain }); chain = null; continue; }
    if (!chain) chain = [ring[i]];
    chain.push(ring[(i + 1) % n]);
  }
  if (chain && chain.length > 1) lines.push({ line: chain });
  return { rings: innerRings.filter(island => island?.length >= 3), lines, windowCutsOmitted: true, cuts };
}

export function waterShoreDistance(x, z, water) {
  if (!water.shoreline) {
    let distance = Math.max(0, -ringSDIndexed(x, z, water.ring));
    /* an island the outline holds (`innerRings`) is a shore too, and its inside is bank */
    for (const island of water.innerRings ?? []) distance = Math.min(distance, Math.max(0, ringSDIndexed(x, z, island)));
    return distance;
  }
  let distance = Infinity;
  for (const ring of water.shoreline.rings ?? []) distance = Math.min(distance, Math.abs(ringSDIndexed(x, z, ring)));
  for (const entry of water.shoreline.lines ?? []) distance = Math.min(distance, distToLineIndexed(x, z, entry.line));
  // An explicit empty boundary means no observed shore, e.g. an offshore tile.
  return Number.isFinite(distance) ? distance : 1e6;
}
