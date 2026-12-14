/* The traced stones, as both modes stand them (14 December 2026, owner: "Rock with boulders"). Pure: no three.js,
   so the map draws them from the same functions as the detailed course.

   A layout's pack carries its traced stones as `rock.stones` (packages/course-pack/traced-rock.mjs), each
   [x, z, length, width, height, heading] in the layout's frame: the heading turns the stone's long axis from +x
   toward +z. tools/rock-trace.mjs measured them (the photos for where and how wide, the laser for how high where it
   measures a knob), or placed them by rule in a rock area whose measured stones fell short of its floor.

   Every stone is one of a few granite lumps, faceted as weathered granite is, chosen and toned by its own position,
   scaled to its measured size, turned to its heading and seated on the lowest ground under its rim with a fifth of
   its height below it, so the downhill side never hangs. Detaljerad 3D instances the lumps; Lätt 3D raises the same
   faces in its houses' batch. rock-stones.test.mjs holds both to these functions. */

export const ROCK_STONES = Object.freeze({
  variants: 6,
  /* below the ground, as a share of the stone's height: a stone sits in the ground, it does not rest on it */
  sink: 0.2,
  /* the rim the seat reads, as a share of the stone's half length and half width */
  rim: 0.85,
  /* granite, weathered grey, from its shaded side to its lit lichen */
  dark: Object.freeze([0.42, 0.41, 0.39]),
  light: Object.freeze([0.66, 0.65, 0.61]),
  /* each face a little lighter or darker, as a facet of granite catches the light */
  facet: 0.08,
});

const hash = (a, b, c = 0) => {
  let h = Math.imul(Math.round(a * 100) | 0, 0x27d4eb2d) ^ Math.imul(Math.round(b * 100) | 0, 0x165667b1) ^ Math.imul(c + 0x9e3779b9 | 0, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};

/** A stone as the pack carries it, by name. */
export const stoneOf = ([x, z, length, width, height, heading]) => ({ x, z, length, width, height, heading });

/** Which lump a stone is, and how light: from its own position, so both modes choose alike. */
export const stoneVariant = stone => Math.floor(hash(stone.x, stone.z, 1) * ROCK_STONES.variants) % ROCK_STONES.variants;
export const stoneTone = stone => hash(stone.x, stone.z, 2);

/* An icosahedron split once (42 corners, 80 faces), its corners pushed in and out by a few smooth lobes of the
   variant's own, its floor cut flat below the ground and its size brought to the unit box: x and z from -0.5 to
   0.5 (length and width), y from -sink to 1 (height). */
function lump(variant) {
  const t = (1 + Math.sqrt(5)) / 2;
  let corners = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]];
  let faces = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  const unit = p => { const l = Math.hypot(...p); return p.map(v => v / l); };
  corners = corners.map(unit);
  const mid = new Map();
  const split = (a, b) => {
    const key = a < b ? `${a},${b}` : `${b},${a}`;
    if (!mid.has(key)) { corners.push(unit(corners[a].map((v, i) => (v + corners[b][i]) / 2))); mid.set(key, corners.length - 1); }
    return mid.get(key);
  };
  faces = faces.flatMap(([a, b, c]) => { const ab = split(a, b), bc = split(b, c), ca = split(c, a); return [[a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]]; });
  const lobes = Array.from({ length: 5 }, (_, k) => ({ dir: unit([hash(variant, k, 3) - 0.5, hash(variant, k, 4) - 0.5, hash(variant, k, 5) - 0.5]),
    amp: (hash(variant, k, 6) - 0.4) * 0.36, sharp: 2 + hash(variant, k, 7) * 4 }));
  const pushed = corners.map(p => {
    let r = 1 + (hash(variant, p[0] * 37 + p[1] * 11, Math.round(p[2] * 53)) - 0.5) * 0.12;
    for (const { dir, amp, sharp } of lobes) r += amp * Math.max(0, p[0] * dir[0] + p[1] * dir[1] + p[2] * dir[2]) ** sharp;
    return [p[0] * r, Math.max(p[1] * r * (0.85 + hash(variant, 9) * 0.3), -0.35), p[2] * r];
  });
  const box = pushed.reduce((b, [x, y, z]) => [Math.min(b[0], x), Math.max(b[1], x), Math.min(b[2], y), Math.max(b[3], y), Math.min(b[4], z), Math.max(b[5], z)],
    [Infinity, -Infinity, Infinity, -Infinity, Infinity, -Infinity]);
  const positions = pushed.map(([x, y, z]) => [
    (x - box[0]) / (box[1] - box[0]) - 0.5,
    (y - box[2]) / (box[3] - box[2]) * (1 + ROCK_STONES.sink) - ROCK_STONES.sink,
    (z - box[4]) / (box[5] - box[4]) - 0.5,
  ]);
  return Object.freeze({ positions, faces });
}
const LUMPS = Array.from({ length: ROCK_STONES.variants }, (_, v) => lump(v));

/** A lump's corners and faces, in its unit box. */
export const stoneLump = variant => LUMPS[variant];

/** The world position of a lump's corner, for a stone standing with its foot at `seat`. */
export function stoneCorner(stone, seat, [lx, ly, lz]) {
  const c = Math.cos(stone.heading), s = Math.sin(stone.heading);
  const along = lx * stone.length, across = lz * stone.width;
  return [stone.x + along * c - across * s, seat + ly * stone.height, stone.z + along * s + across * c];
}

/** Where a stone's foot stands: the lowest ground under its centre and round its rim. */
export function stoneSeat(stone, heightAt) {
  let lowest = heightAt(stone.x, stone.z);
  const c = Math.cos(stone.heading), s = Math.sin(stone.heading);
  for (let k = 0; k < 8; k++) {
    const a = k / 8 * Math.PI * 2;
    const along = Math.cos(a) * stone.length / 2 * ROCK_STONES.rim, across = Math.sin(a) * stone.width / 2 * ROCK_STONES.rim;
    const h = heightAt(stone.x + along * c - across * s, stone.z + along * s + across * c);
    if (Number.isFinite(h) && !(h >= lowest)) lowest = h;
  }
  return lowest;
}

/** A stone's colour: granite between its dark and light, by its tone. */
export function stoneColour(stone) {
  const t = 0.25 + 0.75 * stoneTone(stone);
  return ROCK_STONES.dark.map((d, i) => d + (ROCK_STONES.light[i] - d) * t);
}

/** A stone's faces, each with its corners (x, height above `seat`, z), its normal and its colour, for the map. */
export function stoneFaces(stone, seat) {
  const { positions, faces } = stoneLump(stoneVariant(stone));
  const base = stoneColour(stone);
  return faces.map(([a, b, c], f) => {
    const corners = [a, b, c].map(i => { const [x, y, z] = stoneCorner(stone, seat, positions[i]); return [x, y - seat, z]; });
    const u = corners[1].map((v, i) => v - corners[0][i]), w = corners[2].map((v, i) => v - corners[0][i]);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const length = Math.hypot(...n) || 1;
    const shade = 1 + (hash(stone.x + f, stone.z, 8) - 0.5) * 2 * ROCK_STONES.facet;
    return { corners, normal: n.map(v => v / length), colour: base.map(v => Math.min(1, v * shade)) };
  });
}
