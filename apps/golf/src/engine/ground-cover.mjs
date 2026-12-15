/* The ground cover's own rules (main.js: the tussocks, the mown edge's clumps,
   the reeds, the bushes and the stones). docs/visual-ground-2026-09-26.md */
import { vec2, vec3, mix, normalize, faceDirection, normalWorldGeometry, cameraViewMatrix,
  transformNormalByViewMatrix } from 'three/tsl';
import { paintedSeason, paintedTurfStrength } from './painted-world-lighting.mjs';
import { SEASON_OCHRE } from './material.js';

const TAU = Math.PI * 2;

/* THE BLADES, as they were drawn: positions, and the normals they were given. */
/* a tussock: three splayed blades, wide at the base, leaning out, meeting at a tip */
export function tussockBlades() {
  const positions = [], normals = [];
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * TAU + 0.4, c = Math.cos(a), sn = Math.sin(a);
    positions.push(c * 0.14, 0, sn * 0.14, -sn * 0.12, 0, c * 0.12, c * 0.24, 0.30, sn * 0.24);
    for (let k = 0; k < 3; k++) normals.push(-sn, 0.55, c);
  }
  return { positions, normals };
}
/* THE TOUR TUSSOCK (turf-look.mjs, 3 November): the tussock above is three triangles 26 cm
   wide, which read up close as paper fans. A tussock is a clump of narrow blades: fourteen,
   each 2-3 cm wide at its root, 25-45 cm tall, leaning out from a tight crown at their own
   angles, some bent further over. Fixed (no randomness), so every boot draws the same clump. */
export function tourTussockBlades(count = 14) {
  const positions = [], normals = [];
  for (let b = 0; b < count; b++) {
    const a = b * 2.39996 + 0.3, c = Math.cos(a), sn = Math.sin(a);
    const step = (b * 7919) % 97 / 97, step2 = (b * 104729) % 89 / 89;
    const r = 0.015 + 0.03 * step, half = 0.0035 + 0.003 * step2;
    const tall = 0.25 + 0.2 * step2, lean = 0.06 + 0.16 * step;
    /* a blade: its root across its facing, its tip leaning out */
    positions.push(c * r - sn * half, 0, sn * r + c * half, c * r + sn * half, 0, sn * r - c * half,
      c * (r + lean), tall * (1 - 0.25 * step), sn * (r + lean));
    for (let k = 0; k < 3; k++) normals.push(c * 0.5, 0.75, sn * 0.5);
  }
  return { positions, normals };
}
/* a reed cluster: nine slender, natural lakeside reed stalks (6-9 cm wide, 1.2-2.1 m tall)
   fanning gently outward instead of three massive 60 cm dark triangles.
   Keeps the legacy normal sign (facing(n, face) < 0 before bladeNormalsFront, n.y > 0). */
export function reedBlades() {
  const positions = [], normals = [];
  const count = 9;
  for (let k = 0; k < count; k++) {
    const a = k * 2.39996 + 0.55;
    const c2 = Math.cos(a), s2 = Math.sin(a);
    const step = ((k * 7919) % 97) / 97;
    const step2 = ((k * 104729) % 89) / 89;
    const ox = c2 * (0.04 + 0.14 * step), oz = s2 * (0.04 + 0.14 * step);
    const half = 0.032 + 0.018 * step2;
    const tall = 1.25 + 0.85 * step;
    const lean = 0.14 + 0.24 * step2;
    /* base edges along (+c2, +s2) to (-c2, -s2), tip leaning outward */
    positions.push(
      ox + c2 * half, 0, oz + s2 * half,
      ox - c2 * half, 0, oz - s2 * half,
      ox + c2 * lean - s2 * 0.06, tall, oz + s2 * lean + c2 * 0.06,
    );
    for (let q = 0; q < 3; q++) normals.push(-s2, 0.25, c2);
  }
  return { positions, normals };
}
/* the mown edge's clump: five narrow blades of the rough's own green */
export function clumpBlades() {
  const positions = [], normals = [];
  for (let b = 0; b < 5; b++) {
    const a = b / 5 * TAU + 0.3, c = Math.cos(a), sn = Math.sin(a);
    const r = 0.04, half = 0.03, lean = 0.07 + (b % 3) * 0.035, tall = 0.17 + ((b * 7) % 5) * 0.025;
    positions.push(c * r - sn * half, 0, sn * r + c * half, c * r + sn * half, 0, sn * r - c * half, c * (r + lean), tall, sn * (r + lean));
    for (let k = 0; k < 3; k++) normals.push(c * 0.45, 0.8, sn * 0.45);
  }
  return { positions, normals };
}

/* THE BLADE'S LIGHT. A blade is one triangle drawn from both sides, and three
   turns a back face's normal round -- its tilt toward the sky with it -- so a
   tussock, clump or reed seen from behind its front face was lit as ground
   facing down. The tussocks' and reeds' normals also lay behind their front
   faces, so the side seen from the front was lit from behind: on both faces
   the normal pointed away from the eye, and a blade went dark with the sun at
   the viewer's back. A blade is lit by the tilt it was given, always toward
   the sky, and its sideways facing turned to the side that is seen. The
   geometry's normals must lie on the front face's side (bladeNormalsFront). */
export function seenBladeNormal() {
  const n = normalWorldGeometry;
  const side = vec2(n.x, n.z).mul(faceDirection);
  /* normalNode is read in view space, and bypasses three's back-face turn */
  return transformNormalByViewMatrix(normalize(vec3(side.x, n.y.abs(), side.y)), cameraViewMatrix);
}

/* the same blade normals, turned to the front face's side: [x, y, z] -> [-x, y, -z] */
export const bladeNormalsFront = normals => normals.map((v, i) => (i % 3 === 1 ? v : -v));

/* THE COLOURS AS THEY WERE TUNED. The tussocks', bushes' and clumps' colours
   mix along a smooth channel of the ground's detail texture, and they were
   chosen by eye while that texture went through a 2D canvas (until 24
   September), whose premultiplied alpha cleared a third of its texels and
   crushed the rest: its blue channel averaged 0.303 where the texture holds
   0.471, its green 0.334 against 0.513 (measured over the whole texture,
   ground-cover.test.mjs). Read cleanly, every tussock went mustard. The mixes
   take this share of the channel, which puts their mean where it was tuned,
   now without the speckle. */
export const COVER_TUNED_SHARE = 0.65;

/* THE GRASS ON THE GRASS. What grows in the rough takes the finish's grass
   terms as the rough under it does (material.js paintedGround): the light's
   grass strength -- Dag and Sommar hold their ground at 0.85-0.87 -- and
   autumn's ochre, without which the mown edge's fringe stayed a green band
   along the ochre rough in Höst. */
export function grassCover(colour) {
  return colour.mul(mix(vec3(1), vec3(...SEASON_OCHRE), paintedSeason)).mul(paintedTurfStrength);
}

/* SEATED ON THE LOWEST GROUND UNDER IT. A stone or bush was set at its
   centre's height, and the big stones stand on the steepest ground (their
   odds climb with the slope), so the downhill side of a boulder two metres
   across hung in the air. The lowest of the centre and six points round the
   rim, less the sink it was given at its centre. */
export function seatHeight(heightAt, x, z, radius, centre = heightAt(x, z)) {
  let lowest = centre;
  for (let k = 0; k < 6; k++) {
    const a = k / 6 * Math.PI * 2;
    lowest = Math.min(lowest, heightAt(x + Math.cos(a) * radius, z + Math.sin(a) * radius));
  }
  return lowest;
}
/* how far out the rim is sampled, per unit of the instance's scale: inside
   each shape's footprint (a stone's dodecahedron is 0.5 across the long
   way, a bush's icosahedron 0.62) */
export const SEAT_RIM = Object.freeze({ stone: 0.45, bush: 0.5 });

/* REEDS AT EVERY LAKE AND POND, EACH AT ITS OWN LEVEL. The reed scan took the
   first lake the pack lists and held every candidate to ITS level: reeds
   fringed that lake, and any other water whose shore lay at its height -- a
   river at its mouth, a ditch beside it -- and nothing else: Puttom's other
   three lakes, at 51-63 m where the first stands at 67, and every pond at
   another height had none. main.js keeps that rule and adds this one, so
   nothing that stood is lost: a reed also stands where the ground lies at the
   level of a lake or pond within `reach` metres of it -- the reach of the
   scan's own shore field (main.js SHORE: a 6 m grid, the cell on the shore and
   the next) -- from `below` under its level (0.22 m on a shore, 0.42 m in a
   silt flat's bed) to 0.2 m over it. Lakes, ponds and the surroundings' water
   count; streams, whose level runs with them, do not, nor the sea: an open
   shore has none. `waters` are water index records near the candidate ({ ring,
   level, stream, isSea }); `signedDistance(x, z, ring, cutoff)` is negative
   inside and exact up to the cutoff (ring-index.mjs ringSDIndexed). */
export const REED_LAKE_REACH = 15, REED_ABOVE_METRES = 0.2;
export function reedWaterAt(waters, x, z, h, below, signedDistance, { reach = REED_LAKE_REACH, excluded = () => false } = {}) {
  for (const q of waters) {
    if (q.stream || q.isSea || excluded(q) || !(h >= q.level - below && h <= q.level + REED_ABOVE_METRES)) continue;
    if (signedDistance(x, z, q.ring, reach) < reach) return true;
  }
  return false;
}

/* REEDS STAND ON THE BANK (27 November 2026, Bro Hof's blind review: "dark spikes stand up
   out of the open water", Stadium 7, 11 and 15). The level tests above read the ground, and
   a pond flown full is ground at its own level all the way across: the scan's shore field
   reaches a 6 m cell on both sides of an outline, so reeds stood up to 17 m out in open
   water where the 2025 photo shows mown banks (Stadium: 1,120 of 13,023 reeds 4 m or more
   inside an outline; Puttom 368 of 4,135, against its sketched rings). A reed now stands in
   still water only where a mapped bed puts it -- a silt flat's shallows, a mapped wetland
   (main.js) -- and elsewhere on the bank: never inside a lake's, pond's or the sea's
   outline, and an island the outline holds (`innerRings`) is bank. `waters` are water
   index records ({ ring, innerRings, stream }); `inside(x, z, ring)` is the crossing test.
   ?reedbank=0 is the before. */
export function inStillWater(waters, x, z, inside) {
  for (const q of waters) {
    if (q.stream || !(q.ring?.length >= 3) || !inside(x, z, q.ring)) continue;
    if ((q.innerRings ?? []).some(island => island?.length >= 3 && inside(x, z, island))) continue;
    return true;
  }
  return false;
}

/* NO REEDS ON A MOWN BANK (27 November 2026, the owner, for Bro Hof). The reed scan reads the ground's
   level, not its turf, so it fringed course ponds whose banks the photo shows mown to the water. A ground
   names those waters in its scenery module (`mownBanks`: each water's id, for the record, a point inside
   its outline, since the pack keeps no ids, and, where the bank is mown only in part, the `stretch` of
   ground where it is), judged one water at a time on its photo; a lake's natural shore and a pond with a
   reed belt are not named. A reed belongs to the still water whose outline (or island) is nearest within
   `reach`, and does not stand on that water's mown bank. Mapped beds keep theirs (main.js).
   ?mownbanks=0 is the before. */

/** The water records a ground's `mownBanks` names, each with the stretches its bank is mown in (true: all of it).
    Returns { marked: Map(record -> true | [ring]), missed: [ids whose point no outline holds] }. */
export function mownBankWaters(waters, banks, inside) {
  const marked = new Map(), missed = [];
  for (const bank of banks ?? []) {
    const [x, z] = bank.at;
    const q = waters.find(w => !w.stream && w.ring?.length >= 3 && inside(x, z, w.ring)
      && !(w.innerRings ?? []).some(island => island?.length >= 3 && inside(x, z, island)));
    if (!q) { missed.push(bank.id); continue; }
    const before = marked.get(q);
    if (!bank.stretch) marked.set(q, true);
    else if (before !== true) marked.set(q, [...(before ?? []), bank.stretch]);
  }
  return { marked, missed };
}

/** Whether a reed stands on a mown bank: the still water nearest it (within `reach`) has one there. `waters` are
    water index records ({ ring, innerRings, stream, mownBank: true | [ring] }); `signedDistance(x, z, ring, cutoff)`
    is exact up to the cutoff, `inside(x, z, ring)` the crossing test. */
export function onMownBank(waters, x, z, signedDistance, inside, { reach = REED_LAKE_REACH } = {}) {
  let nearest = null, best = reach;
  for (const q of waters) {
    if (q.stream || !(q.ring?.length >= 3)) continue;
    for (const ring of [q.ring, ...(q.innerRings ?? [])]) {
      if (!(ring?.length >= 3)) continue;
      const d = Math.abs(signedDistance(x, z, ring, reach));
      if (d < best) { best = d; nearest = q; }
    }
  }
  const mown = nearest?.mownBank;
  return mown === true || (Array.isArray(mown) && mown.some(stretch => inside(x, z, stretch)));
}
