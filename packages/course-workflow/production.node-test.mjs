import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { deflateRawSync } from 'node:zlib';
import { compilePack } from '../course-pack/compile-pack.mjs';
import { loadTracedWater } from '../course-pack/traced-water.mjs';
import { loadTracedRock } from '../course-pack/traced-rock.mjs';
import { writePack } from '../course-pack/lib.mjs';
import { loadProduction, pinned, readPinned, stageOutput, writeBytes, validateCanopySidecar } from './production-inputs.mjs';
import { configuredWorkflow, verifyCaptureCandidate, STAGE_CODE } from './production.mjs';
import { geometryFeatures, mappingReview, writeReview } from './production-mapping.mjs';
import { compareFinest, readRingLevels, executeProductionStage } from './production-stages.mjs';
import { emptyRepository, buildCandidateFixture, tidy } from './test-fixture.mjs';
import { digest, readJson, writeJson, fileDigest, importClosure } from './io.mjs';

const REAL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
function temporary(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'production-unit-fixture-'));
  t.after(() => tidy(root));
  return root;
}
function pinJson(root, name, value) {
  writeJson(root, name, value); return { path: name, sha256: fileDigest(root, name) };
}

test('both real profiles wire six stages and include every sibling and campaign', () => {
  for (const ground of ['puttom', 'johannesberg']) {
    const ctx = loadProduction(REAL, ground), w = configuredWorkflow(ctx);
    assert.deepEqual(w, ctx.workflow);
    assert.equal(Object.keys(w.stages).length, 6);
    assert(Object.values(w.stages).every(s => s.command.includes('packages/course-workflow/production.mjs')));
    for (const c of ctx.config.courses) assert(w.stages.sources.inputs.includes(c.model.path));
    /* one canopy raster per active laser item that reaches the ground's finest tiles */
    assert.equal(w.stages.sources.inputs.filter(p => /chm-.*\.f32$/.test(p)).length, readPinned(REAL, ctx.config.vegetation.evidence).campaigns.length);
    assert(w.stages.vegetation.inputs.includes(`${ctx.stageRoot}/mapping`));
    assert(w.stages.assemble.inputs.includes(`${ctx.stageRoot}/terrain`));
    assert.equal(w.publicRoot.startsWith('output/'), true);
  }
});

test('adding or changing the measured tree controls invalidates the vegetation stage', () => {
  for (const ground of ['tjusta', 'bro-hof']) {
    const ctx = loadProduction(REAL, ground);
    const surveyFile = `geo_data/course-v2/${ground}/vegetation/landmarks.json`;
    const survey = readJson(REAL, surveyFile);
    const workflow = configuredWorkflow(ctx);
    for (const input of [surveyFile, survey.source.path]) {
      assert.ok(workflow.stages.vegetation.inputs.includes(input));
      assert.ok(ctx.workflow.stages.vegetation.inputs.includes(input));
    }
  }
});

test('the stages watch the code they run, and they run next to none of the app', () => {
  for (const ground of ['puttom', 'johannesberg']) assert.deepEqual(loadProduction(REAL, ground).workflow.watch, [...STAGE_CODE, `course-workflows/${ground}/production.json`]);
  const closure = importClosure(REAL, STAGE_CODE.filter(p => p.endsWith('.mjs')));
  for (const needed of ['packages/course-workflow/production-stages.mjs', 'packages/course-v2/vegetation/compile-vegetation.mjs', 'packages/course-pack/compile-pack.mjs', 'packages/course-workflow/io.mjs']) assert(closure.includes(needed), needed);
  /* A tripwire, not a budget. When the stages watched the whole app (657 files), any edit to it expired every
     stage of every ground, and Tjusta's tree stage alone is 35 minutes. An import that pulls the engine, the
     shell or main.js into this closure brings that back: import the one function from a leaf module instead. */
  const app = closure.filter(file => file.startsWith('apps/'));
  assert(app.length <= 3 && app.every(file => file.startsWith('apps/golf/src/engine/')), `the stages import app code: ${app.join(', ')}`);
  assert(closure.length < 120, `the stages' code grew to ${closure.length} modules; see what was imported`);
});

test('the vegetation stage watches each source raster and sidecar in the configured canopy directory', () => {
  const ctx = loadProduction(REAL, 'tjusta'), workflow = configuredWorkflow(ctx);
  const directory = ctx.config.vegetation.directory + '/';
  const canopy = workflow.stages.sources.inputs.filter(file => file.startsWith(directory));
  const campaigns = readPinned(REAL, ctx.config.vegetation.evidence).campaigns;
  assert.ok(campaigns.length > 0);
  assert.equal(canopy.filter(file => file.endsWith('.f32')).length, campaigns.length);
  assert.equal(canopy.filter(file => file.endsWith('.json')).length, campaigns.length);
  assert.deepEqual(workflow.stages.vegetation.inputs.filter(file => file.startsWith(directory)), canopy);
});

test('fresh compilation of all three retained layout inputs matches published pack bytes by hash', () => {
  const published = readJson(REAL, 'apps/golf/public/courses/index.json');
  for (const ground of ['puttom', 'johannesberg']) {
    const ctx = loadProduction(REAL, ground);
    for (const c of ctx.config.courses) {
      const inputs = { model: readPinned(REAL, c.model), heightfields: readPinned(REAL, c.heightfields),
        cover: c.cover ? readPinned(REAL, c.cover) : null, slug: c.slug, tracedWater: loadTracedWater(REAL, c.slug), tracedRock: loadTracedRock(REAL, c.slug) };
      const bytes = compilePack(inputs);
      assert.equal(digest(bytes), published.courses.find(e => e.slug === c.slug).sha256);
      assert.deepEqual(compilePack(inputs), bytes);
      const changed = structuredClone(inputs); changed.model.holes[0].line[0][0] += 1;
      assert.notEqual(digest(compilePack(changed)), digest(bytes));
    }
  }
});

test('changed pinned source requires an explicit source revision', t => {
  const root = temporary(t), ref = pinJson(root, 'input.json', { source: 'unit fixture' });
  pinned(root, ref);
  fs.appendFileSync(path.join(root, ref.path), '\n');
  assert.throws(() => pinned(root, ref), /pinned input changed/);
});

test('production profile rejects misspelled settings and empty capture coverage', t => {
  const root = temporary(t), real = loadProduction(REAL, 'puttom');
  writeJson(root, 'course-workflows/puttom/workflow.json', real.workflow);
  for (const mutate of [c => c.vegetation.reviewMod = 'machine-v1', c => c.review.captureBackend = [],
    c => c.terrain.maximumBaselineDifferenceMetres = 'Infinity', c => c.courses[0].sidecars.unknown = {}]) {
    const config = structuredClone(real.config); mutate(config);
    writeJson(root, real.configPath, config);
    assert.throws(() => loadProduction(root, 'puttom'));
  }
});

test('staging preserves the last complete generation on failure and removes obsolete files on success', async t => {
  const root = temporary(t), ctx = { root, stageRoot: 'output/stages', workflow: { publicRoot: 'output/public' } };
  writeBytes(root, 'output/stages/mapping/old.json', 'previous');
  await assert.rejects(stageOutput(ctx, 'mapping', async out => {
    writeBytes(root, `${out}/partial.json`, 'incomplete'); throw new Error('missing measured data');
  }), /missing measured data/);
  assert.equal(fs.readFileSync(path.join(root, 'output/stages/mapping/old.json'), 'utf8'), 'previous');
  assert.deepEqual(fs.readdirSync(path.join(root, 'output/stages')), ['mapping']);
  await stageOutput(ctx, 'mapping', async out => writeBytes(root, `${out}/new.json`, 'complete'));
  assert.deepEqual(fs.readdirSync(path.join(root, 'output/stages/mapping')), ['new.json']);
});

test('per-hole review keeps shared context separate, flags absent polygons and never infers approval', async t => {
  const root = temporary(t);
  const config = { groundId: 'unit-fixture', courses: [{ slug: 'unit-nine', model: {}, card: {} }],
    mappingEvidence: [], review: { acquisition: { path: 'source.json', sha256: 'a'.repeat(64) }, sourceDirectory: 'cache/raw' } };
  const model = { holes: [{ n: 1, line: [[0, 0], [10, 20]], green: { ring: [[5, 15], [15, 15], [10, 25]] } }],
    water: [{ id: 'shared-pond', ring: [[20, 0], [25, 0], [25, 5], [20, 5]] }] };
  const report = mappingReview(config, { 'unit-nine': { geometry: model } }, { blockers: [{ id: 'unknown-datum', severity: 'release-blocking', description: 'Unit fixture only' }] });
  assert.equal(report.coverage.length, 1);
  const c = report.coverage[0].categories;
  assert.equal(c.greens.ownedFeatures, 1); assert.equal(c.water.ownedFeatures, 0); assert.equal(c.water.nearbySharedFeatures, 1);
  assert(Object.values(c).every(x => x.status === 'unknown' && !x.evidence.length));
  assert.equal(report.discrepancies.filter(x => x.kind === 'category-gap').length, 3);
  assert.equal(report.geographicApproval, false);
  const ctx = { root, config, groundId: config.groundId, stageRoot: 'output/stages', workflow: { publicRoot: 'output/public' } };
  await stageOutput(ctx, 'mapping', async out => writeReview(ctx, `${out}/review`, report));
  const plan = readJson(root, 'output/stages/mapping/review/source-overlay-plan.json');
  const reviewFile = plan.command[plan.command.indexOf('--review') + 1];
  assert.equal(reviewFile, 'output/stages/mapping/review/review.json');
  assert(fs.existsSync(path.join(root, reviewFile)));
  assert.equal(plan.status, 'not-run');
});

test('a dry crossing never becomes water on a review photo, while observed banks and pond islands are retained', () => {
  const banks = [[[10, 4], [10, 6]], [[14, 4], [14, 6]]];
  const line = [[10, 5], [14, 5]];
  const island = [[1, 1], [1, 2], [2, 1]];
  const features = geometryFeatures({ holes: [], water: [{ id: 'pond', ring: [[0, 0], [8, 0], [0, 8]], innerRings: [island] }],
    streams: [
      { id: 'crossing', line, contextOnly: true, waterSurfaceStatus: 'no-distinct-open-water' },
      { id: 'damp', line, reviewedBanks: banks, contextOnly: true, waterSurfaceStatus: 'vegetated-channel' },
      { id: 'open', line, reviewedBanks: banks }, { id: 'ordinary', line },
    ] }, 'course');
  const [pond, dry, damp, open, ordinary] = features;
  assert.deepEqual(pond.rings[1], island);
  for (const f of [dry, damp]) {
    assert.equal(f.overlayRole, 'drainage-context');
    assert.notEqual(f.category, 'water');
  }
  assert.equal(dry.closed, false);
  assert.deepEqual(open.rings, [[[10, 4], [14, 4], [14, 6], [10, 6]]]);
  assert.equal(open.closed, true);
  assert.deepEqual(damp.rings, open.rings);
  assert.equal(open.category, 'water');
  assert.equal(ordinary.category, 'water');
  assert.equal(ordinary.closed, false);
});

test('raw terrain reader verifies dimensions, georeferencing, sample validity and hashes', t => {
  // Tiny synthetic codec fixture, never a course build or geographic evidence.
  const root = temporary(t), data = Buffer.alloc(16);
  [10, 11, 12, 13].forEach((v, i) => data.writeFloatLE(v, 4*i));
  writeBytes(root, 'cache/rings/l0.f32', data);
  const ctx = { root, groundId: 'unit-fixture', spec: { tileSegments: 1,
    levels: [{ lod: 0, tilesPerSide: 1, sampleSpacingMetres: 1, originEasting: 100, originNorthing: 200 }],
    coverageGate: { minimumHeightRH2000: 0, maximumHeightRH2000: 100 } },
    config: { frame: { fingerprint: 'unit-frame' }, terrain: { directory: 'cache/rings' }, vegetation: {} } };
  ctx.config.vegetation.campaigns = pinJson(root, 'campaigns.json', { activeItemIds: [] });
  ctx.config.vegetation.evidence = pinJson(root, 'canopy.json', { groundId: ctx.groundId, frameFingerprint: 'unit-frame',
    campaignsSha256: ctx.config.vegetation.campaigns.sha256, campaigns: [] });
  const evidence = { groundId: ctx.groundId, levels: [{ lod: 0, sampleSpacingMetres: 1, finite: 4,
    rasterSha256: digest(data), extent: { minEasting: 100, maxEasting: 101, minNorthing: 199, maxNorthing: 200, size: 2 } }] };
  ctx.config.terrain.evidence = pinJson(root, 'terrain.json', evidence);
  assert.deepEqual([...readRingLevels(ctx)[0].heights], [10, 11, 12, 13]);
  data.writeFloatLE(NaN, 0); writeBytes(root, 'cache/rings/l0.f32', data);
  assert.throws(() => readRingLevels(ctx), /pinned input changed/);
  evidence.levels[0].rasterSha256 = digest(data);
  ctx.config.terrain.evidence = pinJson(root, 'terrain.json', evidence);
  assert.throws(() => readRingLevels(ctx), /nodata/);
  evidence.levels[0].extent.maxEasting = 102;
  ctx.config.terrain.evidence = pinJson(root, 'terrain.json', evidence);
  assert.throws(() => readRingLevels(ctx));
});

test('canopy sidecars cannot shift the grid while keeping the same sample count', t => {
  const root = temporary(t), ref = { path: 'cache/unit.f32', campaignId: 'fixture',
    evidence: { perTile: [{ interiorBboxEpsg3006: [100, 100, 200, 200] }] } };
  writeBytes(root, ref.path, ''); fs.truncateSync(path.join(root, ref.path), 4096*4096*4);
  const ctx = { root, groundId: 'unit-fixture', spec: { levels: [{ originEasting: 0, originNorthing: 4096 }] },
    config: { frame: { fingerprint: 'unit-frame' }, baselineGround: pinJson(root, 'baseline.json', {
      bounds: { minEasting: -4096, maxEasting: 12288, minNorthing: -4096, maxNorthing: 12288 } }) } };
  const sidecar = { groundId: ctx.groundId, campaignId: 'fixture', frameFingerprint: 'unit-frame', layer: 'chm',
    sampleSpacingMetres: 1, noData: null, width: 4096, height: 4096, originEasting: 0, originNorthing: 4096 };
  validateCanopySidecar(ctx, ref, sidecar);
  assert.throws(() => validateCanopySidecar(ctx, ref, { ...sidecar, originEasting: 1 }), /canopy grid/);
  assert.throws(() => validateCanopySidecar(ctx, ref, { ...sidecar, frameFingerprint: 'different' }));
});

test('real assembly and validation adapters emit one shared ground, verify bytes, and leave geography pending', async t => {
  // All terrain here is explicitly synthetic unit geography. No production receipt is made.
  const root = emptyRepository(); t.after(() => tidy(root));
  const fixture = buildCandidateFixture(root), { w, graph } = fixture;
  const ground = JSON.parse(Buffer.from(graph.resources.get(graph.references.ground.url)).toString('utf8'));
  const slugs = ['fixture-main', 'fixture-nine'];
  w.courses = slugs.map(slug => ({ slug, holes: 2 }));
  const ctx = { root, groundId: ground.groundId, workflow: w, stageRoot: 'output/adapter-stages',
    config: { frame: ground.frame, courses: slugs.map(slug => ({ slug, holes: 2, strokeIndexStatus: 'unverified', accuracyTier: 'D' })),
      review: { captureBackend: ['webgpu', 'webgl2'], captureQuality: ['hi', 'lo'], capturePresets: ['noon'] } } };
  const terrainRefs = [ground.shell, ...ground.tiles.map(t => t.layers.terrain)];
  const compilation = { ...ground, courseSlugs: slugs, resourceUrls: [...new Set(terrainRefs.map(r => r.url))],
    tiles: ground.tiles.map(t => ({ ...t, courses: slugs })) };
  writeJson(root, `${ctx.stageRoot}/terrain/compilation.json`, compilation);
  for (const ref of terrainRefs) writeBytes(root, `${ctx.stageRoot}/terrain/${ref.url}`, graph.resources.get(ref.url));
  writeJson(root, `${ctx.stageRoot}/vegetation/layers.json`, {});
  writeJson(root, `${ctx.stageRoot}/vegetation/stand-layers.json`, {});
  const entries = [];
  for (const slug of slugs) {
    const holes = [1, 2].map(n => ({ n, par: 3, idx: n, line: [[600001+n, 6600001+n], [600051+n, 6600051+n]] }));
    const bytes = writePack({ slug, geo: {}, hf0: { nx: 2, nz: 2 }, hf1: { nx: 2, nz: 2 },
      streams: [deflateRawSync(Buffer.alloc(8)), deflateRawSync(Buffer.alloc(8)), deflateRawSync(Buffer.from(JSON.stringify({ holes })))] });
    const packUrl = `courses/${slug}/pack.bin`;
    writeBytes(root, `${ctx.stageRoot}/mapping/public/${packUrl}`, bytes);
    writeJson(root, `${ctx.stageRoot}/mapping/models/${slug}.epsg3006.json`, { geometry: { holes } });
    entries.push({ slug, name: 'Synthetic test', holes: 2, packUrl, bytes: bytes.length, sha256: digest(bytes) });
  }
  writeJson(root, `${ctx.stageRoot}/mapping/public/courses/index.json`, { fmt: 1, courses: entries });
  writeJson(root, `${ctx.stageRoot}/mapping/review/review.json`, { discrepancies: [] });
  const assembled = await executeProductionStage(ctx, 'assemble');
  assert.equal(assembled.courses, 2); assert.equal(assembled.startup.length, 1);
  const index = readJson(root, `${w.publicRoot}/courses/v2-index.json`);
  const grounds = index.courses.map(c => readJson(root, `${w.publicRoot}/${c.manifest.url}`).groundManifest.sha256);
  assert.equal(new Set(grounds).size, 1);
  const result = await executeProductionStage(ctx, 'validate');
  assert.equal(result.graphIntegrity, true); assert.equal(result.geographicApproval, false); assert.equal(result.releaseReady, false);
  const built = 'output/course-production/fixture-ground/player';
  fs.cpSync(path.join(root, w.publicRoot), path.join(root, built), { recursive: true });
  writeBytes(root, `${built}/index.html`, 'SYNTHETIC TEST SHELL ONLY');
  assert(Object.keys(verifyCaptureCandidate(ctx, built)).length > 469);
  fs.appendFileSync(path.join(root, built, 'courses/index.json'), ' ');
  assert.throws(() => verifyCaptureCandidate(ctx, built), /served candidate differs/);
  const ref = ground.tiles[0].layers.terrain;
  fs.appendFileSync(path.join(root, w.publicRoot, ref.url), 'corruption');
  assert.throws(() => verifyCaptureCandidate(ctx, built), /candidate changed since validation/);
  await assert.rejects(executeProductionStage(ctx, 'validate'));
});

test('first-generation production profile requires explicit policy and checks LOD0 directly against raw source', t => {
  const root = temporary(t), real = loadProduction(REAL, 'puttom');
  writeJson(root, 'course-workflows/puttom/workflow.json', real.workflow);
  const missingPolicy = structuredClone(real.config);
  missingPolicy.baselineGround = null;
  writeJson(root, real.configPath, missingPolicy);
  assert.throws(() => loadProduction(root, 'puttom'), /firstGenerationPolicy/);

  const initial = structuredClone(real.config);
  initial.baselineGround = null;
  initial.firstGenerationPolicy = 'initial-source-compilation';
  writeJson(root, real.configPath, initial);
  const loaded = loadProduction(root, 'puttom');
  assert.equal(loaded.config.baselineGround, null);
  assert.equal(loaded.config.firstGenerationPolicy, 'initial-source-compilation');

  // Verify initial-generation quantization check against raw Float32 LOD0 samples.
  const fixtureRoot = emptyRepository();
  t.after(() => tidy(fixtureRoot));
  const fixture = buildCandidateFixture(fixtureRoot);
  const ground = JSON.parse(Buffer.from(fixture.graph.resources.get(fixture.graph.references.ground.url)).toString('utf8'));
  const l0Tiles = ground.tiles.filter(tile => tile.lod === 0);
  const seg = 256, tilesPerSide = 16, side = tilesPerSide * seg + 1;
  const originEasting = Math.min(...l0Tiles.map(tile => tile.bounds.minEasting));
  const originNorthing = Math.max(...l0Tiles.map(tile => tile.bounds.maxNorthing));
  const rawHeights = new Float32Array(side * side);
  rawHeights.fill(20);
  const report = compareFinest({
    spec: { tileSegments: seg },
    config: { baselineGround: null, firstGenerationPolicy: 'initial-source-compilation', terrain: { maximumBaselineDifferenceMetres: 0.011 } },
  }, { tiles: l0Tiles, resources: fixture.graph.resources }, [{ lod: 0, tilesPerSide, sampleSpacingMetres: 1, originEasting, originNorthing, heights: rawHeights }]);
  assert.equal(report.mode, 'initial-source-quantization-check');
  assert(report.samples > 0 && report.maximumDifferenceMetres <= 0.0055);
});
