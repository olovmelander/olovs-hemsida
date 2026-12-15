/* THE TOUR TURF (3 November, owner request: "the grass like EA Sports PGA Tour
   2K25, absolutely stunning on the tees, the green, the rough, the fairways and
   every other ground: the moss, the gravel, the roads"). The class-SDF ground
   (ground-material-core.mjs) painted each surface as its colour, its metre-wide
   clumps and blotches and soft stripes; this lays the turf's own grain over
   that, from the turf detail texture (turf-detail.mjs):

   - every class takes its material's channel: the mown cuts the laid blades,
     turned onto each hole's own mowing so the grain runs with the stripes; the
     rough, the forest floor's moss, the heath and the wetland the wild blades;
     sand and the shore the grain; paths and gravel the pebbles; asphalt the
     fine aggregate, dirt and rock a quieter stone;
   - a bright blade is a little warmer and a dark gap a little cooler, as lit
     grass is; a third, coarser tap breaks the repeat at mid distance;
   - the same values are the ground's height for a bump: the terrain's normal
     is perturbed by the grain's slope (from its screen derivatives, the
     unparametrised bump of Mikkelsen 2010), so a low sun picks out the
     blades, the pebbles and the rake;
   - all of it fades by the pixel's footprint (the texture's own mips take it
     to its mean before then), so far ground keeps its tone and never shimmers.

   The stripes are stronger and depend on where you stand (turf-look's
   `stripes` and `flipStripes`): a pass laid away from you shows the blades'
   lit backs and one laid toward you their shaded faces, so looking back down
   the hole the light and dark passes swap, as on any mown course.
   ?turf=painted is the before, for this and the finish (material.js). */
import {
  cameraPosition, positionWorld, mix, abs, cross, dFdx, dFdy, dot, float, fwidth, normalize, oneMinus, positionView, sign, smoothstep, texture, vec2, vec3,
} from 'three/tsl';
import { SURFACE } from './surface.js';

const S = SURFACE;
export const TURF_LOOK = Object.freeze({
  /* the texture's repeat on the ground, metres: the mown blades', the world taps' and the coarse tap's */
  tiles: Object.freeze({ mown: 0.85, world: 1.5, mid: 6.1 }),
  /* each class: its channel, its display amplitude either side of its tone, and its bump's height, metres */
  classes: Object.freeze({
    [S.FAIRWAY]: Object.freeze(['r', 0.17, 0.0035]),
    [S.SEMI]: Object.freeze(['r', 0.15, 0.004]),
    [S.TEE]: Object.freeze(['r', 0.17, 0.0035]),
    [S.FRINGE]: Object.freeze(['r', 0.12, 0.003]),
    [S.GREEN]: Object.freeze(['r', 0.07, 0.0012]),
    [S.ROUGH]: Object.freeze(['g', 0.2, 0.008]),
    [S.FOREST]: Object.freeze(['g', 0.24, 0.008]),
    [S.HEATH]: Object.freeze(['g', 0.2, 0.007]),
    [S.WETLAND]: Object.freeze(['g', 0.18, 0.007]),
    [S.SAND]: Object.freeze(['a', 0.12, 0.002]),
    [S.SHORE]: Object.freeze(['a', 0.12, 0.002]),
    [S.WASTE]: Object.freeze(['a', 0.14, 0.0025]),
    [S.PATH]: Object.freeze(['b', 0.30, 0.009]),
    [S.GRAVEL]: Object.freeze(['b', 0.34, 0.0095]),
    [S.DIRT]: Object.freeze(['b', 0.18, 0.005]),
    [S.ROCK]: Object.freeze(['b', 0.24, 0.008]),
    [S.MUD]: Object.freeze(['a', 0.12, 0.003]),
    [S.ASPHALT]: Object.freeze(['a', 0.22, 0.003]),
  }),
  /* the classes that are turf: the coarse tap's variation and the warm blades */
  turf: Object.freeze([S.FAIRWAY, S.SEMI, S.TEE, S.FRINGE, S.GREEN, S.ROUGH, S.FOREST, S.HEATH, S.WETLAND]),
  /* the coarse tap's display amplitude, and how much warmer a bright blade is (a dark one cooler) */
  mid: 0.06, warm: Object.freeze([1.12, 1, 0.72]),
  /* whole while a pixel's footprint is under fade[0] metres, gone past fade[1] */
  fade: Object.freeze([0.035, 0.24]),
  /* THE TOUR GRADE: each class's colour, multiplied in linear light, toward photorealistic EA Sports
     PGA Tour broadcast turf: natural warm-olive-emerald fairways & tees (never pale sage and never
     neon Astroturf), velvety cool-emerald putting greens, rich deep Nordic rough & dark earthy forest
     floor, warm crushed-granite gravel/paths, and weathered dark charcoal asphalt.
     The ground and the blades round the ball take the same grade, so a blade keeps its root's colour. */
  grade: Object.freeze({
    [S.FAIRWAY]: Object.freeze([1.04, 0.90, 0.77]), [S.TEE]: Object.freeze([1.02, 0.89, 0.77]),
    [S.SEMI]: Object.freeze([0.92, 0.85, 0.66]), [S.FRINGE]: Object.freeze([1.02, 0.88, 0.75]),
    [S.GREEN]: Object.freeze([1.10, 0.91, 0.79]), [S.ROUGH]: Object.freeze([0.78, 0.80, 0.60]),
    [S.FOREST]: Object.freeze([0.72, 0.70, 0.56]), [S.HEATH]: Object.freeze([0.94, 0.82, 0.62]),
    [S.WETLAND]: Object.freeze([0.74, 0.78, 0.60]),
    /* the hard ground: warm Nordic crushed stone, darker rich earth, weathered charcoal asphalt */
    [S.PATH]: Object.freeze([0.76, 0.71, 0.63]), [S.GRAVEL]: Object.freeze([0.76, 0.71, 0.63]),
    [S.DIRT]: Object.freeze([0.78, 0.68, 0.55]), [S.ASPHALT]: Object.freeze([0.44, 0.46, 0.49]),
  }),
  /* THE ROUGH AS A MAT (owner, from the tee: "I want a realistic dense mat of grass"). Past a few
     metres dense grass is not blades but a velvet: seen from above you look down into the shaded
     roots and it is rich dark green; seen low across it you see the lit blade sides without bleaching. */
  wild: Object.freeze([S.ROUGH, S.FOREST, S.HEATH, S.WETLAND]),
  velvet: Object.freeze([0.76, 1.04]), velvetTip: Object.freeze([1.02, 1.05, 0.74]),
  /* the stripes' display amplitude either side, per class (crisp broadcast mowing contrast) */
  stripes: Object.freeze({ [S.FAIRWAY]: 0.074, [S.SEMI]: 0.036, [S.GREEN]: 0.044, [S.FRINGE]: 0.032, [S.TEE]: 0.056 }),
});

/** A class's tour grade (linear RGB multipliers), or null where it has none. */
export const tourGradeOf = sid => TURF_LOOK.grade[sid] ?? null;

/** How a pass's tone turns with where you stand: +1 looking along `bearing`, -1 against it, 0 square across. */
export function flipStripes(toCameraXZ, bearing) {
  const facing = dot(toCameraXZ, bearing);
  return facing.div(abs(facing).max(0.12)).clamp(-1, 1);
}

/**
 * The turf's grain over `litBase`: `{ litBase, normal }`.
 * - `classes`, `weights`: the ground's classes and their weights at the pixel;
 * - `wp`: the world position (x, z); `dir`: the hole's mowing bearing (unit vec2) or null;
 * - `detail`: the turf detail texture; `normal`: the terrain's view-space normal; `display`: the finish's tone exponent.
 */
export function tourTurf({ classes, weights, wp, dir = null, detail, normal, display, strength = float(1) }) {
  const T = TURF_LOOK;
  const along = dir ? wp.dot(dir) : wp.x, across = dir ? wp.y.mul(dir.x).sub(wp.x.mul(dir.y)) : wp.y;
  const mown = texture(detail, vec2(along, across).div(T.tiles.mown));
  /* the world tap turned off the axes (as the ground's near tap is), so its repeat lines up with nothing */
  const world = texture(detail, vec2(wp.x.mul(0.8).sub(wp.y.mul(0.6)), wp.x.mul(0.6).add(wp.y.mul(0.8))).div(T.tiles.world));
  const mid = texture(detail, wp.div(T.tiles.mid).add(vec2(0.31, 0.77)));
  const channel = { r: mown.r, g: world.g, b: world.b, a: world.a };
  let grain = float(0), height = float(0), turfShare = float(0), wildShare = float(0);
  classes.forEach((sid, index) => {
    const spec = T.classes[sid];
    if (spec) {
      const v = channel[spec[0]].sub(0.5).mul(2);
      grain = grain.add(weights[index].mul(v.mul(spec[1])));
      height = height.add(weights[index].mul(v.mul(spec[2])));
    }
    if (T.turf.includes(sid)) turfShare = turfShare.add(weights[index]);
    if (T.wild.includes(sid)) wildShare = wildShare.add(weights[index]);
  });
  const footprint = fwidth(wp).length();
  const near = oneMinus(smoothstep(T.fade[0], T.fade[1], footprint)).mul(strength);
  const coarse = mid.r.add(mid.g).sub(1).mul(T.mid).mul(turfShare).mul(strength);
  const lift = grain.mul(near).add(coarse).mul(display);
  /* a bright blade warmer, a dark gap cooler: the warmth only on turf */
  const warmth = vec3(1).add(vec3(...T.warm).sub(1).mul(turfShare));
  /* the velvet: how low the eye looks across this ground (0 straight down, 1 along it) */
  const fromEye = positionWorld.sub(cameraPosition).normalize();
  const lowView = smoothstep(0.15, 0.9, float(1).sub(fromEye.y.abs()));
  const velvet = mix(vec3(T.velvet[0]), vec3(...T.velvetTip).mul(T.velvet[1]), lowView);
  const lit = vec3(1).add(warmth.mul(lift)).mul(mix(vec3(1), velvet, wildShare.mul(strength)));
  /* THE BUMP: the grain's height, perturbing the terrain's own normal (in view space) by its screen slope */
  const h = height.mul(near);
  const dpdx = dFdx(positionView), dpdy = dFdy(positionView);
  const N = normalize(normal);
  const r1 = cross(dpdy, N), r2 = cross(N, dpdx);
  const det = dot(dpdx, r1);
  const grad = r1.mul(dFdx(h)).add(r2.mul(dFdy(h))).mul(sign(det));
  const bumped = normalize(abs(det).max(1e-12).mul(N).sub(grad));
  return { lit, normal: bumped, turfShare, wildShare };
}
