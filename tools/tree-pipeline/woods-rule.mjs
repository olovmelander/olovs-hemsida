/* The woods rule: a ground's closed woods, and the ground logged since its laser scan, read off the laser canopy
   model and the newest leaf-on photo (owner decision, 7 December 2026).

   Closed    the laser's canopy covers at least `cover` of the measured cells within `windowHalfMetres`.
   Standing  closed, and at least `standing.share` of the photo's cells in the same window are canopy: green
             (NDVI above `standing.ndviAbove`) or, where `standing.shadowBelowOpenGround` is set, darker than that
             share of the photo's open ground. A closed wood seen from above is lit crowns and the shadow between
             them; ground logged since the scan is bright and bare.
   Wood      standing ground more than `fringeMetres` inside the standing canopy's edge, at least `minimumAreaM2`.
             The fringe keeps its individual trees: there a golfer sees single crowns.
   Uncertain closed on the laser and not standing on the photo: logged or thinned since the scan. No free source
             says which of its trees survive, so it is marked and its trees are not counted one by one.

   Everything here is pure: grids in, grids and outlines out. The stage that reads a ground's rasters and writes
   its records is woods.mjs.                                                                                    */
import { distanceToCells } from '../../packages/course-v2/vegetation/canopy-fields.mjs';
import { checkWoodlandPolygon } from './woodland.mjs';

const finite = value => typeof value === 'number' && Number.isFinite(value);
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

const RULE_KEYS = ['canopyMetres', 'windowHalfMetres', 'cover', 'measured', 'standing', 'fringeMetres', 'minimumAreaM2', 'sliverM2', 'tileMetres', 'simplifyMetres', 'keepClearMetres'];
const STANDING_KEYS = ['ndviAbove', 'shadowBelowOpenGround', 'share'];

/** Problems with a ground's `woods` block (empty when it may be used). Every setting is stated: none has a default. */
export function woodsProblems(woods, roundIds = []) {
  if (woods === undefined) return [];
  if (!isObject(woods)) return ['woods must be an object'];
  const problems = [];
  const check = (condition, message) => { if (!condition) problems.push(message); };
  for (const key of Object.keys(woods)) check(['rounds', 'rule', 'handRead', 'regrowthReview', 'chosenBy', 'note'].includes(key), `woods.${key} is not a known setting`);
  if (woods.regrowthReview !== undefined) check(typeof woods.regrowthReview === 'string' && woods.regrowthReview.length > 0 && !woods.regrowthReview.split(/[\\/]/).includes('..') && !/^([a-zA-Z]:|[\\/])/.test(woods.regrowthReview),
    'woods.regrowthReview must name a repository-relative dated source review');
  check(Array.isArray(woods.rounds) && woods.rounds.every(id => roundIds.includes(id)), 'woods.rounds must list declared rounds (empty until a round uses the rule)');
  check(typeof woods.chosenBy === 'string' && woods.chosenBy.length > 40, 'woods.chosenBy must say what evidence fixed the settings (never a tree score)');
  if (woods.handRead !== undefined) {
    const files = [woods.handRead].flat();
    check(files.length > 0 && new Set(files).size === files.length && files.every(file => typeof file === 'string' && file.length > 0 && !file.split(/[\\/]/).includes('..') && !/^([a-zA-Z]:|[\\/])/.test(file)),
      'woods.handRead must name distinct repository-relative woodland reviews');
  }
  const rule = woods.rule;
  if (!isObject(rule)) return [...problems, 'woods.rule must state the rule'];
  for (const key of Object.keys(rule)) check(RULE_KEYS.includes(key), `woods.rule.${key} is not a known setting`);
  for (const key of RULE_KEYS) check(key in rule, `woods.rule.${key} must be stated`);
  check(finite(rule.canopyMetres) && rule.canopyMetres >= 2 && rule.canopyMetres <= 10, 'woods.rule.canopyMetres must be 2-10 m');
  check(Number.isInteger(rule.windowHalfMetres) && rule.windowHalfMetres >= 3 && rule.windowHalfMetres <= 25, 'woods.rule.windowHalfMetres must be a whole number of metres, 3-25');
  check(finite(rule.cover) && rule.cover >= 0.5 && rule.cover < 1, 'woods.rule.cover must be in [0.5, 1)');
  check(finite(rule.measured) && rule.measured > 0.5 && rule.measured <= 1, 'woods.rule.measured must be in (0.5, 1]');
  check(finite(rule.fringeMetres) && rule.fringeMetres >= 0 && rule.fringeMetres <= 40, 'woods.rule.fringeMetres must be 0-40 m');
  check(finite(rule.minimumAreaM2) && rule.minimumAreaM2 >= 25, 'woods.rule.minimumAreaM2 must be at least 25 m2');
  check(finite(rule.sliverM2) && rule.sliverM2 >= 1 && rule.sliverM2 <= rule.minimumAreaM2, 'woods.rule.sliverM2 must be 1 m2 to the minimum area');
  check(Number.isInteger(rule.tileMetres) && rule.tileMetres >= 50 && rule.tileMetres <= 256, 'woods.rule.tileMetres must be a whole number of metres, 50-256 (a review patch is at most 256 m a side)');
  check(finite(rule.simplifyMetres) && rule.simplifyMetres >= 0 && rule.simplifyMetres <= 3, 'woods.rule.simplifyMetres must be 0-3 m');
  check(finite(rule.keepClearMetres) && rule.keepClearMetres >= 0 && rule.keepClearMetres <= 10, 'woods.rule.keepClearMetres must be 0-10 m');
  const standing = rule.standing;
  if (!isObject(standing)) return [...problems, 'woods.rule.standing must state the photo test'];
  for (const key of Object.keys(standing)) check(STANDING_KEYS.includes(key), `woods.rule.standing.${key} is not a known setting`);
  check(finite(standing.ndviAbove) && standing.ndviAbove > -1 && standing.ndviAbove < 1, 'woods.rule.standing.ndviAbove must be an NDVI in (-1, 1)');
  check(standing.shadowBelowOpenGround === null || (finite(standing.shadowBelowOpenGround) && standing.shadowBelowOpenGround > 0 && standing.shadowBelowOpenGround < 1),
    'woods.rule.standing.shadowBelowOpenGround must be a share of open ground brightness in (0, 1), or null: shadow is not canopy');
  check(finite(standing.share) && standing.share > 0 && standing.share < 1, 'woods.rule.standing.share must be in (0, 1)');
  return problems;
}

/**
 * The canopy model on 1 m cells: per cell how many of its samples are measured (`val`), how many stand
 * `canopyMetres` and over (`can`), and the tallest (`top`). Rows run south from the grid's north edge.
 */
export function canopyCells(grid, values, canopyMetres) {
  const per = Math.round(1 / grid.sampleSpacingMetres);
  if (per < 1 || Math.abs(per * grid.sampleSpacingMetres - 1) > 1e-9) throw Error('the woods rule needs a canopy model whose cells divide a metre');
  const W = Math.floor(grid.width / per), H = Math.floor(grid.height / per);
  const can = new Uint8Array(W * H), val = new Uint8Array(W * H), top = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let c = 0, v = 0, t = 0;
    for (let dy = 0; dy < per; dy++) for (let dx = 0; dx < per; dx++) {
      const h = values[(per * y + dy) * grid.width + per * x + dx];
      if (!Number.isFinite(h)) continue;
      v++;
      if (h >= canopyMetres) c++;
      if (h > t) t = h;
    }
    can[y * W + x] = c; val[y * W + x] = v; top[y * W + x] = t;
  }
  return { W, H, E0: grid.minEasting, N0: grid.maxNorthing, samplesPerCell: per * per, can, val, top };
}

function integral(a, W, H) {
  const s = new Float64Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) {
    let row = 0;
    for (let x = 0; x < W; x++) { row += a[y * W + x]; s[(y + 1) * (W + 1) + x + 1] = s[y * (W + 1) + x + 1] + row; }
  }
  return s;
}

/** [sum, cells] of the box of half-width r round (x, y), cut at the grid's edge. */
function boxSum(s, W, H, x, y, r) {
  const x0 = Math.max(0, x - r), y0 = Math.max(0, y - r), x1 = Math.min(W, x + r + 1), y1 = Math.min(H, y + r + 1);
  return [s[y1 * (W + 1) + x1] - s[y0 * (W + 1) + x1] - s[y1 * (W + 1) + x0] + s[y0 * (W + 1) + x0], (x1 - x0) * (y1 - y0)];
}

/** Cells whose window is measured and covered by canopy. A window cut by the grid's edge is never closed. */
export function closedCanopy(cells, rule) {
  const { W, H, can, val, samplesPerCell } = cells, R = rule.windowHalfMetres;
  const sc = integral(can, W, H), sv = integral(val, W, H), full = samplesPerCell * (2 * R + 1) ** 2;
  const closed = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const [v] = boxSum(sv, W, H, x, y, R), [c] = boxSum(sc, W, H, x, y, R);
    closed[y * W + x] = v >= rule.measured * full && c >= rule.cover * v ? 1 : 0;
  }
  return closed;
}

/**
 * The photo's canopy per 1 m cell, read at the cell's centre: green, or (with `shadowBelow` > 0) darker than
 * that four-band brightness. `mosaic` is { data (RGBI bytes), width, height, pixelMetres, minEasting, maxNorthing }.
 */
export function photoCanopy(cells, mosaic, { ndviAbove, shadowBelow = 0 }) {
  const { W, H, E0, N0 } = cells, p = mosaic.pixelMetres, d = mosaic.data;
  const out = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const c = Math.floor((E0 + x + 0.5 - mosaic.minEasting) / p), r = Math.floor((mosaic.maxNorthing - (N0 - y - 0.5)) / p);
    if (c < 0 || r < 0 || c >= mosaic.width || r >= mosaic.height) continue;
    const o = (r * mosaic.width + c) * 4, red = d[o], nir = d[o + 3];
    const green = nir + red > 0 && (nir - red) / (nir + red) > ndviAbove;
    const shadow = shadowBelow > 0 && (d[o] + d[o + 1] + d[o + 2] + nir) / 4 < shadowBelow;
    out[y * W + x] = green || shadow ? 1 : 0;
  }
  return out;
}

/** Closed cells whose window is canopy on the photo too, and each cell's photo share (for calibration and pictures). */
export function standingCanopy(cells, closed, photo, rule) {
  const { W, H } = cells, R = rule.windowHalfMetres, sg = integral(photo, W, H);
  const standing = new Uint8Array(W * H), share = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const [g, n] = boxSum(sg, W, H, x, y, R);
    share[y * W + x] = g / n;
    standing[y * W + x] = closed[y * W + x] && g >= rule.standing.share * n ? 1 : 0;
  }
  return { standing, share };
}

/** Cells of `mask` more than `metres` from its edge (the grid's edge is no edge of its own). */
export function insideEdge(W, H, mask, metres) {
  const depth = distanceToCells(W, H, i => !mask[i]);
  const out = new Uint8Array(W * H);
  for (let i = 0; i < out.length; i++) out[i] = mask[i] && depth[i] > metres ? 1 : 0;
  return out;
}

function components(mask, W, x0, y0, x1, y1) {
  const label = new Int32Array(mask.length).fill(-1), sizes = [], stack = [];
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const i = y * W + x;
    if (!mask[i] || label[i] >= 0) continue;
    const id = sizes.length;
    let n = 0;
    label[i] = id; stack.push(i);
    while (stack.length) {
      const j = stack.pop(), jx = j % W, jy = (j - jx) / W;
      n++;
      for (const [ax, ay] of [[jx - 1, jy], [jx + 1, jy], [jx, jy - 1], [jx, jy + 1]]) {
        if (ax < x0 || ay < y0 || ax >= x1 || ay >= y1) continue;
        const k = ay * W + ax;
        if (mask[k] && label[k] < 0) { label[k] = id; stack.push(k); }
      }
    }
    sizes.push(n);
  }
  return { label, sizes };
}

/** Clear every four-connected piece of `mask` smaller than `least` cells, inside the given cell bounds. Returns the cells cleared. */
export function dropSmall(mask, W, H, least, [x0, y0, x1, y1] = [0, 0, W, H]) {
  const { label, sizes } = components(mask, W, x0, y0, x1, y1);
  let dropped = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const i = y * W + x;
    if (label[i] >= 0 && sizes[label[i]] < least) { mask[i] = 0; dropped++; }
  }
  return dropped;
}

/** Clear the cells of `mask` whose centres lie within `radius` of (easting, northing). Returns the cells cleared. */
export function clearDisc(mask, cells, easting, northing, radius) {
  const { W, H, E0, N0 } = cells, cx = Math.floor(easting - E0), cy = Math.floor(N0 - northing), k = Math.ceil(radius);
  let cut = 0;
  for (let y = Math.max(0, cy - k); y <= Math.min(H - 1, cy + k); y++) for (let x = Math.max(0, cx - k); x <= Math.min(W - 1, cx + k); x++) {
    if (mask[y * W + x] && Math.hypot(E0 + x + 0.5 - easting, N0 - y - 0.5 - northing) <= radius) { mask[y * W + x] = 0; cut++; }
  }
  return cut;
}

const segmentDistance = (e, n, [ax, ay], [bx, by]) => {
  const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((e - ax) * dx + (n - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(ax + dx * t - e, ay + dy * t - n);
};

/** Clear the cells of `mask` inside a polygon or within `margin` of its rings. `inside(e, n, rings)` is the caller's polygon test. */
export function clearPolygon(mask, cells, rings, margin, inside) {
  const { W, H, E0, N0 } = cells, all = rings.flat();
  const x0 = Math.max(0, Math.floor(Math.min(...all.map(q => q[0])) - margin - E0)), x1 = Math.min(W, Math.ceil(Math.max(...all.map(q => q[0])) + margin - E0));
  const y0 = Math.max(0, Math.floor(N0 - Math.max(...all.map(q => q[1])) - margin)), y1 = Math.min(H, Math.ceil(N0 - Math.min(...all.map(q => q[1])) + margin));
  let cut = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    if (!mask[y * W + x]) continue;
    const e = E0 + x + 0.5, n = N0 - y - 0.5;
    let near = inside(e, n, rings);
    for (const ring of rings) for (let i = 1; i < ring.length && !near; i++) near = segmentDistance(e, n, ring[i - 1], ring[i]) <= margin;
    if (near) { mask[y * W + x] = 0; cut++; }
  }
  return cut;
}

/* Douglas-Peucker on an open run of points; its ends stay. */
function simplify(points, tolerance) {
  if (points.length < 3 || tolerance <= 0) return points;
  const keep = new Uint8Array(points.length), stack = [[0, points.length - 1]];
  keep[0] = keep[points.length - 1] = 1;
  while (stack.length) {
    const [a, b] = stack.pop();
    let far = -1, worst = tolerance;
    for (let i = a + 1; i < b; i++) {
      const d = segmentDistance(points[i][0], points[i][1], points[a], points[b]);
      if (d > worst) { worst = d; far = i; }
    }
    if (far >= 0) { keep[far] = 1; stack.push([a, far], [far, b]); }
  }
  return points.filter((_, i) => keep[i]);
}

/**
 * The outlines of `mask`, one set per tile of `tileMetres` (a review patch is at most 256 m a side): every
 * four-connected piece inside a tile as a polygon with its cutouts, traced on cell borders and simplified by at
 * most `simplifyMetres` with the vertices on the tile's edge held, so neighbouring tiles' pieces meet.
 *
 * It changes `mask`: cells that touch only at a corner are cleared (an outline would cross itself there), and
 * so are pieces under `sliverM2` inside one tile. What is returned is the outline of the mask as it is left.
 * Returns { tiles: [{ bbox, shapes: [{ coordinates, cellIndexes }] }], cleared }.
 */
export function outlineTiles(mask, cells, { tileMetres: T, sliverM2, simplifyMetres }) {
  const { W, H, E0, N0 } = cells, tiles = [];
  let cleared = 0;
  for (let ty = 0; ty < H; ty += T) for (let tx = 0; tx < W; tx += T) {
    const x1 = Math.min(W, tx + T), y1 = Math.min(H, ty + T);
    for (let again = true; again;) {
      again = false;
      for (let y = ty; y < y1 - 1; y++) for (let x = tx; x < x1 - 1; x++) {
        const a = mask[y * W + x], b = mask[y * W + x + 1], c = mask[(y + 1) * W + x], d = mask[(y + 1) * W + x + 1];
        if (a && d && !b && !c) { mask[y * W + x] = mask[(y + 1) * W + x + 1] = 0; cleared += 2; again = true; }
        else if (b && c && !a && !d) { mask[y * W + x + 1] = mask[(y + 1) * W + x] = 0; cleared += 2; again = true; }
      }
    }
    cleared += dropSmall(mask, W, H, sliverM2, [tx, ty, x1, y1]);
    const { label, sizes } = components(mask, W, tx, ty, x1, y1);
    if (!sizes.length) continue;
    const at = (x, y) => (x >= tx && y >= ty && x < x1 && y < y1 ? mask[y * W + x] : 0);
    /* directed border edges, the piece on their right hand: each corner has at most one edge leaving it per piece */
    const next = new Map(), owner = new Map(), key = (x, y) => y * (W + 1) + x;
    const members = sizes.map(() => []);
    for (let y = ty; y < y1; y++) for (let x = tx; x < x1; x++) {
      if (!mask[y * W + x]) continue;
      const id = label[y * W + x];
      members[id].push(y * W + x);
      const add = (ax, ay, bx, by) => { next.set(key(ax, ay), [bx, by]); owner.set(key(ax, ay), id); };
      if (!at(x, y - 1)) add(x, y, x + 1, y);
      if (!at(x + 1, y)) add(x + 1, y, x + 1, y + 1);
      if (!at(x, y + 1)) add(x + 1, y + 1, x, y + 1);
      if (!at(x - 1, y)) add(x, y + 1, x, y);
    }
    const ringsOf = new Map();
    while (next.size) {
      const [k0] = next.keys(), id = owner.get(k0), ring = [];
      let x = k0 % (W + 1), y = (k0 - x) / (W + 1);
      for (;;) { const k = key(x, y), to = next.get(k); if (!to) break; next.delete(k); ring.push([x, y]); [x, y] = to; }
      let area = 0;
      for (let i = 0; i < ring.length; i++) { const [ax, ay] = ring[i], [bx, by] = ring[(i + 1) % ring.length]; area += ax * by - bx * ay; }
      if (!ringsOf.has(id)) ringsOf.set(id, []);
      ringsOf.get(id).push({ ring, area: Math.abs(area / 2) });
    }
    const bbox = [E0 + tx, N0 - y1, E0 + x1, N0 - ty], shapes = [];
    const onEdge = ([x, y]) => x === tx || x === x1 || y === ty || y === y1;
    for (const [id, rings] of [...ringsOf].sort((a, b) => a[0] - b[0])) {
      rings.sort((a, b) => b.area - a.area);
      const shape = tolerance => rings.map(({ ring }) => {
        const corners = ring.filter((p, i) => {
          const a = ring[(i + ring.length - 1) % ring.length], b = ring[(i + 1) % ring.length];
          return (p[0] - a[0]) * (b[1] - p[1]) !== (p[1] - a[1]) * (b[0] - p[0]);
        });
        let anchors = corners.map((p, i) => (onEdge(p) ? i : -1)).filter(i => i >= 0);
        if (anchors.length < 2) {
          let far = 0;
          for (let i = 1; i < corners.length; i++) if (Math.hypot(corners[i][0] - corners[0][0], corners[i][1] - corners[0][1]) > Math.hypot(corners[far][0] - corners[0][0], corners[far][1] - corners[0][1])) far = i;
          anchors = [0, far];
        }
        const out = [];
        for (let a = 0; a < anchors.length; a++) {
          const from = anchors[a], to = anchors[(a + 1) % anchors.length], run = [];
          for (let i = from; ; i = (i + 1) % corners.length) { run.push(corners[i]); if ((i === to && run.length > 1) || run.length > corners.length + 1) break; }
          out.push(...simplify(run, tolerance).slice(0, -1));
        }
        const closedRing = out.map(([x, y]) => [E0 + x, N0 - y]);
        closedRing.push([...closedRing[0]]);
        return closedRing;
      });
      let coordinates = null;
      for (const tolerance of [simplifyMetres, simplifyMetres / 2, 0]) {
        const attempt = shape(tolerance);
        try { checkWoodlandPolygon(attempt, bbox); coordinates = attempt; break; } catch { /* a finer outline next */ }
      }
      if (!coordinates) throw Error(`no valid outline for a piece in tile ${bbox.join(', ')}`);
      shapes.push({ coordinates, cellIndexes: members[id] });
    }
    if (shapes.length) tiles.push({ bbox, shapes });
  }
  return { tiles, cleared };
}

/** The area inside a polygon's rings (outer minus cutouts), in the units of its coordinates squared. */
export function polygonArea(rings) {
  const ringArea = ring => Math.abs(ring.slice(1).reduce((sum, p, i) => sum + ring[i][0] * p[1] - p[0] * ring[i][1], 0)) / 2;
  return ringArea(rings[0]) - rings.slice(1).reduce((sum, ring) => sum + ringArea(ring), 0);
}
