import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findIsolatedCrowns } from './find-isolated-crowns.mjs';
import { loadGround } from '../../packages/course-workflow/audit.mjs';
import { digest, fileDigest, inventory, writeJson } from '../../packages/course-workflow/io.mjs';
import { gateReport, surveyedPopulationGate } from './benchmark.mjs';
import { loadGroundConfig } from './config.mjs';
import { promote } from '../../packages/course-workflow/promote.mjs';
import { assetReferenceForChunk, readChunk, writeCanonicalJsonChunk } from '../../packages/course-v2/chunk-node.mjs';
import { assertCompiledLandmarks, measureLandmarks, treeLandmarks } from './landmarks.mjs';

test('a tree can satisfy only one independently confirmed crown and poles stay clear', () => {
  const at = (id, expect, easting) => ({ id, expect, easting, northing: 0 });
  const controls = [at('a', 'tree', 1), at('b', 'tree', 2), at('pole', 'no-tree', 20)];
  const objects = [at('one', '', 1), at('lamp', '', 20)].map(row => ({ ...row, class: 'tree' }));
  assert.deepEqual(measureLandmarks(controls, objects, 4).map(row => row.ok), [true, false, false]);
  objects[1].class = 'utility';
  assert.equal(measureLandmarks(controls, objects, 4)[2].ok, true);
});

test('Bro Hof retains the photographed car-park tree and excludes both photographed lamp posts', () => {
  const report = treeLandmarks(process.cwd(), 'bro-hof');
  assert.equal(report.checks.length, 3);
  assert.ok(report.checks.every(row => row.ok));
  assert.equal(report.checks.find(row => row.expect === 'tree').treeId, 'tree-bro-hof-016671');
});

test('vegetation reports the classified Tjusta crown and rejects a Bro Hof lamp in its completed registry', () => {
  const root = process.cwd();
  const evidence = JSON.parse(fs.readFileSync('geo_data/course-v2/tjusta/acquisition/hole-03-machine-tree-decision.json'));
  const missed = evidence.points[0].nearestCandidate;
  const candidate = { key: missed.key, centroid: missed.coordinates, representation: missed.classification, standReasons: missed.classificationReasons };
  assert.throws(() => assertCompiledLandmarks(root, 'tjusta', [], [candidate]),
    /hole-03-east-green: no matching individual tree within 4 m; candidate .* at 0\.79 m was classified as stand \(too-small, not-prominent\)/);
  const known = treeLandmarks(root, 'bro-hof').checks;
  const planted = known.find(control => control.expect === 'tree');
  const lamp = known.find(control => control.expect === 'no-tree');
  const records = [{ id: planted.treeId, class: 'tree', easting: planted.easting, northing: planted.northing }];
  assert.doesNotThrow(() => assertCompiledLandmarks(root, 'bro-hof', records));
  records.push({ id: 'mistaken-lamp', class: 'tree', easting: lamp.easting, northing: lamp.northing });
  assert.throws(() => assertCompiledLandmarks(root, 'bro-hof', records), /excluded location contains mistaken-lamp/);
});

test('the frozen Tjusta detector recovers the measured third-green tree missed by the automatic pack', () => {
  const file = 'geo_data/course-v2/tjusta/acquisition/hole-03-green-tree.json';
  const survey = JSON.parse(fs.readFileSync(file));
  assert.equal(fileDigest(process.cwd(), 'tools/tree-pipeline/fixtures/tjusta-h03-detector-lock.json'), survey.lockedR2.detectorSha256);
  const measured = survey.observations.find(row => row.role === 'east green tree');
  assert.equal(measured.laserWithinTwoMetres['chm-highest-050'].aboveTwoMetres, 8);
  assert.equal(measured.laserWithinTwoMetres['chm-highest-050'].maximumHeightMetres, 5.831);
  const controls = [{ id: 'east', expect: 'tree', easting: measured.easting, northing: measured.northing }];
  const record = row => ({ ...row, class: 'tree', id: 'candidate' });
  assert.equal(measureLandmarks(controls, [record(measured.currentNearestIncludingUnfilteredStandRepresentatives)], 4)[0].ok, false);
  const located = measureLandmarks(controls, [record(measured.lockedR2Nearest)], 4)[0];
  assert.ok(located.ok && Math.abs(located.distanceMetres - measured.lockedR2Nearest.distance) < .001);
  const open = survey.observations.find(row => row.role === 'open putting surface control');
  assert.equal(open.laserWithinTwoMetres['chm-highest-050'].aboveTwoMetres, 0);
  assert.equal(measureLandmarks([{ ...open, id: 'open', expect: 'no-tree' }], [record(open.lockedR2Nearest)], 4)[0].ok, true);
});

test('reviewed promotion reads the staged tree tiles before touching the published population', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'banvy-staged-landmarks-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const groundId = 'bro-hof', live = 'apps/golf/public', staged = 'output/course-workflow/bro-hof/public';
  const data = loadGround(process.cwd(), groundId);
  const control = treeLandmarks(process.cwd(), groundId);
  const planted = control.checks.find(c => c.expect === 'tree');
  const copy = relative => {
    const target = path.join(root, relative);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(relative, target);
  };
  for (const file of ['production.json', 'workflow.json', 'trees.json']) copy(`course-workflows/${groundId}/${file}`);
  const treeContext = loadGroundConfig(process.cwd(), groundId);
  copy(treeContext.config.historicalTreeAcceptance.path);
  copy(gateReport(treeContext).benchmark.path);
  copy(control.file);
  copy(control.source.path);
  copy(live + '/courses/index.json');
  writeJson(root, live + '/courses/v2-index.json', { ...data.index, courses: data.entries });
  const groundRef = data.courses[0].groundManifest;
  copy(`${live}/${groundRef.url}`);
  for (const entry of data.entries) copy(`${live}/${entry.manifest.url}`);
  for (const tile of data.ground.tiles.filter(t => t.lod === 0 && t.layers.objects)) copy(`${live}/${tile.layers.objects.url}`);
  fs.mkdirSync(path.dirname(path.join(root, staged)), { recursive: true });
  fs.cpSync(path.join(root, live), path.join(root, staged), { recursive: true });
  const seal = () => writeJson(root, 'output/course-workflow/bro-hof/stages/validate/validation.json',
    { groundId, structuralMappingErrors: [], candidateFiles: inventory(root, [staged]) });
  seal();
  assert.equal(promote(root, groundId, { dryRun: true }).dryRun, true);

  const tile = data.ground.tiles.find(t => t.lod === 0 && planted.easting >= t.bounds.minEasting &&
    planted.easting < t.bounds.maxEasting && planted.northing >= t.bounds.minNorthing && planted.northing < t.bounds.maxNorthing);
  const oldObjects = tile.layers.objects;
  const chunk = readChunk(fs.readFileSync(path.join(root, staged, oldObjects.url)));
  const records = chunk.content.records.filter(r => r.id !== planted.treeId);
  assert.equal(records.length + 1, chunk.content.records.length);
  const newBytes = writeCanonicalJsonChunk({ header: { ...chunk.header, records: { ...chunk.header.records, count: records.length } },
    value: { ...chunk.content, records } });
  tile.layers.objects = assetReferenceForChunk(newBytes, { kind: 'objects', directory: path.posix.dirname(oldObjects.url) });
  fs.writeFileSync(path.join(root, staged, tile.layers.objects.url), newBytes);
  const replaceManifest = (old, value) => {
    const bytes = Buffer.from(JSON.stringify(value)), sha256 = digest(bytes);
    const ref = { ...old, bytes: bytes.length, sha256, url: old.url.replace(old.sha256, sha256) };
    fs.writeFileSync(path.join(root, staged, ref.url), bytes);
    return ref;
  };
  const stripped = replaceManifest(groundRef, data.ground);
  const entries = data.entries.map((entry, i) => ({ ...entry,
    manifest: replaceManifest(entry.manifest, { ...data.courses[i], groundManifest: stripped }) }));
  writeJson(root, staged + '/courses/v2-index.json', { ...data.index, courses: entries });
  seal();
  assert.throws(() => promote(root, groundId, { emit: false }), /reviewed tree landmarks differ at 648505.8_6598185.1/);
  assert.equal(treeLandmarks(root, groundId).checks.find(c => c.id === planted.id).treeId, planted.treeId,
    'the incumbent still contains the identified tree after the refusal');
  assert.equal(fs.existsSync(path.join(root, live, stripped.url)), false, 'no rejected candidate file was published');
});

test('a surveyed tree population needs the locked staged bytes, disjoint ground and an unrounded passing score', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'banvy-surveyed-score-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const ctx = { groundId: 'test', reviewFile: f => path.join(root, f), sampleFile: (name, ext) => name + '.' + ext,
    round: { id: 'fresh', evaluationRole: 'unseen' }, rel: f => path.relative(root, f) };
  const write = (file, value) => {
    fs.writeFileSync(ctx.reviewFile(file), JSON.stringify(value));
    return fileDigest(root, file);
  };
  const ground = 'grounds/test/ground-v2-' + 'a'.repeat(64) + '.json';
  const survey = { windows: [{ id: 'measured', west: 25, north: 10, spacing: 1, width: 5, height: 5 }] };
  const hashes = { windows: write('reference-windows.json', { windows: [{ id: 'one', role: 'unseen', bbox: [0, 0, 10, 10] }] }),
    annotations: write('reference-annotations.json', []), reference: write('reference.geojson', { features: [] }) };
  const players = { methods: ['player-detailed:test', 'player-map:test'], sha256: 'b'.repeat(64) };
  const lock = { playerPopulation: players, populationGroundManifest: ground, referenceLockSha256: write('reference-lock.json', { hashes }) };
  const benchmark = { round: 'fresh', detectorLockSha256: write('detector-lock.json', lock), publishedGroundManifest: ground,
    roles: { unseen: ['one'] }, referenceLock: hashes, playerPopulation: players, results: Object.fromEntries(players.methods.map(name =>
      [name, { unseen: { tp: 36, missed: 4, extra: 4, recall: .9, precision: .9 } }])) };
  const gate = () => surveyedPopulationGate(ctx, ground, survey, ['test']);
  write('benchmark.json', benchmark);
  assert.equal(gate().status, 'passed');
  assert.throws(() => surveyedPopulationGate(ctx, ground, survey, ['test', 'second']), /both players/);
  assert.throws(() => surveyedPopulationGate(ctx, ground + 'other', survey, ['test']), /exact staged ground/);
  assert.throws(() => surveyedPopulationGate(ctx, ground, { windows: [{ ...survey.windows[0], west: 13 }] }, ['test']), /overlaps/);
  benchmark.results['player-detailed:test'].unseen = { tp: 8999, missed: 1001, extra: 1001, recall: .9, precision: .9 };
  write('benchmark.json', benchmark);
  assert.throws(gate, /misses the independent placement gate/);
  write('reference-annotations.json', [1]);
  assert.throws(gate, /changed after the reference was frozen/);
});

test('discovery recovers both independently reported omissions from the machine classifications alone', () => {
  const survey = JSON.parse(fs.readFileSync('geo_data/course-v2/tjusta/acquisition/isolated-crown-survey.json'));
  for (const w of survey.windows) {
    const c = { key: 'stand', centroid: w.seed, apex: w.seed, campaignId: w.campaignId,
      truthZone: 'A', representation: 'stand', heightMetres: w.id.includes('01') ? 15.7 : 5.83, radiusMetres: 1 };
    const grid = { width: w.width, height: w.height, originEasting: w.west, originNorthing: w.north,
      sampleSpacingMetres: w.spacing, dtype: 'float32', sha256: w.floatWindowSha256 };
    const bytes = Buffer.from(w.heightsFloat32, 'base64');
    const locate = candidates => findIsolatedCrowns(candidates, grid, bytes, w.campaignId);
    if (w.playingSurface) {
      const centres = w.members ?? [w.seed];
      const candidates = centres.map((centre, i) => ({ ...c, key: 'fairway-' + i, centroid: centre, apex: centre,
        heightMetres: w.members ? [5.2, 3.9][i] : 3.33, representation: 'excluded', exclusionReason: 'fairway' }));
      const scan = rows => findIsolatedCrowns(rows, grid, bytes, w.campaignId, { fairway: true });
      assert.deepEqual(scan(candidates).map(q => q.candidate), candidates.map(q => q.key));
      assert.deepEqual(scan(candidates.map(q => ({ ...q, exclusionReason: 'green' }))), []);
      assert.deepEqual(scan([...candidates, { ...candidates[0], key: 'tree', representation: 'individual', exclusionReason: null }]), []);
      assert.deepEqual(locate([{ ...c, exclusionReason: w.playingSurface, representation: 'excluded' }]), []);
      continue;
    }
    assert.deepEqual(locate([c]).map(row => row.candidate), ['stand']);
    assert.deepEqual(locate([{ ...c, exclusionReason: 'fairway' }]), []);
    assert.deepEqual(locate([c, { ...c, key: 'other', representation: 'individual' }]), []);
  }
});
