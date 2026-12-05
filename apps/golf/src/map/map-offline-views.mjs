/* The views a saved course has to draw with no signal, and the tiles they ask for.

   A hole's own 1 m tiles are not what its views draw. The tile chooser
   (map-lod.mjs) picks tiles by what lands on screen, so a hole view reaches a
   neighbouring 1 m tile at its edge, coarser tiles past the green, and the
   overview the near side of the ground in front of the course; the trees
   (map-tiles.mjs forest) are asked for over every 1 m tile in view. Those are
   found here the way the map finds them: each view a golfer can reach is framed
   as map-session.js frames it, and the chooser is run on it until everything it
   asked for has arrived. Pure and on the CPU, so a course's saved set is the
   same on every phone and is tested without a browser (map-offline-views.test.mjs).

   The framing is copied from map-session.js (frameHole, frameGreen, frameCourse,
   QUICK_VIEWS, GREEN_TILT, COURSE_TILT, TREE_REACH, the relief and the pixel
   ratio); the test reads those there, so a change on either side fails it. A hole's
   room above its flag is the one function both call (map-camera.mjs fitWithFlagRoom). */
import { createCamera, fitWithFlagRoom } from './map-camera.mjs';
import { sampleTile } from './map-height.mjs';
import { forestInView, frustumPlanes, selectPatches, TILE_SAMPLES } from './map-lod.mjs';
import { bearingOf, principalBearing } from './map-measure.mjs';

export const VIEW_FRAMING = Object.freeze({
  /* QUICK_VIEWS (Hela hålet, Ovanifrån), GREEN_TILT and COURSE_TILT */
  tilt: Object.freeze({ hole: 0.9, above: 0.06, green: 0.89, course: 0.72 }),
  /* a hole view keeps 150 m with a player on the course, 200 m without */
  minDistance: Object.freeze({ hole: 200, onCourse: 150, green: 60, course: 400 }),
  /* createCamera's distance, which the first view of a visit is framed from */
  openingDistance: 1000,
  /* how far the saved set frames the first phone's hole views over and under the root
     tile's ground: the map frames on the finer ground once a hole's own tiles are in,
     and the root tile stands within about 1.5 to 4 m of it at the 1st and 99th
     percentiles of the holes' points (5 December) */
  groundSlack: 3,
  /* the map's relief (state.exaggeration) and its sharpest pixel ratio (QUALITY_STEPS[0]) */
  relief: 2,
  pixelRatio: 2,
  /* TREE_REACH at the first quality step */
  treeReach: Object.freeze({ perDistance: 12, most: 12000 }),
});

/* The phones a course is framed on. The room the map's bars leave a framed view is
   insets() in map-session.js: on a phone the hole bar above, the dock below and the
   green and wind buttons on the right, and on a phone with a notch the safe areas
   too (47 px above, 34 px below). The first is the phone the whole round is framed
   on; the others take the widest hole views and the overview, which move most with
   a phone's shape. A passing message raises the dock by 45 px. */
const PLAIN = Object.freeze({ top: 70, bottom: 70, left: 12, right: 126 });
const NOTCH = Object.freeze({ top: 117, bottom: 104, left: 12, right: 126 });
export const OFFLINE_SCREENS = Object.freeze([
  { width: 412, height: 915, insets: PLAIN },
  { width: 360, height: 780, insets: PLAIN },
  { width: 375, height: 667, insets: PLAIN },
  { width: 390, height: 844, insets: NOTCH },
  { width: 430, height: 932, insets: NOTCH },
].map(Object.freeze));
export const OFFLINE_SCREEN = OFFLINE_SCREENS[0];
const MESSAGE_PIXELS = 45;
/* The pixel ratios of the map's quality steps on a phone (QUALITY_STEPS) */
const PHONE_PIXEL_RATIOS = Object.freeze([2, 1.6, 1.3]);

/* Where a golfer stands for a reframe as they walk: the follow mode reframes every
   5 m (REFRAME_METRES); these steps down the hole give the same tiles. */
export const WALK_STEP_METRES = 25;

/* The ground under the views, from the root tile alone: it is in memory whenever the
   map is, and the same file everywhere, so the framing does not depend on what else
   happens to be loaded. */
export function rootGround(root) {
  const heights = root?.decoded?.heights;
  if (!heights) return () => 0;
  return (x, z) => sampleTile(heights, (x - root.x0) / root.size, (z - root.z0) / root.size, TILE_SAMPLES);
}

/* Points a step apart down a hole's line, past the tee and up to the middle of the green. */
export function walkPoints(line, step = WALK_STEP_METRES) {
  const points = [];
  for (let i = 0; i + 1 < line.length; i++) {
    const [a, b] = [line[i], line[i + 1]];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (let along = step; along < length; along += step) {
      points.push([a[0] + (b[0] - a[0]) * along / length, a[1] + (b[1] - a[1]) * along / length]);
    }
  }
  points.push(line.at(-1));
  return points;
}

/* One framed view, as the session's frame functions place the camera. */
export function frameView({ course, hole, kind, from, source = 'tee', minDistance, screen = OFFLINE_SCREEN,
  relief = VIEW_FRAMING.relief, groundAt, before = VIEW_FRAMING.openingDistance }) {
  const camera = createCamera();
  Object.assign(camera.state, { width: screen.width, height: screen.height, distance: before });
  camera.update();
  const shown = (x, z) => groundAt(x, z) * relief;
  const lifted = point => [point[0], shown(point[0], point[1]), point[1]];
  const { tilt } = VIEW_FRAMING;
  if (kind === 'course') {
    const points = course.holes.flatMap(each => [each.line[0], each.green.c]);
    camera.fit(points.map(lifted), { bearing: principalBearing(points), tilt: tilt.course, insets: screen.insets, minDistance: VIEW_FRAMING.minDistance.course, pivot: shown });
  } else if (kind === 'green') {
    const points = [...hole.green.ring, hole.green.c].map(lifted);
    camera.fit(points, { bearing: bearingOf(from, hole.green.c), tilt: tilt.green, insets: screen.insets, minDistance: VIEW_FRAMING.minDistance.green, pivot: shown });
  } else {
    const rest = source === 'tee' ? [from, ...hole.line.slice(1)] : [from];
    /* and the fairway still to play, which frames a dogleg's outer edge */
    const ahead = Math.hypot(from[0] - hole.green.c[0], from[1] - hole.green.c[1]) + 10;
    const fairway = (hole.fairways ?? []).flatMap(ring => ring.filter((p, i) => i % 4 === 0
      && Math.hypot(p[0] - hole.green.c[0], p[1] - hole.green.c[1]) < ahead));
    const points = [...rest, ...fairway, ...hole.green.ring.filter((_, i) => i % 3 === 0), hole.green.c].map(lifted);
    fitWithFlagRoom(camera, points, room => [hole.pin[0], shown(hole.pin[0], hole.pin[1]) + room, hole.pin[1]],
      { bearing: bearingOf(from, hole.green.c), tilt: tilt[kind], insets: screen.insets, minDistance, pivot: shown });
  }
  return camera;
}

/* Every view a golfer reaches on a hole with the map's own buttons and the follow
   mode, and the overview. On the first phone: from each tee, Hela hålet and Ovanifrån
   as the map opens on them and once the golfer is on the course; walking down the hole,
   the same from where the player stands, each also on the root tile's ground lifted and
   lowered by `groundSlack`; and the green, played from each of those places. A hole is framed alike wherever the camera came from (fitWithFlagRoom), the
   overview included. On every phone: the widest of those, as the map opens on a hole,
   and the overview with and without a message, at each quality step.
   Yields { camera, pixelRatio, relief }, as viewTiles takes them. */
export function* courseViews(course, { groundAt, screens = OFFLINE_SCREENS, relief = VIEW_FRAMING.relief } = {}) {
  const { minDistance, pixelRatio, groundSlack } = VIEW_FRAMING;
  const view = camera => ({ camera, pixelRatio, relief });
  const grounds = [groundAt, (x, z) => groundAt(x, z) + groundSlack, (x, z) => groundAt(x, z) - groundSlack];
  for (const [index, screen] of screens.entries()) {
    const base = { course, screen, relief, groundAt };
    for (const bottom of [screen.insets.bottom, screen.insets.bottom + MESSAGE_PIXELS]) {
      const overview = frameView({ ...base, screen: { ...screen, insets: { ...screen.insets, bottom } }, kind: 'course' });
      for (const ratio of PHONE_PIXEL_RATIOS) yield { camera: overview, pixelRatio: ratio, relief };
    }
    for (const hole of course.holes) {
      const tees = hole.tees.length ? hole.tees.map(tee => tee.point) : [hole.line[0]];
      for (const from of tees) {
        for (const kind of ['hole', 'above']) {
          const fromTee = { ...base, hole, kind, from, source: 'tee', minDistance: minDistance.hole };
          yield view(frameView(fromTee));
          if (index) continue;
          for (const [i, ground] of grounds.entries()) {
            if (i) yield view(frameView({ ...fromTee, groundAt: ground }));
            yield view(frameView({ ...fromTee, groundAt: ground, minDistance: minDistance.onCourse }));
          }
        }
      }
      if (index) continue;
      for (const from of [...tees, ...walkPoints(hole.line)]) {
        for (const kind of ['hole', 'above']) {
          const walking = { ...base, hole, kind, from, source: 'gps', minDistance: minDistance.onCourse };
          for (const ground of grounds) yield view(frameView({ ...walking, groundAt: ground }));
        }
        yield view(frameView({ ...base, hole, kind: 'green', from }));
      }
    }
  }
}

/* The tiles one view asks for, as the map streams them: every tile the chooser wants,
   until all it wanted has arrived; and the 1 m tiles whose trees the forest asks for
   (map-tiles.mjs forest), before any of them is planted. A hole view also asks for
   its own hole's trees at any distance; those are saved with the hole. */
export function viewTiles({ root, metreTiles, camera, relief = VIEW_FRAMING.relief, pixelRatio = VIEW_FRAMING.pixelRatio }, into = { ground: new Set(), trees: new Set() }) {
  const { eye, clip, pixelsPerRadian } = camera.derived;
  const planes = frustumPlanes(clip);
  const arrived = new Set();
  for (let round = 0; round < 64; round++) {
    const { wanted } = selectPatches({ root, isReady: node => arrived.has(node), eye, planes, pixelsPerRadian: pixelsPerRadian * pixelRatio, exaggeration: relief });
    if (!wanted.length) break;
    for (const { node } of wanted) { arrived.add(node); into.ground.add(node); }
  }
  const { distance } = camera.state;
  const reach = Math.min(Math.max(distance * VIEW_FRAMING.treeReach.perDistance, pixelsPerRadian * pixelRatio / 2.6), VIEW_FRAMING.treeReach.most);
  for (const node of metreTiles) {
    const away = Math.hypot(node.x0 + node.size / 2 - eye[0], node.z0 + node.size / 2 - eye[2]) - node.size;
    if (away > reach) continue;
    /* The crown allowance a tile has before its trees are planted. */
    const unplanted = { x0: node.x0, z0: node.z0, size: node.size, minY: node.minY, maxY: node.maxY };
    if (forestInView(unplanted, planes, relief)) into.trees.add(node);
  }
  return into;
}
