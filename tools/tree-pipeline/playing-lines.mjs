// Compare submitted crowns near a routing in all three player modes. Line
// overlap is a prompt for a golfer-height check, never a felling decision.
import fs from 'node:fs';
import { digest, safePath } from '../../packages/course-workflow/io.mjs';
import { readChunk } from '../../packages/course-v2/chunk-node.mjs';
import { checkGroundQuality } from '../check-course-quality.mjs';
import { lineDistance } from './geometry.mjs';

const modes = ['map', 'detailed', 'detailedLow'];
const band = 30;
const fields = ['easting', 'northing', 'radius', 'height'];
const round = value => +value.toFixed(3);

function cameras({ number: hole, line }) {
  const eye = line[0].slice(0, 2), pin = line.at(-1), [e, n] = eye;
  const next = line.find(p => p[0] !== e || p[1] !== n);
  const length = Math.hypot(pin[0] - e, pin[1] - n);
  if (!next || length === 0) throw Error('Degenerate routing on hole ' + hole);
  const scale = Math.min(1, 110 / Math.hypot(next[0] - e, next[1] - n));
  const mid = eye.map((p, i) => (p + pin[i]) / 2);
  return {
    tee: { hole, eye, aim: eye.map((p, i) => p + (next[i] - p) * scale), eyeHeight: 1.7, aimHeight: 2.5, fov: 57 },
    overhead: { hole, eye: mid.map((p, i) => p - 2 * (pin[i] - eye[i]) / length),
      aim: mid, eyeHeight: length * 1.12 + 28, aimHeight: 0, fov: 57 }
  };
}

function checkLines(holes) {
  if (!holes.length || new Set(holes.map(h => h.number)).size !== holes.length)
    throw Error('Missing or repeated routing holes');
  for (const { number, line } of holes) {
    if (!Number.isInteger(number) || !Array.isArray(line) || line.length < 2 ||
        line.some(p => !Array.isArray(p) || !Number.isFinite(p[0]) || !Number.isFinite(p[1])))
      throw Error('Invalid playing line for hole ' + number);
  }
}

function index(draws, mode) {
  const byId = new Map();
  if (!Array.isArray(draws[mode])) throw Error('Missing draw mode ' + mode);
  for (const p of draws[mode]) {
    if (!p.id || byId.has(p.id) || !['individual', 'stand'].includes(p.kind) ||
        !fields.every(k => Number.isFinite(p[k])) || p.radius <= 0 || p.height <= 0)
      throw Error('Invalid or duplicate crown in ' + mode + ' ' + p.id);
    byId.set(p.id, p);
  }
  return byId;
}

export function reviewPlayingLines(holes, draws) {
  checkLines(holes);
  const byMode = Object.fromEntries(modes.map(mode => [mode, index(draws, mode)]));
  const ids = new Set(modes.flatMap(mode => [...byMode[mode].keys()]));
  return holes.map(hole => {
    const { number, line } = hole, crossings = [], differences = [];
    let nearest = null, bestGap = Infinity;
    const counts = Object.fromEntries(modes.map(m => [m, 0]));
    for (const id of ids) {
      const views = {};
      let present = 0, near = false, crosses = false, first, different = false;
      for (const mode of modes) {
        const p = byMode[mode].get(id);
        if (!p) continue;
        const distance = lineDistance(p.easting, p.northing, line), gap = distance - p.radius;
        if (gap <= band) { counts[mode]++; near = true; }
        if (gap <= 0) crosses = true;
        // Allow sub-millimetre differences from float32 player coordinates.
        first ??= p;
        if (first.kind !== p.kind || fields.some(k => Math.abs(p[k] - first[k]) > 0.001)) different = true;
        views[mode] = { ...p, distanceMetres: round(distance), clearanceMetres: round(gap) };
        present++;
        if (gap < bestGap) { bestGap = gap; nearest = { mode, ...views[mode] }; }
      }
      if (crosses) crossings.push({ id, views });
      if (near && (different || present !== modes.length)) differences.push({ id, views });
    }
    return { number, cameras: cameras(hole), counts, nearest: bestGap <= band ? nearest : null, crossings, differences };
  });
}

export function treeCorridors(repoRoot, groundId, publicRoot) {
  const pinned = ref => {
    const bytes = fs.readFileSync(safePath(publicRoot, ref.url));
    if (digest(bytes) !== ref.sha256) throw Error('Changed course input ' + ref.url);
    return bytes;
  };
  const entries = JSON.parse(fs.readFileSync(safePath(publicRoot, 'courses/v2-index.json')))
    .courses.filter(e => e.groundId === groundId);
  if (!entries.length || new Set(entries.map(e => e.slug)).size !== entries.length)
    throw Error('Missing or repeated course on ground ' + groundId);
  let groundSha256, origin;
  const routes = new Map();
  const bbox = [Infinity, Infinity, -Infinity, -Infinity];
  for (const entry of entries) {
    const course = JSON.parse(pinned(entry.manifest));
    if (!groundSha256) {
      groundSha256 = course.groundManifest.sha256;
      origin = JSON.parse(pinned(course.groundManifest)).frame.origin;
    }
    if (course.slug !== entry.slug || course.groundManifest.sha256 !== groundSha256)
      throw Error('Inconsistent course or ground for ' + entry.slug);
    const { holes } = readChunk(pinned(course.routing)).content;
    checkLines(holes);
    routes.set(entry.slug, { holes, routingSha256: course.routing.sha256 });
    for (const hole of holes) for (const [e, n] of hole.line) {
      bbox[0] = Math.min(bbox[0], e - band);
      bbox[1] = Math.min(bbox[1], n - band);
      bbox[2] = Math.max(bbox[2], e + band);
      bbox[3] = Math.max(bbox[3], n + band);
    }
  }
  const { summary, errors, warnings } = checkGroundQuality({ repoRoot, groundId, publicRoot,
    treePlots: [{ id: 'corridor', bbox, includeCrowns: true }] });
  const routings = Object.fromEntries([...routes].map(([slug, route]) => {
    const draws = summary?.courses.find(c => c.slug === slug)?.drawProof?.trees?.plots?.corridor;
    if (!draws) throw Error('Missing player draws for ' + slug);
    return [slug, { routingSha256: route.routingSha256, holes: reviewPlayingLines(route.holes, draws) }];
  }));
  return { groundId, groundSha256, origin, bandMetres: band, advisory: true, errors, warnings, routings };
}
