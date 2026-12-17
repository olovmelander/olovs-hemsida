import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { detailedSiteFits, fitDetailedSite } from './site-camera.mjs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { emptyRepository, buildCandidateFixture, tidy } from './test-fixture.mjs';
import { setupWorkflow } from './setup.mjs';
import { STAGES, workflowTemplate, validateWorkflow } from './standard.mjs';
import { safePath, writeJson, readJson, fileDigest, importClosure, codeInventory } from './io.mjs';
import { plan, runThrough, runStage } from './runner.mjs';
import { candidate, inspectGround, terrainErrors } from './audit.mjs';
import { reviewErrors, releaseCheck } from './release.mjs';
import { workerTreeAdmission } from '../../tools/check-worker-tree-admission.mjs';
import { MAP_GROUND_FRAMES } from '../../apps/golf/src/map/map-frames.mjs';
import { loadGroundConfig } from '../../tools/tree-pipeline/config.mjs';
import { loadReference, samplePlayerPopulation, scoreWindows } from '../../tools/tree-pipeline/benchmark.mjs';
import { publishedGround } from '../../tools/tree-pipeline/published-population.mjs';
import { treeRecord } from '../course-v2/vegetation/object-compiler.mjs';
import { checkNewCourses, VISUAL_REFERENCE_GROUNDS } from './check-new.mjs';
import { visualChanges } from './visual-impact.mjs';
import { comparisonBase } from './comparison-base.mjs';
import { acceptancePath, admitAccepted, openItems } from './acceptance.mjs';
import { admitAdvisory, admitReviewed, answer, recordVerdicts, verifyHistoricalReview, verdictProblems, visualReviewPath } from './visual-review.mjs';
import { main } from './cli.mjs';

function repo(t) { const r = emptyRepository(); t.after(() => tidy(r)); return r; }
const init = { groundId: 'new-ground', name: 'New course', courses: [{ slug: 'new-main', holes: 18 }, { slug: 'new-nine', holes: 9 }], bbox: [16, 59, 16.1, 59.1] };

test('adoption preserves real Ribbingsfors, Lidingö and shared Johannesberg manifests and pending reviews', t => {
  const root = repo(t), real = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  const index = readJson(real, 'apps/golf/public/courses/v2-index.json');
  const ids = ['ribbingsfors', 'lidingo', 'johannesberg'];
  index.courses = index.courses.filter(c => ids.includes(c.groundId));
  writeJson(root, 'apps/golf/public/courses/v2-index.json', index);
  const player = readJson(real, 'apps/golf/public/courses/index.json');
  player.courses = player.courses.filter(c => index.courses.some(e => e.slug === c.slug));
  writeJson(root, 'apps/golf/public/courses/index.json', player);
  const copy = p => { const dest = safePath(root, p); fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.copyFileSync(safePath(real, p), dest); };
  for (const entry of index.courses) {
    copy(`apps/golf/public/${entry.manifest.url}`);
    const c = readJson(real, `apps/golf/public/${entry.manifest.url}`);
    copy(`apps/golf/public/${c.groundManifest.url}`);
    copy(`geo_data/course-v2/${entry.groundId}/source-manifest.json`);
  }
  const before = fileDigest(root, 'apps/golf/public/courses/v2-index.json');
  for (const groundId of ids) {
    const w = setupWorkflow(root, { groundId, adopt: true });
    assert.equal(w.releasePolicy, 'advisory');
    assert.equal(w.courses.length, groundId === 'johannesberg' ? 2 : 1);
    assert.ok(Object.values(readJson(root, w.reviewFile).gates).every(g => g.status === 'pending'));
    assert.deepEqual(inspectGround(root, groundId).errors, []);
  }
  assert.equal(fileDigest(root, 'apps/golf/public/courses/v2-index.json'), before);
});

test('new ground scaffold is non-destructive, pending and complete for every routing', t => {
  const root = repo(t), before = fileDigest(root, 'apps/golf/public/courses/v2-index.json');
  const w = setupWorkflow(root, init);
  assert.equal(w.releasePolicy, 'required');
  assert.equal(readJson(root, w.sourceManifest).legacyFrame, null);
  const review = readJson(root, w.reviewFile);
  assert.equal(review.holes.length, 27);
  assert.ok(review.holes.every(h => Object.keys(h.categories).length === 7));
  assert.equal(review.candidateDigest, null);
  assert.equal(fileDigest(root, 'apps/golf/public/courses/v2-index.json'), before);
  assert.throws(() => setupWorkflow(root, init), /overwrite/);
  assert.throws(() => setupWorkflow(root, { ...init, groundId: 'invalid-ground', bbox: [17, 59, 16, 60] }), /bounds/);
  assert.equal(fs.existsSync(path.join(root, 'course-workflows/invalid-ground')), false);
});
test('configuration rejects misspelled fields, path escapes, duplicate layouts and invalid stage commands', () => {
  const w = workflowTemplate(init);
  for (const mutate of [x => x.standard = 'v0', x => x.courses.push(x.courses[0]),
    x => x.sourceManifest = '../outside.json', x => x.stages.terrain.command = ['bash', '-c', 'echo'],
    x => x.stages.terrain = { command: ['node', 'adapter.mjs'], inputs: ['adapter.mjs'], outputs: ['apps/golf/public/pack.bin'] },
    x => x.performence = {}, x => x.watch = [], x => x.performance.maxFrameP95Ms.mobile = 0]) {
    const broken = structuredClone(w); mutate(broken); assert.ok(validateWorkflow(broken).length);
  }
});
test('filesystem references reject traversal and symlinks', t => {
  const root = repo(t);
  for (const p of ['../escape', '/tmp/escape', 'C:/escape', 'x/../escape', '.git/config', 'x\\y']) assert.throws(() => safePath(root, p));
  fs.symlinkSync(root, path.join(root, 'link'), process.platform === 'win32' ? 'junction' : 'dir');
  assert.throws(() => safePath(root, 'link/implementation/adapter.mjs'), /symlink/);
});
test('CLI rejects unknown options before mutating a new ground', t => {
  const root = repo(t);
  assert.throws(() => main(['init', '--ground', 'course', '--unsafe', 'yes'], root), /unknown/);
  assert.throws(() => main(['run', '--ground', 'course', '--stage', 'mapping', '--stage', 'terrain'], root), /duplicate/);
  assert.equal(fs.existsSync(path.join(root, 'course-workflows')), false);
});
test('runner executes all six stages, resumes unchanged work and invalidates downstream outputs', t => {
  const root = repo(t), w = setupWorkflow(root, init);
  w.watch = ['implementation'];
  for (const [i, stage] of STAGES.entries()) {
    const output = `output/${stage}.json`;
    const script = `implementation/${stage}.mjs`;
    fs.writeFileSync(safePath(root, script), `import fs from 'node:fs'; fs.mkdirSync('output',{recursive:true}); fs.writeFileSync('${output}', JSON.stringify({stage:'${stage}'}));\n`);
    w.stages[stage] = { command: ['node', script], inputs: [script, ...(i ? [`output/${STAGES[i - 1]}.json`] : [])], outputs: [output] };
  }
  assert.throws(() => runStage(root, w, 'mapping'), /prerequisite/);
  assert.equal(runThrough(root, w, 'validate').length, 6);
  assert.ok(plan(root, w).every(p => p.status === 'current'));
  assert.ok(runThrough(root, w, 'validate').every(p => p.status === 'skipped'));
  fs.writeFileSync(safePath(root, 'output/terrain.json'), 'changed');
  const result = plan(root, w);
  assert.equal(result[0].status, 'current'); assert.equal(result[1].status, 'stale'); assert.equal(result[2].status, 'blocked');
  runThrough(root, w, 'validate'); assert.ok(plan(root, w).every(p => p.status === 'current'));
  fs.appendFileSync(safePath(root, 'implementation/mapping.mjs'), '\n// changed algorithm');
  assert.equal(plan(root, w)[0].status, 'stale');
});
test('a watched module is watched with what it imports, and with nothing else', t => {
  const root = repo(t), w = setupWorkflow(root, init);
  const write = (file, text) => { fs.mkdirSync(path.dirname(safePath(root, file)), { recursive: true }); fs.writeFileSync(safePath(root, file), text); };
  write('implementation/entry.mjs', [
    "import fs from 'node:fs';", "import something from 'a-package';", 'import { a,', "  b } from './lib/a.mjs';", "export * from './lib/b.mjs';",
    "import './lib/side.mjs';", "import table from './lib/table.json' with { type: 'json' };", "export const late = () => import('./lib/late.mjs');",
    "export const from = 'not an import';", ''].join('\n'));
  write('implementation/lib/a.mjs', "export { deep as a, deep as b } from '../deep/deep.mjs';\n");
  write('implementation/deep/deep.mjs', 'export const deep = 1;\n');
  for (const name of ['b', 'side', 'late']) write(`implementation/lib/${name}.mjs`, 'export const x = 1;\n');
  write('implementation/lib/table.json', '{}\n');
  write('implementation/unrelated.mjs', "import './lib/a.mjs';\n");
  const closure = ['implementation/deep/deep.mjs', 'implementation/entry.mjs', 'implementation/lib/a.mjs', 'implementation/lib/b.mjs',
    'implementation/lib/late.mjs', 'implementation/lib/side.mjs', 'implementation/lib/table.json'];
  assert.deepEqual(importClosure(root, ['implementation/entry.mjs']), closure);
  assert.deepEqual(Object.keys(codeInventory(root, ['implementation/entry.mjs', 'implementation/lib/table.json', 'geo_data'])).filter(f => f.startsWith('implementation/')), closure,
    'a path that is not a module is watched as it stands, and nothing is counted twice');

  // the runner: an edit outside the closure leaves every stage current, an edit inside it expires them
  w.watch = ['implementation/entry.mjs'];
  for (const [i, stage] of STAGES.entries()) {
    const output = `output/${stage}.json`, script = `stages/${stage}.mjs`;
    write(script, `import fs from 'node:fs'; fs.mkdirSync('output',{recursive:true}); fs.writeFileSync('${output}', '{}');\n`);
    w.stages[stage] = { command: ['node', script], inputs: [script, ...(i ? [`output/${STAGES[i - 1]}.json`] : [])], outputs: [output] };
  }
  runThrough(root, w, 'validate');
  write('implementation/unrelated.mjs', '// the start menu, say\n');
  write('implementation/new-file.mjs', 'export const y = 2;\n');
  assert.ok(plan(root, w).every(p => p.status === 'current'), 'code no stage runs does not expire a stage');
  write('implementation/deep/deep.mjs', 'export const deep = 2;\n');
  assert.equal(plan(root, w)[0].status, 'stale', 'a module two imports away does');

  write('implementation/computed.mjs', 'export const load = name => import(name);\n');
  assert.throws(() => importClosure(root, ['implementation/computed.mjs']), /computed import\(\) cannot be watched/);
  write('implementation/missing.mjs', "import './gone.mjs';\n");
  assert.throws(() => importClosure(root, ['implementation/missing.mjs']), /imports \.\/gone\.mjs, which is not a file/);
  write('implementation/outside.mjs', "import '../../elsewhere.mjs';\n");
  assert.throws(() => importClosure(root, ['implementation/outside.mjs']), /leaves the repository/);
});
test('failed adapters and absent outputs never receive a successful receipt', t => {
  const root = repo(t), w = setupWorkflow(root, init); w.watch = ['implementation'];
  w.stages.sources = { command: ['node', 'implementation/adapter.mjs'], inputs: ['implementation/adapter.mjs'], outputs: ['output/expected.json'] };
  assert.throws(() => runStage(root, w, 'sources', { execute: () => ({ status: 7 }) }), /exit 7/);
  assert.equal(readJson(root, 'course-workflows/new-ground/build-records/sources.json').status, 'failed');
  assert.throws(() => runStage(root, w, 'sources', { execute: () => ({ status: 0 }) }), /ENOENT/);
  assert.equal(fs.existsSync(path.join(root, 'course-workflows/new-ground/.run-lock')), false);
  assert.throws(() => runStage(root, w, 'sources', { execute: () => {
    fs.appendFileSync(safePath(root, 'implementation/adapter.mjs'), '// changed input');
    writeJson(root, 'output/expected.json', {}); return { status: 0 };
  } }), /modified its own inputs/);
  fs.writeFileSync(safePath(root, 'course-workflows/new-ground/.run-lock'), '');
  assert.throws(() => runStage(root, w, 'sources'), /EEXIST/);
});
test('a retained tree gate blocks final admission even with a fully qualified mandatory candidate', t => {
  // Both production planters require a registered map frame. The terrain, pack and trees here are synthetic.
  const groundId = 'bro-hof', playerFrame = MAP_GROUND_FRAMES[groundId];
  const { easting, northing } = playerFrame.legacyOriginEpsg3006;
  const marks = Array.from({ length: 40 }, (_, i) => [easting + 6 + (i % 8) * 11, northing + 6 + Math.floor(i / 8) * 11]);
  const trees = [...marks.slice(0, 39), [easting + 94, northing + 75]].map(([easting, northing], i) =>
    treeRecord({ id: `tree-${groundId}-${String(i + 1).padStart(6, '0')}`, groundId, easting, northing,
    candidate: { heightMetres: 5, radiusMetres: 2 }, baseHeightRH2000: 20, sourceId: 'fixture-laser', capturedAt: '2021-04-17',
    truthZone: 'A', confidence: 0.9, subtype: 'broadleaf', typeConfidence: 0.95, play: 'near' }));
  const root = repo(t), { w } = buildCandidateFixture(root, { objects: trees, groundId, playerFrame });
  assert.equal(releaseCheck(root, w).ready, true);
  const from = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  // The fixture is Tjusta as its retained decision of 6 December left it: on the last round that decision scored, before any exception.
  const live = readJson(from, 'course-workflows/tjusta/trees.json');
  assert.equal(live.ownerDecisions[0].status, 'retain-placement-gate');
  const source = { ...live, activeRound: live.ownerDecisions[0].benchmarks.at(-1).round, ownerExceptions: [] };
  const config = JSON.parse(JSON.stringify(source).replaceAll('tjusta', w.groundId));
  const file = `course-workflows/${w.groundId}/trees.json`;
  writeJson(root, file, config);
  const original = source.ownerDecisions[0].benchmarks.find(item => item.round === source.activeRound);
  const target = config.ownerDecisions[0].benchmarks.find(item => item.round === config.activeRound);
  fs.mkdirSync(path.dirname(safePath(root, target.path)), { recursive: true });
  fs.copyFileSync(safePath(from, original.path), safePath(root, target.path));
  const report = releaseCheck(root, w);
  assert.equal(report.ready, false);
  assert.equal(report.reviewReady, false);
  assert.equal(report.errors.length, 1);
  assert.match(report.errors[0], /tree release blocked.*precision 0.908, recall 0.725 on 109 unseen crowns/);
  assert.ok(admitAdvisory(root, w, { publicRoot: w.publicRoot }).errors.includes(report.errors[0]));
  assert.ok(admitAccepted(root, w, { publicRoot: w.publicRoot }).errors.includes(report.errors[0]));
  assert.ok(!admitReviewed(root, w, { publicRoot: w.publicRoot }).errors.includes(report.errors[0]));
  fs.appendFileSync(safePath(root, target.path), ' ');
  assert.match(releaseCheck(root, w).errors.join('\n'), /benchmark differs from the retained decision/);
  fs.unlinkSync(safePath(root, target.path));
  assert.match(releaseCheck(root, w).errors.join('\n'), /tree release evidence:.*benchmark-r2/);

  // A new synthetic round on a disjoint window can clear the hold while keeping both original scores.
  const dir = config.reviewDir;
  for (const pin of source.ownerDecisions[0].benchmarks) {
    const suffix = source.rounds.find(round => round.id === pin.round).sampleSuffix;
    for (const name of [`benchmark${suffix}.json`, `reference-windows${suffix}.json`]) {
      fs.copyFileSync(safePath(from, `${source.reviewDir}/${name}`), safePath(root, `${dir}/${name}`));
    }
  }
  const round = { ...config.rounds.find(declared => declared.id === 'r2'), id: 'r9', methodName: 'r9-detector', sampleSuffix: '-r9' };
  config.courseSlugs = w.courses.map(course => course.slug);
  config.rounds.push(round);
  config.activeRound = round.id;
  config.publication.scope = [easting, northing, easting + 100, northing + 90];
  writeJson(root, file, config);
  const save = (name, value) => {
    const rel = `${dir}/${name}`;
    writeJson(root, rel, value);
    return fileDigest(root, rel);
  };
  const mark = box => {
    const hashes = {
      windows: save('reference-windows-r9.json', { windows: [{ id: 'new', role: 'unseen', bbox: box }] }),
      annotations: save('reference-annotations-r9.json', { fixture: 'synthetic independent markings' }),
      reference: save('reference-r9.geojson', { features: marks.map(([easting, northing], i) => ({
        properties: { id: `reference-${i}`, easting, northing, heightMetres: 5, window: 'new', scored: true },
        geometry: { type: 'Point', coordinates: [easting, northing] },
      })) }),
    };
    const referenceLock = save('reference-lock-r9.json', { hashes, counts: { unseen: { scored: 40 } } });
    const configured = loadGroundConfig(root, w.groundId);
    const ctx = { ...configured, paths: { ...configured.paths, publicDir: safePath(root, w.publicRoot) } };
    const reference = loadReference(ctx);
    const sampled = samplePlayerPopulation(ctx, reference);
    const playerPopulation = { methods: sampled.names, sha256: sampled.sha256 };
    const publishedGroundManifest = publishedGround(ctx).groundManifestUrl;
    const detectorLockSha256 = save('detector-lock-r9.json', {
      referenceLockSha256: referenceLock, playerPopulation, populationGroundManifest: publishedGroundManifest,
    });
    const results = { 'r9-detector': { unseen: { tp: 39, missed: 1, extra: 1, precision: 0.975, recall: 0.975 } } };
    for (const name of sampled.names) results[name] = { unseen: scoreWindows(reference, sampled.methods[name], ['new']) };
    save('benchmark-r9.json', { round: 'r9', referenceLock: hashes, detectorLockSha256, publishedGroundManifest, playerPopulation, results });
  };
  mark(readJson(root, `${dir}/reference-windows-r2.json`).windows[0].bbox);
  assert.match(releaseCheck(root, w).errors.join('\n'), /geographically disjoint/);
  mark(config.publication.scope);
  const production = `course-workflows/${w.groundId}/production.json`;
  writeJson(root, production, { vegetation: {} });
  assert.match(releaseCheck(root, w).errors.join('\n'), /still uses automatic planting/);
  const publishRows = (targetRoot, objects) => {
    const candidates = { path: `${dir}/candidates.csv` };
    const header = 'id,decision,play,easting,northing,objectHeightMetres,radiusMetres,type';
    const rows = objects.map(r => [r.id, 'retain', r.play, r.easting, r.northing, r.objectHeightMetres, r.radiusMetres, r.subtype].join(','));
    fs.writeFileSync(safePath(targetRoot, candidates.path), [header, ...rows, ''].join('\n'));
    candidates.sha256 = fileDigest(targetRoot, candidates.path);
    writeJson(targetRoot, `${dir}/pipeline/candidates.json`, { result: { round: 'r9' }, outputs: [candidates] });
    writeJson(targetRoot, production, { vegetation: { reviewed: { candidates, scope: config.publication.scope } } });
    return candidates;
  };
  publishRows(root, trees);
  const qualified = releaseCheck(root, w);
  assert.deepEqual(qualified.errors, []);
  assert.equal(qualified.ready, true);
  const receiptPath = `${dir}/pipeline/candidates.json`;
  const receipt = readJson(root, receiptPath);
  const groupPath = `${dir}/crown-group-review-r9.json`;
  const groupSha = save('crown-group-review-r9.json', { groups: [{ bbox: config.publication.scope }] });
  writeJson(root, receiptPath, { ...receipt, inputs: [{ path: groupPath, sha256: groupSha }],
    result: { ...receipt.result, groupReview: groupPath } });
  assert.match(releaseCheck(root, w).errors.join('\n'), /geographically disjoint/);
  fs.appendFileSync(safePath(root, groupPath), ' ');
  assert.match(releaseCheck(root, w).errors.join('\n'), /crown group evidence changed/);
  const pilotPath = `${dir}/woodland-placement.json`;
  for (const purpose of ['development', 'unrecognised', 'placement']) {
    const sha256 = save('woodland-placement.json', { purpose, patches: [{ bbox: config.publication.scope }] });
    writeJson(root, receiptPath, { ...receipt, inputs: [{ path: pilotPath, sha256 }],
      result: { ...receipt.result, woodlandReview: pilotPath } });
    assert.match(releaseCheck(root, w).errors.join('\n'), purpose === 'placement' ? /typed player draws/ : /independent qualification/);
  }
  writeJson(root, receiptPath, receipt);
  const benchmarkName = 'benchmark-r9.json';
  const passing = readJson(root, `${dir}/${benchmarkName}`);
  const excepted = structuredClone(passing);
  excepted.results['r9-detector'].unseen = { tp: 39, missed: 1, extra: 5, precision: 0.886, recall: 0.975 };
  const exceptedSha = save(benchmarkName, excepted);
  assert.match(releaseCheck(root, w).errors.join('\n'), /precision 0.886, recall 0.975/);
  writeJson(root, file, { ...config, ownerExceptions: [{ gate: 'held-out-precision-recall', round: 'r9', decidedBy: 'owner',
    decidedOn: '2026-12-06', record: 'synthetic exception for this fixture', decision: 'Accept the synthetic measured false positives in the fixture.',
    benchmark: { path: `${dir}/${benchmarkName}`, sha256: exceptedSha }, measured: { precision: 0.886, recall: 0.975 } }] });
  assert.deepEqual(releaseCheck(root, w).errors, []);
  save(benchmarkName, passing);
  writeJson(root, file, config);
  const sparseRoot = repo(t);
  const sparse = buildCandidateFixture(sparseRoot, { objects: trees.slice(0, 1), groundId, playerFrame });
  fs.cpSync(safePath(root, dir), safePath(sparseRoot, dir), { recursive: true });
  writeJson(sparseRoot, file, config);
  publishRows(sparseRoot, trees.slice(0, 1));
  assert.match(releaseCheck(sparseRoot, sparse.w).errors.join('\n'), /released reviewed placements score precision 1, recall 0.025.*1 matched, 0 extra, 39 missed/);
  // An exception may name a ground reviewed after its round was scored; that ground is held to the scores the round recorded.
  writeJson(sparseRoot, `${dir}/${benchmarkName}`, excepted);
  const laterGround = publishedGround({ groundId: sparse.w.groundId, paths: { publicDir: safePath(sparseRoot, sparse.w.publicRoot) } }).groundManifestUrl;
  const exception = { gate: 'held-out-precision-recall', round: 'r9', decidedBy: 'owner', decidedOn: '2026-12-06', record: 'synthetic exception for this fixture',
    decision: 'Accept the synthetic measured false positives in the fixture.', measured: { precision: 0.886, recall: 0.975 },
    benchmark: { path: `${dir}/${benchmarkName}`, sha256: fileDigest(sparseRoot, `${dir}/${benchmarkName}`) } };
  writeJson(sparseRoot, file, { ...config, ownerExceptions: [exception] });
  assert.match(releaseCheck(sparseRoot, sparse.w).errors.join('\n'), /released reviewed placements score precision 1, recall 0.025/, 'an exception that names no ground releases only the scored one');
  const releasedGround = { groundManifest: laterGround, changedSince: 'Synthetic: every tree but one was removed after the round was scored.', record: `${dir}/${benchmarkName}` };
  writeJson(sparseRoot, file, { ...config, ownerExceptions: [{ ...exception, releasedGround }] });
  assert.match(releaseCheck(sparseRoot, sparse.w).errors.join('\n'), /released reviewed placements draw worse on the scored plots.*1 matched, 0 extra, 39 missed/);
  writeJson(sparseRoot, file, { ...config, ownerExceptions: [{ ...exception, releasedGround: { ...releasedGround, groundManifest: laterGround.replace(/[0-9a-f]{64}/, 'c'.repeat(64)) } }] });
  assert.match(releaseCheck(sparseRoot, sparse.w).errors.join('\n'), /released reviewed placements score precision 1, recall 0.025/, 'another ground than the one named');
  const candidates = publishRows(root, [{ ...trees[0], easting: trees[0].easting + 10 }, ...trees.slice(1)]);
  assert.match(releaseCheck(root, w).errors.join('\n'), /released tree.*differs from its reviewed coordinates/);
  fs.appendFileSync(safePath(root, candidates.path), 'another-tree,placed\n');
  assert.match(releaseCheck(root, w).errors.join('\n'), /differ from the reviewed candidates/);
});

test('complete synthetic candidate passes release; stale reviews, corrupt bytes and regressions fail', t => {
  const root = repo(t), fixture = buildCandidateFixture(root), { w, review, candidateDigest } = fixture;
  assert.deepEqual(reviewErrors(root, w, review, candidateDigest), []);
  const passed = releaseCheck(root, w);
  assert.deepEqual(passed.errors, []); assert.equal(passed.ready, true); assert.ok(passed.byteVerification.chunks > 469);
  const metadataOnly = releaseCheck(root, w, { verifyBytes: false });
  assert.equal(metadataOnly.reviewReady, true); assert.equal(metadataOnly.ready, false);
  const unconfigured = structuredClone(w); unconfigured.stages.terrain.command = null;
  assert.ok(releaseCheck(root, unconfigured).errors.some(e => e.includes('build.terrain: unconfigured')));
  const cases = [
    r => r.candidateDigest = '0'.repeat(64),
    r => r.holes.pop(), r => r.holes.push(r.holes[0]),
    r => r.holes[0].categories.bunkers.status = 'unknown',
    r => r.holes[0].categories.tees.status = 'not-applicable',
    r => r.gates.webgpu.status = 'pending',
    r => r.gates.mobile.evidence = [],
    r => r.performance[0].runs.forEach(x => x.candidate.frameP95Ms = 15),
    r => r.performance[1].candidateDigest = '0'.repeat(64),
    r => r.performance[2].runs.pop(),
    r => r.performance[2].runs[0].candidate.frameP95Ms = null,
  ];
  for (const mutate of cases) { const r = structuredClone(review); mutate(r); assert.ok(reviewErrors(root, w, r, candidateDigest).length); }
  fs.appendFileSync(safePath(root, review.gates.sources.evidence[0].path), ' edited');
  assert.ok(reviewErrors(root, w, review, candidateDigest).some(e => e.includes('changed evidence')));
  fs.writeFileSync(safePath(root, review.gates.sources.evidence[0].path), 'SYNTHETIC TEST EVIDENCE ONLY');
  const graph = candidate(root, w);
  const tile = graph.ground.tiles[0].layers.terrain;
  const file = safePath(root, `${w.publicRoot}/${tile.url}`), bytes = fs.readFileSync(file);
  const broken = Buffer.from(bytes); broken[broken.length - 1] ^= 1; fs.writeFileSync(file, broken);
  assert.equal(releaseCheck(root, w).ready, false);
  fs.writeFileSync(file, bytes);
  const playerPath = `${w.publicRoot}/courses/index.json`, player = readJson(root, playerPath);
  player.courses[0].holes = 9; writeJson(root, playerPath, player);
  assert.ok(releaseCheck(root, w).errors.some(e => e.includes('player catalogue')));
  player.courses[0].holes = 2; writeJson(root, playerPath, player);
  const fallbackPath = safePath(root, `${w.publicRoot}/courses/fixture-main/pack.bin`), fallback = fs.readFileSync(fallbackPath);
  fs.writeFileSync(fallbackPath, Buffer.alloc(fallback.length));
  assert.equal(releaseCheck(root, w).ready, false);
  fs.writeFileSync(fallbackPath, fallback);
  const badGround = structuredClone(graph.ground); badGround.tiles[0].parentId = 'l1/7/7';
  assert.ok(terrainErrors(badGround).some(e => e.includes('parent')));
  const priorDigest = candidate(root, w).candidateDigest;
  fs.appendFileSync(safePath(root, 'implementation/adapter.mjs'), '// new renderer');
  assert.notEqual(candidate(root, w).candidateDigest, priorDigest);
  assert.ok(releaseCheck(root, w).errors.some(e => e.includes('stale')));
});
test('candidate identity and build receipts survive promotion without retaining staged assets', t => {
  const root = repo(t), { w } = buildCandidateFixture(root);
  fs.cpSync(safePath(root, w.publicRoot), safePath(root, 'apps/golf/public'), { recursive: true });
  assert.equal(candidate(root, w).candidateDigest, candidate(root, w, { publicRoot: 'apps/golf/public' }).candidateDigest);
  fs.rmSync(safePath(root, w.publicRoot), { recursive: true });
  assert.equal(releaseCheck(root, w, { publicRoot: 'apps/golf/public' }).ready, true);
  const audit = inspectGround(root, w.groundId, { sourceManifest: w.sourceManifest });
  assert.equal(audit.terrain.tiles, 469); assert.equal(audit.perHoleReview, 'unknown');
  const wrong = structuredClone(w); wrong.courses[0].holes = 9;
  assert.throws(() => candidate(root, wrong, { publicRoot: 'apps/golf/public' }), /every shared routing/);
  const source = readJson(root, w.sourceManifest); source.canonicalFrame.originStatus = 'pending-control-approval';
  source.canonicalFrame.origin = { easting: null, northing: null, heightRH2000: null };
  writeJson(root, w.sourceManifest, source);
  assert.ok(releaseCheck(root, w, { publicRoot: 'apps/golf/public' }).errors.some(e => e.includes('independent control')));
});
test('PR admission compares the actual merge with its base while pushes and grouped changes retain their full range', t => {
  const root = repo(t);
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const commit = message => { git('add', '.'); git('commit', '-qm', message); return git('rev-parse', 'HEAD'); };
  const course = { slug: 'fixture', groundId: 'fixture' };
  const pack = character => writeJson(root, 'apps/golf/public/courses/index.json', {
    courses: [{ slug: course.slug, sha256: character.repeat(64) }],
  });
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 'Course test'); git('config', 'user.email', 'course@example.invalid');
  writeJson(root, 'apps/golf/public/courses/v2-index.json', { courses: [course] });
  pack('a');
  const old = commit('original pack');
  git('switch', '-qc', 'method');
  fs.writeFileSync(path.join(root, 'method.txt'), 'updated method');
  const method = commit('method change');
  git('switch', '-q', 'main');
  pack('b');
  const current = commit('new pack on main');
  git('merge', '-q', '--no-ff', 'method', '-m', 'test merge');
  const event = { pull_request: { base: { sha: old }, head: { sha: method } } };
  assert.equal(checkNewCourses(root, old).ready, false, 'the stale payload wrongly charges main’s pack to the PR');
  assert.equal(comparisonBase(root, 'pull_request', event), current);
  assert.deepEqual(checkNewCourses(root, current), { ready: true, grounds: [] });
  assert.equal(comparisonBase(root, 'push', { before: old }), old);
  assert.equal(comparisonBase(root, 'merge_group', { merge_group: { base_sha: old } }), old);
  assert.equal(comparisonBase(root, 'workflow_dispatch', {}), current);
  assert.equal(comparisonBase(root, 'push', { before: '0'.repeat(40) }), current);
  assert.throws(() => comparisonBase(root, 'pull_request', { pull_request: { head: { sha: old } } }), /second parent/);
  assert.throws(() => comparisonBase(root, 'merge_group', {}), /no comparison base/);
  git('switch', '-qc', 'visible', current);
  pack('c');
  const changed = commit('genuine visible change in the PR');
  git('switch', '--detach', '-q', current);
  git('merge', '-q', '--no-ff', 'visible', '-m', 'visible merge');
  const selected = comparisonBase(root, 'pull_request', { pull_request: { head: { sha: changed } } });
  assert.deepEqual(checkNewCourses(root, selected).grounds.map(g => [g.groundId, g.ready]), [['fixture', false]]);
});

test('CI requires new-course reviews and preserves mandatory policy from the base commit', t => {
  const root = repo(t);
  const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  git(['init', '-q']); git(['config', 'user.name', 'Test']); git(['config', 'user.email', 'test@example.invalid']);
  const index = { $schema: 'fixture', schemaVersion: 2, courses: [{ slug: 'old-course', groundId: 'old-ground' }] };
  writeJson(root, 'apps/golf/public/courses/v2-index.json', index);
  git(['add', 'apps/golf/public/courses']); git(['-c', 'commit.gpgsign=false', 'commit', '-qm', 'fixture base']);
  const base = git(['rev-parse', 'HEAD']);
  assert.equal(checkNewCourses(root, base).ready, true);
  writeJson(root, 'apps/golf/public/courses/index.json', { fmt: 1, courses: [{ slug: 'legacy-only' }] });
  assert.ok(checkNewCourses(root, base).grounds.some(g => g.slug === 'legacy-only' && !g.ready));
  writeJson(root, 'apps/golf/public/courses/index.json', { fmt: 1, courses: [] });
  index.courses.push({ slug: 'new-main', groundId: 'new-ground' }); writeJson(root, 'apps/golf/public/courses/v2-index.json', index);
  assert.equal(checkNewCourses(root, base).ready, false);
  const w = workflowTemplate(init); writeJson(root, 'course-workflows/new-ground/workflow.json', w);
  const checker = () => ({ groundId: 'new-ground', ready: true, errors: [] });
  assert.equal(checkNewCourses(root, base, { checkRelease: checker }).ready, true);
  w.releasePolicy = 'advisory'; writeJson(root, 'course-workflows/new-ground/workflow.json', w);
  assert.equal(checkNewCourses(root, base, { checkRelease: checker }).ready, false); // advisory, and nobody accepted it
  const accepted = () => ({ groundId: 'new-ground', ready: true, errors: [] });
  assert.equal(checkNewCourses(root, base, { checkRelease: checker, checkAcceptance: accepted }).ready, true);
  w.releasePolicy = 'required'; writeJson(root, 'course-workflows/new-ground/workflow.json', w);
  git(['add', 'apps/golf/public/courses/v2-index.json', 'course-workflows/new-ground/workflow.json']); git(['-c', 'commit.gpgsign=false', 'commit', '-qm', 'qualified fixture']);
  const qualified = git(['rev-parse', 'HEAD']);
  w.releasePolicy = 'advisory'; writeJson(root, 'course-workflows/new-ground/workflow.json', w);
  assert.equal(checkNewCourses(root, qualified, { checkRelease: checker, checkAcceptance: accepted }).ready, false); // no acceptance downgrades a mandatory ground
  fs.unlinkSync(safePath(root, 'course-workflows/new-ground/workflow.json'));
  assert.equal(checkNewCourses(root, qualified, { checkRelease: checker }).ready, false);
  assert.throws(() => checkNewCourses(root, 'main'), /full commit/);
});
test('an owner acceptance admits one named generation, names every open item and still checks the bytes', t => {
  const root = repo(t), { w } = buildCandidateFixture(root), publicRoot = 'apps/golf/public';
  fs.cpSync(safePath(root, w.publicRoot), safePath(root, publicRoot), { recursive: true });
  w.releasePolicy = 'advisory';
  const admit = () => admitAccepted(root, w, { publicRoot });
  assert.match(admit().errors[0], /recorded owner acceptance/);
  writeJson(root, w.reviewFile, { ...readJson(root, w.reviewFile), performance: [] });
  assert.deepEqual(openItems(root, w, { publicRoot }).items, ['release-review']); // nobody measured it
  const graph = candidate(root, w, { publicRoot });
  // CI has none of the private inputs the build read; the acceptance needs the published ground alone
  for (const stage of Object.values(w.stages)) for (const input of stage.inputs) fs.rmSync(safePath(root, input), { force: true });
  const acceptance = { schemaVersion: 1, groundId: w.groundId, courses: ['fixture-main'], groundManifestSha256: graph.courses[0].groundManifest.sha256,
    decision: 'admit-as-advisory', acceptedBy: 'owner', acceptedOn: '2026-11-24', basis: 'Synthetic test acceptance.', open: { 'release-review': 'not reviewed' } };
  const write = change => { const a = structuredClone(acceptance); change?.(a); writeJson(root, acceptancePath(w.groundId), a); };
  write();
  const admitted = admit();
  assert.deepEqual(admitted.errors, []); assert.equal(admitted.ready, true); assert.ok(admitted.byteVerification.chunks > 469);
  for (const [change, reason] of [
    [a => { a.open = {}; }, /leaves out open item release-review/],
    [a => { a.open.nothing = 'x'; }, /not open/],
    [a => { a.groundManifestSha256 = '0'.repeat(64); }, /another generation/],
    [a => { a.courses = ['other']; }, /other routings/],
    [a => { a.acceptedBy = 'agent'; }, /needs the owner/],
    [a => { a.decision = 'qualified'; }, /identity/],
    [a => { a.extra = 1; }, /acceptance/],
  ]) { write(change); const r = admit(); assert.equal(r.ready, false); assert.match(r.errors.join('; '), reason); }
  write();
  const source = readJson(root, w.sourceManifest);
  source.blockers = [{ id: 'survey', severity: 'release-blocking', description: 'x', exitGate: 'y' }];
  writeJson(root, w.sourceManifest, source);
  assert.match(admit().errors.join('; '), /leaves out open item survey/);
});

test('the reviewer\'s verdict admits a ground on its own: every hole looked at, every doubt answered, every open item named', t => {
  const root = repo(t), { w } = buildCandidateFixture(root), publicRoot = 'apps/golf/public';
  fs.cpSync(safePath(root, w.publicRoot), safePath(root, publicRoot), { recursive: true });
  w.releasePolicy = 'advisory';
  writeJson(root, w.reviewFile, { ...readJson(root, w.reviewFile), performance: [] });
  const graph = candidate(root, w, { publicRoot });
  // CI has none of the private inputs the build read: the reviewer's verdict needs the published ground alone
  for (const stage of Object.values(w.stages)) for (const input of stage.inputs) fs.rmSync(safePath(root, input), { force: true });
  assert.match(admitAdvisory(root, w, { publicRoot }).errors[0], /reviewer's verdict/);
  const ids = graph.courses.flatMap(c => c.holes.map((_, i) => `${c.slug}-h${String(i + 1).padStart(2, '0')}`));
  const report = { groundId: w.groundId, drawnOn: '2026-11-27', gpu: true, sheets: ids.map((id, i) => ({ id, sha256: String(i % 10).repeat(64) })) };
  const verdicts = { reviewer: 'test model (agent), blind look', reviewedOn: '2026-11-27', sheets: ids, looked: Object.fromEntries(ids.map(id => [id, 4])),
    doubts: { [ids[0]]: 'The green in Lätt 3D sits west of where Detaljerad 3D draws it.' }, cannotTell: {} };
  let record=recordVerdicts({groundId:w.groundId,graph,report,verdicts,historical:true});
  const write = () => writeJson(root, visualReviewPath(w.groundId), record);
  write();
  const errors = () => verifyHistoricalReview(root,w,{publicRoot}).errors.join('; ');
  assert.match(errors(), /needs a resolution or a fault/);
  assert.match(errors(), /open release item release-review needs its reason/);
  assert.throws(() => answer(record, ids[0], 'fault', 'too short'), /sentence/);
  record = answer(record, ids[0], 'fault', 'The map draws the green 3 m west; map-course.mjs placeAll is the place to look.');
  record.open['release-review'] = 'The full fourteen-gate review is replaced by this visual review.';
  write();
  assert.match(admitReviewed(root,w,{publicRoot}).errors.join('\n'),/historical visual review lacks candidate-bound/);
  const admitted=verifyHistoricalReview(root,w,{publicRoot});
  assert.deepEqual(admitted.errors,[]); assert.equal(admitted.validHistory,true);
  assert.equal(admitAdvisory(root,w,{publicRoot}).ready,false);
  assert.ok(admitted.byteVerification.chunks > 469);
  for (const [change, reason] of [
    [r => { r.looked = r.looked.slice(1); }, /was not looked at/],
    [r => { delete r.drawn.sheets[ids.at(-1)]; }, /was not drawn/],
    [r => { r.groundManifestSha256 = '0'.repeat(64); }, /another generation/],
    [r => { r.reviewer = 'x'; }, /reviewer/],
    [r => { r.doubts[ids[0]].resolution = 'And it stands after all, as the photo shows.'; }, /not both/],
  ]) { const saved = structuredClone(record); change(record); write(); assert.match(errors(), reason); record = saved; }
  /* a look taken again keeps the answer on a sheet that did not change, and not on one that did */
  const again = recordVerdicts({ groundId: w.groundId, graph, report, verdicts, previous: record, historical:true });
  assert.ok(again.doubts[ids[0]].fault);
  const redrawn = recordVerdicts({ groundId: w.groundId, graph, report: { ...report, sheets: report.sheets.map((s, i) => (i ? s : { ...s, sha256: 'f'.repeat(64) })) }, verdicts, previous: record, historical:true });
  assert.equal(redrawn.doubts[ids[0]].fault, null);
});

import { identity, reviewCandidate } from './visual-candidate.mjs';
import { displayedPanelProof, imageReceipt, imageProblems, reviewReportProblems, siteCameraAngles, verifyBlindLook, reviewManifestDigest } from './visual-proof.mjs';
import { caseProblems, renderCasesFor } from './render-cases.mjs';
import { PNG } from 'playwright-core/lib/utilsBundle';
import { crownCoverage, dryMutation, shotPineSupport, TJUSTA_13_PINES, waterRuns } from '../../tools/course-render-coverage.mjs';
const hash64='a'.repeat(64);

function testCases(candidate){
  const groups={};
  for(const name of renderCasesFor(candidate.ground)){
    const views=name==='pine-ditch'?['ground','approach','overhead','side']:name==='shot-plan'?
      ['recorded-west-pine','recorded-east-pine','current-west-pine','current-east-pine']:['ground','approach','overhead'];
    const files={}, coverage={};
    for(const view of views) {
      coverage[view]={instances:[['trees-pine2-crown-t0',2]],tree:{key:'tall'},interior:1300,pixels:20000,fraction:.065,mutatedInterior:0};
      if (name==='shot-plan') {
        const [x,z]=view.endsWith('-west-pine')?TJUSTA_13_PINES.west:TJUSTA_13_PINES.east;
        Object.assign(coverage[view], {tree:{key:'tall',x,z},crownSpan:{horizontal:.52,vertical:.68}});
      }
      for(const suffix of ['','-repeat','-without-crown','-mask'])files[view+suffix+'.png']=hash64;
    }
    const wet={columns:100,wet:100,longestDry:0},gap={columns:100,wet:72,longestDry:28},dry={columns:30,wet:0,longestDry:30};
    if(name==='pine-ditch'){
      coverage['ditch-draped']=[wet,wet,wet,dry,dry];coverage['ditch-undraped']=[gap,gap,gap,dry,dry];
      coverage.dryCrossing15=Array.from({length:19},()=>({columns:3,wet:0,longestDry:3}));
    }
    if(name==='stadium-island'){coverage.island=[wet,wet,dry];coverage.islandGap=[gap,wet,dry];}
    if(name==='pine-ditch')for(const file of ['ditch-draped.png','ditch-undraped.png','dry-crossing-15.png'])files[file]=hash64;
    if(name==='stadium-island')files['bro-h17-island.png']=hash64;
    groups[name]={files,coverage,metadataSha256:hash64};
  }
  return {candidateDigest:identity(candidate),groups};
}
function syntheticCapture(expected){
  const {candidate,views}=expected;
  const image=(file,role,width,height)=>({role,file,sha256:hash64,width,height,colours:100,lumaDeviation:20.3});
  const sheets=views.map(plan=>{
    const {id,kind}=plan;
    const w=kind==='hole'?1560:plan.width??(kind==='map'?824:1280),h=kind==='hole'?1560:plan.height??(kind==='map'?1830:720);
    const panels=plan.panels.map(role=>({...image(kind==='hole'?id+'-'+role+(role==='photo'?'.png':'.jpg'):id+'.jpg',role,
      role==='map'?824:role==='detailed-mobile-emulation'?412:1280,role==='map'?1830:role==='detailed-mobile-emulation'?915:720),
      ...(kind==='hole'?{onSheet:{bounds:[55,60,500,375],samples:81,matched:81,correlation:.99,meanChannelError:1.2,visibleFraction:1}}:{}),
      ...(role==='photo'?{source:{acquisitionSha256:candidate.photo.acquisition.sha256,rendererSha256:candidate.photo.rendererSha256,reviewSha256:hash64,coverage:1,sha256:hash64,windows:[structuredClone(candidate.photo.windows[0])]}}:{})}));
    return {id,plan,...image(id+'.jpg',kind,w,h),panels,winter:kind.startsWith('winter-'),
      camera:(kind==='approach'||kind==='phone-low-approach')?{distance:75,fromShotPlan:true,shotGuide:false,tee:'player-default',pin:[0,0],surveyedPin:[0,0],
        ...(kind==='phone-low-approach'?{viewport:[412,915],flag:[204,399,209,403],greenInFrame:1}:{})}:kind==='map'?{viewport:[412,915],projected:[35,238,371,595],pos:[-12,9,-14],look:[0,1,1]}:(kind==='detailed'||kind==='winter-campus')?{
        pos:[-12,9,-14],look:[0,1,1],viewport:[1280,720],corners:plan.corners.flatMap(([x,z],i)=>
          (plan.facilityId?[0,plan.modelHeight]:[0]).map(y=>({world:[x,y,z],screen:[360+30*i,410-2*i-y],depth:0.9,forwardMetres:35})))}:null,
      ...(kind.startsWith('phone-low')?{device:'browser-emulation',quality:'low',shotGuide:kind==='phone-low'}:{})};
  });
  return {schemaVersion:2,groundId:candidate.ground,gpu:true,candidate,served:{candidateDigest:identity(candidate),rendererBuild:hash64,base:'http://localhost/'},cases:testCases(candidate),problems:[],sheets};
}
test('A source-side camera keeps the measured face and its pitch in the map frame',()=>{
  const northWest=siteCameraAngles({pos:[26.4,52.9,-122.8],look:[52.9,24.7,-74.5]});
  assert.ok(Math.abs(northWest.bearing*180/Math.PI-151.25)<.2);
  assert.ok(Math.abs(northWest.tilt*180/Math.PI-62.89)<.2);
  const eastern=siteCameraAngles({pos:[20,20,10],look:[10,10,10]});
  assert.ok(Math.abs(eastern.bearing+Math.PI/2)<1e-10);
  assert.ok(Math.abs(eastern.tilt-Math.PI/4)<1e-10);
});

test('Detailed native gallery keeps the full Tjusta silo and mast and the original ordinary views',()=>{
  const {PerspectiveCamera, Vector3, WebGPUCoordinateSystem}=createRequire(path.resolve('apps/golf/package.json'))('three');
  const sites=(ground)=>JSON.parse(fs.readFileSync('apps/golf/public/models/'+ground+'/facilities-v1.json','utf8')).facilities;
  for (const [ground,id,archived,wasClipped] of [
    ['tjusta','farm-silo',{pos:[26.7,34.3,-68.1],look:[34,26.7,-54.8]},true],
    ['tjusta','farm-silo-mast',{pos:[22.5,35,-73.7],look:[29.8,27.5,-60.4]},true],
    ['tjusta','machine-hall',null,false],['bro-hof','castle-terrace',null,false]
  ]) {
    const facility=sites(ground).find(f=>f.id===id);
    const {min,max}=facility.boundsLocalRh2000;
    const corners=[min[0],max[0]].flatMap(x=>[min[2],max[2]].map(z=>[x,z]));
    const points=corners.flatMap(([x,z])=>[min[1],max[1]].map(y=>[x,y,z]));
    const view={facilityId:id,corners,modelHeight:max[1]-min[1]};
    const x=(min[0]+max[0])/2,z=(min[2]+max[2])/2,y=facility.groundAnchorRh2000M;
    const span=Math.max(14,max[0]-min[0],max[2]-min[2]), height=max[1]-y;
    const old=archived??{pos:[x-span*.52,y+span*.56+height*.4,z-span*.95],look:[x,y+height*.42,z]};
    function projection({pos,look}) {
      const cam=new PerspectiveCamera(48,1280/720,1,14000);
      cam.coordinateSystem=WebGPUCoordinateSystem; cam.updateProjectionMatrix();
      cam.position.set(...pos); cam.lookAt(...look); cam.updateMatrixWorld(true);
      return {viewport:[1280,720],corners:points.map(world=>{
        const w=new Vector3(...world),p=w.clone().project(cam);
        return {world,screen:[(p.x+1)*640,(1-p.y)*360],depth:p.z,forwardMetres:-w.applyMatrix4(cam.matrixWorldInverse).z};
      })};
    }
    const before=projection(old);
    assert.equal(detailedSiteFits(view,before),!wasClipped,id);
    if(wasClipped) assert.ok(Math.min(...before.corners.map(p=>p.screen[1]))<0,id);
    const fit=fitDetailedSite({...old,points,viewport:[1280,720],fov:48});
    assert.ok(detailedSiteFits(view,projection(fit)),id);
    if(!wasClipped) assert.deepEqual(fit,old,id);
    const after=siteCameraAngles(fit), original=siteCameraAngles(old);
    assert.ok(Math.abs(after.tilt-original.tilt)<1e-10 && Math.abs(after.bearing-original.bearing)<1e-10,id);
  }
});

test('Both real routing plans require full-resolution approaches, source photos, every campus, winter and mobile controls',()=>{
  for(const [ground,holes] of [['tjusta',18],['bro-hof',36]]){
    const expected=reviewCandidate(process.cwd(),ground), report=syntheticCapture(expected);
    assert.deepEqual(reviewReportProblems(report,expected),[]);
    assert.equal(expected.views.filter(v=>v.kind==='approach').length,holes);
    for(const k of ['winter-campus','winter-play','winter-crowns','phone-low','map','detailed'])assert.ok(expected.views.some(v=>v.kind===k));
    for(const [edit,message] of [
      [r=>r.sheets.splice(r.sheets.findIndex(s=>s.plan.kind==='approach'),1),/missing or duplicate required release view/],
      [r=>r.sheets.find(s=>s.plan.kind==='hole').panels.pop(),/missing required panel/],
      [r=>delete r.sheets[0].panels.at(-1).onSheet,/missing displayed panel proof/],
      [r=>r.sheets.find(s=>s.plan.kind==='approach').width=700,/undersized/],
      [r=>r.sheets.find(s=>s.plan.kind==='approach').camera.distance=113,/shot-plan/],
      [r=>r.sheets.find(s=>s.plan.kind==='approach').camera.shotGuide=true,/shot-plan/],
      [r=>r.sheets.find(s=>s.plan.kind==='phone-low-approach').camera.flag=[542,390,547,385],/rendered flag/],
      [r=>r.sheets.find(s=>s.plan.kind==='phone-low-approach').camera.greenInFrame=0,/rendered flag/],
      [r=>r.sheets.find(s=>s.plan.kind==='phone-low').shotGuide=false,/lost its shot guide/],
      [r=>r.sheets.find(s=>s.plan.kind==='approach').camera.pin=[70,80],/shot-plan/],
      [r=>r.sheets[0].panels.at(-1).source.coverage=.2,/source photograph/],
      [r=>r.sheets[0].panels.at(-1).source.rendererSha256='0'.repeat(64),/source photograph/],
      [r=>r.sheets[0].panels.at(-1).source.windows[0].captured=['2020-04-04'],/source photograph/],
      [r=>r.sheets.find(s=>s.plan.kind==='winter-campus').winter=false,/winter setting/],
      [r=>r.sheets.find(s=>s.plan.kind==='detailed').camera.corners[1].screen[1]=0,/top and base do not fit/],
      [r=>r.sheets.find(s=>s.plan.kind==='detailed').camera.corners[0].forwardMetres=-3,/top and base do not fit/],
      [r=>r.sheets.find(s=>s.plan.kind==='detailed').camera.corners[1].world[1]=0,/top and base do not fit/],
      [r=>r.sheets.find(s=>s.plan.kind==='map').camera.projected[0]=-150,/does not fit the map camera/],
      [r=>r.sheets.splice(r.sheets.findIndex(s=>s.plan.id.includes('-site-range-map')),1),/missing or duplicate/],
      [r=>{r.sheets.find(s=>s.plan.kind==='map').camera.pos=[15,9,10];},/different sides or elevations/],
      [r=>r.served.candidateDigest='0'.repeat(64),/another served candidate/],
      [r=>r.candidate.mapRevision='0'.repeat(64),/another served candidate/],
    ]){
      const changed=structuredClone(report);edit(changed);assert.match(reviewReportProblems(changed,expected).join('\n'),message);
    }
    const verdicts={reviewer:'independent fixture reviewer',reviewedOn:'2026-12-06',manifestSha256:reviewManifestDigest(report),sheets:report.sheets.map(s=>s.id),looked:Object.fromEntries(report.sheets.map(s=>[s.id,s.panels.length])),doubts:{},cannotTell:{}};
    verifyBlindLook(report,verdicts);
    verdicts.looked[report.sheets[0].id]=1;
    assert.throws(()=>verifyBlindLook(report,verdicts),/every panel/);
    const first=Object.keys(report.cases.groups)[0],c=report.cases.groups[first].coverage;
    c.ground.interior=0;
    assert.match(caseProblems(ground,report.cases,expected.candidate).join('\n'),/insufficient visible crown/);
    if(ground==='tjusta'){
      c['ditch-draped'][2]={columns:31,wet:0,longestDry:31};
      c['ditch-draped'][3]={columns:31,wet:31,longestDry:0};
      c.dryCrossing15[8].wet=1;
      const problems=caseProblems(ground,report.cases,expected.candidate).join('\n');
      for(const reason of ['reach or bend','dry bank','dry interval'])assert.ok(problems.includes(reason));
    }else{
      c.island[2].wet=29;
      assert.match(caseProblems(ground,report.cases,expected.candidate).join('\n'),/dry island/);
    }
  }
});
test('Preflight decodes the observed image and rejects changed bytes or a flat placeholder',t=>{
  const dir=repo(t), image=new PNG({width:200,height:200});
  for(let i=0;i<image.data.length;i+=4)image.data.set([((i/4)%200),Math.floor(i/800),i%255,255],i);
  const bytes=PNG.sync.write(image), ref=imageReceipt(dir,'view.png',bytes,'fixture');
  assert.deepEqual(imageProblems(ref,dir),[]);
  fs.appendFileSync(safePath(dir,'view.png'),'changed bytes');assert.match(imageProblems(ref,dir).join(),/changed picture/);
  assert.throws(()=>imageReceipt(dir,'flat.png',PNG.sync.write(new PNG({width:200,height:200})),'fixture'),/blank/);
});
test('A surviving pine tuft fails the measured approach even when it clears the old pixel count', () => {
  const width=200, height=150, blank=new PNG({width,height}), image=new PNG({width,height});
  const paint=(left,top) => {
    for(let y=top;y<top+22;y++)for(let x=left;x<left+20;x++)image.data.set([60,100,35,255],4*(y*width+x));
  };
  const tree={x:TJUSTA_13_PINES.west[0],z:TJUSTA_13_PINES.west[1],key:'tall'};
  const view='current-west-pine', observation={view,pixels:Array.from({length:9},(_,i)=>({x:100,y:125-45*Math.floor(i/3)}))};
  const measure=()=>({...crownCoverage(image,image,blank,observation),tree});
  paint(92,70);
  const tuft=measure();
  assert.ok(tuft.interior>=128 && tuft.fraction>.02);
  assert.equal(shotPineSupport(view,tuft),false);
  paint(43,42); paint(135,99);
  const whole=measure();
  assert.equal(shotPineSupport(view,whole),true);
  assert.equal(shotPineSupport('recorded-east-pine',whole),false);
  assert.equal(shotPineSupport(view,{...whole,crownSpan:undefined}),false);
  // The east pine against its dark wood is held to the share every identified crown is held to; its needles
  // must still span the crown, and the west pine keeps its 2% (owner, 13 December 2026).
  const east={x:TJUSTA_13_PINES.east[0],z:TJUSTA_13_PINES.east[1],key:'tall'}, thin={...whole,fraction:.0146};
  assert.equal(shotPineSupport('recorded-east-pine',{...thin,tree:east}),true);
  assert.equal(shotPineSupport('current-east-pine',{...thin,tree:east}),true);
  assert.equal(shotPineSupport('recorded-east-pine',{...thin,tree:east,fraction:.004}),false);
  assert.equal(shotPineSupport('recorded-east-pine',{...thin,tree:east,crownSpan:{horizontal:.2,vertical:.8}}),false);
  assert.equal(shotPineSupport(view,thin),false);
});

test('Dropping the observed crown and cutting a wet ribbon fail separately while a dry neighbouring interval stays dry',()=>{
  const base=new PNG({width:75,height:50}),hidden=new PNG({width:75,height:50});
  for(let i=0;i<base.data.length;i+=4){base.data.set([60,99,32,255],i);hidden.data.set([60,99,32,255],i);}
  for(let x=20;x<52;x++)for(let y=10;y<32;y++)base.data.set([30,42,18,255],4*(y*75+x));
  const observation={pixels:Array.from({length:9},(_,i)=>({x:36,y:32-Math.floor(i/3)*11}))};
  assert.ok(crownCoverage(base,base,hidden,observation).interior>300);
  assert.equal(crownCoverage(hidden,hidden,hidden,observation).interior,0);
  for(let x=0;x<55;x++)base.data.set([81,131,152,255],4*(38*75+x));
  const windows=[[0,54,34,41],[58,74,34,41]];
  assert.deepEqual(waterRuns(base,windows).map(w=>w.wet),[55,0]);
  assert.deepEqual(waterRuns(dryMutation(base,15,28,34,41),windows).map(w=>w.wet),[41,0]);
});

import { readVectors, visualPlayerEntry } from './visual-candidate.mjs';
import { rendererAffectsRoute, visualEditDigest } from './visual-impact.mjs';

test('only the reviewed session-response edit omits new course pictures', () => {
  const cloud = 'apps/golf/src/shell/cloud.mjs';
  const sessionRepair = 'efaf72bc7dc043bf96fa708fc3d369f7c10e3d58a24c0979c151f0d49fdf8ae2';
  const rollback = '1cf173fc2605e8a07aaa6aab7b36ef756782bf035f2d6d99b83dfad1252b4533';
  assert.equal(rendererAffectsRoute(cloud, sessionRepair), false);
  assert.equal(rendererAffectsRoute(cloud, rollback), false);
  const extraUI = visualEditDigest('@@ -1 +1 @@\n-status.hidden = true;\n+status.hidden = false;\n');
  assert.equal(rendererAffectsRoute(cloud, extraUI), true);
  assert.equal(rendererAffectsRoute('apps/golf/src/map/map-session.js', sessionRepair), true);
});

test('release selection scopes the measured-mat renderer to its ground and preserves a matching prepared refresh', () => {
  const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
  const player=readJson(root,'apps/golf/public/courses/index.json').courses;
  const scenery=slug=>readVectors(fs.readFileSync(safePath(root,'apps/golf/public/'+player.find(c=>c.slug===slug).packUrl))).scenery;
  const tjusta=scenery('tjusta'), angso=scenery('angso');
  const file='apps/golf/src/main.js', change='39a80b16f172f65b0ebde0927db14d57cbed28223ab921dd35b689d89e6a5fa0';
  // The range stage promotes a set of actual mat centre points. This test begins with
  // those grounds' real player vectors and enables that one placement on Tjusta only.
  const measured=structuredClone(tjusta);
  measured.rangeFacilities.placement='mat-centres';
  assert.equal(rendererAffectsRoute(file,change,()=>[tjusta,measured]),true);
  assert.equal(rendererAffectsRoute(file,change,()=>[angso,angso]),false);
  assert.equal(rendererAffectsRoute(file,'unclassified-shared-edit',()=>[angso,angso]),true);
  const delta='@@ -8,3 +8,3 @@\n before\n-deleted\n+added\n after\n';
  assert.equal(visualEditDigest(delta),visualEditDigest(delta.replaceAll('8,3','96,3')));
  assert.notEqual(visualEditDigest(delta),visualEditDigest(delta+'@@ -99 +99 @@\n-old shader\n+new shader\n'));
  const old=player.find(c=>c.slug==='angso'), refreshed=structuredClone(old);
  refreshed.preparedWater.identity='0'.repeat(64);
  assert.deepEqual(visualPlayerEntry(old),visualPlayerEntry(refreshed));
  refreshed.preparedWater.sha256='b'.repeat(64);
  assert.notDeepEqual(visualPlayerEntry(old),visualPlayerEntry(refreshed));
});

test('Worker deployment compares the built course with live serving state on every push or dispatch', async () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), pub = 'apps/golf/public';
  const list = 'courses/v2-index.json', state = 'course-placement-release.json';
  const stored = new Map();
  const live = async file => {
    if (stored.has(file)) return stored.get(file);
    if (file === state) return null;
    const path = `${pub}/${file}`;
    return fs.existsSync(safePath(root, path)) ? readJson(root, path) : null;
  };
  const original = await live(list);
  const same = await workerTreeAdmission(root, pub, live);
  assert.equal(same.ready, true);
  assert.equal(same.grounds.find(row => row.groundId === 'tjusta').status, 'unchanged-live-generation');
  stored.set(state, same.state);
  const before = structuredClone(original);
  before.courses.find(c => c.groundId === 'tjusta').manifest.sha256 = 'f'.repeat(64);
  stored.set(list, before);
  // The earlier failed push leaves the Worker untouched. A subsequent UI-only change sees the same mismatch.
  const refused = () => ['tjusta tree release blocked (fixture evidence)'];
  for (const trigger of ['course push', 'later docs push', 'manual or multicommit deployment']) {
    const result = await workerTreeAdmission(root, pub, live, refused);
    assert.equal(result.ready, false, trigger);
    assert.equal(result.grounds.find(row => row.groundId === 'tjusta').status, 'blocked', trigger);
    assert.match(result.errors.join('\n'), /tjusta tree release blocked/);
    // Tjusta's trees are released on the owner's exception of 12 December 2026, which names the published ground: a generation
    // the Worker does not serve is admitted on that evidence, read again on every trigger and never waved through as unchanged.
    const released = await workerTreeAdmission(root, pub, live);
    assert.deepEqual(released.errors, [], trigger);
    assert.equal(released.grounds.find(row => row.groundId === 'tjusta').status, 'qualified', trigger);
  }
  stored.set(list, original);
  stored.set(state, { version: 1, grounds: { ...same.state.grounds, previous: [{ decidedOn: '2026-12-05', benchmarks: [] }] } });
  assert.match((await workerTreeAdmission(root, pub, live)).errors.join('\n'), /previous: retain the previously deployed/);
  const first = await workerTreeAdmission(root, pub, async () => null);
  assert.equal(first.grounds.find(row => row.groundId === 'tjusta').status, 'qualified', 'first deployment requires its own qualifying evidence');
  assert.equal((await workerTreeAdmission(root, pub, async () => null, refused)).ready, false, 'and is refused without it');
  await assert.rejects(workerTreeAdmission(root, pub, file => file === list ? null : live(file)), /indexes are incomplete/);
  const workflow = fs.readFileSync(safePath(root, '.github/workflows/cloudflare.yml'), 'utf8');
  const guard = workflow.indexOf('node tools/check-worker-tree-admission.mjs --record');
  assert.ok(guard > 0 && guard < workflow.indexOf('wrangler d1 migrations apply') && guard < workflow.indexOf('wrangler deploy'));
});

test('CI preserves a retained placement decision across commits without rechecking unrelated automatic grounds', t => {
  const root = repo(t);
  const file = 'course-workflows/example/trees.json';
  const decision = { status: 'retain-placement-gate', decidedOn: '2026-12-06', benchmarks: [{ round: 'r1', path: 'historic.json', sha256: '3'.repeat(64) }] };
  writeJson(root, 'apps/golf/public/courses/index.json', { courses: [] });
  writeJson(root, 'apps/golf/public/courses/v2-index.json', { courses: [] });
  writeJson(root, file, { ownerDecisions: [decision] });
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  git('init', '-q'); git('add', 'apps', 'course-workflows');
  git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'retained policy');
  const base = git('rev-parse', 'HEAD');
  assert.deepEqual(checkNewCourses(root, base), { ready: true, grounds: [] });
  writeJson(root, file, { ownerDecisions: [{ ...decision, benchmarks: [] }] });
  assert.equal(checkNewCourses(root, base).ready, false);
  writeJson(root, file, { ownerDecisions: [] });
  assert.match(checkNewCourses(root, base).grounds[0].errors[0], /keep the recorded placement decision/);
  fs.unlinkSync(safePath(root, file));
  assert.equal(checkNewCourses(root, base).ready, false);
});

test('CI rechecks an existing advisory routing when its rendered metadata changes and leaves its neighbour alone', t => {
  const root=repo(t),tjusta='tjusta',bro='bro-hof';
  const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
  const routes=[{slug:'tjusta',groundId:tjusta},{slug:'bro-hof-stadium',groundId:bro}];
  const player={courses:routes.map(r=>({slug:r.slug,sha256:hash64,preparedWater:{url:'water.bin',sha256:hash64,identity:hash64}}))};
  writeJson(root,'apps/golf/public/courses/v2-index.json',{courses:routes});
  writeJson(root,'apps/golf/public/courses/index.json',player);
  for(const entry of routes){
    const w=workflowTemplate({groundId:entry.groundId,name:entry.groundId,courses:[{slug:entry.slug,holes:18}],bbox:[16,59,16.1,59.1]});
    w.releasePolicy='advisory';writeJson(root,'course-workflows/'+w.groundId+'/workflow.json',w);
  }
  git('init','-q');git('config','user.name','Test');git('config','user.email','test@example.invalid');git('add','apps/golf/public/courses','course-workflows');
  git('-c','commit.gpgsign=false','commit','-qm','base');const base=git('rev-parse','HEAD');
  const check=()=>checkNewCourses(root,base,{checkAcceptance:(_,w)=>({groundId:w.groundId,ready:true,errors:[]})}).grounds.map(g=>g.groundId);
  player.courses[1].preparedWater.identity='b'.repeat(64);
  writeJson(root,'apps/golf/public/courses/index.json',player);assert.deepEqual(check(),[]);
  player.courses[0].preparedWater.sha256='c'.repeat(64);
  writeJson(root,'apps/golf/public/courses/index.json',player);assert.deepEqual(check(),[tjusta]);
  /* Owner's decision of 13 December 2026. Pictures prepared again from an unchanged course follow from what every
     course shares: they are reviewed on the reference grounds, never on all twelve. A course changed itself is
     reviewed itself. */
  player.courses[0].preparedWater.sha256=hash64;player.courses[1].preparedWater.sha256='d'.repeat(64);
  writeJson(root,'apps/golf/public/courses/index.json',player);
  assert.deepEqual(check(),[tjusta],'Bro Hof\'s prepared water baked again is reviewed on the reference ground');
  const impact=()=>{const read=file=>JSON.parse(fs.readFileSync(path.join(root,file),'utf8')),old=file=>JSON.parse(git('show',base+':'+file));
    const {own,shared}=visualChanges(root,base,read('apps/golf/public/courses/v2-index.json'),read('apps/golf/public/courses/index.json'),old('apps/golf/public/courses/index.json'));
    return {own:[...own].sort(),shared:[...shared].sort()};};
  assert.deepEqual(impact(),{own:[],shared:[bro]});
  assert.deepEqual(checkNewCourses(root,base,{referenceGrounds:['johannesberg']}).grounds.map(g=>g.errors[0]),
    ['what every course shares changed, and no reference ground is published to review it on']);
  player.courses[1].sha256='e'.repeat(64);
  writeJson(root,'apps/golf/public/courses/index.json',player);
  assert.deepEqual(impact(),{own:[bro],shared:[]});
  assert.deepEqual(check(),[bro],'a course whose own pack changed is reviewed itself, and no reference ground with it');
  player.courses[1].sha256=hash64;player.courses[1].preparedWater.sha256=hash64;
  writeJson(root,'apps/golf/public/courses/index.json',player);assert.deepEqual(check(),[]);
  /* A rule edit restamps a ground's map record. Its pictures decide whether the ground itself changed. */
  const land=rules=>({grounds:{[bro]:{water:{sha256:hash64},shores:{picture:{sha256:hash64},rules,packs:{}}}}});
  writeJson(root,'apps/golf/public/models/map-land.json',land('before'));
  git('add','apps/golf/public/models');git('-c','commit.gpgsign=false','commit','-qm','land');
  const stamped=git('rev-parse','HEAD'),after=land('after');
  const since=()=>{const read=file=>JSON.parse(fs.readFileSync(path.join(root,file),'utf8'));
    const {own,shared}=visualChanges(root,stamped,read('apps/golf/public/courses/v2-index.json'),read('apps/golf/public/courses/index.json'),read('apps/golf/public/courses/index.json'));
    return {own:[...own],shared:[...shared]};};
  writeJson(root,'apps/golf/public/models/map-land.json',after);assert.deepEqual(since(),{own:[],shared:[bro]});
  after.grounds[bro].shores.picture.sha256='f'.repeat(64);
  writeJson(root,'apps/golf/public/models/map-land.json',after);assert.deepEqual(since(),{own:[bro],shared:[]});
  /* Its pictures baked again from its unchanged ground and packs, by an edit to the bake's code every ground runs,
     follow from what every course shares. Its own sources changed with them, it is its own change again. */
  fs.mkdirSync(path.join(root,'tools'),{recursive:true});
  fs.writeFileSync(path.join(root,'tools/bake-map-land.mjs'),"import { rule } from './land-rule.mjs';\n");
  fs.writeFileSync(path.join(root,'tools/land-rule.mjs'),'export const rule = 1;\n');
  git('add','apps/golf/public/models','tools');git('-c','commit.gpgsign=false','commit','-qm','bake');
  const baked=git('rev-parse','HEAD');
  const sinceBake=()=>{const read=file=>JSON.parse(fs.readFileSync(path.join(root,file),'utf8'));
    const {own,shared}=visualChanges(root,baked,read('apps/golf/public/courses/v2-index.json'),read('apps/golf/public/courses/index.json'),read('apps/golf/public/courses/index.json'));
    return {own:[...own],shared:[...shared]};};
  after.grounds[bro].water.sha256='9'.repeat(64);
  writeJson(root,'apps/golf/public/models/map-land.json',after);
  assert.deepEqual(sinceBake(),{own:[bro],shared:[]},'a picture that moved with no code changed is the ground\'s own');
  fs.writeFileSync(path.join(root,'tools/land-rule.mjs'),'export const rule = 2;\n');
  assert.deepEqual(sinceBake(),{own:[],shared:[bro]},'a shared bake rule moved the picture');
  after.grounds[bro].shores.packs={'bro-hof-stadium':'1'.repeat(64)};
  writeJson(root,'apps/golf/public/models/map-land.json',after);
  assert.deepEqual(sinceBake(),{own:[bro],shared:[]},'the ground\'s own pack moved it too');
  /* A buildings record stamped with one more source its bake checked holds the same pictures: what every course
     shares. A record whose file or buildings moved is the ground's own. */
  const buildings=sources=>({grounds:{[bro]:{file:'models/map-buildings/bro-hof-1.json',sha256:hash64,bytes:10,buildings:2,sources}}});
  writeJson(root,'apps/golf/public/models/map-land.json',land('before'));
  writeJson(root,'apps/golf/public/models/map-buildings.json',buildings([{path:'facilities-v1.json',sha256:hash64}]));
  git('add','apps/golf/public/models');git('-c','commit.gpgsign=false','commit','-qm','buildings');
  const built=git('rev-parse','HEAD');
  const sinceBuilt=()=>{const read=file=>JSON.parse(fs.readFileSync(path.join(root,file),'utf8'));
    const {own,shared}=visualChanges(root,built,read('apps/golf/public/courses/v2-index.json'),read('apps/golf/public/courses/index.json'),read('apps/golf/public/courses/index.json'));
    return {own:[...own],shared:[...shared]};};
  const restamped=buildings([{path:'facilities-v1.json',sha256:hash64},{path:'tools/ground-plates.json',sha256:hash64}]);
  writeJson(root,'apps/golf/public/models/map-buildings.json',restamped);
  assert.deepEqual(sinceBuilt(),{own:[],shared:[bro]},'a buildings record restamped with the same pictures');
  restamped.grounds[bro].sha256='b'.repeat(64);
  writeJson(root,'apps/golf/public/models/map-buildings.json',restamped);
  assert.deepEqual(sinceBuilt(),{own:[bro],shared:[]},'the ground\'s own buildings moved');
});

test('every reference ground is published, has a production profile and has been through a blind review', () => {
  const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
  const published=new Set(readJson(root,'apps/golf/public/courses/v2-index.json').courses.map(c=>c.groundId));
  assert.ok(VISUAL_REFERENCE_GROUNDS.length>=1);
  for(const ground of VISUAL_REFERENCE_GROUNDS)
    for(const record of ['production.json','visual-review.json'])
      assert.ok(published.has(ground)&&fs.existsSync(path.join(root,'course-workflows',ground,record)),ground+' '+record);
});

test('the one tidy-up proven to draw the same asks for no review, and any other edit to that file does', () => {
  const file='apps/golf/src/engine/scenery/norrfallsviken-range.mjs';
  const moved='d525469748aa5703d7544376665c8378cf830b8ee3d062b0a0c1ea482925df41';
  assert.equal(rendererAffectsRoute(file,moved,()=>[]),false);
  assert.equal(rendererAffectsRoute(file,'0'.repeat(64),()=>[]),true);
  assert.equal(rendererAffectsRoute(file,null,()=>[]),true);
  assert.equal(rendererAffectsRoute('apps/golf/src/engine/scenery/tjusta.js',moved,()=>[]),true);
  // The fingerprint is of the edit as git shows it: hunk positions are dropped, every changed line counts.
  const patch=['diff --git a/x b/x','@@ -1,3 +1,4 @@','+import { a } from "b";',' keep','@@ -35,4 +36,3 @@','-old',' end'].join('\n');
  assert.equal(visualEditDigest(patch),visualEditDigest(patch.replace('-35,4 +36,3','-40,4 +41,3')));
  assert.notEqual(visualEditDigest(patch),visualEditDigest(patch.replace('-old','-older')));
});

test('a later blind look cannot erase an actionable fault on either ground by redrawing the sheet', () => {
  const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
  for(const ground of ['tjusta','bro-hof']){
    const expected=reviewCandidate(root,ground),report=syntheticCapture(expected);
    const published=readJson(root,visualReviewPath(ground)), w=readJson(root,'course-workflows/'+ground+'/workflow.json');
    const graph={courses:expected.candidate.routes.map(r=>({slug:r.slug,groundManifest:{sha256:expected.candidate.groundSha256}}))};
    const sheet=ground==='tjusta'?'tjusta-h13':'bro-hof-stadium-h17';
    const originalKey='doubts@'+sheet;
    const first={sheet,reason:'The first observer could not distinguish the older crown from its background.',previousSheetSha256:published.drawn.sheets[sheet],resolution:null,fault:'The original camera still requires a source comparison.'};
    const second={reason:'The visible crown appears sparse in this native approach.',fault:'An actionable rendering fault must be examined at the original pose.',resolution:null};
    const previous={drawn:published.drawn,doubts:{[sheet]:second},cannotTell:{},carried:{[originalKey]:first}};
    const verdicts={reviewer:'independent fixture reviewer',reviewedOn:'2026-12-06',manifestSha256:reviewManifestDigest(report),sheets:report.sheets.map(s=>s.id),looked:Object.fromEntries(report.sheets.map(s=>[s.id,s.panels.length])),doubts:{},cannotTell:{}};
    const next=recordVerdicts({groundId:ground,graph,report,verdicts,previous});
    assert.deepEqual(next.carried[originalKey],first);
    const key=Object.keys(next.carried).find(k=>next.carried[k].reason===second.reason);
    assert.ok(key && key!==originalKey);
    assert.equal(next.carried[key].previousSheetSha256,previous.drawn.sheets[sheet]);
    assert.match(verdictProblems(root,w,next).join('\n'),/actionable visual fault/);
    const file='course-workflows/'+ground+'/visual-case-baseline.json';
    answer(next,key,'resolution','The fixed camera and measured crown now document the observation.');
    assert.match(verdictProblems(root,w,next).join('\n'),/requires current, named evidence/);
    next.carried[key].evidence={path:file,sha256:fileDigest(root,file)};
    const remaining=verdictProblems(root,w,next).filter(e=>e.startsWith(sheet+':'));
    assert.equal(remaining.length,1);
    assert.ok(remaining[0].includes(first.fault));
  }
});

test('native images must actually be visible inside a nonblank composite sheet',()=>{
  const native=new PNG({width:220,height:160}), sheet=new PNG({width:330,height:240});
  for(let y=0;y<240;y++)for(let x=0;x<330;x++)sheet.data.set([x%255,y%255,99,255],4*(y*330+x));
  for(let y=0;y<160;y++)for(let x=0;x<220;x++){
    const color=[60+Math.round(x/8),90+Math.round(x/8),50+Math.round(y/8),255];
    native.data.set(color,4*(y*220+x));sheet.data.set(color,4*((y+25)*330+x+35));
  }
  const rectangle=[35,25,220,160];
  assert.equal(displayedPanelProof(sheet,native,rectangle).matched,81);
  assert.throws(()=>displayedPanelProof(sheet,native,[290,25,220,160]),/clipped/);
  for(let y=25;y<185;y++)for(let x=35;x<255;x++)sheet.data.set([74,104,60,255],4*(y*330+x));
  assert.throws(()=>displayedPanelProof(sheet,native,rectangle),/native pixels differ/);
});

test('a small prop the map stands is seen in the pictures of what it stands by and takes no site view of its own', async () => {
  const { cameraPlan } = await import('./visual-candidate.mjs');
  const box = { boundsLocalRh2000: { min: [0, 0, 0], max: [10, 8, 10] }, groundAnchorRh2000M: 0 };
  const facilities = ['castle', 'courtyard', 'flagpole-a', 'terrace-parasols', 'practice-green-flags', 'range-targets'].map(id => ({ id, ...box }));
  const views = cameraPlan('g', [{ slug: 'g-main', holes: 1 }], facilities, facilities.map(f => ({ id: f.id })), {});
  const sites = views.filter(v => v.id.includes('-site-')).map(v => v.id);
  assert.deepEqual(sites, ['g-site-castle-detailed', 'g-site-castle-map', 'g-site-courtyard-detailed', 'g-site-courtyard-map']);
});
