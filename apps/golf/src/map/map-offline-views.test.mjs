/* A saved course draws every hole with no signal: the tiles its views ask for are
   the tiles it saved. Run on the published courses, without a browser. */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseChunkEnvelope } from '../../../../packages/course-v2/chunk.mjs';
import { createCamera } from './map-camera.mjs';
import { buildMapCourse } from './map-course.mjs';
import { offlineFiles, offlineTiles } from './map-field.mjs';
import { decodeTileHeights, sampleTile } from './map-height.mjs';
import { buildTileTree, TILE_SAMPLES } from './map-lod.mjs';
import { frameView, OFFLINE_SCREEN, OFFLINE_SCREENS, rootGround, VIEW_FRAMING, viewTiles, WALK_STEP_METRES, walkPoints } from './map-offline-views.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.resolve(HERE, '../../public');
const readJson = relative => JSON.parse(fs.readFileSync(path.join(PUBLIC, relative), 'utf8'));
const packs = readJson('courses/index.json').courses;
const index = readJson('courses/v2-index.json').courses;

function courseFor(slug) {
  const meta = packs.find(entry => entry.slug === slug);
  const course = readJson(index.find(item => item.slug === slug).manifest.url);
  const ground = readJson(course.groundManifest.url);
  const bytes = fs.readFileSync(path.join(PUBLIC, meta.packUrl));
  const headerBytes = bytes.readUInt32LE(4);
  const header = JSON.parse(bytes.subarray(8, 8 + headerBytes).toString('utf8'));
  const start = 8 + headerBytes + header.HF0.bytes + header.HF1.bytes;
  const vectors = JSON.parse(zlib.inflateRawSync(bytes.subarray(start, start + header.VEC.bytes)).toString('utf8'));
  return buildMapCourse({ meta, geo: header.GEO, vectors, ground, course });
}

function heightsOf(node, datum) {
  const { encodedPayload, codec, header } = parseChunkEnvelope(fs.readFileSync(path.join(PUBLIC, node.layers.terrain.url)));
  const payload = codec === 'deflate-raw' ? new Uint8Array(zlib.inflateRawSync(encodedPayload)) : new Uint8Array(encodedPayload);
  return decodeTileHeights(payload, header.grid, datum).heights;
}

/* A course's tiles as the map holds them once its first tile is in: the root decoded. */
function storeFor(slug) {
  const course = courseFor(slug);
  const { nodes, root } = buildTileTree(course.ground);
  const datum = course.ground.frame.origin.heightRH2000;
  root.decoded = { heights: heightsOf(root, datum) };
  const metreTiles = [...nodes.values()].filter(node => node.lod === 0 && (node.layers.stands || node.layers.objects));
  return { course, store: { nodes, root }, datum, metreTiles };
}

/* The ground a phone has in memory on a hole: its 1 m tiles and every tile above them,
   finer than the root tile the saved set is framed on. */
function holeGround({ course, store, datum }) {
  const decoded = new Map([[store.root, store.root.decoded.heights]]);
  for (const hole of course.holes) for (const id of hole.tileIds) {
    for (let node = store.nodes.get(id); node && !decoded.has(node); node = node.parent) decoded.set(node, heightsOf(node, datum));
  }
  return (x, z) => {
    let node = store.root, best = null;
    while (node) {
      const u = (x - node.x0) / node.size, v = (z - node.z0) / node.size;
      if (!(u >= 0 && u <= 1 && v >= 0 && v <= 1)) break;
      if (decoded.has(node)) best = node;
      node = node.children[(v >= 0.5 ? 2 : 0) + (u >= 0.5 ? 1 : 0)];
    }
    return sampleTile(decoded.get(best), (x - best.x0) / best.size, (z - best.z0) / best.size, TILE_SAMPLES);
  };
}

const ids = nodes => [...nodes].map(node => node.id).sort();
function expectSaved(saved, need, what) {
  const ground = new Set(saved.ground), trees = new Set([...saved.ground, ...saved.trees]);
  expect(ids([...need.ground].filter(node => !ground.has(node))), `${what}: ground not saved`).toEqual([]);
  expect(ids([...need.trees].filter(node => !trees.has(node))), `${what}: trees not saved`).toEqual([]);
}
const savedFor = ({ course, store }) => offlineTiles(store, course);

describe('a saved course with no signal', () => {
  /* The cameras the map stood at on opening hole 9 of a phone (412 x 915, two device
     pixels a CSS pixel), recorded from the app; tools/check-map-field.mjs reopens the
     saved course there offline. The old saved set missed the tiles named here. */
  const OPENED = {
    veckefjarden: { camera: { x: 221.2044, y: 23.9208, z: -186.8005, distance: 528.0544, bearing: 2.3101615711451373 }, missed: ['l0/10/7', 'l1/5/3'] },
    visby: { camera: { x: -406.1232, y: 6.6373, z: 9.3403, distance: 434.7301, bearing: -2.240944157810842 }, missed: ['l0/4/8'] },
  };
  for (const [slug, opened] of Object.entries(OPENED)) {
    it(`${slug}: saves every tile hole 9 asks for as the map opens on it`, () => {
      const course = storeFor(slug), saved = savedFor(course);
      const camera = createCamera();
      Object.assign(camera.state, { ...opened.camera, tilt: VIEW_FRAMING.tilt.hole, width: 412, height: 915 });
      camera.update();
      const need = viewTiles({ root: course.store.root, metreTiles: course.metreTiles, camera });
      for (const id of opened.missed) expect(ids(need.ground)).toContain(id);
      expectSaved(saved, need, `${slug} hole 9`);
      /* and the copy of the map's framing lands where the map did */
      const hole = course.course.holes[8], from = hole.tees[course.course.tees?.def ?? 0].point;
      const framed = frameView({ course: course.course, hole, kind: 'hole', from, source: 'tee', minDistance: VIEW_FRAMING.minDistance.hole, groundAt: holeGround(course) });
      expect(framed.state.bearing).toBeCloseTo(opened.camera.bearing, 6);
      expect(Math.abs(framed.state.distance / opened.camera.distance - 1)).toBeLessThan(0.03);
      expect(Math.hypot(framed.state.x - opened.camera.x, framed.state.z - opened.camera.z)).toBeLessThan(15);
    });
  }

  it('frames a hole alike wherever the camera came from, the overview included', () => {
    /* the flag's room was a share of the distance the camera came from: picked from the
       overview, Veckefjärden 9 was framed about twice as wide (1,070 m against 528 m) */
    const course = storeFor('veckefjarden'), hole = course.course.holes[8];
    const view = { course: course.course, hole, kind: 'hole', from: hole.tees[course.course.tees?.def ?? 0].point,
      source: 'tee', minDistance: VIEW_FRAMING.minDistance.hole, groundAt: holeGround(course) };
    const opened = frameView(view).state;
    for (const before of [300, 5000, 12000]) {
      const picked = frameView({ ...view, before }).state;
      expect(Math.abs(picked.distance / opened.distance - 1), `from ${before} m`).toBeLessThan(0.01);
      expect(Math.hypot(picked.x - opened.x, picked.z - opened.z), `from ${before} m`).toBeLessThan(5);
    }
  });

  /* Each hole's views as the map frames them on that phone: opening on the hole as the
     map does, on the root tile alone; and on the finer ground, walking down
     the hole and the green, on the finer ground a phone holds by then. Then the same
     on every phone in the list, and from places along the hole the saved set did not
     stand on: there a view's edge can graze a tile from one place and miss it from the
     next, so a few views in a thousand may ask for one more tile, which the map draws
     from the tile above it. */
  for (const { slug } of index) {
    it(`${slug}: saves every tile each view of every hole asks for`, () => {
      const course = storeFor(slug), saved = savedFor(course);
      const fine = holeGround(course), coarse = rootGround(course.store.root);
      const { root } = course.store, { metreTiles } = course;
      const missing = (camera, pixelRatio) => {
        const need = viewTiles({ root, metreTiles, camera, pixelRatio });
        const ground = new Set(saved.ground), trees = new Set([...saved.ground, ...saved.trees]);
        return ids([...[...need.ground].filter(node => !ground.has(node)), ...[...need.trees].filter(node => !trees.has(node))]);
      };
      const views = (screen, walk, groundAt) => {
        const list = [];
        for (const pixelRatio of [2, 1.6, 1.3]) list.push([`overview ${pixelRatio}`, frameView({ course: course.course, kind: 'course', screen, groundAt }), pixelRatio]);
        for (const hole of course.course.holes) {
          const base = { course: course.course, hole, screen };
          const tees = hole.tees.length ? hole.tees.map(tee => tee.point) : [hole.line[0]];
          for (const [t, from] of tees.entries()) {
            for (const kind of ['hole', 'above']) {
              const view = { ...base, kind, from, source: 'tee', minDistance: VIEW_FRAMING.minDistance.hole };
              list.push([`hole ${hole.n} tee ${t} ${kind} opening`, frameView({ ...view, groundAt: coarse })]);
              list.push([`hole ${hole.n} tee ${t} ${kind}`, frameView({ ...view, groundAt })]);
            }
            list.push([`hole ${hole.n} green from tee ${t}`, frameView({ ...base, groundAt, kind: 'green', from })]);
          }
          for (const [k, from] of walkPoints(hole.line, walk).entries()) {
            for (const kind of ['hole', 'above']) {
              list.push([`hole ${hole.n} walking ${k} ${kind}`, frameView({ ...base, groundAt, kind, from, source: 'gps', minDistance: VIEW_FRAMING.minDistance.onCourse })]);
            }
            list.push([`hole ${hole.n} green from ${k}`, frameView({ ...base, groundAt, kind: 'green', from })]);
          }
        }
        return list;
      };
      const exact = views(OFFLINE_SCREEN, WALK_STEP_METRES, fine)
        .map(([what, camera, pixelRatio]) => [what, missing(camera, pixelRatio)]).filter(([, tiles]) => tiles.length);
      expect(exact, `${slug} on ${OFFLINE_SCREEN.width} x ${OFFLINE_SCREEN.height}`).toEqual([]);
      const elsewhere = OFFLINE_SCREENS.flatMap(screen => views(screen, 37, fine));
      const grazed = elsewhere.map(([what, camera, pixelRatio]) => [what, missing(camera, pixelRatio)]).filter(([, tiles]) => tiles.length);
      expect(grazed.length / elsewhere.length, `${slug}: ${JSON.stringify(grazed)}`).toBeLessThan(0.005);
    });
  }

  it('keeps a wood seen past the drawn ground as its vegetation alone', () => {
    const course = storeFor('veckefjarden');
    const { ground, trees } = offlineTiles(course.store, course.course);
    expect(trees.length).toBeGreaterThan(0);
    expect(trees.every(node => node.lod === 0 && !ground.includes(node))).toBe(true);
    const files = offlineFiles({ ground, trees });
    expect(new Set(files.map(file => file.url)).size).toBe(files.length);
    for (const node of trees) expect(files).not.toContain(node.layers.terrain);
    for (const node of ground) for (const layer of Object.values(node.layers).filter(Boolean)) expect(files).toContain(layer);
    /* every hole's own tiles, which the shot planner reads, and the tiles above them */
    for (const hole of course.course.holes) for (const id of hole.tileIds) {
      for (let node = course.store.nodes.get(id); node; node = node.parent) expect(ground).toContain(node);
    }
  });

  it('frames the map\'s views as map-session.js does', () => {
    const session = fs.readFileSync(path.join(HERE, 'map-session.js'), 'utf8');
    const camera = fs.readFileSync(path.join(HERE, 'map-camera.mjs'), 'utf8');
    const { tilt, minDistance, treeReach } = VIEW_FRAMING;
    for (const text of [
      `const COURSE_TILT = ${tilt.course};`,
      `const GREEN_TILT = ${tilt.green};`,
      `QUICK_VIEWS = Object.freeze({ hole: { tilt: ${tilt.hole} }, above: { tilt: ${tilt.above} } })`,
      `minDistance: state.player?.onCourse ? ${minDistance.onCourse} : ${minDistance.hole},`,
      `minDistance: ${minDistance.green}, pivot: shown`,
      `minDistance: ${minDistance.course}, pivot: shown`,
      'const view = fitWithFlagRoom(camera, points, room => [h.pin[0], shown(h.pin[0], h.pin[1]) + room, h.pin[1]], {',
      'const rest = guidancePosition().source === \'tee\' ? [from, ...h.line.slice(1)] : [from];',
      'const ahead = Math.hypot(from[0] - h.green.c[0], from[1] - h.green.c[1]) + 10;',
      'const fairway = (h.fairways ?? []).flatMap(ring => ring.filter((p, i) => i % 4 === 0',
      '&& Math.hypot(p[0] - h.green.c[0], p[1] - h.green.c[1]) < ahead));',
      'const points = [...rest, ...fairway, ...h.green.ring.filter((_, i) => i % 3 === 0), h.green.c].map(lifted);',
      'const points = [...h.green.ring, h.green.c].map(lifted);',
      'const points = course.holes.flatMap(each => [each.line[0], each.green.c]);',
      `exaggeration: ${VIEW_FRAMING.relief},`,
      `Object.freeze({ perDistance: ${treeReach.perDistance}, most: ${treeReach.most}, eye: 9000 })`,
      `{ trees: 48000, crowns: 320000, shadows: 220000, reach: 1, pixelRatio: ${VIEW_FRAMING.pixelRatio} },`,
      'pixelRatio: 1.6 },',
      'pixelRatio: 1.3 },',
    ]) expect(session, text).toContain(text);
    expect(camera).toContain(`distance: ${VIEW_FRAMING.openingDistance}, bearing: 0`);
    expect(OFFLINE_SCREEN).toBe(OFFLINE_SCREENS[0]);
  });
});
