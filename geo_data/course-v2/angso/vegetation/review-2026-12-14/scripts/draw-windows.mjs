/* Draws Ängsö's round-r1 reference windows by seed (review-2026-12-14), before any detector under test has run.
   Detector-neutral: the reference panels' over-segmenting apex filter on the pit-free CHM (apexes of at least 3 m,
   not trees), the detect census's 16 m stratum rule and leaf-off class, the play zone, the nearest hole line, and the
   share of each square on the woods stage's rule-drawn woods and uncertain ground (the records the windows pin).

   The rule, written before the draw (agent, Claude, 2026-12-15):
   - squares of 40 m on a 40 m lattice from the inner window's south-west corner;
   - measured: apexes >= 3 m inside the square, each apex's stratum (share of CHM >= 3 m in a 16 m square: isolated
     < 0.2, group < 0.45, edge < 0.75, closed otherwise) and leaf-off class (April 2021 vegetated share of a
     1.5 + 0.15 h m disc: conifer-like >= 0.5, leafless < 0.2); the square's dominant stratum is the one with most
     apexes; its share on the uncertain ground and on the woods by rule (a 2 m lattice of points);
   - near play: the square's centre within 90 m of a hole line or practice area; woodland otherwise;
   - role by the nearest hole line: calibration on holes 1, 2, 3, 4, 12, 13, 14, 15 and 16, evaluation (held out)
     on holes 5, 6, 7, 8, 9, 10, 11, 17 and 18, so the two lie on different holes;
   - eligible: at least 4 apexes, and at most half of the square on the uncertain ground (its crowns are never
     scored); an evaluation square is never within 15 m of a drawn calibration square, nor a calibration square
     within 15 m of a drawn evaluation one;
   - quotas, near play: calibration isolated 3, group 3, edge 3, closed 2; evaluation isolated 2, group 3, edge 4,
     closed 3 (the held-out sample follows the strata near play, where closed and edge apexes are 77%); woodland:
     one closed square per role whose apexes are mostly conifer-like, and one woodland edge square per role;
   - order: squares sorted by SHA-256 of "angso-r1-2026-12-15:" + the square's id; the first ones of each bucket are
     drawn; the next two of each bucket are reserves, used in order only when a drawn window is dropped on its panels
     before any annotation, as not interpretable crown by crown (the reason is recorded in the windows file);
   - a closed window's scoring rectangle is the central 25 m of its square (as Johannesberg's closed windows), to
     keep the interpretation of touching crowns bounded; every other window scores its whole 40 m square.

   node geo_data/course-v2/angso/vegetation/review-2026-12-14/scripts/draw-windows.mjs [--out <file.json>]
   Writes the draw (drawn windows, reserves and the measured lattice summary) to the cache by default. */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { loadGroundConfig, ROOT } from '../../../../../../tools/tree-pipeline/config.mjs';
import { lineDistance, nearPlay, playGeometry } from '../../../../../../tools/tree-pipeline/geometry.mjs';
import { loadMosaic, loadRaster } from '../../../../../../tools/tree-pipeline/panels.mjs';
import { overSegmentCandidates } from '../../../../../../tools/tree-pipeline/reference.mjs';
import { closedness, photoDisc } from '../../../../../../tools/tree-pipeline/crown-evidence.mjs';
import { leafOffClass, stratumOf } from '../../../../../../tools/tree-pipeline/detect.mjs';
import { insidePolygon } from '../../../../../../tools/tree-pipeline/woodland.mjs';

const { values: args } = parseArgs({ options: { out: { type: 'string' } } });
const ctx = loadGroundConfig(ROOT, 'angso');
const SEED = 'angso-r1-2026-12-15:';
const SIZE = 40;
const CALIBRATION_HOLES = new Set([1, 2, 3, 4, 12, 13, 14, 15, 16]);
const QUOTAS = {
  calibration: { 'near/isolated': 3, 'near/group': 3, 'near/edge': 3, 'near/closed': 2, 'woodland/closed-conifer': 1, 'woodland/edge': 1 },
  evaluation: { 'near/isolated': 2, 'near/group': 3, 'near/edge': 4, 'near/closed': 3, 'woodland/closed-conifer': 1, 'woodland/edge': 1 },
};
const RESERVES = 2;

const chm = loadRaster(ctx, 'chm-pitfree-050');
const leafOff = loadMosaic(ctx, ctx.leafOff.key);
const registration = JSON.parse(fs.readFileSync(ctx.reviewFile('registration.json'), 'utf8'));
const shift = registration.applied?.[ctx.leafOff.key] ?? null;
const { groundCourses, holeLines, practiceRings } = playGeometry(ctx);
const holes = groundCourses.flatMap(c => (c.geometry.holes || []).filter(h => Array.isArray(h.line)).map(h => ({ n: h.n, line: h.line })));
const nearestHole = (e, n) => holes.reduce((best, h) => { const d = lineDistance(e, n, h.line); return !best || d < best.d ? { n: h.n, d: Math.round(d) } : best; }, null);
const areasOf = file => JSON.parse(fs.readFileSync(ctx.reviewFile(file), 'utf8')).patches.flatMap(p => p.features.map(f => {
  const ring = f.geometry.coordinates[0];
  return { rings: f.geometry.coordinates, box: ring.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [Infinity, Infinity, -Infinity, -Infinity]) };
}));
const uncertain = areasOf('uncertain-ground.json');
const woods = areasOf('woodland-review.json');
const shareOn = (areas, [w, s, e, n]) => {
  const here = areas.filter(a => a.box[0] <= e && a.box[2] >= w && a.box[1] <= n && a.box[3] >= s);
  if (!here.length) return 0;
  let k = 0, t = 0;
  for (let y = s + 1; y < n; y += 2) for (let x = w + 1; x < e; x += 2) { t++; if (here.some(a => insidePolygon(x, y, a.rings))) k++; }
  return Math.round(1000 * k / t) / 1000;
};

const W = ctx.innerWindow;
const squares = [];
for (let e0 = W.minEasting; e0 + SIZE <= W.maxEasting; e0 += SIZE) for (let n0 = W.minNorthing; n0 + SIZE <= W.maxNorthing; n0 += SIZE) {
  const bbox = [e0, n0, e0 + SIZE, n0 + SIZE];
  const id = `e${Math.round(e0 - W.minEasting)}-n${Math.round(n0 - W.minNorthing)}`;
  const cx = e0 + SIZE / 2, cy = n0 + SIZE / 2;
  const apexes = overSegmentCandidates(chm, bbox, 0).filter(c => c.heightMetres >= 3 && c.easting >= bbox[0] && c.easting < bbox[2] && c.northing >= bbox[1] && c.northing < bbox[3]);
  const count = { isolated: 0, group: 0, edge: 0, closed: 0, 'conifer-like': 0, mixed: 0, leafless: 0, unknown: 0 };
  for (const a of apexes) {
    count[stratumOf(closedness(chm, a.easting, a.northing))]++;
    count[leafOffClass(photoDisc(leafOff, a.easting + (shift?.dE ?? 0), a.northing + (shift?.dN ?? 0), 1.5 + 0.15 * a.heightMetres)?.vegetatedShare)]++;
  }
  const dominant = ['isolated', 'group', 'edge', 'closed'].reduce((a, b) => (count[b] > count[a] ? b : a), 'isolated');
  const near = nearPlay(cx, cy, holeLines, practiceRings, ctx.config.playZone.nearMetres);
  const hole = nearestHole(cx, cy);
  squares.push({ id, bbox, apexes: apexes.length, ...count, dominant, near, hole: hole.n, holeDistance: hole.d,
    role: CALIBRATION_HOLES.has(hole.n) ? 'calibration' : 'evaluation',
    uncertainShare: shareOn(uncertain, bbox), woodShare: shareOn(woods, bbox),
    order: crypto.createHash('sha256').update(SEED + id).digest('hex') });
}
const bucketOf = s => s.near ? `near/${s.dominant}` : s.dominant === 'closed' && s['conifer-like'] > apexesHalf(s) ? 'woodland/closed-conifer' : s.dominant === 'edge' ? 'woodland/edge' : null;
function apexesHalf(s) { return s.apexes / 2; }
const eligible = squares.filter(s => s.apexes >= 4 && s.uncertainShare <= 0.5 && bucketOf(s));
eligible.sort((a, b) => a.order.localeCompare(b.order));
const overlaps = (a, b, m) => a[0] < b[2] + m && a[2] > b[0] - m && a[1] < b[3] + m && a[3] > b[1] - m;
const drawn = [], reserves = [];
const taken = { calibration: {}, evaluation: {} }, reserved = { calibration: {}, evaluation: {} };
for (const s of eligible) {
  const bucket = bucketOf(s), quota = QUOTAS[s.role][bucket] ?? 0;
  if (!quota) continue;
  if ([...drawn, ...reserves].some(o => o.role !== s.role && overlaps(o.bbox, s.bbox, 15))) continue;
  const have = taken[s.role][bucket] ?? 0;
  if (have < quota) { taken[s.role][bucket] = have + 1; drawn.push({ ...s, bucket }); continue; }
  const spare = reserved[s.role][bucket] ?? 0;
  if (spare < RESERVES) { reserved[s.role][bucket] = spare + 1; reserves.push({ ...s, bucket, reserveRank: spare + 1 }); }
}
const scoringBox = s => s.bucket.endsWith('closed') || s.bucket.endsWith('closed-conifer')
  ? [s.bbox[0] + 7.5, s.bbox[1] + 7.5, s.bbox[2] - 7.5, s.bbox[3] - 7.5] : s.bbox;
const shape = s => ({ id: s.id, role: s.role, bucket: s.bucket, hole: s.hole, holeDistance: s.holeDistance, square: s.bbox, bbox: scoringBox(s), apexes: s.apexes,
  strata: { isolated: s.isolated, group: s.group, edge: s.edge, closed: s.closed }, leafOff: { conifer: s['conifer-like'], mixed: s.mixed, leafless: s.leafless },
  uncertainShare: s.uncertainShare, woodShare: s.woodShare, ...(s.reserveRank ? { reserveRank: s.reserveRank } : {}) });
const summary = {};
for (const s of squares) { const k = `${s.near ? 'near' : 'woodland'}/${s.dominant}/${s.role}`; summary[k] = summary[k] || { squares: 0, eligible: 0, apexes: 0 }; summary[k].squares++; summary[k].apexes += s.apexes; if (s.apexes >= 4 && s.uncertainShare <= 0.5) summary[k].eligible++; }
const out = args.out ? path.resolve(args.out) : path.join(ctx.paths.cacheDir, 'window-draw-r1.json');
fs.writeFileSync(out, JSON.stringify({ schemaVersion: 1, kind: 'reference-window-draw', groundId: 'angso', round: 'r1', seed: SEED, sizeMetres: SIZE, quotas: QUOTAS,
  pins: { uncertainGround: crypto.createHash('sha256').update(fs.readFileSync(ctx.reviewFile('uncertain-ground.json'))).digest('hex'), woodlandReview: crypto.createHash('sha256').update(fs.readFileSync(ctx.reviewFile('woodland-review.json'))).digest('hex'), chm: chm.sidecar.sha256 },
  lattice: summary, drawn: drawn.map(shape), reserves: reserves.map(shape) }, null, 1) + '\n');
for (const s of drawn) console.log(`${s.role.padEnd(11)} ${s.bucket.padEnd(24)} ${s.id.padEnd(12)} hole ${String(s.hole).padStart(2)} ${String(s.holeDistance).padStart(3)} m  apexes ${String(s.apexes).padStart(3)} iso ${s.isolated} grp ${s.group} edge ${s.edge} cl ${s.closed}  con ${s['conifer-like']} bare ${s.leafless}  unc ${s.uncertainShare} wood ${s.woodShare}`);
console.log(`reserves: ${reserves.length}; written ${out}`);
