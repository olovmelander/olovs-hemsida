import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { answerFinding, outlineRecordProblems, readSheetLook, recordBlindLook, reviewPhotoSources, traceOf } from './ring-review.mjs';
import { LOOK_HOLDS, RING_SCORE_LINE, exportedBuilds, keepUnnamedSheets, lookHolds, recordLook, recordText, reviewErrors, reviewProblems, ringSignature, ringsToLookAt,
  ringsUnderTheLine, secondLook, secondLookErrors, secondLookSummary, tracedBuilds } from './ring-review.mjs';
import { exportErrors } from './export-model-surfaces.mjs';

// a ground far from the origin, as every real one is: the signature must keep its centimetres there
const E = 669400, N = 6611600;
const ring = (id, kind, points, holes = []) => ({ type: 'Feature', id, properties: { kind }, geometry: { type: 'Polygon', coordinates: [points, ...holes].map(r => [...r, r[0]].map(([x, y]) => [E + x, N + y])) } });
const box = (id, kind, x, y, w, h) => ring(id, kind, [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]);
const surfacesOf = features => ({ type: 'FeatureCollection', features });
const trace = { slug: 'a', rows: [{ kind: 'tee', id: 'a-tee-01-1', hole: 1, dPrime: 1.4 }, { kind: 'green', hole: 1, dPrime: 5 }] };
const base = () => [box('a-green-01', 'green', 0, 0, 20, 25), box('a-tee-01-1', 'tee', 200, 0, 6, 10), box('a-tee-01-2', 'tee', 220, 0, 6, 10), box('a-bunker-01-1', 'bunker', 30, 0, 8, 6)];
const look = { reviewer: 'A reviewer, on both photo years', reviewedOn: '2026-11-27', accept: { 'a-tee-01-1': 'The laser has a level platform under it; crowns hide the edge.' } };

test('a ring is under the line when the photo did not bear out its edge, unless a reviewer drew it', () => {
  const rows = [
    { kind: 'tee', id: 'a-tee-01-1', hole: 1, dPrime: RING_SCORE_LINE - 0.01 },
    { kind: 'tee', id: 'a-tee-01-2', hole: 1, dPrime: 6, kept: 'start' },
    { kind: 'tee', id: 'a-tee-01-3', hole: 1, dPrime: 0, kept: 'as-drawn' },
    { kind: 'tee', id: 'a-tee-01-4', hole: 1, dPrime: RING_SCORE_LINE },
    { kind: 'green', hole: 7, dPrime: 1.1 },
    { kind: 'fairway', hole: 7, dPrime: 0.2 },
    { kind: 'route', hole: 7, cardResidual: {} },
  ];
  assert.deepEqual(ringsUnderTheLine({ rows }, 'a').map(r => r.id), ['a-tee-01-1', 'a-tee-01-2', 'a-green-07']);
});

test('a look remembers where a ring lay and how large it was, to the centimetre', () => {
  assert.deepEqual(ringSignature(box('g', 'green', 10, 20, 20, 25)), [E + 20, N + 32.5, 500, 90, E + 10, N + 20, E + 30, N + 45]);
  const holed = ring('f', 'fairway', [[0, 0], [40, 0], [40, 10], [0, 10]], [[[30, 2], [38, 2], [38, 8], [30, 8]]]);
  const [cx, cy, area, edge] = ringSignature(holed);
  assert.deepEqual([area, edge], [400 - 48, 100 + 28], 'a hole takes its area away and adds its edge');
  assert.ok(Math.abs(cx - (E + (400 * 20 - 48 * 34) / 352)) < 0.011 && cy === N + 5, 'and moves the centre away from itself');
  const two = { id: 'm', properties: { kind: 'fairway' }, geometry: { type: 'MultiPolygon', coordinates: [box('x', 'f', 0, 0, 10, 10).geometry.coordinates, box('y', 'f', 30, 0, 10, 10).geometry.coordinates] } };
  assert.deepEqual(ringSignature(two).slice(0, 4), [E + 20, N + 5, 200, 80]);
  assert.deepEqual(ringSignature({ id: 'mark', properties: { kind: 'tee-mark' }, geometry: { type: 'Point', coordinates: [E + 1, N + 2] } }), [E + 1, N + 2, 0, 0, E + 1, N + 2, E + 1, N + 2]);
  assert.throws(() => ringSignature({ id: 'l', geometry: { type: 'LineString', coordinates: [[0, 0], [1, 1]] } }), /is not a ring/);
  assert.throws(() => ringSignature(ring('flat', 'tee', [[0, 0], [5, 0], [9, 0]])), /without area/);
});

test('a look holds for a ring until the ring moves, and a centimetre is not a move', () => {
  const green = box('g', 'green', 0, 0, 20, 25), seen = ringSignature(green);
  const shaken = ring('g', 'green', [[0.01, -0.01], [20, 0.01], [19.99, 25], [-0.01, 25.01]]);
  assert.ok(lookHolds(seen, ringSignature(shaken)), 'a trace again shifts a ring by a centimetre');
  assert.ok(!lookHolds(seen, ringSignature(box('g', 'green', 0.4, 0, 20, 25))), 'moved 0.4 m');
  assert.ok(!lookHolds(seen, ringSignature(box('g', 'green', 0, 0, 20, 25.5))), 'one side out by half a metre');
  // a bite of a metre out of one side, which moves neither the box nor much of the centre
  const bitten = ring('g', 'green', [[0, 0], [20, 0], [20, 10], [19, 10], [19, 14], [20, 14], [20, 25], [0, 25]]);
  assert.ok(!lookHolds(seen, ringSignature(bitten)), 'its area and the length of its edge say so');
  assert.ok(lookHolds(seen, ringSignature(ring('g', 'green', [[0, 0], [20, 0], [20, 12], [19.9, 12.5], [20, 13], [20, 25], [0, 25]]))), 'a dent of a decimetre is under what a look can see');
  assert.ok(!lookHolds(undefined, seen) && !lookHolds([1, 2, 3], seen), 'a ring never seen, or seen in an older form');
  assert.ok(LOOK_HOLDS.movedMetres <= 0.3 && LOOK_HOLDS.sizeMetres <= 0.5, 'looser than this and a look would pass what the photo shows');
});

const hash = data => createHash('sha256').update(data).digest('hex');
const testRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const sha = '1'.repeat(64);
const photo = { captured: '2025-06-14', files: [{ file: 'a.tif', sha256: sha }] };
const full = () => surfacesOf([...base(), box('a-fairway-01-1', 'fairway', -30, -20, 40, 60), box('a-waste-01', 'waste_sand', 27, -16, 10, 10),
  { id: 'a-mark-1', properties: { kind: 'tee-mark' }, geometry: { type: 'Point', coordinates: [E + 91, N] } }]);
function rendered(t, surfaces, blind, only = surfaces.features.map(f => f.id), slug = 'a') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'banvy-ring-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const files = surfaces.features.filter(f => only.includes(f.id)).map(f => {
    const bytes = Buffer.from('mock rendered picture: ' + blind + JSON.stringify(f.geometry));
    const sha256 = hash(bytes), file = f.id + '-' + sha256.slice(0, 12) + '.jpg';
    fs.writeFileSync(path.join(dir, file), bytes);
    const [west, south, east, north] = ringSignature(f).slice(4);
    const pixels = [Math.ceil(east - west + 4), Math.ceil(north - south + 4)];
    const bounds = [west - 2, south - 2, west - 2 + pixels[0], south - 2 + pixels[1]];
    return { file, sha256, panels: [{ id: f.id, geometryType: f.geometry.type, metresPerPixel: 1, pixels, bounds }] };
  });
  const primary = surfaces.provenance?.imagerySha256;
  const photos = primary ? [{ files: Object.entries(primary).map(([file, sha256]) => ({ file, sha256 })) }] : [photo];
  const manifest = { schemaVersion: 1, blind, surfaces: { [slug]: hash(JSON.stringify(surfaces)) }, photos, sheets: files };
  const manifestFile = path.join(dir, 'manifest.json');
  fs.writeFileSync(manifestFile, JSON.stringify(manifest));
  const attendance = { reviewer: blind ? 'Independent blind reviewer' : 'Ground tracing reviewer', reviewedOn: '2026-12-06', manifestSha256: hash(fs.readFileSync(manifestFile)),
    sheets: files.map(s => s.file), looked: Object.fromEntries(files.map(s => [s.file, s.panels.length])) };
  const options = { surfaces, slug, surfaceSha256: hash(JSON.stringify(surfaces)), blind };
  const read = () => readSheetLook(manifestFile, attendance, options);
  return { dir, manifestFile, manifest, attendance, options, read, look: read() };
}

test('first and blind evidence contains every polygon and point actually presented, all attendance and independent dispositions', t => {
  const surfaces = full();
  const first = rendered(t, surfaces, false), blind = rendered(t, surfaces, true);
  const review = recordLook(null, surfaces, trace, { look: first.look, attendance: { doubts: { 'a-green-01': 'The rim is hidden behind the foreground crown.' } }, accept: look.accept });
  assert.match(reviewProblems('abuild', review, surfaces, trace).join(' '), /blind/);
  const verdicts = { ...blind.attendance, doubts: { 'a-waste-01': 'The waste ring covers grey rock in the west.' }, cannotTell: { 'a-waste-01': 'Shade obscures the smaller southern patch.' } };
  const done = recordBlindLook(review, surfaces, blind.look, verdicts);
  assert.match(reviewProblems('abuild', done, surfaces, trace).join(' '), /cannot tell on a-waste-01/);
  answerFinding(done, 'a-waste-01', 'resolution', 'The second photo resolves the rock boundary.');
  assert.match(reviewProblems('abuild', done, surfaces, trace).join(' '), /cannot tell on a-waste-01/);
  answerFinding(done, 'a-waste-01', 'fault', 'Both dates are shaded; a ground view of the south edge is needed.', true);
  answerFinding(done, 'a-green-01', 'resolution', 'The spring imagery shows the entire mown rim.', false, true);
  assert.deepEqual(reviewProblems('abuild', done, surfaces, trace), []);
  const noFairway = structuredClone(done);
  noFairway.evidence[0].sheets = noFairway.evidence[0].sheets.filter(s => !s.panels.some(p => p.id.includes('fairway')));
  assert.match(reviewProblems('abuild', noFairway, surfaces, trace).join(' '), /first look still owes a-fairway/);
  const noWaste = structuredClone(done);
  noWaste.second.evidence[0].sheets = noWaste.second.evidence[0].sheets.filter(s => !s.panels.some(p => p.id.includes('waste')));
  assert.match(reviewProblems('abuild', noWaste, surfaces, trace).join(' '), /blind look still owes a-waste/);
  assert.throws(() => recordBlindLook(review, surfaces, { ...blind.look, reviewer: first.look.reviewer }, {}), /independent/);
  assert.deepEqual(JSON.parse(recordText(done)), done);
});

test('recording rejects stale or missing picture bytes, wrong manifests, fake counts, clipping, scale and incorrect photos', t => {
  const surfaces = { ...full(), provenance: { imagerySha256: { 'a.tif': sha } } };
  const item = rendered(t, surfaces, true), { file } = item.manifest.sheets[0];
  const checkManifest = (mutation, reason) => {
    const m = structuredClone(item.manifest); mutation(m);
    fs.writeFileSync(item.manifestFile, JSON.stringify(m));
    item.attendance.manifestSha256 = hash(fs.readFileSync(item.manifestFile));
    assert.throws(item.read, reason);
  };
  checkManifest(m => { m.blind = false; }, /correct first or blind/);
  checkManifest(m => { m.surfaces.a = 'f'.repeat(64); }, /outlines have changed/);
  checkManifest(m => { m.photos[0].files[0].sha256 = 'f'.repeat(64); }, /primary photo differs/);
  checkManifest(m => { m.sheets[0].panels[0].metresPerPixel = 0; }, /viewport/);
  checkManifest(m => { const p = m.sheets[0].panels[0]; p.bounds[0] += 100; p.bounds[2] += 100; }, /clips/);
  checkManifest(m => { m.sheets[0].file = '../wrong.jpg'; }, /invalid sheet/);
  fs.writeFileSync(item.manifestFile, JSON.stringify(item.manifest));
  item.attendance.manifestSha256 = hash(fs.readFileSync(item.manifestFile));
  item.attendance.looked[file] = 0;
  assert.throws(item.read, /panel count/);
  item.attendance.looked[file] = 1;
  item.attendance.manifestSha256 = 'f'.repeat(64);
  assert.throws(item.read, /exact sheet manifest/);
  item.attendance.manifestSha256 = hash(fs.readFileSync(item.manifestFile));
  item.attendance.cannotTell = { 'absent-id': 'no such ring' };
  assert.throws(item.read, /outside the presented sheets/);
  delete item.attendance.cannotTell;
  fs.writeFileSync(path.join(item.dir, file), 'other image');
  assert.throws(item.read, /bytes changed/);
  fs.unlinkSync(path.join(item.dir, file));
  assert.throws(item.read, /ENOENT/);
});

test('a change reopens only the affected ring; unchanged photos, verdicts and centimetre-level tolerance survive', t => {
  const surfaces = full(), all = surfaces.features.map(f => f.id);
  const f = rendered(t, surfaces, false), b = rendered(t, surfaces, true);
  let review = recordLook(null, surfaces, trace, { look: f.look, accept: look.accept });
  review = recordBlindLook(review, surfaces, b.look, { doubts: { 'a-waste-01': 'Looks like rock beside the fairway.' } });
  answerFinding(review, 'a-waste-01', 'resolution', 'The independent season shows the true sand edge.');
  const next = structuredClone(surfaces);
  next.features[0] = box(all[0], 'green', 1, 0, 20, 25);
  next.features[1] = box(all[1], 'tee', 200.01, 0, 6, 10);
  const just = [all[0]];
  const changed = rendered(t, next, false, just);
  const first = recordLook(review, next, trace, { look: changed.look });
  assert.deepEqual(first.second.unseen, just);
  assert.deepEqual(first.seen[all[1]], review.seen[all[1]], 'the tiny shift did not advance the historical baseline');
  assert.match(reviewProblems('abuild', first, next, trace).join(' '), /blind look still owes a-green-01/);
  const fixed = recordBlindLook(first, next, rendered(t, next, true, just).look, {});
  assert.deepEqual(reviewProblems('abuild', fixed, next, trace), []);
  assert.deepEqual(fixed.second.doubts['a-waste-01'], review.second.doubts['a-waste-01']);
  const newer = { ...next, provenance: { imagerySha256: { 'b.tif': 'b'.repeat(64) } } };
  assert.equal(ringsToLookAt(newer, fixed).length, all.length, 'new tracing imagery reopens every ring');
});

test('symmetric local notches with equal centre, bounds, area and perimeter reopen the affected panel', t => {
  // Opposite bites exchange ends. Both outlines are centrally symmetric, with equal area, perimeter and box.
  const notches = (left, right) => ring('a-fairway-01-1', 'fairway', [
    [0, 0], [left, 0], [left, 3], [left + 2, 3], [left + 2, 0], [30, 0], [30, 15],
    [right + 2, 15], [right + 2, 12], [right, 12], [right, 15], [0, 15],
  ]);
  const surfaces = surfacesOf([...base(), notches(4, 24)]);
  const next = surfacesOf([...base(), notches(24, 4)]);
  assert.deepEqual(ringSignature(surfaces.features.at(-1)), ringSignature(next.features.at(-1)));
  const f = recordLook(null, surfaces, trace, { look: rendered(t, surfaces, false).look, accept: look.accept });
  const done = recordBlindLook(f, surfaces, rendered(t, surfaces, true).look, {});
  const why = reviewProblems('abuild', done, next, trace).join(' ');
  assert.match(why, /first look still owes a-fairway-01-1/);
  assert.match(why, /blind look still owes a-fairway-01-1/);
  const same = structuredClone(surfaces);
  const circle = same.features.at(-1).geometry.coordinates[0];
  const p = circle[1], q = circle[2]; circle.splice(2, 0, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]);
  assert.deepEqual(reviewProblems('abuild', done, same, trace), [], 'adding a collinear vertex is the same boundary');
  same.features.at(-1).properties.kind = 'waste_sand';
  assert.match(reviewProblems('abuild', done, same, trace).join(' '), /first look still owes a-fairway-01-1/, 'same polygon in a new class');
});

test('exported polygons require the configured primary and registered image hashes and dates in a clean checkout', t => {
  const sources = reviewPhotoSources({ imagery: { captured: '2025-06-14', rasters: ['old/cache/a.tif'] } },
    [{ windows: [{ rasterFile: 'a.tif', sha256: sha, sources: [{ capturedAt: '2025-06-14T09:00:00Z' }] }] }]);
  const surfaces = { ...full(), reviewPhotoSources: sources };
  const f = rendered(t, surfaces, false), b = rendered(t, surfaces, true);
  const done = recordBlindLook(recordLook(null, surfaces, trace, { look: f.look, accept: look.accept }), surfaces, b.look, {});
  assert.deepEqual(reviewProblems('abuild', done, surfaces, trace), []);
  const newer = structuredClone(surfaces);
  newer.reviewPhotoSources.sources['a.tif'].sha256 = 'f'.repeat(64);
  assert.match(reviewProblems('abuild', done, newer, trace).join(' '), /photo differs from its acquisition/);
  const undated = structuredClone(f.manifest);
  delete undated.photos[0].captured;
  fs.writeFileSync(f.manifestFile, JSON.stringify(undated));
  f.attendance.manifestSha256 = hash(fs.readFileSync(f.manifestFile));
  assert.throws(f.read, /expected photo date/);
  const unknown = readSheetLook(f.manifestFile, f.attendance, { ...f.options, surfaces: full() });
  assert.equal(unknown.photos[0].captured, null);
  assert.match(unknown.photos[0].dateStatus, /unknown/);
});

test('a second look binds once recorded: each doubt is answered, or kept as a fault, and never both', () => {
  const ids = new Set(['a-tee-01-1', 'a-tee-02-1', 'a-bunker-03-1', 'a-green-04']);
  const verdicts = { reviewer: 'A second reviewer, blind sheets', reviewedOn: '2026-11-25', sheets: ['a-tee-1.jpg'], looked: { 'a-tee-1.jpg': 4 },
    doubts: { 'a-tee-01-1': 'no deck shows inside the line on either photo', 'a-tee-02-1': 'the line is 8 m west of the mown deck' }, cannotTell: { 'a-green-04': 'two tones inside it on the older photo' } };
  const second = secondLook(verdicts, ids);
  assert.deepEqual(Object.keys(second.cannotTell), ['a-green-04']);
  assert.throws(() => secondLook({ ...verdicts, doubts: { 'a-tee-01-1': 'wrong' } }, ids), /needs a reason/);

  const review = { second };
  const open = secondLookErrors('abuild', review, ids);
  assert.equal(open.length, 2);
  assert.match(open[0], /doubts a-tee-01-1 \(no deck shows.*redraw it, or answer it/);
  second.doubts['a-tee-01-1'].resolution = 'The laser has a flat platform under the ring; crowns hide it.';
  second.doubts['a-tee-02-1'].fault = 'Right: the deck was moved after the terrain was flown. To redraw when it is renewed.';
  assert.deepEqual(secondLookErrors('abuild', review, ids), []);
  assert.deepEqual(secondLookSummary(second), { reviewer: verdicts.reviewer, reviewedOn: '2026-11-25', doubts: 2, stand: ['a-tee-01-1'],
    faults: [{ id: 'a-tee-02-1', fault: second.doubts['a-tee-02-1'].fault }], open: [], cannotTell: 1, unseen: [] });
  assert.equal(secondLookSummary(undefined), null);

  second.doubts['a-tee-02-1'].resolution = 'It also stands, says someone in a hurry.';
  assert.match(secondLookErrors('abuild', review, ids).join('\n'), /both stands and is a fault/);
  second.doubts['a-tee-02-1'].resolution = null;
  second.doubts['a-tee-01-1'].resolution = 'fine';
  assert.match(secondLookErrors('abuild', review, ids).join('\n'), /doubts a-tee-01-1/, 'a word is not an answer');
  assert.match(secondLookErrors('abuild', { second: { ...second, reviewer: 'me' } }, ids).join('\n'), /needs a date and who looked/);
  assert.match(secondLookErrors('abuild', review, new Set(['a-tee-01-1'])).join('\n'), /doubts a-tee-02-1, which is not in the outlines/);
  assert.deepEqual(secondLookErrors('abuild', {}, ids), [], 'a build without a second look is not failed for it');
});

// Pin both members of each published pre-receipt pair. Historic records cannot be rewritten or attached
// to new outlines as a substitute for review. The strict release/stage API has no legacy exception.
const historical = {
  upsalabuild: ['11e5f23e7bfbc59900130b91dc90f99ed1436e70b850ea4baad2beeae62262f8', 'cdbb9f94bf6229dea49d6761e3c1bcaa8ee0454ae4473fa7162e70f6f9989e83'],
  upsalamellanbuild: ['12893bd24acb372df2e62a63a3862468461167e0fab594565745d4a0a63f7a40', '3bef5de812d9e563f12db7b4a7f63ca9ecef46ac65ada5c9d9c887d633bc6edf'],
  brohofbuild: ['ce904fd31756f7dc72b562e51dd916d99be3a69a7cb192707fdc7a630fe6d747', '26683443202830c0366cd7c44c42edc77e1ccc7d12b5cae1d6d1cf290e87138c'],
  brohofcastlebuild: ['666f4086d3f1cdc55dcc1c9dfe5b7a5868560c7d577abf581fd14374e672c723', '61f44582a2f3192ee029aafe913a687d60d9d61fd23382af8384acfc0287904a'],
  tjustabuild: ['4b623cafe1452b042dc7a653b2a603b6f8ad798807a0bb69e9cca0ca6d73d245', 'cb6efb7cc472c6d25d59e91356a9e99524da74c8eb08475598837db13a7ea730'],
  angsobuild: ['e63d011836026ca85885d0cce88a8e1da6d6f3374ab0f2959ca088a8b6a13135', 'c30af7625e2e1ecf94d86a618ea26b61b674348ce976dffad43edef893785385'],
};

test('a published build has current looks or an unchanged historical record; CLI refuses historical pairs', () => {
  const traced = tracedBuilds(), exported = exportedBuilds();
  assert.ok(traced.length >= 2);
  for (const build of exported) assert.deepEqual(exportErrors(build), [], build);
  for (const build of [...traced, ...exported]) {
    const dir = path.join(testRoot, build, 'mapping');
    const reviewBytes = fs.readFileSync(path.join(dir, 'ring-review.json')), review = JSON.parse(reviewBytes);
    if (review.schemaVersion !== 2) {
      assert.deepEqual(reviewErrors(build), [], build);
      continue;
    }
    const surfaceBytes = fs.readFileSync(path.join(dir, 'playing-surfaces.geojson'));
    assert.deepEqual([hash(reviewBytes), hash(surfaceBytes)], historical[build], build + ': changed historical outlines or review require two evidenced looks');
    assert.deepEqual(outlineRecordProblems(build, review, JSON.parse(surfaceBytes), traceOf(build)), [], build);
    const command = spawnSync(process.execPath, ['packages/course-geo/mapping/ring-review.mjs', '--build', build], { cwd: testRoot, encoding: 'utf8' });
    assert.equal(command.status, 1, build + ': stage 3 cannot certify historical evidence');
    const report = JSON.parse(command.stdout);
    assert.ok(report.errors.some(e => e.includes('historical record without sheet evidence')));
    assert.equal(report.toLookAt.length, JSON.parse(surfaceBytes).features.length);
    assert.ok(report.drawBlind, build + ': legacy coverage needs new blind evidence');
  }
});

test('normal CLI entry points record the respective looks, reject a stale upload without modifying the record, and resume', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'banvy-ring-cli-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const cli = 'packages/course-geo/mapping/ring-review.mjs';
  const build = 'abuild', dir = path.join(root, build, 'mapping'), reviewFile = path.join(dir, 'ring-review.json');
  fs.mkdirSync(path.join(root, path.dirname(cli)), { recursive: true });
  fs.copyFileSync(path.join(testRoot, cli), path.join(root, cli));
  fs.mkdirSync(dir, { recursive: true });
  const surfaces = full();
  fs.writeFileSync(path.join(dir, 'playing-surfaces.geojson'), JSON.stringify(surfaces));
  fs.writeFileSync(path.join(dir, 'trace-report.json'), JSON.stringify(trace));
  fs.writeFileSync(path.join(dir, 'trace-config.json'), JSON.stringify({ courses: [{ slug: 'a', outDir: 'abuild/mapping' }] }));
  const run = (...args) => spawnSync(process.execPath, [cli, '--build', build, ...args], { cwd: root, encoding: 'utf8' });
  const first = rendered(t, surfaces, false), second = rendered(t, surfaces, true);
  const aFile = path.join(root, 'first.json'), bFile = path.join(root, 'second.json');
  fs.writeFileSync(aFile, JSON.stringify(first.attendance));
  const a = run('--record', '--looked', aFile, '--manifest', first.manifestFile, '--accept', 'a-tee-01-1=' + look.accept['a-tee-01-1']);
  assert.equal(a.status, 1, a.stderr);
  assert.match(JSON.parse(a.stdout).errors.join(' '), /blind/);
  const saved = fs.readFileSync(reviewFile);
  fs.writeFileSync(bFile, JSON.stringify({ ...second.attendance, manifestSha256: sha }));
  assert.match(run('--second', bFile, '--manifest', second.manifestFile).stderr, /exact sheet manifest/);
  assert.deepEqual(fs.readFileSync(reviewFile), saved);
  fs.writeFileSync(bFile, JSON.stringify({ ...second.attendance, cannotTell: { 'a-green-01': 'Crown shadow covers the east edge.' } }));
  const b = run('--second', bFile, '--manifest', second.manifestFile);
  assert.match(JSON.parse(b.stdout).errors.join(' '), /blind cannot tell/);
  const answer = run('--resolve-cannot', 'a-green-01=The spring image resolves the edge under the summer crown.');
  assert.equal(answer.status, 0, answer.stderr);
  assert.equal(run().status, 0);
});

test('both presentations cover the full real Tjusta and Bro Hof inventories, including unsampled fairway and waste sheets', t => {
  for (const build of ['tjustabuild', 'brohofbuild', 'brohofcastlebuild']) {
    const load = name => JSON.parse(fs.readFileSync(path.join(testRoot, build, 'mapping', name), 'utf8'));
    const surfaces = load('playing-surfaces.geojson'), trace = traceOf(build);
    const ids = surfaces.features.map(f => f.id);
    const missed = surfaces.features.filter(f => ['fairway', 'waste_sand'].includes(f.properties.kind)).map(f => f.id);
    assert.ok(missed.length);
    const actual = load('ring-review.json');
    let review = recordLook(null, surfaces, trace, { look: rendered(t, surfaces, false, ids, trace.slug).look, accept: actual.accepted });
    const blind = rendered(t, surfaces, true, ids, trace.slug).look;
    const complete = recordBlindLook(review, surfaces, blind, {});
    assert.deepEqual(reviewProblems(build, complete, surfaces, trace), [], build);
    const before = { ...blind, sheets: blind.sheets.filter(s => !missed.includes(s.panels[0].id)) };
    review = recordBlindLook(review, surfaces, before, {});
    assert.deepEqual([...review.second.unseen].sort(), missed.sort(), build);
    assert.ok(reviewProblems(build, review, surfaces, trace).some(e => e.includes('blind look still owes')));
  }
});

test('a sheet-by-sheet look leaves what was said of the sheets it was not shown standing', () => {
  const ids = new Set(['a', 'b', 'c']);
  const previous = { unseen: [], doubts: { a: { reason: 'an open doubt on a', resolution: null, fault: null }, b: { reason: 'on b', resolution: null, fault: 'a fault on b, as recorded' } },
    cannotTell: { a: 'a shaded corner of a', c: 'a crown over c' }, cannotTellAnswers: { a: { resolution: 'the laser sees open ground there', fault: null }, c: { resolution: 'the move is carried from the photo', fault: null } } };
  const verdicts = { reviewer: 'a blind reviewer, round two', reviewedOn: '2026-12-14', sheets: ['c.png'], doubts: { c: 'a footpath on c has no magenta' }, cannotTell: { c: 'a new shaded corner of c' } };
  const second = keepUnnamedSheets(secondLook(verdicts, ids, previous), previous, new Set(['c']));
  assert.deepEqual(Object.keys(second.doubts).sort(), ['a', 'b', 'c']);
  assert.equal(second.doubts.a.reason, 'an open doubt on a'); // secondLook alone drops it: it was never answered
  assert.equal(second.doubts.c.resolution, null);
  assert.deepEqual(Object.keys(second.cannotTellAnswers), ['a']); // c's answer was for what was said before
  assert.equal(second.cannotTell.c, 'a new shaded corner of c');
  assert.deepEqual(keepUnnamedSheets(secondLook(verdicts, ids, null), null, new Set(['c'])), secondLook(verdicts, ids, null));
});
