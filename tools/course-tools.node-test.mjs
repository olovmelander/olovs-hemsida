/* The pipeline's own tools: the steps that were scripts outside the repository at Bro Hof. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { assessBoots, assessRehearsal, gpuBootIdentity, writeExecution } from './course-reference-execution.mjs';
import { documentFinding, treeFacts } from './course-walkthrough.mjs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { createHash } from 'node:crypto';
import { validatedNewPreparation, preliminaryResult, checkGroundQuality } from './check-course-quality.mjs';
import { crossingInputs, crossingReview } from '../packages/course-geo/mapping/crossing-review.mjs';
import { tracedWaterFor, tracedWaterPath } from '../packages/course-pack/traced-water.mjs';
import { routingDrawProof, buildingDrawProof, surveyedChannelDrawProof } from './course-draw-proof.mjs';
import { treeDrawProof, readTreeRaster, clearsTrees, ownCampusTreeRule, PLAYER_SPECIES } from './course-tree-draw-proof.mjs';
import { treePlacementRecord } from './bake-map-tree-placement.mjs';
import { withoutDetail } from './bake-map-buildings.mjs';
import { compilePack } from '../packages/course-pack/compile-pack.mjs';
import { readPack, inflateStream } from '../packages/course-pack/lib.mjs';
import { plantTile } from '../apps/golf/src/map/map-trees.mjs';
import { paintTiles } from './course-paint-calls.mjs';
import { MAP_COLOURS } from '../apps/golf/src/map/map-paint.mjs';
import { buildMapCourse } from '../apps/golf/src/map/map-course.mjs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { pinnedFiles, pinProduction } from '../packages/course-workflow/pin-production.mjs';
import { prunePlan, prune } from '../packages/course-workflow/promote.mjs';
import { decisionErrors, loadDecisionFiles, traceConfigs } from '../packages/course-geo/mapping/check-decisions.mjs';
import { looksOwed } from '../packages/course-geo/mapping/ring-review.mjs';
import { commandsOf, groundRoutings, rebuildPlan, sheetCommands } from './course-rebuild.mjs';
import { NOT_REHEARSED, actualRehearsalCheckout, reserveRehearsalPaths, failedRehearsalReason, rehearsalPlan, shown as shownCommand } from './course-rehearsal.mjs';
import { buildingFrame, measureBuilding, roofLevels } from './facility-pipeline/measure-building.mjs';
import { reviewMeta, reviewPage } from './course-review-page.mjs';
import { buildingFindings, examine, fairwayFindings, grounds, inspectReadiness, mapFindings, privateData, releaseFindings, sandAgeFindings, treeFinding } from './course-doctor.mjs';
import { assessFairwayEdges, fairwayEdgeAssessment } from '../packages/course-geo/mapping/fairway-edge.mjs';
import { courseCheckIdentity, fieldCheckRoutings, GITHUB_ROUNDS, LIVE_COURSE_URL, publicCheckFinding } from './course-field-evidence.mjs';
import { WATER_LINE, waterOffTheLine } from './water-line.mjs';
import { EVIDENCE, roundsCoverage, roundsEvidence } from './rounds-evidence.mjs';
import { applyOwnerReview, ownerReviewErrors, ownerReviewSummary, reviewDocument } from '../packages/course-workflow/owner-review.mjs';
import { draftAcceptance, openItems } from '../packages/course-workflow/acceptance.mjs';
import { admitAdvisory } from '../packages/course-workflow/visual-review.mjs';
import { reviewErrors as releaseReviewErrors } from '../packages/course-workflow/release.mjs';
import { reviewTemplate } from '../packages/course-workflow/standard.mjs';
import { fileDigest } from '../packages/course-workflow/io.mjs';
import { cameraPlan, reviewCandidate, reviewPhotoInput, siteViewName } from '../packages/course-workflow/visual-candidate.mjs';
import { tidy } from '../packages/course-workflow/test-fixture.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sha = text => createHash('sha256').update(text).digest('hex');

test('a club building clears trees by either receipt name, and Ängsö gets its phone map tree record from it', () => {
  // The shared campus receipts say excludeVegetation; Ängsö's own say vegetationExclusion (scenery/angso-facilities.mjs).
  assert.equal(clearsTrees({ excludeVegetation: true }), true);
  assert.equal(clearsTrees({ vegetationExclusion: true }), true);
  assert.equal(clearsTrees({ vegetationExclusion: false }), false);
  assert.equal(clearsTrees({}), false);
  const receipt = JSON.parse(fs.readFileSync(path.join(ROOT, 'apps/golf/public/models/angso/facilities-v1.json'), 'utf8'));
  assert.ok(receipt.facilities.filter(clearsTrees).map(f => f.id).includes('B07'));
  const record = JSON.parse(fs.readFileSync(path.join(ROOT, 'apps/golf/public/models/map-tree-placement/angso.json'), 'utf8'));
  assert.equal(record.version, 1);
});

test("the phone map leaves out what Ängsö's own campus keeps out: a trunk on its paving, a crown under a roof", () => {
  // the player's species order, which ghibli-tree-assets.mjs states and imports three to do so
  const assets = fs.readFileSync(path.join(ROOT, 'apps/golf/src/engine/ghibli-tree-assets.mjs'), 'utf8');
  assert.deepEqual(JSON.parse(assets.match(/GHIBLI_SPECIES = (\[[^\]]*\])/)[1].replaceAll("'", '"')), [...PLAYER_SPECIES]);
  const publicRoot = path.join(ROOT, 'apps/golf/public');
  const receipt = name => JSON.parse(fs.readFileSync(path.join(publicRoot, `models/${name}/facilities-v1.json`), 'utf8'));
  // the shared campus receipts' players keep the footprint alone
  assert.equal(ownCampusTreeRule({ facility: receipt('tjusta'), publicRoot, groundId: 'tjusta' }), null);
  const angso = receipt('angso'), rule = ownCampusTreeRule({ facility: angso, publicRoot, groundId: 'angso' });
  const facility = id => angso.facilities.find(f => f.id === id);
  // a point 2 m outside the long shelter's wall, away from its footprint's middle
  const ring = facility('B12').footprintLocal, mid = ring.reduce((c, p) => [c[0] + p[0] / ring.length, c[1] + p[1] / ring.length], [0, 0]);
  const out = [ring[0][0] + (ring[0][0] - mid[0]) / Math.hypot(ring[0][0] - mid[0], ring[0][1] - mid[1]) * 2,
    ring[0][1] + (ring[0][1] - mid[1]) / Math.hypot(ring[0][0] - mid[0], ring[0][1] - mid[1]) * 2];
  const tree = { y: facility('B12').groundAnchorRh2000M, height: 15, radius: 3 };
  // a spruce's skirt hangs under the roof; a pine of the same size carries its crown over it
  assert.equal(rule(...out, { ...tree, species: PLAYER_SPECIES.indexOf('gran') }), 'campus exclusion B12 roof');
  assert.equal(rule(...out, { ...tree, species: PLAYER_SPECIES.indexOf('tall') }), null);
  assert.equal(rule(...out, { ...tree, radius: 1, species: PLAYER_SPECIES.indexOf('gran') }), null);
  // a trunk on the car park's paving, and one within 0.3 m of a wall
  const paving = facility('S01').groundSurfaceRingsLocal[0];
  const inside = paving.reduce((c, p) => [c[0] + p[0] / paving.length, c[1] + p[1] / paving.length], [0, 0]);
  assert.match(rule(...inside, { ...tree, species: 0 }) ?? '', /^campus exclusion S01-ground-/);
  assert.equal(rule(...ring[0], { ...tree, height: 3, species: 1 }), 'campus exclusion B12');
});

test('reference boots require both qualities and actual backends for Tjusta and both Bro Hof routings', async () => {
  const slugs = ['tjusta', 'bro-hof-stadium', 'bro-hof-castle'];
  const versions = Object.fromEntries(slugs.map(slug => [slug, sha(slug)]));
  const files = { 'index.html': '<script type="module" src="/assets/main-test.js"></script><link rel="stylesheet" href="/assets/test.css">',
    '/assets/main-test.js': 'test player', '/assets/test.css': 'test stylesheet', 'course-startup-build.json': JSON.stringify({ revisions: versions }) };
  const reader = file => files[file] ?? fs.readFileSync(path.join(ROOT, 'apps/golf/public', file), 'utf8');
  const identity = await gpuBootIdentity(reader, slugs);
  const reports = ['hi', 'lo'].map(quality => ({ file: quality + '.json', data: { schema: 1, gpu: true, tool: 'checker',
    courses: slugs, quality, status: 'complete', backends: ['webgpu', 'webgl2'], candidate: identity,
    rows: slugs.flatMap(slug => ['webgpu', 'webgl2'].map(backend => ({ slug, actualSlug: slug, backend, active: backend, quality,
      qualityLocked: true, frames: 31, ok: true, bootSeconds: 2, errors: [], adapter: { name: 'test physical adapter' }, vertexOutputs: { max: 13 } }))) } }));
  const inspect = (list = reports, target = identity) => assessBoots({ root: ROOT, slugs, revisions: versions, identity: target, reports: list, tool: 'checker' });
  assert.equal(inspect().filter(row => row.level === 'ok').length, 12);
  const partial = structuredClone(reports[0]);
  partial.data.courses = ['tjusta']; partial.data.backends = ['webgl2'];
  assert.equal(inspect([partial]).filter(row => row.level === 'ok').length, 1);
  partial.data.rows.find(row => row.slug === 'tjusta' && row.backend === 'webgl2').adapter.name = 'ANGLE SwiftShader';
  assert.match(inspect([partial, ...reports]).find(row => row.feature === 'tjusta/hi/webgl2').text, /software/);
  partial.data.status = 'running';
  assert.match(inspect([partial, ...reports]).find(row => row.feature === 'tjusta/hi/webgl2').text, /running/);
  files['/assets/test.css'] = 'updated stylesheet';
  assert.equal(inspect(reports, await gpuBootIdentity(reader, slugs)).filter(row => row.level === 'ok').length, 0);
  const older = structuredClone(identity); older.routes['bro-hof-castle'].pack = sha('previous Castle pack');
  assert.equal(inspect(reports, older).filter(row => row.level !== 'ok').length, 4);
});

test('simultaneous rehearsal reservations cannot inherit another checkout or its logs', t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'banvy-rh-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const git = (...args) => {
    const result = spawnSync('git', args, { cwd: home, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  git('init', '--quiet');
  const commit = message => {
    git('-c', 'user.name=Rehearsal', '-c', 'user.email=test@example.invalid',
      '-c', 'commit.gpgSign=false', 'commit', '--quiet', '--allow-empty', '-m', message);
    return git('rev-parse', 'HEAD');
  };
  const first = commit('first');
  fs.writeFileSync(path.join(home, 'ground'), 'second ground');
  git('add', 'ground');
  const second = commit('second');
  const reserve = () => reserveRehearsalPaths(home, path.join(home, 'logs'), 'same-second');
  const a = reserve(), b = reserve();
  assert.notEqual(a.worktree, b.worktree);
  assert.notEqual(a.logs, b.logs);
  const firstTree = git('rev-parse', first + '^{tree}'), secondTree = git('rev-parse', second + '^{tree}');
  assert.throws(() => actualRehearsalCheckout(a.worktree, second, secondTree), /expected its own checkout/);
  git('worktree', 'add', '--quiet', '--detach', a.worktree, first);
  git('worktree', 'add', '--quiet', '--detach', b.worktree, second);
  assert.deepEqual(actualRehearsalCheckout(a.worktree, first, firstTree), { commit: first, tree: firstTree });
  assert.deepEqual(actualRehearsalCheckout(b.worktree, second, secondTree), { commit: second, tree: secondTree });
  assert.throws(() => actualRehearsalCheckout(b.worktree, first, firstTree), /expected its own checkout/);
});

test('execution receipts preserve the prior complete record on a permanent write failure', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'banvy-receipt-error-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'receipt.json');
  writeExecution(file, { status: 'running' });
  const full = Object.assign(new Error('disk full'), { code: 'ENOSPC' });
  const rename = t.mock.method(fs, 'renameSync', () => { throw full; });
  assert.throws(() => writeExecution(file, { status: 'passed' }), error => error === full);
  assert.equal(rename.mock.callCount(), 1);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { status: 'running' });
  assert.deepEqual(fs.readdirSync(dir), ['receipt.json']);
});

test('an ordinary Windows status reader can hold a live execution receipt', { skip: process.platform !== 'win32' }, async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'banvy-receipt-read-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'receipt.json');
  writeExecution(file, { status: 'running' });
  for (const temporary of [true, false]) {
    const hold = '[Console]::ReadLine() | Out-Null' + (temporary ? '; Start-Sleep -Milliseconds 400' : '');
    const command = 'Get-Content -LiteralPath $env:BANVY_TEST_RECEIPT -ReadCount 1 | ForEach-Object { '
      + 'if (++$line -eq 1) { [Console]::WriteLine("reading"); [Console]::Out.Flush(); ' + hold + ' } }';
    const reader = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], {
      windowsHide: true, env: { ...process.env, BANVY_TEST_RECEIPT: file }, stdio: ['pipe', 'pipe', 'inherit'],
    });
    const closed = once(reader, 'close');
    /* The temporary reader leaves by itself after its 400 ms. On an idle machine it is gone before the closing
       newline is written, and the broken pipe is no fault of the receipt (13 December 2026: the test failed
       every time once the machine went quiet). */
    reader.stdin.on('error', () => {});
    try {
      const [signal] = await Promise.race([once(reader.stdout, 'data'), closed.then(() => {
        throw Error('PowerShell exited before reading the receipt');
      })]);
      assert.equal(signal.toString().trim(), 'reading');
      if (temporary) {
        reader.stdin.write('release after 400 ms\n');
        writeExecution(file, { status: 'passed' });
      } else {
        assert.throws(() => writeExecution(file, { status: 'overwritten' }), { code: 'EPERM' });
      }
      assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { status: 'passed' });
      assert.deepEqual(fs.readdirSync(dir), ['receipt.json']);
    } finally {
      reader.stdin.end('\n');
      await closed;
    }
  }
});

test('reference rehearsal and generated documentation reject partial, stale, failed and changed evidence', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'reference-execution-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const commit = 'a'.repeat(40), base = 'b'.repeat(40), tree = 'c'.repeat(40);
  const required = rehearsalPlan().map(step => step.id);
  const steps = required.map(id => {
    const log = id + '.log'; fs.writeFileSync(path.join(root, log), 'passed ' + id);
    return { id, ok: true, log, sha256: sha('passed ' + id) };
  });
  const identity = { player: { '/assets/main-test.js': sha('example') }, routes: { tjusta: { pack: sha('example pack') } } };
  const data = { schema: 1, commit, base, tree, checkout: { started: { commit, tree }, finished: { commit, tree } }, ground: null, status: 'passed', steps, built: identity };
  const inspect = (data, dirty = '') => assessRehearsal({ root, commit, tree, dirty, ground: 'tjusta', required,
    reports: [{ file: path.join(root, 'receipt.json'), data }], identity });
  assert.equal(inspect(data).level, 'ok');
  assert.match(inspect({ ...data, steps: steps.slice(1) }).text, /install/);
  assert.match(inspect({ ...data, status: 'failed', failedStep: 'check-new' }).text, /failed at check-new/);
  const failure = '$ node check-new\n' + JSON.stringify({ grounds: [
    { groundId: 'bro-hof', ready: false, errors: ['needs new review'] },
    { groundId: 'tjusta', ready: false, errors: ['review refers to the previous candidate'] },
  ] });
  assert.match(failedRehearsalReason('check-new', failure, 'tjusta'), /tjusta: review refers to the previous candidate.*2 rejected grounds/);
  const fixture = 'Error: unpublished gallery course: missing-course\n✔ gallery rejects a missing course';
  const finalReport = '✖ failing tests:\n\ntest at tools/course-walkthrough.node-test.mjs:27:1\n'
    + '✖ every walkthrough is current\n  AssertionError [ERR_ASSERTION]: tjusta-walkthrough.md is stale';
  assert.match(failedRehearsalReason('suite', fixture + '\n' + finalReport, 'tjusta'), /tjusta-walkthrough.md is stale/);
  const retry = '\n--- the step failed; run once more ---\n';
  assert.match(failedRehearsalReason('suite', finalReport + retry + fixture + '\n\x1b[31m FAIL \x1b[0m Bro Hof bank widths', 'bro-hof'), /Bro Hof bank widths/);
  assert.match(inspect({ ...data, commit: 'd'.repeat(40) }).text, /no clean rehearsal/);
  assert.match(inspect(data, 'working edits').text, /working candidate/);
  assert.match(inspect({ ...data, checkout: undefined }).text, /observed checkout/);
  assert.match(inspect({ ...data, checkout: { ...data.checkout, finished: { commit: base, tree } } }).text, /observed checkout/);
  assert.match(inspect({ ...data, built: { ...identity, player: {} } }).text, /different player/);
  fs.appendFileSync(path.join(root, 'suite.log'), 'altered');
  assert.match(inspect(data).text, /changed rehearsal log for suite/);
  const file = 'walkthrough.md', generated = () => new Map([['status', 'today']]);
  const doc = () => documentFinding(root, file, generated, 'walkthrough', 'refresh walkthrough');
  fs.writeFileSync(path.join(root, file), '<!-- generated:status -->\ntoday\n<!-- /generated:status -->');
  assert.equal(doc().level, 'ok');
  fs.writeFileSync(path.join(root, file), '<!-- generated:status -->\nyesterday\n<!-- /generated:status -->');
  assert.equal(doc().level, 'broken');
  fs.writeFileSync(path.join(root, file), '_To write: sources\n<!-- generated:status -->\ntoday\n<!-- /generated:status -->');
  assert.match(doc().text, /placeholder/);
});
function temporary(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'course-tools-'));
  t.after(() => tidy(dir));
  return dir;
}
const put = (root, file, text) => { fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true }); fs.writeFileSync(path.join(root, file), text); };

test('a campus part named in capitals is pictured under a safe name, and a safe name is kept as it is', () => {
  assert.equal(siteViewName('B04a'), 'b04a');
  for (const name of ['clubhouse-terrace', 'range', 'practice', 'w42']) assert.equal(siteViewName(name), name);
  const part = id => ({ id, sourceBuildingIds: [1], groundAnchorRh2000M: 0, boundsLocalRh2000: { min: [0, 0, 0], max: [10, 6, 12] } });
  const views = cameraPlan('angso', [{ slug: 'angso', holes: 1 }], [part('S06'), part('clubhouse-terrace')], [], {});
  const sites = views.filter(v => v.id.includes('-site-')).map(v => v.id);
  assert.deepEqual(sites, ['angso-site-s06-detailed', 'angso-site-s06-map', 'angso-site-clubhouse-terrace-detailed', 'angso-site-clubhouse-terrace-map']);
  for (const v of views) assert.match(v.id + '.jpg', /^[a-z0-9-]+\.(?:jpg|png)$/);
});

test('an absent native photo profile or source pin points to the first repair before a GPU capture', t => {
  const dir = temporary(t);
  const absent = releaseFindings('angso', dir, null)[0];
  assert.equal(absent.stage, 5);
  assert.equal(absent.evidence, 'course-workflows/angso/production.json');
  assert.match(absent.run, /course-rebuild.*angso --dry-run/);
  assert.throws(() => reviewCandidate(dir, 'angso'), /Missing course-workflows\/angso\/production.json/);
  for (const ground of ['tjusta', 'bro-hof']) {
    assert.ok(reviewPhotoInput(ROOT, ground).bytes.length > 0);
    assert.match(releaseFindings(ground, ROOT, null)[0].run, /course-review-run.*--record/);
  }
  const ground = 'demo', profile = 'course-workflows/demo/production.json', file = 'geo_data/photo.json';
  put(dir, profile, '{}');
  assert.match(releaseFindings(ground, dir, null)[0].text, /Missing review.acquisition/);
  put(dir, profile, JSON.stringify({ review: { acquisition: { path: file, sha256: sha('original') } } }));
  assert.equal(releaseFindings(ground, dir, null)[0].evidence, file);
  put(dir, file, 'replacement');
  assert.match(releaseFindings(ground, dir, null)[0].run, /pin-production.*--check/);
  put(dir, file, 'original');
  assert.equal(reviewPhotoInput(dir, ground).bytes.toString(), 'original');
});


test('first pictures defer only a changed, validated pack and ground; final review checks the baked routing', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'banvy-pending-bake-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const bytes = value => Buffer.from(typeof value === 'string' ? value : JSON.stringify(value));
  const take = data => createHash('sha256').update(bytes(data)).digest('hex');
  const write = (file, data) => {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), bytes(data));
  };
  const pub = path.join(root, 'public'), relative = 'course-workflows/tjusta';
  const real = fs.readFileSync(path.resolve('apps/golf/public/courses/bro-hof-stadium/pack.bin'));
  const pack = { url: 'courses/tjusta/pack.bin', sha256: createHash('sha256').update(real).digest('hex') };
  const ground = { url: 'grounds/tjusta/ground.json', sha256: take('ground') };
  const course = { groundManifest: ground };
  const entry = { manifest: { url: 'courses/tjusta/course.json', sha256: take(course) } };
  const meta = { slug: 'tjusta', packUrl: pack.url, sha256: pack.sha256 };
  write('public/' + ground.url, 'ground');
  write('public/' + entry.manifest.url, course);
  fs.mkdirSync(path.dirname(path.join(pub, pack.url)), { recursive: true });
  fs.writeFileSync(path.join(pub, pack.url), real);
  const proof = { groundId: 'tjusta', structuralMappingErrors: [], candidateFiles:
    Object.fromEntries([pack, ground, entry.manifest].map(r => ['candidate/' + r.url, r.sha256])) };
  const validationFile = 'stages/validate/validation.json';
  write(validationFile, proof);
  write(relative + '/workflow.json', { publicRoot: 'candidate', stages: { validate: { outputs: ['stages/validate'] } } });
  write(relative + '/build-records/validate.json', { stage: 'validate', status: 'passed', outputs: { [validationFile]: take(proof) } });
  const released = { courses: [{ slug: meta.slug, sha256: 'previous pack' }], grounds: new Map([[meta.slug, ground.sha256]]) };
  const input = { repoRoot: root, publicRoot: pub, groundId: 'tjusta', meta, entry, released };
  assert.equal(validatedNewPreparation(input), true);
  assert.equal(validatedNewPreparation({ ...input, released: { ...released, courses: [meta] } }), false,
    'deleting preparation from the same released pack and ground is a fault');
  assert.equal(validatedNewPreparation({ ...input, meta: { ...meta, preparedWater: { identity: 'old' } } }), false);
  assert.equal(validatedNewPreparation({ ...input, released: null }), false);
  fs.appendFileSync(path.join(pub, pack.url), 'changed');
  assert.equal(validatedNewPreparation(input), false, 'a stale catalogue hash does not identify the promoted bytes');
  fs.writeFileSync(path.join(pub, pack.url), real);
  write(validationFile, { ...proof, structuralMappingErrors: ['fault'] });
  assert.equal(validatedNewPreparation(input), false, 'a replaced validation result is unadmitted');
  const missing = 'tjusta: published detailed water preparation missing';
  const isolate = errors => preliminaryResult({ ok: false, errors }, [{ slug: meta.slug }], new Set([missing]), []);
  assert.equal(isolate([missing]).readyForFirstPictures, true);
  assert.equal(isolate([missing]).ok, false);
  assert.deepEqual(isolate([missing, 'bro-hof-castle: measured bridge missing']).blockingErrors, ['bro-hof-castle: measured bridge missing']);
  assert.equal(isolate([missing, 'bad bytes']).readyForFirstPictures, false);
  const early = rebuildPlan('tjusta', { from: 'quality', to: 'quality' })[0];
  const final = rebuildPlan('tjusta', { from: 'verdict', to: 'verdict' })[0];
  assert.ok(early.commands.some(cmd => cmd.includes('before-bake')));
  assert.ok(final.commands[0].includes('after-bake') && final.commands[1].includes('--check'));
});

test('pinning moves only the checksums of files that changed, and names a file that is gone', t => {
  const root = temporary(t);
  put(root, 'a/model.json', 'one');
  put(root, 'a/card.json', 'card');
  const profile = { groundId: 'demo', courses: [{ slug: 'x', model: { path: 'a/model.json', sha256: sha('zero') }, card: { path: 'a/card.json', sha256: sha('card') } }],
    evidence: [{ path: 'a/gone.bin', sha256: sha('gone') }], note: 'kept' };
  assert.deepEqual(pinnedFiles(profile).map(p => p.at), ['courses.0.model', 'courses.0.card', 'evidence.0']);
  const { profile: next, moved, missing } = pinProduction(profile, { root });
  assert.deepEqual(moved.map(m => m.path), ['a/model.json']);
  assert.deepEqual(missing.map(m => m.path), ['a/gone.bin']);
  assert.equal(next.courses[0].model.sha256, sha('one'));
  assert.equal(next.courses[0].card.sha256, sha('card'));
  assert.equal(next.note, 'kept');
  assert.equal(profile.courses[0].model.sha256, sha('zero'), 'the profile handed in is not changed');
  assert.deepEqual(pinProduction(next, { root }).moved, []);
});

test('pruning removes only built files that no published generation names, and keeps a rollback whole', t => {
  const root = temporary(t), P = 'public', hash = n => String(n).repeat(64);
  const ground = (id, chunk) => put(root, `${P}/grounds/demo/ground-v2-${id}.json`, JSON.stringify({ tiles: [{ layers: { terrain: { url: `grounds/demo/terrain/${chunk}.bvch` } } }] }));
  const course = (id, groundId) => put(root, `${P}/courses/demo-main/course-v2-${id}.json`, JSON.stringify({ groundManifest: { url: `grounds/demo/ground-v2-${groundId}.json` }, routing: { url: `courses/demo-main/routing/${id}.bvch` } }));
  ground(hash(1), hash('a')); ground(hash(2), hash('b'));                                  // the generation before, and the one published
  course(hash(3), hash(1)); course(hash(4), hash(2)); course(hash(5), hash(9));            // the last one belongs to a generation that is gone
  for (const chunk of ['a', 'b', 'c']) put(root, `${P}/grounds/demo/terrain/${hash(chunk)}.bvch`, chunk);
  for (const id of [3, 4, 5]) put(root, `${P}/courses/demo-main/routing/${hash(id)}.bvch`, 'r');
  put(root, `${P}/courses/demo-main/prepared/tint-${hash(6)}.bin`, 'now');
  put(root, `${P}/courses/demo-main/prepared/tint-${hash(7)}.bin`, 'an older bake');
  put(root, `${P}/courses/demo-main/measured-water-${hash(8)}.geojson`, 'named in code');  // not a built family: never touched
  put(root, `${P}/courses/demo-main/hero-1.webp`, 'poster');
  put(root, `${P}/courses/demo-main/pack.bin`, 'pack');
  put(root, `${P}/grounds/demo/notes/${hash('d')}.json`, '{}');                              // a folder no generation uses
  put(root, `${P}/courses/v2-index.json`, JSON.stringify({ courses: [{ slug: 'demo-main', groundId: 'demo', manifest: { url: `courses/demo-main/course-v2-${hash(4)}.json` } }] }));
  put(root, `${P}/courses/index.json`, JSON.stringify({ courses: [{ slug: 'demo-main', packUrl: 'courses/demo-main/pack.bin', preparedTint: { 'painted-hi': { url: `courses/demo-main/prepared/tint-${hash(6)}.bin` } } }] }));
  const plan = prunePlan(root, 'demo', { publicRoot: P });
  assert.deepEqual(plan.orphans, [`courses/demo-main/course-v2-${hash(5)}.json`, `courses/demo-main/prepared/tint-${hash(7)}.bin`, `courses/demo-main/routing/${hash(5)}.bvch`,
    `grounds/demo/terrain/${hash('c')}.bvch`]);
  assert.equal(plan.generations, 2);
  assert.equal(prune(root, 'demo', { publicRoot: P }).applied, false);
  assert.ok(fs.existsSync(path.join(root, P, plan.orphans[0])), 'listing removes nothing');
  prune(root, 'demo', { publicRoot: P, apply: true });
  assert.deepEqual(prunePlan(root, 'demo', { publicRoot: P }).orphans, []);
  for (const kept of [`grounds/demo/terrain/${hash('a')}.bvch`, `courses/demo-main/course-v2-${hash(3)}.json`, `courses/demo-main/measured-water-${hash(8)}.geojson`, 'courses/demo-main/hero-1.webp',
    `grounds/demo/notes/${hash('d')}.json`]) assert.ok(fs.existsSync(path.join(root, P, kept)), kept);
  assert.throws(() => prunePlan(root, 'other', { publicRoot: P }), /no published routing/);
});

test('every published ground\'s decision files can be traced, and a broken one says where', () => {
  const configs = traceConfigs();
  assert.ok(configs.length >= 1);
  for (const file of configs) { const { config, files } = loadDecisionFiles(file); assert.deepEqual(decisionErrors(config, files), [], file); }
  const { config, files } = loadDecisionFiles(configs[0]), course = config.courses[0];
  const broken = change => { const copy = structuredClone(files); change(copy[course.decisions], copy); return decisionErrors(config, copy).join('\n'); };
  const firstTee = files[course.card].tees[0].id;
  assert.match(broken(d => { d.holes['3'].pads = d.holes['3'].pads.filter(p => !p.tees.includes(firstTee)); }), new RegExp(`hole 3: no deck for the card's "${firstTee}" tee`));
  assert.match(broken(d => { d.holes['3'].pads[0].tees.push('orange'); }), /"orange" is not a tee of the card/);
  assert.match(broken(d => { d.holes['4'].pads.push({ src: 'osm', id: 'w1', tees: [] }); }), /w1 is not in the OSM extract/);
  assert.match(broken(d => { d.holes['5'].pads.push({ ...d.holes['5'].pads[0] }); }), /is already on deck/);
  assert.match(broken(d => { d.holes['6'].pads.push({ src: 'ring', ring: [[17.6, 59.5], [17.61, 59.5], [17.61, 59.51]], tees: [] }); }), /leaves the ground's box/);
  assert.match(broken(d => { delete d.holes['7']; }), /hole 7 of the card has no decisions/);
  assert.match(broken(d => { d.holes['8'].green = {}; }), /the green needs a ring/);
  assert.match(broken((d, all) => { all[config.sandDecisions].keep[0].course = 'elsewhere'; }), /is not a routing of this ground/);
});

test('a rebuild runs the ground\'s own steps in the one order, with the ring review as a gate before the layers', () => {
  const ids = plan => plan.map(step => step.id);
  const full = rebuildPlan('bro-hof');
  assert.deepEqual(ids(full), ['card', 'decisions', 'trace', 'decks', 'sand', 'sheets', 'review', 'layers', 'compile', 'facilities', 'water', 'rock', 'hard-ground', 'tests', 'inventory', 'pin', 'configure', 'stages', 'promote', 'register', 'prune', 'roofs', 'map-land', 'map-buildings', 'quality', 'woodland-change', 'walkthrough', 'pictures', 'look', 'verdict']);
  const satellite = full.find(step => step.id === 'woodland-change');
  assert.equal(satellite.gate, undefined);
  assert.equal(satellite.advisory, true);
  assert.deepEqual(satellite.commands[0].slice(1), ['tools/tree-pipeline.mjs', '--ground', 'bro-hof', '--stage', 'review', '--only', 'woodland-change']);
  assert.ok(full.find(step => step.id === 'review').gate);
  assert.ok(full.find(step => step.id === 'review').commands.some(command => command.join(' ').endsWith('deck-ground.mjs --config brohofbuild/mapping/trace-config.json --check')),
    'a ring redrawn after the decks were measured is found before the look, not in CI');
  // the water after the compile: a body's record is keyed on the ring its builder made, read from the compiled model
  // the sheets hold the rings a look still owes, and no others
  const render = (blind, only) => [blind ? 'blind' : 'scored', only ? only.join(',') : 'every ring'];
  const four = ['a', 'b', 'c', 'd'];
  assert.deepEqual(sheetCommands([{ ids: four, first: four, second: null }], render), [['scored', 'every ring'], ['blind', 'every ring']], 'a ground looked at for the first time');
  assert.deepEqual(sheetCommands([{ ids: four, first: [], second: [] }], render), [], 'both reviewers saw the unchanged features');
  assert.deepEqual(sheetCommands([{ ids: four, first: [], second: [] }, { ids: ['e'], first: [], second: null }], render), [['blind', 'e']], 'a recorded first look cannot stand in for the missing blind look');
  assert.deepEqual(sheetCommands([{ ids: four, first: ['b'], second: ['c'] }], render), [['scored', 'b'], ['blind', 'c,b']], 'the second reviewer has not seen what this trace moved either');
  assert.deepEqual(sheetCommands([{ ids: four, first: ['b'], second: null }, { ids: ['e', 'f'], first: [], second: [] }], render), [['scored', 'b'], ['blind', 'a,b,c,d']], 'no second look yet: all of that build, blind');
  const sandCommand = options => rebuildPlan('tjusta', options).find(step => step.id === 'sand').commands[0];
  assert.deepEqual(sandCommand({}).slice(-4), ['--compare', 'tjustabuild/cache/ortho/2021/overview-2021.tif', '--compare-captured', '2021-04-18']);
  assert.deepEqual(sandCommand({ compare: ['survey.tif'], compareCaptured: '2024-08-03' }).slice(-4),
    ['--compare', 'survey.tif', '--compare-captured', '2024-08-03']);
  const owed = ['brohofbuild', 'brohofcastlebuild'].map(build => looksOwed(build));
  const expected = sheetCommands(owed, (blind, only) => ({ blind, only }));
  const sheets = commandsOf(full.find(step => step.id === 'sheets'));
  assert.deepEqual(sheets.map(args => ({
    blind: args.includes('--blind'),
    only: args.includes('--only') ? args[args.indexOf('--only') + 1].split(',') : null,
  })), expected, 'both Bro Hof routings participate in each look they still owe');
  assert.match(full.find(step => step.id === 'roofs').commands[0].join(' '), /rebind-roof-colours\.mjs --ground bro-hof --slug bro-hof-stadium --write$/);
  assert.match(full.find(step => step.id === 'layers').commands[0].join(' '), /crossing-review\.mjs --config brohofbuild\/mapping\/trace-config\.json$/);
  assert.match(full.find(step => step.id === 'layers').commands[1].join(' '), /packages\/course-geo\/mapping\/build-layers\.py --config brohofbuild\/mapping\/trace-config\.json$/,
    'one layer builder for every ground: a ground brings its layer decisions, not a copy of the script');
  assert.deepEqual(fs.readdirSync(ROOT).filter(dir => fs.existsSync(path.join(ROOT, dir, 'mapping/build-layers.py'))), [], 'a copy of the layer builder in a build folder drifts from the shared one');
  assert.equal(full.find(step => step.id === 'compile').commands.length, 2, 'one compile a routing');
  assert.ok(!full.find(step => step.id === 'prune').commands[0].includes('--apply'), 'a rebuild never removes files by itself');
  assert.ok(!full.some(step => commandsOf(step).flat().some(part => /gpu-pass|bake-(water|ground-tints|vista)|make-posters|git/.test(part))), 'no GPU work, no bake, no push');
  assert.deepEqual(full.find(step => step.id === 'inventory').commands.at(-1).slice(1),
    ['packages/course-geo/check-manifests.mjs', '--ground', 'bro-hof']);
  assert.deepEqual(ids(rebuildPlan('bro-hof', { from: 'compile', to: 'pin' })), ['compile', 'facilities', 'water', 'rock', 'hard-ground', 'tests', 'inventory', 'pin']);
  assert.throws(() => rebuildPlan('bro-hof', { from: 'promote', to: 'compile' }), /comes before/);
  assert.throws(() => rebuildPlan('bro-hof', { from: 'paint' }), /has no step paint/);
  // built before the shared tracer: no trace and its own model inventory, but since 13 December its rings are looked
  // at, its decks measured and its sand read from the photo as every ground's are (johannesbergbuild/mapping/trace-config.json)
  const older = ids(rebuildPlan('johannesberg'));
  assert.equal(older[0], 'card', 'every ground has a card, and a rebuild checks it first');
  assert.ok(!older.includes('trace') && !older.includes('inventory') && older.includes('decks') && older.includes('sand') && older.includes('stages') && older.includes('walkthrough'));
});

test('a rebuild serves a ground before it has a production profile, and an older ground with its own builder', t => {
  const ids = plan => plan.map(step => step.id);
  // an older ground, published by its own builder: the looks at its exported outlines and what follows a republished pack;
  // since 15 December Ängsö has a production profile too (the release camera draws it), so its stages and release follow
  assert.deepEqual(groundRoutings('angso'), { routings: [{ slug: 'angso', build: 'angsobuild' }], hasProfile: true, hasCard: true, published: true });
  const own = ids(rebuildPlan('angso'));
  assert.deepEqual(own, ['card', 'decks', 'sand', 'sheets', 'review', 'water', 'rock', 'hard-ground', 'pin', 'configure', 'stages', 'promote', 'register', 'prune',
    'roofs', 'map-land', 'map-buildings', 'quality', 'woodland-change', 'walkthrough', 'pictures', 'look', 'verdict']);
  assert.ok(!own.includes('trace'), 'its outlines are an export of its model: the tracer must never run over them');

  // a new ground has its card and its decisions long before its profile: the outlines are traced from the card alone
  const root = temporary(t), json = value => `${JSON.stringify(value)}\n`;
  put(root, 'course-workflows/new-ground/ground.json', json({ groundId: 'new-ground', routings: [{ slug: 'new-main', build: 'newbuild' }, { slug: 'new-nine', build: 'newninebuild' }] }));
  put(root, 'newbuild/mapping/trace-config.json', json({ courses: [{ slug: 'new-main', decisions: 'newbuild/mapping/decisions.json', outDir: 'newbuild/mapping' }] }));
  put(root, 'newbuild/mapping/course-input.json', json({}));
  put(root, 'apps/golf/public/courses/v2-index.json', json({ courses: [{ slug: 'elsewhere', groundId: 'elsewhere' }] }));
  assert.deepEqual(groundRoutings('new-ground', root), { routings: [{ slug: 'new-main', build: 'newbuild' }, { slug: 'new-nine', build: 'newninebuild' }], hasProfile: false, hasCard: true, published: false });
  const fresh = rebuildPlan('new-ground', { root });
  const edges = fresh.find(step => step.id === 'review').commands.filter(command => command.some(arg => arg.endsWith('/fairway-edge.mjs')));
  assert.ok(edges.find(command => command.includes('newbuild')).includes('--require-measured'));
  assert.ok(!edges.find(command => command.includes('newninebuild')).includes('--require-measured'));
  assert.deepEqual(ids(fresh), ['card', 'decisions', 'trace', 'decks', 'sand', 'sheets', 'review', 'compile', 'inventory'], 'no stages, no quality gate: nothing is published yet');
  assert.ok(fresh.find(step => step.id === 'trace').commands[0].includes('newbuild/mapping/trace-config.json'));
  const edgeChecks = fresh.find(step => step.id === 'review').commands.filter(command => command.some(arg => arg.endsWith('/fairway-edge.mjs')));
  assert.ok(edgeChecks.find(command => command.includes('newbuild')).includes('--require-measured'));
  assert.ok(!edgeChecks.find(command => command.includes('newninebuild')).includes('--require-measured'));
  assert.ok(!fresh[0].commands[0].includes('--check'), 'a ground that is in no table yet is not failed for it before it can trace');
  assert.ok(rebuildPlan('angso')[0].commands[0].includes('--check'), 'a published ground is held to its tables');
  assert.deepEqual(ids(rebuildPlan('new-ground', { root, to: 'review' })).at(-1), 'review');

  // with the profile come the six stages and what follows them
  put(root, 'course-workflows/new-ground/production.json', json({ courses: [{ slug: 'new-main', model: { path: 'newbuild/course-model.json' } }] }));
  const staged = ids(rebuildPlan('new-ground', { root }));
  assert.ok(['pin', 'configure', 'stages', 'promote', 'quality', 'walkthrough'].every(id => staged.includes(id)));
  assert.throws(() => groundRoutings('nowhere', root), /neither a card .* nor a production profile: write the card first/);
});

test('a building is measured along its own axes', () => {
  const turn = (x, y, degrees) => { const a = degrees * Math.PI / 180; return [1000 + x * Math.cos(a) - y * Math.sin(a), 2000 + x * Math.sin(a) + y * Math.cos(a)]; };
  const ring = [[-15, -5], [15, -5], [15, 5], [-15, 5]].map(([x, y]) => turn(x, y, -25));
  const frame = buildingFrame([...ring, ring[0]]);
  assert.deepEqual([frame.length, frame.width], [30, 10]);
  assert.ok(Math.abs(frame.origin[0] - 1000) < 0.01 && Math.abs(frame.origin[1] - 2000) < 0.01);
  assert.ok(frame.u[0] > 0 && Math.abs(Math.atan2(frame.u[1], frame.u[0]) * 180 / Math.PI + 25) < 0.01, 'u runs along the long side, eastwards');
  const points = [];
  for (let x = -22; x <= 22; x += 0.5) for (let y = -12; y <= 12; y += 0.5) {
    const onRoof = Math.abs(x) < 15 && Math.abs(y) < 5;
    const z = onRoof ? (Math.abs(x) < 5 ? 31 - Math.abs(y) * 0.4 : 24 + (5 - Math.abs(y)) * 0.6) : 12 + x * 0.01;
    points.push([...turn(x, y, -25), z, onRoof ? 6 : 2, 100]);
  }
  const report = measureBuilding(points, ring, { cell: 2 });
  assert.ok(Math.abs(report.groundRh2000.median - 12) < 0.2);
  assert.ok(report.roofRh2000.top > 30.5 && report.roofRh2000.top <= 31);
  assert.ok(report.roofRh2000.eavesAbout < 25.5);
  assert.equal(report.cells.highestReturn.length, Math.ceil((10 + 6) / 2));
  assert.deepEqual(roofLevels([20, 20, 20.1, 20.1, 20.2, 28, 28, 28.1, 28.1, 28.1, 28.1, 35], { share: 0.2 }).map(level => level.height), [20, 28]);
});

/* ------------------------------------------------------------ the owner's look, and the acceptance record */

const demoFacts = { groundId: 'demo', club: 'Demo GK', generation: 'f'.repeat(64), routings: [{ slug: 'demo-main', label: 'Main', build: 'no-such-build',
  holes: [1, 2].map(n => ({ n, name: `Hole ${n}`, par: 4, index: n, back: 380, decks: 4, bunkers: 2, water: n === 1 ? ['water'] : [], card: 1.2, flags: n === 2 ? ['gul tee +9 m against the card'] : [] })) }] };
const ASKED = ['tees', 'greens', 'fairways', 'bunkers', 'water', 'vegetation', 'infrastructure'];

/** The review page's own script, run against a stand-in for the browser. Returns the page's parts and what it saved. */
function openPage(html, stored = {}) {
  const script = html.slice(html.indexOf('<script>') + 8, html.lastIndexOf('</script>'));
  const element = tag => ({ tag, children: [], attrs: {}, value: '', disabled: false, set textContent(text) { this.text = text; this.children = []; }, get textContent() { return this.text; },
    appendChild(child) { this.children.push(child); return child; }, setAttribute(key, value) { this.attrs[key] = value; }, remove() {}, click() {} });
  const byId = {}, saved = [], get = id => (byId[id] ??= element(id));
  const scope = { document: { getElementById: get, createElement: element, createTextNode: text => ({ text }), body: element('body'), addEventListener() {} },
    localStorage: { getItem: key => stored[key] ?? null, setItem: (key, value) => { stored[key] = value; } }, window: { scrollTo() {} },
    URL: { createObjectURL: blob => { saved.push(JSON.parse(blob.text)); return 'blob:saved'; } }, Blob: class { constructor(parts) { this.text = parts.join(''); } } };
  new Function(...Object.keys(scope), script)(...Object.values(scope));
  const rows = () => get('hole').children.filter(child => child.attrs.class === 'cat'), row = category => rows()[ASKED.indexOf(category)];
  return { get, saved, stored, rows, title: () => get('hole').children[0].text, restIsRight: () => get('hole').children.find(child => child.attrs.class === 'go').children[1].onclick(),
    choose: (category, verdict) => row(category).children[2].children.find(button => button.attrs.class === verdict).onclick(),
    say: (category, text) => { const input = row(category).children[3]; input.value = text; input.oninput(); },
    name: text => { get('reviewer').value = text; get('reviewer').oninput(); } };
}

test('the owner\'s review page runs, keeps its place, and saves a review the tools accept', () => {
  const meta = reviewMeta(demoFacts, { site: 'http://127.0.0.1:8641' });
  assert.equal(meta.routings[0].holes[0].links.map, 'http://127.0.0.1:8641/?bana=demo-main&hal=1&karta=1');
  assert.equal(meta.routings[0].holes[0].picture, null, 'no overlay folder: the page says so and still works');
  const html = reviewPage(meta);
  assert.ok(!/<script[^>]+src=|<link[^>]+href=/.test(html), 'a local page: nothing fetched');
  const page = openPage(html);
  assert.equal(page.title(), 'Main · hole 1 · Hole 1');
  assert.deepEqual(page.rows().map(row => row.children[2].children.length), [2, 2, 3, 3, 3, 3, 3], 'a hole has tees and a green: "none here" is not offered for them');
  assert.equal(page.get('save').disabled, true, 'no name, no save');
  page.choose('bunkers', 'wrong');
  page.say('bunkers', 'the left greenside bunker is missing');
  page.choose('water', 'absent');
  page.restIsRight();
  assert.equal(page.title(), 'Main · hole 2 · Hole 2');
  assert.equal(page.get('progress').text, '1 of 2 holes');
  page.name('Test Owner');
  page.get('save').onclick();
  assert.deepEqual(ownerReviewSummary(page.saved[0]), { holes: 2, decided: 1, complete: false, wrong: [{ slug: 'demo-main', hole: 1, category: 'bunkers', note: 'the left greenside bunker is missing' }] });

  const again = openPage(html, page.stored); // the browser is closed and opened: the verdicts are still there
  assert.equal(again.get('reviewer').value, 'Test Owner');
  again.restIsRight();
  again.restIsRight();
  again.get('save').onclick();
  const doc = again.saved[0], expect = { groundId: 'demo', groundManifestSha256: 'f'.repeat(64), routings: [{ slug: 'demo-main', holes: 2 }], surfaces: meta.surfaces };
  assert.deepEqual(doc, reviewDocument(meta, JSON.parse(Object.values(again.stored)[0]), doc.savedAt), 'the page saves what the shared function gives');
  assert.deepEqual(ownerReviewErrors(doc, expect), []);
  assert.deepEqual([doc.holes[0].categories.bunkers.status, doc.holes[0].categories.water.status, doc.holes[1].categories.tees.status], ['wrong', 'absent', 'right']);
  assert.equal(ownerReviewSummary(doc).complete, true);

  const broken = change => { const copy = structuredClone(doc); change(copy); return ownerReviewErrors(copy, expect).join('\n'); };
  assert.match(ownerReviewErrors(doc, { ...expect, groundManifestSha256: 'e'.repeat(64) }).join('\n'), /another generation/);
  assert.match(ownerReviewErrors(doc, { ...expect, surfaces: { 'demo-main': 'd'.repeat(64) } }).join('\n'), /outlines changed since the page was made/);
  assert.match(broken(d => { d.reviewer = ''; }), /does not say who looked/);
  assert.match(broken(d => { d.holes[1].categories.greens.status = 'absent'; }), /a hole has greens/);
  assert.match(broken(d => { d.holes[0].categories.bunkers.note = ''; }), /marked wrong without saying what is wrong/);
  assert.match(broken(d => { d.holes.pop(); }), /demo-main\/2: missing from the review/);
  assert.match(broken(d => { d.holes[1].hole = 1; }), /not a hole of this ground, or twice/);
  assert.match(broken(d => { d.holes[1].categories.tees.status = 'fine'; }), /no verdict the page offers/);
  assert.deepEqual(ownerReviewErrors({ ...doc, groundId: 'elsewhere' }, expect), ['this is not an owner review of this ground']);
});

test('a saved review becomes rows the release review accepts, and what was marked wrong stays open with its note', t => {
  const root = temporary(t), w = { groundId: 'demo', courses: [{ slug: 'demo-main', holes: 2 }] }, digest = 'a'.repeat(64);
  const meta = reviewMeta(demoFacts), state = { reviewer: 'Test Owner', holes: {
    'demo-main/1': { cats: { tees: 'right', greens: 'right', fairways: 'right', bunkers: 'wrong', water: 'absent', vegetation: 'right', infrastructure: 'right' }, notes: { bunkers: 'one is missing' }, note: '' },
    'demo-main/2': { cats: { tees: 'right', greens: 'right', fairways: 'right', bunkers: 'right', water: 'right', vegetation: 'right' }, notes: {}, note: 'the path was moved' } } };
  const doc = reviewDocument(meta, state, '2026-11-25T18:00:00.000Z');
  put(root, 'evidence/owner-review.json', `${JSON.stringify(doc, null, 1)}\n`);
  const evidence = { path: 'evidence/owner-review.json', sha256: fileDigest(root, 'evidence/owner-review.json') };
  const before = reviewTemplate(w, digest), { review, reviewed, open } = applyOwnerReview(before, doc, evidence);
  assert.deepEqual([reviewed, open], [12, 1]);
  assert.equal(before.holes[0].categories.tees.status, 'unknown', 'the review handed in is not changed');
  assert.deepEqual(review.holes[0].categories.water, { status: 'not-applicable', notes: 'Test Owner: none on this hole.', evidence: [evidence] });
  assert.deepEqual(review.holes[0].categories.bunkers, { status: 'unknown', notes: 'Test Owner: wrong. one is missing', evidence: [evidence] });
  assert.equal(review.holes[1].categories.tees.notes, 'Test Owner: as on the photo. the path was moved.');
  assert.deepEqual(review.holes[1].categories.infrastructure, { status: 'unknown', notes: '', evidence: [] }, 'a category nobody judged is left as it was');
  const rows = releaseReviewErrors(root, w, review, digest).filter(line => line.startsWith('demo-main/'));
  assert.deepEqual(rows, ['demo-main/1.bunkers: unknown', 'demo-main/2.infrastructure: unknown', 'demo-main/2.infrastructure: findings or absence rationale required', 'demo-main/2.infrastructure: hashed evidence required']);
});

test('the acceptance record is drafted from what is open now, and cannot say less', () => {
  const w = JSON.parse(fs.readFileSync(path.join(ROOT, 'course-workflows/bro-hof/workflow.json'), 'utf8'));
  const record = JSON.parse(fs.readFileSync(path.join(ROOT, 'course-workflows/bro-hof/owner-acceptance.json'), 'utf8'));
  const historical = { acceptedOn: record.acceptedOn, basis: record.basis, reasons: record.open };
  const stale = openItems(ROOT, w, { publicRoot: 'apps/golf/public' }).items.includes('source-snapshot');
  if (stale) assert.throws(() => draftAcceptance(ROOT, w, historical), /no reason given for open item source-snapshot/);
  const reasons = stale ? { ...record.open, 'source-snapshot': 'Test draft only: the new source model awaits a reviewed generation.' } : record.open;
  const given = { ...historical, reasons };
  assert.deepEqual(draftAcceptance(ROOT, w, given), { ...record, open: reasons }, 'a new reason is required only when the source bytes differ');

  const [first, ...rest] = Object.keys(record.open);
  assert.throws(() => draftAcceptance(ROOT, w, { ...given, reasons: Object.fromEntries(rest.map(id => [id, record.open[id]])) }), new RegExp(`no reason given for open item ${first}`));
  assert.throws(() => draftAcceptance(ROOT, w, { ...given, reasons: { ...reasons, 'tree-gate': 'not something the release check holds open' } }), /tree-gate is not open/);
  assert.throws(() => draftAcceptance(ROOT, w, { ...given, basis: 'the owner said yes' }), /what the owner was asked/);
  assert.throws(() => draftAcceptance(ROOT, w, { ...given, acceptedOn: 'yesterday' }), /the date the owner decided/);
});

test('the mapping environment asks for the same libraries on Windows as everywhere else, and the lock gives the same versions', () => {
  const manifest = fs.readFileSync(path.join(ROOT, 'packages/course-geo/toolchain/pixi.toml'), 'utf8').replace(/\r\n/g, '\n');
  const section = name => { const start = manifest.indexOf(`[${name}]\n`); assert.ok(start >= 0, name); const body = manifest.slice(start + name.length + 3); return body.slice(0, body.search(/\n\[/)); };
  const wants = text => Object.fromEntries(text.split('\n').filter(line => /^[a-z]/.test(line)).map(line => line.split(' = ')).map(([name, range]) => [name, range]));
  const elsewhere = wants(section('feature.mapping.target.unix.dependencies')), windows = wants(section('feature.mapping.target.win-64.pypi-dependencies'));
  delete elsewhere.libblas; // conda-forge's choice of BLAS; the official builds carry their own
  assert.deepEqual(windows, elsewhere, 'change the two lists together');
  assert.deepEqual(Object.keys(windows).sort(), ['numpy', 'pillow', 'pyproj', 'rasterio', 'scipy', 'shapely']);
  const lock = fs.readFileSync(path.join(ROOT, 'packages/course-geo/toolchain/pixi.lock'), 'utf8');
  for (const name of Object.keys(windows)) {
    const official = new RegExp(`/${name}-(\\d[\\w.]*)-cp312-cp312-win_amd64\\.whl`).exec(lock)?.[1], conda = new RegExp(`/linux-64/${name}-(\\d[\\w.]*)-`).exec(lock)?.[1];
    assert.ok(official && conda, `${name} is locked for both`);
    assert.equal(official, conda, `${name}: Windows and Linux are locked to different versions; lock them together`);
  }
});

test('a pond that stands unlike every accepted pond is named once, by the routing nearest to it', () => {
  const body = (index, more) => ({ index, sea: false, areaM2: 800, nearHole: 4, holeM: 30, boot: 5.2, ringP50: 5.0, freeboard: 0.6, ...more });
  const report = [
    { slug: 'demo', ground: 'demo', bodies: [body(0), body(1, { boot: 4.6 }), body(2, { boot: 5.5 }), body(3, { freeboard: 0.0 }), body(4, { boot: 4.0, holeM: 400 }),
      body(5, { boot: 3.0, sea: true }), body(6, { boot: 4.95 }), body(7, { freeboard: 0.05 })] },
    { slug: 'demo-9', ground: 'demo', bodies: [body(1, { boot: 4.6, holeM: 12, nearHole: 2 }), body(0, { holeM: 80 })] },
  ];
  const off = waterOffTheLine(report);
  assert.deepEqual(off.map(found => [found.slug, found.index, found.hole]), [['demo-9', 1, 2], ['demo', 2, 4], ['demo', 3, 4]]);
  assert.match(off[0].why, /stands -0\.40 m from the ground along its own outline: the outline may miss its basin/);
  assert.match(off[1].why, /stands \+0\.50 m from the ground along its own outline: it would flood past it/);
  assert.match(off[2].why, /stands at the height of its bank \(0\.00 m below it\)/);
  assert.deepEqual([WATER_LINE.belowOutline, WATER_LINE.aboveOutline, WATER_LINE.freeboard, WATER_LINE.reachMetres], [-0.1, 0.35, 0.05, 100], 'the lines every accepted pond keeps; move them only with the audit of every layout in hand');
  assert.deepEqual(waterOffTheLine([{ slug: 'dry', ground: 'dry', bodies: [] }]), []);
});

test('the private data a ground was built from is listed with its size, and its checksummed inputs counted', t => {
  const root = temporary(t);
  put(root, 'apps/golf/public/courses/index.json', JSON.stringify({ courses: [{ slug: 'demo-main', build: 'demobuild' }, { slug: 'demo-9', build: 'demoninebuild' }, { slug: 'other', build: 'otherbuild' }] }));
  put(root, 'apps/golf/public/courses/v2-index.json', JSON.stringify({ courses: [{ slug: 'demo-main', groundId: 'demo' }, { slug: 'demo-9', groundId: 'demo' }, { slug: 'other', groundId: 'other' }] }));
  put(root, 'demobuild/cache/ortho/photo.tif', 'x'.repeat(1000));
  put(root, 'demobuild/cache/laser/points.laz', 'y'.repeat(500));
  put(root, 'demobuild/course-model.json', '{}');                                              // tracked, not private
  put(root, 'packages/course-geo/toolchain/.cache/acquisition/demo-ground-rings/l0.f32', 'z'.repeat(300));
  put(root, 'packages/course-geo/toolchain/.cache/acquisition/demolition/l0.f32', 'another ground whose name begins the same');
  put(root, 'course-workflows/demo/production.json', JSON.stringify({ inputs: [{ path: 'demobuild/cache/ortho/photo.tif', sha256: sha('x') }, { path: 'demobuild/cache/gone.tif', sha256: sha('g') },
    { path: 'demobuild/course-model.json', sha256: sha('{}') }] }));
  const found = privateData('demo', root);
  assert.deepEqual(found.directories.map(d => [d.directory, d.files, d.bytes]), [['demobuild/cache', 2, 1500], ['packages/course-geo/toolchain/.cache/acquisition/demo-ground-rings', 1, 300]]);
  assert.deepEqual([found.files, found.bytes, found.pinned, found.pinnedHere], [3, 1800, 2, 1], 'two inputs are checksummed in the private folders, and one of them is on this machine');
  assert.deepEqual(privateData('other', root), { groundId: 'other', directories: [], files: 0, bytes: 0, pinned: 0, pinnedHere: 0 }, 'a ground with no private data here says so');
});

test('real rounds name a place only where enough good shots agree, and say how little they had', () => {
  const square = (x, z, half) => [[x - half, z - half], [x + half, z - half], [x + half, z + half], [x - half, z + half]];
  const model = { holes: [
    { n: 1, tees: { pads: [{ id: 'x-tee-01-1', ring: square(0, 0, 4) }, { ring: square(0, 30, 4) }] }, green: { ring: square(0, 300, 12) } },
    { n: 2, tees: { pads: [{ id: 'x-tee-02-1', ring: square(100, 0, 4) }] }, green: { ring: square(100, 150, 10) } },
  ] };
  const shot = (hole, kind, x, z, accuracy = 4) => ({ courseSlug: 'x', hole, kind, x, z, accuracy });
  const shots = [
    // hole 1: three golfers on the deck, five a dozen metres behind it where the model has none, one stray
    shot(1, 'tee', 1, -1), shot(1, 'tee', -2, 2), shot(1, 'tee', 0, 31),
    shot(1, 'tee', 1, -17), shot(1, 'tee', -1, -18), shot(1, 'tee', 2, -16), shot(1, 'tee', 0, -19), shot(1, 'tee', -2, -17),
    shot(1, 'tee', 60, 60),
    // a fix too poor to use, however many
    ...Array.from({ length: 6 }, () => shot(1, 'tee', 40, -40, 25)),
    // hole 1's green: nine putts on it; hole 2's green: most putts start beside the outline
    ...Array.from({ length: 9 }, (_, i) => shot(1, 'putt', i - 4, 300)),
    ...Array.from({ length: 3 }, (_, i) => shot(2, 'putt', 100 + i, 150)), ...Array.from({ length: 7 }, (_, i) => shot(2, 'putt', 118 + i, 150)),
    // hole 2: only three tee shots, all off the deck: too few to say
    shot(2, 'tee', 100, -20), shot(2, 'tee', 101, -21), shot(2, 'tee', 99, -19),
  ];
  const found = roundsEvidence(model, shots);
  assert.deepEqual(found.map(f => [f.hole, f.about, f.shots]), [[1, 'tee', 5], [2, 'green', 10]]);
  assert.match(found[0].text, /^5 of 9 tee shots start round \(0, -17\), 13 m from the nearest deck \(x-tee-01-1\)/);
  assert.match(found[1].text, /^7 of 10 putts start more than 3 m outside the green's outline/);
  assert.deepEqual(roundsCoverage(model, shots), [{ hole: 1, teeShots: 9, putts: 9 }, { hole: 2, teeShots: 3, putts: 10 }]);
  assert.deepEqual(roundsEvidence(model, []), [], 'no rounds, nothing said');
  assert.ok(EVIDENCE.fewestTeeShots >= 4 && EVIDENCE.accuracyMetres <= 10, 'one shot, or a poor fix, proves nothing');
  const tool = fs.readFileSync(path.join(ROOT, 'tools/rounds-evidence.mjs'), 'utf8');
  const query = tool.slice(tool.indexOf('SELECT course_slug'), tool.indexOf('No user, no round'));
  assert.ok(query.includes('PARTITION BY user_id'), 'the first shot of a hole is found a round at a time');
  const columns = query.slice(0, query.indexOf('FROM (')); // what the extract hands over; the inner query may read more to find a hole's first shot
  assert.ok(columns.length > 80 && !/user_id|round_id|played_date|club|\bat\b|record_json/i.test(columns), 'the extract names no player, round, time or club');
});

test('the doctor distinguishes an unreadable photographed boundary from a missing fairway survey', () => {
  const route = { build: 'tjustabuild', slug: 'tjusta' };
  const report = fairwayEdgeAssessment(path.join(ROOT, route.build), { requireMeasured: true });
  const rows = fairwayFindings(route, report, { reference: true });
  const unreadable = 'tjusta-fairway-09-2', landing = 'tjusta-fairway-15-1', retired = 'tjusta-fairway-15-2';
  const finding = rows.find(row => row.feature === unreadable);
  assert.equal(finding.status, 'needs-data');
  assert.equal(finding.blocking, true);
  assert.ok(finding.next && finding.sources.includes('orto-o2-2025'));
  assert.ok(report.retirements.some(decision => decision.featureId === retired));
  assert.ok(!rows.some(row => row.feature === retired && row.status === 'needs-data'));
  const controls = JSON.parse(fs.readFileSync(path.join(ROOT, route.build, 'mapping/fairway-edges.json'), 'utf8'));
  const stations = controls.arcs.reduce((count, arc) => count + arc.stations.length, 0);
  assert.ok(rows.some(row => row.text.includes(stations + ' stations across 18 of 19')));
  const routingFile = file => JSON.parse(fs.readFileSync(path.join(ROOT, route.build, 'mapping', file), 'utf8'));
  const damaged = routingFile('fairway-edges.json');
  damaged.arcs = damaged.arcs.filter(arc => arc.featureId !== landing);
  damaged.uncertain = damaged.uncertain.filter(note => note.featureId !== unreadable);
  damaged.uncertain.find(note => note.featureId === landing).sources = ['absent-flight'];
  const missing = assessFairwayEdges(routingFile('playing-surfaces.geojson'), damaged, { requireMeasured: true });
  assert.equal(missing.status, 'failed');
  assert.deepEqual(fairwayFindings(route, missing, { reference: true }).find(row => row.level === 'todo').features.sort(), [unreadable, landing]);
  assert.ok(!rows.some(row => row.level === 'todo'));
  const omitted = fairwayEdgeAssessment(path.join(ROOT, 'brohofcastlebuild'), { requireMeasured: true });
  assert.ok(fairwayFindings({ build: 'brohofcastlebuild', slug: 'bro-hof-castle' }, omitted)
    .some(row => row.level === 'todo' && row.features?.includes('castle-fairway-02-1')));
});

test('the doctor reads a ground\'s records once and sorts what it finds, worst first', async () => {
  assert.ok(grounds().length >= 11 && grounds().includes('bro-hof'));
  const levels = ['broken', 'todo', 'owner', 'known', 'ok'];
  const broHof = await examine('bro-hof');
  const workflow = JSON.parse(fs.readFileSync(path.join(ROOT, 'course-workflows/bro-hof/workflow.json'), 'utf8'));
  const stale = openItems(ROOT, workflow, { publicRoot: 'apps/golf/public' }).items.includes('source-snapshot');
  /* Since the overhaul of 17 December Bro Hof's review is a current blind look: admitted, it leaves no broken release
     line, and its faults, each with the step that settles it, are known rather than broken. */
  const verdict = admitAdvisory(ROOT, workflow, { publicRoot: 'apps/golf/public' });
  const reasons = verdict.errors.slice(0, 3);
  if (stale) reasons.push('open release item source-snapshot needs its reason');
  const release = verdict.ready ? [] : ["release: the reviewer's verdict does not admit it: " + reasons.join('; ') + (verdict.errors.length > 3 ? ` (+${verdict.errors.length - 3})` : '')];
  // every published ground is to have its rock traced (tools/rock-trace.mjs); until it has, the doctor says so
  const rock = fs.existsSync(path.join(ROOT, 'geo_data/course-v2/bro-hof/rock/traced-rock.json')) ? []
    : ["traced rock: its rock is its builders' rings, and no stone stands: trace the rock beside play from the photos and the laser"];
  // and its hard ground round the club (tools/hard-ground-trace.mjs)
  const hard = fs.existsSync(path.join(ROOT, 'geo_data/course-v2/bro-hof/hard-ground/traced-hard-ground.json')) ? []
    : ["traced hard ground: its yards, car parks and the ways round the club are its builder's: trace them from the photos and the laser"];
  const quality = checkGroundQuality({ groundId: 'bro-hof' });
  assert.equal(broHof.find(f => f.about === 'quality gate').level, quality.ok ? 'ok' : 'broken',
    'the doctor must carry real canopy and crossing faults through to the ground status');
  assert.deepEqual(broHof.filter(f => f.about === 'quality gate' && f.level === 'broken').map(f => f.text), quality.errors);
  const missingReceipts = ['brohofbuild', 'brohofcastlebuild']
    .filter(build => JSON.parse(fs.readFileSync(path.join(ROOT, build, 'mapping/ring-review.json'))).schemaVersion === 2)
    .map(build => `ring review: ${build}: historical record without sheet evidence; both first and blind looks are owed`);
  const expectedEdges = [['brohofbuild', 'bro-hof-stadium'], ['brohofcastlebuild', 'bro-hof-castle']].flatMap(([build, slug]) =>
    fairwayFindings({ build, slug }, fairwayEdgeAssessment(path.join(ROOT, build))).filter(f => ['broken', 'todo'].includes(f.level)).map(f => `fairway edges: ${f.text}`));
  // The packed players independently report the same source islands found in the two compiled models.
  const { preparationForPictures } = await import('./check-course-quality.mjs');
  const { preparationFindings } = await import('./course-doctor.mjs');
  const preparation = await preparationForPictures({ groundId: 'bro-hof' }, ['bro-hof-castle', 'bro-hof-stadium']);
  const expectedPreparation = preparationFindings('bro-hof', preparation)
    .filter(row => ['broken', 'todo'].includes(row.level)).map(row => row.about + ': ' + row.text);
  const expectedIslands = quality.errors.filter(message => /^bro-hof-(stadium|castle): [wr]\d+: compiled /.test(message));
  for (const issue of broHof.filter(f => f.about === 'land-use islands' && f.level === 'broken'))
    assert.ok(issue.text.startsWith(issue.routing + ': '), 'name the routing that needs recompiling');
  const trees = broHof.find(f => f.about === 'trees');
  assert.equal(trees.status, 'historical-acceptance');
  assert.equal(trees.history.acceptance, 'course-workflows/bro-hof/owner-acceptance.json');
  assert.match(trees.text, /0\.784.*0\.807.*166.*gate missed/);
  assert.deepEqual(broHof.filter(f => ['broken', 'todo'].includes(f.level) && f.about !== 'quality gate').map(f => `${f.about}: ${f.text}`).sort(),
    [...missingReceipts, ...expectedEdges, ...expectedPreparation, ...expectedIslands.map(item => 'land-use islands: ' + item), ...release, ...rock, ...hard].sort(), 'the doctor returns the named reviews, source snapshot and boundary evidence for both routings');
  assert.deepEqual(broHof.map(finding => levels.indexOf(finding.level)), broHof.map(finding => levels.indexOf(finding.level)).sort((a, b) => a - b));
  for (const about of ['card', 'decisions', 'ring review', 'tee decks', 'sand', 'quality gate', 'walkthrough', 'production', 'release']) assert.ok(broHof.some(finding => finding.about === about), about);
  assert.ok(broHof.some(finding => finding.level === 'known' && finding.about === 'second look' && /^castle-tee-\d\d-\d: /.test(finding.text)), 'a fault kept on purpose is shown, not hidden');
  assert.ok(broHof.every(finding => !finding.run || !/BANVY_GPU|gpu-pass|make-posters/.test(finding.run) || finding.level === 'owner' || (finding.about === 'prepared data' && expectedPreparation.includes('prepared data: ' + finding.text))), 'GPU actions are confined to owner work and verified stale prepared records');
  const older = await examine('ribbingsfors'); // built before the shared tracer
  assert.ok(older.some(finding => finding.about === 'outlines' && finding.level === 'known' && /own older builder/.test(finding.text)));
  const written = fs.existsSync(path.join(ROOT, 'docs/courses/ribbingsfors-walkthrough.md'));
  assert.ok(older.some(finding => finding.about === 'walkthrough' && finding.level === (written ? 'ok' : 'todo')), 'a walkthrough that is there and current holds; one that is missing is work to do');
  assert.ok(!older.some(finding => finding.about === 'ring review' || finding.about === 'sand'), 'no record is asked of a ground that never had the step');
});

test('Doctor sends missing and stale baked products to the producing stage and keeps source validation separate', async t => {
  const { preparationForPictures } = await import('./check-course-quality.mjs');
  const { preparationFindings } = await import('./course-doctor.mjs');
  const pub = path.join(ROOT, 'apps/golf/public');
  const slugs = ['bro-hof-stadium', 'bro-hof-castle'];
  const copy = temporary(t);
  const read = f => JSON.parse(fs.readFileSync(path.join(pub, f), 'utf8'));
  const player = read('courses/index.json'), graph = read('courses/v2-index.json');
  for (const { manifest } of graph.courses.filter(c => slugs.includes(c.slug)))
    put(copy, manifest.url, fs.readFileSync(path.join(pub, manifest.url)));
  put(copy, 'courses/v2-index.json', JSON.stringify(graph));
  const [stadium, castle] = slugs.map(slug => player.courses.find(c => c.slug === slug));
  // A checkout undergoing a shared shader edit can legitimately have stale live Bro bakes.
  // Start with the two real pack/ground pairs and their correct registrations in this private catalogue.
  const { courseSourceRevisions } = await import('./course-source-revision.mjs');
  const { preparedWaterIdentity } = await import('../apps/golf/src/engine/prepared-water.mjs');
  const revisions = courseSourceRevisions(ROOT, slugs);
  for (const meta of [stadium, castle]) {
    const { manifest } = graph.courses.find(c => c.slug === meta.slug);
    const groundSha256 = read(manifest.url).groundManifest.sha256;
    const ref = meta.preparedWater ?? meta.preparedWaterUnsupported;
    if (meta.preparedWater) put(copy, ref.url, fs.readFileSync(path.join(pub, ref.url)));
    ref.identity = await preparedWaterIdentity({ meta, groundSha256, revision: revisions[meta.slug] });
    if (!meta.preparedWater) ref.revision = revisions[meta.slug];
  }
  put(copy, 'courses/index.json', JSON.stringify(player));
  const healthy = await preparationForPictures({ groundId: 'bro-hof', publicRoot: copy }, slugs, revisions);
  assert.deepEqual(preparationFindings('bro-hof', healthy), []);
  const { preparedWaterDrawProof } = await import('./course-draw-proof.mjs');
  const bytesPath = path.join(copy, stadium.preparedWater.url);
  const bytes = fs.readFileSync(bytesPath);
  fs.rmSync(bytesPath);
  for (const reason of ['file missing', 'bytes changed']) {
    const draw = preparedWaterDrawProof({ meta: stadium, publicRoot: copy });
    assert.match(draw.preparationIssue, new RegExp(reason));
    const broken = await preparationForPictures({ groundId: 'bro-hof', publicRoot: copy }, slugs, revisions);
    assert.equal(broken.stale[0].drawError, draw.errors[0]);
    assert.match(preparationFindings('bro-hof', broken)[0].run, /gpu-pass.*--only bro-hof-stadium$/);
    fs.writeFileSync(bytesPath, Buffer.from('broken'));
  }
  fs.writeFileSync(bytesPath, bytes);
  (stadium.preparedWater ?? stadium.preparedWaterUnsupported).identity = '0'.repeat(64);
  delete castle.preparedWater;
  delete castle.preparedWaterUnsupported;
  put(copy, 'courses/index.json', JSON.stringify(player));
  const altered = await preparationForPictures({ groundId: 'bro-hof', publicRoot: copy }, slugs);
  assert.equal(altered.stale[0].slug, stadium.slug);
  /* Whether the Castle's pack is the one main released decides where its missing bake is sent: a released pack is
     baked again, and a pack this branch republished (Bro Hof's overhaul of 17 December) goes back to the stage that
     validates it. Read main's registration as check-course-quality does, so the test holds on main and on such a branch. */
  const git = (...args) => spawnSync('git', args, { cwd: ROOT, encoding: 'utf8' });
  const base = git('merge-base', 'HEAD', 'origin/main');
  const mainIndex = base.status === 0 ? git('show', base.stdout.trim() + ':apps/golf/public/courses/index.json') : null;
  const republished = mainIndex?.status === 0
    && JSON.parse(mainIndex.stdout).courses.find(c => c.slug === castle.slug)?.sha256 !== castle.sha256;
  assert.equal(altered.unvalidated[0].releasedInputs, !republished);
  const findings = preparationFindings('bro-hof', altered);
  if (republished) {
    const back = findings.find(f => f.about === 'draw inputs');
    assert.equal(back.stage, 5);
    assert.match(back.run, /--from configure --to promote/);
  }
  const restore = findings.find(f => f.about === 'prepared data');
  assert.equal(restore.stage, 8);
  assert.match(restore.run, republished ? /gpu-pass.*--only bro-hof-stadium$/ : /gpu-pass.*--only bro-hof-stadium,bro-hof-castle/);
  assert.deepEqual(restore.after, ['node tools/check-course-quality.mjs --ground bro-hof --phase after-bake']);

  const current = { ...healthy, pending: [{ slug: 'tjusta', packSha256: 'fe4a4f7f4e0144fb3ddcc22e94179868d7d9d5f1c1ffe933bd0505f3e6aac371' }] };
  const [capture] = preparationFindings('tjusta', current);
  assert.equal(capture.stage, 8);
  assert.equal(capture.run, 'node tools/course-review-pictures.mjs --ground tjusta');
  assert.deepEqual(capture.after, ['node tools/gpu-pass.mjs --only tjusta', 'node tools/check-course-quality.mjs --ground tjusta --phase after-bake']);
  const [unvalidated] = preparationFindings('tjusta', { ...healthy, unvalidated: [{ slug: 'tjusta', message: 'validation differs' }] });
  assert.equal(unvalidated.stage, 5);
  assert.match(unvalidated.run, /configure --to promote/);
});

test('the first quality finding describes an independent draw fault', async () => {
  const { groundFacts } = await import('./course-walkthrough.mjs');
  const facts = groundFacts('tjusta');
  const message = 'tjusta: mapped and detailed geometry disagree at a dry island';
  const quality = { ...facts.quality, errorMessages: [message], errors: 1 };
  const failed = (await examine('tjusta', { ...facts, quality })).find(f => f.about === 'quality gate');
  assert.equal(failed.level, 'broken');
  assert.equal(failed.text, message);
  assert.equal(failed.run, 'node tools/check-course-quality.mjs --ground tjusta');
  const range = 'tjusta: range-boundary-channel: range field 1 paints 308.05 m² of its surveyed exposed bed (source geo_data/course-v2/tjusta/acquisition/range-field-west-edge.json)';
  const overlap = (await examine('tjusta', { ...facts, quality: { ...quality, errorMessages: [range] } })).find(f => f.about === 'quality gate');
  assert.equal(overlap.text, range);
  assert.equal(overlap.run, 'node tools/course-rebuild.mjs --ground tjusta --from layers --to compile');

});

test('white stakes never rule a shot onto a hole\'s own fairway or green out, as Spela reads them', async () => {
  const { goodShotsCalledOut, spelaBoundaries } = await import('./out-of-bounds-shots.mjs');
  /* Spela's handle in main.js gives the play mode exactly these two lists */
  const main = fs.readFileSync(path.join(ROOT, 'apps/golf/src/main.js'), 'utf8');
  assert.match(main, /boundaries: \(\) => \[\.\.\.\(M\.marking \|\| \[\]\)\.filter\(m => m\.c === 'w'\)\.map\(m => m\.pts\), \.\.\.\(M\.outOfBounds\?\.lines \|\| \[\]\)\.map\(l => l\.line\)\]/);
  assert.deepEqual(spelaBoundaries({ marking: [{ c: 'r', pts: [[0, 0], [1, 1]] }, { c: 'w', pts: [[2, 2], [3, 3]] }], outOfBounds: { lines: [{ line: [[4, 4], [5, 5]] }] } }),
    [[[2, 2], [3, 3]], [[4, 4], [5, 5]]]);
  /* a par 3 played north (-z) onto a round green at the origin, 150 m from the tee */
  const ring = Array.from({ length: 24 }, (_, i) => [12 * Math.sin(i / 24 * 2 * Math.PI), 12 * Math.cos(i / 24 * 2 * Math.PI)]);
  const arc = (from, to) => Array.from({ length: 10 }, (_, i) => { const a = from + (to - from) * i / 9; return [30 * Math.sin(a), -30 * Math.cos(a)]; });
  const hole = { n: 1, par: 3, line: [[0, 150], [0, 0]], pin: [0, 0], green: { ring, c: [0, 0] }, tees: { marks: [{ c: [0, 150] }] } };
  const front = goodShotsCalledOut({ holes: [hole], marking: [{ c: 'w', pts: arc(Math.PI / 2, 3 * Math.PI / 2) }] })[0];
  const behind = goodShotsCalledOut({ holes: [hole], marking: [{ c: 'w', pts: arc(-Math.PI / 2, Math.PI / 2) }] })[0];
  assert.ok(front.crossings > 0, 'stakes across the front of the green cross the line onto it');
  assert.deepEqual([behind.out, behind.crossings], [0, 0], 'stakes behind the green rule none out and cross nothing');
  /* a dogleg right (Johannesberg 16, 6 December): the club's stakes run inside the corner from
     the elbow and end there, so a tee shot cutting the corner flies past their open end and
     comes down on the second leg's fairway, in bounds where it rests */
  const dogleg = { n: 2, par: 4, line: [[0, 0], [-200, 0], [-300, -150]], pin: [-300, -150],
    green: { ring: ring.map(([x, z]) => [x - 300, z - 150]), c: [-300, -150] },
    fairway: { rings: [[[-215, -10], [-305, -125], [-285, -135], [-195, 0]]] }, tees: { marks: [{ c: [0, 0] }] } };
  const inside = Array.from({ length: 12 }, (_, i) => [-190 - 9 * i, -15 - 13.5 * i]);
  const cut = goodShotsCalledOut({ holes: [dogleg], marking: [{ c: 'w', pts: inside }] })[0];
  assert.ok(cut.shots > 0);
  assert.deepEqual([cut.out, cut.crossings], [0, 0], 'a corner cut past the open end of the stakes is in where it rests');
  /* Veckefjärden, where the owner found it, and Johannesberg 16's dogleg: the published packs */
  for (const slug of ['veckefjarden', 'veckefjarden-korthalsbanan', 'johannesberg']) {
    const bytes = fs.readFileSync(path.join(ROOT, `apps/golf/public/courses/${slug}/pack.bin`));
    const headerBytes = bytes.readUInt32LE(4), header = JSON.parse(bytes.subarray(8, 8 + headerBytes).toString('utf8'));
    const at = 8 + headerBytes + header.HF0.bytes + header.HF1.bytes;
    const vectors = JSON.parse(zlib.inflateRawSync(bytes.subarray(at, at + header.VEC.bytes)).toString('utf8'));
    const report = goodShotsCalledOut(vectors);
    assert.ok(report.every(r => r.shots > 0), `${slug}: every hole has shots to replay`);
    assert.deepEqual(report.filter(r => r.out || r.crossings).map(r => r.hole), [], `${slug}: holes with good shots called out or stakes across play`);
  }
});

/** Every command a workflow file runs, one a line: block scalars unfolded, continuation lines joined, `&&` split. */
function workflowCommands(file) {
  const lines = fs.readFileSync(path.join(ROOT, file), 'utf8').split('\n'), blocks = [];
  for (let i = 0; i < lines.length; i++) {
    const found = /^(\s*)(?:- )?run:\s*(.*)$/.exec(lines[i]);
    if (!found) continue;
    const indent = lines[i].length - lines[i].trimStart().length, rest = found[2].trim();
    if (rest && !/^[|>]-?$/.test(rest)) { blocks.push(rest); continue; }
    const body = [];
    while (i + 1 < lines.length && (lines[i + 1].trim() === '' || lines[i + 1].length - lines[i + 1].trimStart().length > indent)) body.push(lines[++i].trim());
    const text = body.filter(Boolean);
    // a line that ends in a backslash goes on in the next
    blocks.push(rest.startsWith('>') ? text.join(' ') : text.join('\n').replace(/\\\n/g, ' '));
  }
  return blocks.flatMap(block => block.split('\n')).flatMap(line => line.split(' && ')).map(line => line.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

test('every published ground\'s phone map is current: its frame, its pictures and its copy of the club\'s buildings', async () => {
  const { mapFindings } = await import('./course-doctor.mjs');
  const grounds = [...new Set(JSON.parse(fs.readFileSync(path.join(ROOT, 'apps/golf/public/courses/v2-index.json'), 'utf8')).courses.map(course => course.groundId))];
  assert.ok(grounds.length >= 12);
  for (const ground of grounds) {
    const findings = mapFindings(ground);
    assert.deepEqual(findings.filter(f => f.level === 'broken' || f.level === 'todo').map(f => `${f.about}: ${f.text}`), [], ground);
    assert.ok(findings.some(f => f.about === 'map pictures' && f.level === 'ok'), `${ground} has its map pictures`);
  }
  assert.ok(mapFindings('bro-hof').some(f => f.about === 'map buildings' && f.level === 'ok'), 'a ground with its own buildings has their copy');
});

test('named tree readiness reads the active benchmark and its actual authority', async () => {
  const [tjusta, bro, joh, norr] = await Promise.all(['tjusta', 'bro-hof', 'johannesberg', 'norrfallsviken'].map(id => inspectReadiness(id, 'trees')));
  /* Tjusta's trees are released on the owner's exception of 12 December 2026. The gate stays missed and the report says so. */
  assert.equal(tjusta.ready, true);
  assert.equal(tjusta.next, null);
  assert.match(tjusta.findings[0].text, /r3: precision 0\.400, recall 1\.000 on 2 unseen crowns; gate missed; owner exception of 2026-12-12/);
  assert.equal(tjusta.findings[0].level, 'known');
  assert.match(tjusta.findings[0].evidence, /benchmark-r3\.json$/);
  const landmark = tjusta.findings.find(row => row.feature === 'hole-03-east-green');
  assert.equal(landmark.observed.ok, true);
  assert.match(landmark.text, /Registered: tree-tjusta-009282 at 0\.79 m/);
  /* The round the retained decision scored still reads as failed, with no exception of its own. */
  const held = treeFinding('tjusta', treeFacts('tjusta', undefined, { round: 'r2' }));
  assert.match(held.text, /r2: precision 0\.908, recall 0\.725 on 109 unseen crowns.*gate missed.*no exception/);
  assert.equal(held.level, 'broken'); // a readiness row reads a broken finding as failed
  assert.match(held.evidence, /benchmark-r2\.json$/);
  assert.match(treeFinding('example', null).text, /automatic trees/);
  assert.equal(bro.ready, true);
  assert.match(bro.findings[0].text, /0\.784.*0\.807.*166.*gate missed/);
  assert.equal(bro.findings[0].status, 'historical-acceptance');
  assert.equal(bro.findings[0].stage, 7);
  assert.ok(bro.findings[0].evidence && bro.findings[0].history.acceptance && bro.candidate);
  assert.equal(joh.ready, true);
  assert.match(joh.findings.find(row => !row.feature).text, /0\.934.*0\.810.*owner exception/);
  /* The laser's roof returns are still in the September registry (its stages cannot run on the re-issued terrain);
     the club's model withholds each by name, so the golfer sees clear ground and the finding says so. */
  const roofs = joh.findings.filter(row => /roof|gable|valley/.test(row.feature ?? ''));
  assert.equal(roofs.length, 6);
  assert.ok(roofs.every(row => row.level === 'known' && /Withheld from both players by johannesberg-/.test(row.text)), JSON.stringify(roofs.map(r => [r.level, r.text])));
  assert.equal(norr.ready, true);
  assert.match(norr.findings[0].text, /0\.938.*0\.938.*112.*gate met/);
  const missing = treeFinding('tjusta', { round: 'r1', benchmark: 'missing.json' });
  assert.equal(missing.level, 'todo');
  assert.match(missing.text, /missing held-out score/);
  const age = sandAgeFindings({ slug: 'tjusta', build: 'tjustabuild', deckGround: { bunkers: { flat: [] } } }, null, 'tjustabuild');
  assert.equal(age[0].level, 'todo');
  assert.match(age[0].text, /not run/);
});

test('an unreadable tree record fails the fleet CLI and leaves the next ground in the report', t => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'banvy-doctor-invalid-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const file = path.join(tmp, 'corrupt.mjs');
  fs.writeFileSync(file, `import fs from 'node:fs'; const read = fs.readFileSync; fs.readFileSync = function(file, ...args) {
    if (String(file).replaceAll('\\\\','/').endsWith('course-workflows/bro-hof/trees.json')) return '{invalid';
    return read.call(this, file, ...args); };`);
  const child = spawnSync(process.execPath, ['--import', pathToFileURL(file).href, 'tools/course-doctor.mjs', '--ready', 'trees', '--json'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(child.status, 1, child.stderr);
  const reports = JSON.parse(child.stdout);
  assert.equal(reports.length, grounds().length);
  assert.match(reports.find(r => r.groundId === 'bro-hof').next.text, /cannot inspect bro-hof/);
  assert.equal(reports.find(r => r.groundId === 'norrfallsviken').ready, true);
});

test('a changed ground tours every routing and selects a control on independent ground', () => {
  const layouts = [['bro-hof-stadium', 'bro-hof'], ['bro-hof-castle', 'bro-hof'], ['tjusta', 'tjusta'], ['veckefjarden', 'veckefjarden']]
    .map(([slug, groundId]) => ({ slug, groundId, manifest: { sha256: slug } }));
  const original = { layouts, packs: layouts.map(({ slug }) => ({ slug, sha256: slug })), land: {}, clubs: {} };
  assert.deepEqual(fieldCheckRoutings(original, original), { routings: [], grounds: [], control: null, github: [] });
  /* Every routing and a control are played on this machine. GitHub plays the changed ground's first routing. */
  const expected = { routings: ['bro-hof-stadium', 'bro-hof-castle', 'veckefjarden'], grounds: ['bro-hof'], control: 'veckefjarden', github: ['bro-hof-stadium'] };
  for (const change of [
    next => { next.layouts[1].manifest.sha256 = 'different'; },
    next => { next.packs[0].sha256 = 'different'; },
    next => { next.land['bro-hof'] = { paths: 'different' }; },
    next => { next.clubs['bro-hof'] = { sha256: 'different' }; },
  ]) {
    const next = structuredClone(original);
    change(next);
    assert.deepEqual(fieldCheckRoutings(original, next), expected);
  }
  assert.deepEqual(fieldCheckRoutings(original, original, true), {
    routings: ['bro-hof-stadium', 'tjusta', 'veckefjarden'], grounds: ['bro-hof', 'tjusta'], control: 'veckefjarden', github: ['tjusta'],
  });
  const next = structuredClone(original);
  next.packs[3].sha256 = 'changed control';
  assert.equal(fieldCheckRoutings(original, next).control, 'bro-hof-stadium');
  /* A rule edit restamps every ground's shores. Only a ground whose pictures moved is toured. */
  const shores = rules => ({ water: { sha256: 'w' }, shores: { picture: { sha256: 'p' }, lakes: { sha256: 'l' }, rules, packs: {} } });
  const stamped = structuredClone(original), restamped = structuredClone(original);
  for (const ground of ['bro-hof', 'tjusta', 'veckefjarden']) { stamped.land[ground] = shores('before'); restamped.land[ground] = shores('after'); }
  assert.deepEqual(fieldCheckRoutings(stamped, restamped), { routings: [], grounds: [], control: null, github: [] });
  restamped.land.tjusta.shores.picture.sha256 = 'moved';
  assert.deepEqual(fieldCheckRoutings(stamped, restamped), { routings: ['tjusta', 'veckefjarden'], grounds: ['tjusta'], control: 'veckefjarden', github: ['tjusta'] });
  /* A change with shared map code too still gives GitHub the changed ground alone, and no more than three grounds. */
  assert.deepEqual(fieldCheckRoutings(stamped, restamped, true).github, ['tjusta']);
  const many = Array.from({ length: GITHUB_ROUNDS + 2 }, (_, i) => ({ slug: 'course-' + i, groundId: 'ground-' + i, manifest: { sha256: 'a' } }));
  const wide = { layouts: many, packs: many.map(({ slug }) => ({ slug, sha256: 'before' })), land: {}, clubs: {} };
  const moved = { ...wide, packs: many.map(({ slug }) => ({ slug, sha256: 'after' })) };
  const all = fieldCheckRoutings(wide, moved);
  assert.equal(all.routings.length, many.length, 'every changed routing is played on this machine');
  assert.deepEqual(all.github, many.slice(0, GITHUB_ROUNDS).map(c => c.slug));
});

test('the rounds played on this machine are every selected routing, on a Worker of their own', async () => {
  const { roundsToPlay, workerArguments } = await import('./check-release-rounds.mjs');
  const selection = { routings: ['bro-hof-stadium', 'tjusta', 'veckefjarden'], github: ['tjusta'] };
  assert.deepEqual(roundsToPlay({ selection }), selection.routings, 'not the shorter list GitHub plays');
  assert.deepEqual(roundsToPlay({ slugs: ['angso', 'angso'], selection }), ['angso'], 'or the ones named');
  const args = workerArguments({ port: 8123, store: 'd1', secret: 'x' });
  assert.ok(args.includes('--local') && args.includes('ALLOW_DEV_AUTH:true') && args.includes('BETTER_AUTH_URL:http://127.0.0.1:8123') && args[args.indexOf('--persist-to') + 1] === 'd1');
  const journeys = fs.readFileSync(path.join(ROOT, 'tools/check-release-journeys.sh'), 'utf8'), deploy = fs.readFileSync(path.join(ROOT, '.github/workflows/cloudflare.yml'), 'utf8');
  assert.ok(journeys.includes(".github[]") && !journeys.includes(".routings[]") && deploy.includes(".github[]") && !deploy.includes(".routings[]"), 'GitHub plays its own shorter list, before and after a deploy');
  assert.ok(rehearsalPlan().some(step => step.id === 'rounds' && step.commands[0].args[0] === 'tools/check-release-rounds.mjs'), 'and the rehearsal plays them all');
});

test('facility readiness keeps the dated source limitations visible and requires the private photographs', async t => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'banvy-doctor-facilities-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  for (const id of ['tjusta', 'bro-hof']) {
    const report = await inspectReadiness(id, 'facilities', { privateRoot: tmp });
    assert.equal(report.ready, false);
    assert.ok(report.findings.some(f => f.status === 'needs-data' && f.evidence));
    assert.ok(report.findings.some(f => f.stage === 4 && f.blocking && f.run));
  }
});

test('public evidence binds each routing and the independent smoke control to the built player', async t => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'banvy-doctor-public-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const dist = path.join(tmp, 'apps/golf/dist'), dir = path.join(tmp, 'evidence');
  for (const folder of [dir, path.join(tmp, 'tools'), ...['courses', 'models'].map(s => path.join(dist, s))]) fs.mkdirSync(folder, { recursive: true });
  const revisions = { tjusta: 't1', 'bro-hof-stadium': 's1' }, slugs = Object.keys(revisions);
  fs.writeFileSync(path.join(dist, 'index.html'), '<script type="module" src="/assets/app-A123.js"></script>');
  fs.writeFileSync(path.join(dist, 'course-startup-build.json'), JSON.stringify({ revisions }));
  for (const file of ['courses/index.json', 'courses/v2-index.json', 'models/map-land.json', 'models/map-buildings.json']) fs.copyFileSync(path.join(ROOT, 'apps/golf/public', file), path.join(dist, file));
  const diagnostic = fs.readFileSync(path.join(ROOT, 'tools/check-live-course.mjs'));
  fs.writeFileSync(path.join(tmp, 'tools/check-live-course.mjs'), diagnostic);
  const local = file => fs.promises.readFile(path.join(dist, file), 'utf8');
  const record = { version: 1, base: LIVE_COURSE_URL, kind: 'live', status: 'passed', slugs: ['tjusta'], control: slugs[1], failures: [],
    tool: createHash('sha256').update(diagnostic).digest('hex'), candidate: await courseCheckIdentity(local, slugs) };
  const inspect = () => publicCheckFinding({ root: tmp, dir, kind: 'live', groundId: 'tjusta', slugs: ['tjusta'], revisions });
  const save = (number, change) => fs.writeFileSync(path.join(dir, `live-${number}-tjusta-test.json`), JSON.stringify({ ...record, ...change }));
  save(1, { base: 'http://localhost:8620/' });
  assert.equal((await inspect()).level, 'todo');
  save(2, {});
  assert.equal((await inspect()).level, 'ok');
  save(3, { control: null });
  assert.equal((await inspect()).level, 'broken');
  save(4, {});
  fs.writeFileSync(path.join(dist, 'index.html'), '<script type="module" src="/assets/app-B234.js"></script>');
  assert.equal((await inspect()).level, 'todo');
  save(5, { status: 'failed', failures: ['campus missing'] });
  assert.match((await inspect()).text, /campus missing/);
});

test('map readiness detects changed published buildings on either ground', t => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'banvy-doctor-map-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const pub = 'apps/golf/public/';
  const copy = rel => {
    const target = path.join(tmp, rel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(ROOT, rel), target);
  };
  for (const id of ['tjusta', 'bro-hof']) {
    for (const p of ['courses/v2-index.json', 'models/map-land.json', 'models/map-buildings.json']) copy(pub + p);
    const entry = JSON.parse(fs.readFileSync(path.join(ROOT, pub, 'courses/v2-index.json'))).courses.find(c => c.groundId === id);
    copy(pub + entry.manifest.url);
    copy(pub + JSON.parse(fs.readFileSync(path.join(ROOT, pub, entry.manifest.url))).groundManifest.url);
    const club = JSON.parse(fs.readFileSync(path.join(ROOT, pub, 'models/map-buildings.json'))).grounds[id];
    for (const source of club.sources) copy(source.path);
    copy(pub + club.file);
    assert.ok(mapFindings(id, tmp).some(f => f.about === 'map buildings' && f.level === 'ok'));
    fs.appendFileSync(path.join(tmp, pub, club.file), ' ');
    const failure = mapFindings(id, tmp).find(f => f.about === 'map buildings');
    assert.equal(failure.level, 'broken');
    assert.match(failure.text, /changed building payload/);
    assert.ok(failure.run);
  }
});

test('the rebuild bakes the phone map\'s pictures and the club\'s buildings after a republished ground', async () => {
  const { rebuildPlan } = await import('./course-rebuild.mjs');
  const ids = rebuildPlan('tjusta').map(step => step.id);
  assert.ok(ids.indexOf('map-buildings') > ids.indexOf('map-land') && ids.indexOf('map-land') > ids.indexOf('promote'), ids.join(' '));
  for (const id of ['tjusta', 'bro-hof', 'johannesberg']) {
    const commands = rebuildPlan(id, { from:'map-buildings', to:'quality' }).flatMap(step=>step.commands.map(cmd=>cmd[1]));
    assert.ok(commands.indexOf('tools/bake-map-tree-placement.mjs') > commands.indexOf('tools/bake-map-buildings.mjs'), id);
    assert.ok(commands.indexOf('tools/check-course-quality.mjs') > commands.indexOf('tools/bake-map-tree-placement.mjs'), id);
  }
});

test('the rebuild registers a promoted ground in every table, the phone map\'s frame among them, with no hand step', async () => {
  const { rebuildPlan, commandsOf } = await import('./course-rebuild.mjs');
  const plan = rebuildPlan('tjusta'), ids = plan.map(step => step.id);
  assert.equal(ids.indexOf('register'), ids.indexOf('promote') + 1, ids.join(' '));
  const shown = commandsOf(plan.find(step => step.id === 'register')).map(command => command.join(' '));
  assert.ok(shown.some(text => text.includes('ground-card.mjs --ground tjusta --apply')), shown.join(' | '));
  assert.ok(shown.some(text => text.includes('sync-course-registries.mjs --write')), shown.join(' | '));
  assert.ok(shown.some(text => text.includes('sync-course-registries.mjs --check')), shown.join(' | '));
});

test('the reviewer that releases a course looks blind: its own Claude, outside the repository, with the pictures and nothing else', async () => {
  const { blindFolderProblems, briefOf } = await import('./course-review-run.mjs');
  const source = fs.readFileSync(path.join(ROOT, 'tools/course-review-run.mjs'), 'utf8');
  for (const guard of ['--restricted', '--strict-mcp-config', '--no-session-persistence', "'Read', 'Glob', 'Write'"]) assert.ok(source.includes(guard), `the run keeps ${guard}`);
  assert.ok(/mkdtempSync\(path\.join\(os\.tmpdir\(\)/.test(source), 'the review folder is a fresh one outside the repository');
  assert.ok(blindFolderProblems(path.join(ROOT, 'tools', 'x')).some(problem => /CLAUDE\.md/.test(problem)), 'a folder inside the repository is refused: its CLAUDE.md would reach the reviewer');
  const brief = briefOf(fs.readFileSync(path.join(ROOT, '.claude/agents/course-reviewer.md'), 'utf8'));
  assert.ok(!brief.startsWith('---') && /verdicts|doubts/.test(brief) && /stop/.test(brief), 'the brief is the agent\'s, without its header, and still tells it to stop when it is not blind');
  // several observations on one sheet written as a list are kept, in its words and order, as the one string the record holds
  const { observationsAsText } = await import('./course-review-run.mjs');
  const said = { reviewer: 'r', doubts: { a: ['First thing seen.', ' Second thing seen. '], b: 'Only one thing.' }, cannotTell: { c: ['Cannot tell this.'] } };
  assert.deepEqual(observationsAsText(said), { reviewer: 'r', doubts: { a: 'First thing seen. Second thing seen.', b: 'Only one thing.' }, cannotTell: { c: 'Cannot tell this.' } });
  assert.deepEqual(observationsAsText({ doubts: { a: [1] } }).doubts.a, [1], 'anything else is left for the check to refuse');
});

test('the isolated ring reviewer receives the actual blind JPEGs from this capture', async t => {
  const { blindRingSheets } = await import('./course-review-run.mjs');
  const folder = temporary(t), manifest = path.join(folder, 'manifest.json');
  const sheet = { file: 'fairway-1.jpg', sha256: sha('original image'), panels: [{ id: 'fairway-1' }] };
  put(folder, sheet.file, 'original image');
  const capture = { schemaVersion: 1, blind: true, sheets: [sheet] };
  const write = data => fs.writeFileSync(manifest, JSON.stringify(data));
  write(capture);
  assert.equal(blindRingSheets(manifest).digest, sha(JSON.stringify(capture)));
  write({ ...capture, blind: false });
  assert.throws(() => blindRingSheets(manifest), /blind/);
  write(capture);
  put(folder, sheet.file, 'different image');
  assert.throws(() => blindRingSheets(manifest), /changed blind sheet/);
});

test('the rehearsal runs what the pull request\'s pipelines run, and says what it leaves out and why', () => {
  const plan = rehearsalPlan({ groundId: 'tjusta', baseSha: '"$BASE_SHA"' });
  const rehearsed = new Set(plan.flatMap(step => step.commands.map(shownCommand)));
  const suite = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).scripts.test;
  // a Pixi task stands for a command of the toolchain's folder; the rehearsal runs that command from the repository root
  const tasks = Object.fromEntries([...fs.readFileSync(path.join(ROOT, 'packages/course-geo/toolchain/pixi.toml'), 'utf8').matchAll(/^([\w-]+) = (?:"|\{ cmd = ")node (--test )?\.\.\/([^"]+)"/gm)]
    .map(([, name, isTest, rest]) => [name, `pixi run node ${isTest ?? ''}packages/course-geo/${rest}`]));
  const resolveBase = 'BASE_SHA=$(node packages/course-workflow/comparison-base.mjs)';
  const unknown = [];
  for (const file of ['.github/workflows/course-geo.yml', '.github/workflows/course-workflow.yml']) {
    for (const command of workflowCommands(file)) {
      if (command === resolveBase || Object.hasOwn(NOT_REHEARSED, command) || rehearsed.has(command)) continue;
      const task = /^pixi run (?:--manifest-path \S+ )?--frozen ([\w-]+)$/.exec(command)?.[1];
      if (task && rehearsed.has(tasks[task])) continue;
      // a list of test files that the suite holds as well is rehearsed with the suite
      const listed = /^node --test (.+)$/.exec(command)?.[1].split(' ');
      if (listed && listed.every(test => suite.includes(test))) continue;
      unknown.push(`${file}: ${command}`);
    }
  }
  assert.deepEqual(unknown, [], 'a command CI runs is neither rehearsed nor named in NOT_REHEARSED (tools/course-rehearsal.mjs)');
  assert.ok(workflowCommands('.github/workflows/course-geo.yml').length > 12, 'the workflow file was read');
  assert.ok(workflowCommands('.github/workflows/cloudflare.yml').includes('node tools/check-prepared-startup.mjs --public apps/golf/dist'),
    'cloudflare.yml checks the prepared data, as the rehearsal does');
  /* GitHub Pages is retired (docs/pages-retired.md): it publishes the page that moves visitors, never the app */
  const pages = workflowCommands('.github/workflows/pages.yml');
  assert.ok(pages.some(command => command.startsWith('node tools/pages-moved-site.mjs _site')), 'pages.yml publishes the moving page');
  assert.ok(!pages.some(command => /pnpm|apps\/golf\/dist|check-prepared-startup/.test(command)), 'and builds no app');
  assert.ok(rehearsed.has('node tools/check-prepared-startup.mjs --public apps/golf/dist') && rehearsed.has('node tools/course-walkthrough.mjs --ground tjusta --check'));
  assert.ok(Object.hasOwn(NOT_REHEARSED, 'bash tools/check-release-journeys.sh') && workflowCommands('.github/workflows/cloudflare.yml').includes('bash tools/check-release-journeys.sh'));
  assert.deepEqual(plan.slice(0, 2).map(step => step.id), ['install', 'copc'], 'the dependencies first, the COPC reader\'s among them');
  assert.ok(!rehearsalPlan().find(step => step.id === 'walkthrough').commands.some(command => command.args.includes('--ground')), 'without a ground, the catalogue alone');
});

test('the review pictures draw the photo panels of the current outlines, and keep those of an earlier trace', async t => {
  const { ensureOverlays } = await import('./course-review-pictures.mjs');
  const root = temporary(t);
  const review = 'output/course-workflow/demo/stages/mapping/review';
  put(root, `${review}/review.json`, '{"trace":1}');
  put(root, 'geo/acquisition.json', '{}');
  const renderer = 'packages/course-workflow/render-source-overlays.py';
  put(root, renderer, 'first renderer');
  const plan = { status: 'not-run', sourceDirectory: 'demobuild/cache/ortho/2025', command: ['python', 'packages/course-workflow/render-source-overlays.py',
    '--review', `${review}/review.json`, '--acquisition', 'geo/acquisition.json', '--acquisition-sha256', sha('{}'),
    '--source-dir', 'demobuild/cache/ortho/2025', '--out', 'demobuild/cache/ortho/2025/cache/overlays'] };
  put(root, `${review}/source-overlay-plan.json`, JSON.stringify(plan));
  assert.equal(ensureOverlays('demo', root, () => assert.fail('no photo, nothing to run')).status, 'no-photo');
  fs.mkdirSync(path.join(root, plan.sourceDirectory), { recursive: true });
  const runs = [];
  const draw = (command, cwd) => {
    runs.push({ command, cwd });
    const out = command[command.indexOf('--out') + 1];
    put(out, 'report.json', JSON.stringify({ reviewSha256: sha(fs.readFileSync(command[command.indexOf('--review') + 1], 'utf8')), acquisitionSha256: command[command.indexOf('--acquisition-sha256')+1], rendererSha256: sha(fs.readFileSync(command[0], 'utf8')) }));
  };
  const first = ensureOverlays('demo', root, draw);
  assert.equal(first.status, 'drawn');
  assert.equal(first.out, path.join(root, 'demobuild/cache/ortho/2025/cache/overlays'));
  assert.equal(runs[0].cwd, root);
  assert.ok(path.isAbsolute(runs[0].command[0]) && runs[0].command[0].endsWith('render-source-overlays.py'));
  assert.equal(ensureOverlays('demo', root, () => assert.fail('the same trace is drawn once')).status, 'current');
  put(root, `${review}/review.json`, '{"trace":2}');
  const second = ensureOverlays('demo', root, draw);
  assert.equal(second.status, 'drawn');
  assert.equal(path.basename(second.out), `overlays-${sha('{"trace":2}').slice(0, 12)}-${sha('{}').slice(0,12)}-${sha('first renderer').slice(0,12)}`);
  assert.ok(fs.existsSync(path.join(first.out, 'report.json')), 'the earlier evidence stays');
  put(root, renderer, 'corrected palette');
  const recoloured = ensureOverlays('demo', root, draw);
  assert.equal(recoloured.status, 'drawn');
  assert.notEqual(recoloured.out, second.out);
  assert.equal(ensureOverlays('demo', root, () => assert.fail('same corrected palette')).out, recoloured.out);
  put(root,'geo/acquisition.json','{"year":2025}');
  assert.throws(()=>ensureOverlays('demo',root,draw),/changed source acquisition/);
  plan.command[plan.command.indexOf('--acquisition-sha256')+1]=sha('{"year":2025}');
  put(root,`${review}/source-overlay-plan.json`,JSON.stringify(plan));
  assert.notEqual(ensureOverlays('demo',root,draw).out,second.out);
  put(root, `${review}/review.json`, '{"trace":3}');
  const stopped = path.join(root, `demobuild/cache/ortho/2025/cache/overlays-${sha('{"trace":3}').slice(0, 12)}-${sha('{"year":2025}').slice(0, 12)}-${sha('corrected palette').slice(0, 12)}`);
  put(stopped, 'h01.png', 'half drawn');
  const resumed = ensureOverlays('demo', root, draw);
  assert.equal(resumed.out, `${stopped}-2`, 'a stopped draw is drawn beside, never into');
  assert.equal(fs.readFileSync(path.join(stopped, 'h01.png'), 'utf8'), 'half drawn');
  assert.equal(ensureOverlays('other', root).status, 'no-plan');
});

test('the review\'s approach stands on the shot plan, as far from the pin as the app\'s approach does, and never past 80 m', async () => {
  const { approachOnPlay } = await import('./course-review-pictures.mjs');
  /* a straight hole: 64 m short of the pin, on its line */
  assert.deepEqual(approachOnPlay([[0, 0], [0, 200]]), { camera: [0, 136], pin: [0, 200] });
  /* a dogleg of 400 m: 80 m back along the plan (104 m is past the most), round the corner, not across the wood inside it */
  assert.deepEqual(approachOnPlay([[0, 0], [0, 350], [50, 350]]), { camera: [0, 320], pin: [50, 350] });
  /* never further than the sheet can show a flag from */
  assert.deepEqual(approachOnPlay([[0, 0], [0, 500]]), { camera: [0, 420], pin: [0, 500] });
  assert.equal(approachOnPlay([[0, 0]]), null);
  assert.equal(approachOnPlay(undefined), null);
});

test('a blocked default tee never masquerades as an approach; a playable alternate must reach the surveyed pin', async () => {
  const {approachPlanForHole}=await import('./course-review-pictures.mjs');
  const pin=[20,60], valid={status:'playable',line:[[0,0],pin]}, blocked={status:'blocked',line:[[0,0]]};
  globalThis.V3D={HOLES:[{pin,tees:{marks:[{},{}]}}],strategyCheck(_,tee){return tee===1?valid:blocked;}};
  try{
    assert.deepEqual(approachPlanForHole(1),{line:valid.line,tee:1,pin});
    globalThis.V3D.strategyCheck=()=>({status:'playable',line:[[0,0],[32,50]]});
    assert.throws(()=>approachPlanForHole(1),/no playable approach to its surveyed pin/);
    globalThis.V3D.strategyCheck=()=>valid;
    assert.equal(approachPlanForHole(1).tee,'player-default');
  }finally{delete globalThis.V3D;}
});

test('release pictures wait for their own guide notice and preserve other real player notices', async () => {
  const {setCaptureGuide, captureGuideNoticeGone} = await import('./course-review-pictures.mjs');
  let enabled = true, showing = false, opacity = '0';
  const toast = {textContent:'Course loading',classList:{contains:() => showing}};
  const button = {click() { enabled = !enabled; showing = true; toast.textContent = 'Spellinje av'; }};
  globalThis.V3D = {caddie:() => ({strategyOn:enabled})};
  globalThis.document = {getElementById:id => id === 'strategyBtn' ? button : toast};
  globalThis.getComputedStyle = () => ({opacity});
  try {
    assert.equal(setCaptureGuide(true), null);
    assert.equal(toast.textContent, 'Course loading');
    const message = setCaptureGuide(false);
    assert.equal(message, 'Spellinje av');
    assert.equal(captureGuideNoticeGone(message), false); // first fade-in frame
    showing = false; opacity = '.4';
    assert.equal(captureGuideNoticeGone(message), false); // still fading out
    opacity = '0';
    assert.equal(captureGuideNoticeGone(message), true);
    showing = true; opacity = '1'; toast.textContent = 'Connection lost';
    assert.equal(captureGuideNoticeGone(message), true);
    assert.equal(toast.textContent, 'Connection lost');
  } finally { delete globalThis.V3D; delete globalThis.document; delete globalThis.getComputedStyle; }
});

/* Actual ground and GPK1 bytes, including the id-less packs published before
   the crossing gate. All mutations stay in memory. */
function drawingFixture(slug) {
  const publicRoot = path.join(ROOT, 'apps/golf/public');
  const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
  const published = file => read(path.join(publicRoot, file));
  const meta = published('courses/index.json').courses.find(c => c.slug === slug);
  const c = published('courses/v2-index.json').courses.find(c => c.slug === slug);
  const course = published(c.manifest.url), ground = published(course.groundManifest.url);
  const b = fs.readFileSync(path.join(publicRoot, meta.packUrl)), n = b.readUInt32LE(4), h = JSON.parse(b.subarray(8, 8 + n));
  const vectors = JSON.parse(zlib.inflateRawSync(b.subarray(8 + n + h.HF0.bytes + h.HF1.bytes)));
  const dir = path.join(ROOT, meta.build), courseDir = c.groundId === 'bro-hof' ? 'brohofbuild' : meta.build;
  const source = crossingInputs(path.join(ROOT, courseDir, 'mapping/trace-config.json'));
  return { meta, geo: h.GEO, course, ground, vectors, model: read(path.join(dir, 'course-model.json')),
    traced: tracedWaterFor(read(path.join(ROOT, tracedWaterPath(c.groundId))), slug), inventory: source.review.inventory,
    sourceFrame: read(path.join(dir, 'mapping/course-input.json')).frame, heightAtWorld: () => 1 };
}

test('photographic crossing inventory detects unreviewed and absent decks before building layers', () => {
  const data = crossingInputs(path.join(ROOT, 'tjustabuild/mapping/trace-config.json'));
  assert.equal(crossingReview(data).ok, true);
  const differentFlight = structuredClone(data);
  differentFlight.review.imagery[1].captured = '2023-05-11';
  assert.match(crossingReview(differentFlight).errors.join('\n'), /does not match the acquired imagery/);
  assert.deepEqual(data.candidates.filter(x => x.way.includes('route')).map(x => x.way.split('-').at(-1)).sort(), ['07', '08', '13', '13', '15']);
  const without = structuredClone(data);
  without.review.crossings = without.review.crossings.filter(x => x.bridgeId !== 'bridge-07-drain');
  assert.match(crossingReview(without).errors.join('\n'), /route-07.*requires its own crossing disposition/);
  data.decisions.bridges = [];
  assert.match(crossingReview(data).errors.join('\n'), /bridge-07-drain: observed deck missing/);
  const bro = crossingInputs(path.join(ROOT, 'brohofbuild/mapping/trace-config.json'));
  const controls = ['bridge-stadium-07-causeway', 'bridge-stadium-06', 'bridge-stadium-05-12', 'bridge-stadium-12',
    'bridge-castle-09', 'bridge-castle-05-foot', 'bridge-castle-05-cart', 'bridge-castle-05-north'];
  for (const id of controls) {
    const deck = bro.decisions.bridges.find(b => b.id === id);
    assert.ok(deck, id);
    const changed = structuredClone(bro);
    changed.decisions.bridges = changed.decisions.bridges.filter(b => b.id !== deck.id);
    assert.ok(crossingReview(changed).errors.includes(`${deck.id}: observed deck missing from layer decisions`), deck.id);
  }
  bro.review.crossings.find(c => c.way === 'w1110441172').disposition = 'unresolved';
  assert.match(crossingReview(bro).errors.join('\n'), /w1110441172.*unresolved/);
});

test('reference readiness includes outstanding sources, facilities, crossings and drawing evidence on both grounds', async () => {
  const packs = JSON.parse(fs.readFileSync(path.join(ROOT, 'apps/golf/public/courses/index.json'))).courses;
  for (const id of ['tjusta', 'bro-hof']) {
    const crossing = await inspectReadiness(id, 'crossings'), map = await inspectReadiness(id, 'map');
    const release = await inspectReadiness(id, 'reference');
    assert.equal(release.ready, false);
    if (release.findings.some(f => f.blocking && f.level === 'broken')) {
      assert.ok(!['needs-data', 'owner-decision'].includes(release.next.status), 'lead with work the builder can do');
    }
    const manifestFile = `geo_data/course-v2/${id}/source-manifest.json`;
    const source = release.findings.filter(row => row.about === 'sources' && row.status === 'needs-data');
    const blockers = JSON.parse(fs.readFileSync(path.join(ROOT, manifestFile), 'utf8')).blockers.filter(b => b.severity === 'release-blocking');
    assert.equal(new Set(source.map(row => row.feature)).size, source.length);
    assert.ok(source.some(row => row.feature === 'canonical-control-pending'), id);
    for (const blocker of blockers) {
      const row = source.find(f => f.feature === blocker.id);
      assert.ok(row.blocking && row.stage === 1 && row.evidence === manifestFile && row.run === blocker.exitGate, blocker.id);
    }
    const facilities = release.findings.filter(f => f.about === 'facilities' && f.status === 'needs-data');
    assert.ok(facilities.some(f => f.text.includes('range') && f.blocking), id);
    assert.ok(release.findings.some(f => f.about === 'field') && release.findings.some(f => f.about === 'live'));
    assert.ok(facilities.every(row => row.blocking && row.evidence));
    assert.ok(map.findings.some(row => row.about === 'map buildings' && row.text.includes('mapped campus parts match')));
    assert.ok(crossing.candidate && crossing.candidate === map.candidate && map.candidate === release.candidate);
    for (const [result, about, stage] of [[crossing, 'crossings', 4], [map, 'draw inputs', 5]]) {
      const finding = result.findings.filter(f => f.about === about);
      assert.ok(finding.length && finding.every(f => f.stage === stage && f.evidence));
      assert.deepEqual(release.findings.filter(f => f.about === about), finding);
      const beforeTjustaWaterBake = id === 'tjusta' && about === 'draw inputs' && !packs.find(p=>p.slug==='tjusta').preparedWater;
      if (beforeTjustaWaterBake) assert.deepEqual(finding.filter(f=>f.blocking).map(f=>f.text),
        ['tjusta: published detailed water preparation missing']);
      /* Bro Hof's two open crossings (the Stadium 13 footbridge and the culvert at 649315.2,6599396) were decided on
         17 December: since then both grounds are ready here once their water is baked */
      assert.equal(result.ready, !beforeTjustaWaterBake);
    }
  }
});

test('new grounds expose the same surveyed fairway findings before and after registration', async () => {
  for (const id of ['bro-hof', 'tjusta']) {
    const card = JSON.parse(fs.readFileSync(path.join(ROOT, 'course-workflows', id, 'ground.json')));
    const unpublished = await inspectReadiness(id, 'outlines', { published: false });
    const published = await inspectReadiness(id, 'outlines');
    for (const route of card.routings) {
      const byRoute = rows => rows.filter(row => row.about === 'fairway edges' && row.routing === route.slug);
      const measured = byRoute(published.findings);
      assert.ok(measured.length, route.slug);
      assert.deepEqual(byRoute(unpublished.findings), measured, route.slug);
      assert.ok(measured.every(f => f.stage === 3 && f.evidence && f.run));
    }
  }
});

test('an unpublished ground keeps its release and reference evidence outstanding', async () => {
  for (const scope of ['release', 'reference']) {
    const report = await inspectReadiness('tjusta', scope, { published: false });
    assert.equal(report.candidate, null);
    assert.ok(report.findings.some(f => f.about === 'release' && f.blocking && f.text.includes('No published candidate')));
    const control = report.findings.find(f => f.feature === 'canonical-control-pending');
    assert.equal(control.blocking, scope === 'reference');
    assert.ok(control.evidence && control.run);
  }
});

test('rebuilt grid models publish the source IDs and unique water pieces, historic models retain their GPK schema', () => {
  const { model, traced } = drawingFixture('tjusta');
  const heightfields = JSON.parse(fs.readFileSync(path.join(ROOT, 'tjustabuild/heightfields.json')));
  const vectors = m => JSON.parse(inflateStream(readPack(compilePack({ model: m, heightfields, slug: 'tjusta', tracedWater: traced })).sv));
  const { drawRecordVersion, ...historical } = model;
  assert.equal(vectors(historical).drawRecordVersion, undefined);
  const fresh = vectors({ ...model, drawRecordVersion: 1 });
  assert.equal(fresh.drawRecordVersion, 1);
  assert.equal(fresh.holes[0].bunkers[0].id, model.holes[0].bunkers[0].sourceFeatureId);
  assert.ok(fresh.water.length && fresh.water.every(w => w.id));
  assert.equal(new Set(fresh.water.map(w => w.id)).size, fresh.water.length);
});

test('surveyed ditch reaches retain the observed wet, vegetated and dry treatments in both players', () => {
  const fixture = drawingFixture('tjusta');
  const source = file => JSON.parse(fs.readFileSync(path.join(ROOT, fixture.meta.build, 'mapping', file)));
  const input = source('course-input.json');
  const survey = source(input.reviewedStreams);
  const check = () => surveyedChannelDrawProof(survey, input.frame, fixture.vectors, buildMapCourse(fixture));
  const result = check();
  assert.deepEqual(result.errors, []);
  assert.equal(result.checked.length, survey.features.length);
  const bed = fixture.vectors.streams.find(s => s.id === 'eighth-vegetated-channel');
  // The earlier one-metre display lost the photographed reach and showed blue across hole 8.
  bed.id = 'original-unsurveyed-fallback';
  assert.match(check().errors.join('\n'), /eighth-vegetated-channel: photographed reach missing/);
  bed.id = 'eighth-vegetated-channel';
  bed.contextOnly = false;
  assert.match(check().errors.join('\n'), /eighth-vegetated-channel: a player draws the wrong channel/);
  bed.contextOnly = true;
  const wet = fixture.vectors.streams.find(s => s.id === 'northern-field-exposed-core');
  wet.reviewedBanks[0][0][0] += 1;
  assert.match(check().errors.join('\n'), /northern-field-exposed-core: published channel banks differ/);
});

test('the same dry-reach check leaves neighbouring real Bro Hof channels alone', () => {
  const fixture = drawingFixture('bro-hof-stadium');
  const reach = fixture.vectors.streams[0], frame = fixture.sourceFrame;
  // Replay the Tjusta fault on a copy of an existing Stadium line. No Bro Hof survey is asserted.
  const type = 'no-distinct-open-water', id = 'bro-hof-test-interval', sourceWayId = reach.id;
  const survey = { type: 'FeatureCollection', crs: { properties: { name: 'EPSG:3006' } }, features: [{
    id, properties: { sourceWayId, observation: { type } },
    geometry: { type: 'LineString', coordinates: reach.line.map(([x, z]) => [frame.easting + x, frame.northing - z]) },
  }] };
  const check = () => surveyedChannelDrawProof(survey, frame, fixture.vectors, buildMapCourse(fixture)).errors;
  assert.match(check().join('\n'), /photographed reach missing/);
  Object.assign(reach, { id, sourceWayId, observation: { type }, waterSurfaceStatus: type, contextOnly: true });
  assert.deepEqual(check(), []);
  assert.ok(buildMapCourse(fixture).features.streams.length > 1);
});

test('real Tjusta water must clear the measured hole 7 deck after waterways are painted', () => {
  const fixture = drawingFixture('tjusta');
  assert.deepEqual(routingDrawProof(fixture).errors, []);
  const after = routingDrawProof({ ...fixture, paint: (course, points) => paintTiles(course, points).map(tile => ({
    ...tile, mask: [...tile.mask.filter(c => c.operation === 'multiply'), ...tile.mask.filter(c => c.operation !== 'multiply')],
  })) });
  assert.match(after.errors.join('\n'), /bridge-07-drain: map water covers the deck/);
  fixture.vectors.infra.bridges = [];
  assert.match(routingDrawProof(fixture).errors.join('\n'), /bridge-07-drain: observed deck missing/);
});

test('Tjusta hardstanding proof couples its complete painted rings to the source material', () => {
  const fixture = drawingFixture('tjusta');
  const yards = fixture.model.scenery.mappedFeatures.filter(f => f.kind === 'hardstanding');
  assert.deepEqual(yards.map(f => [f.id, f.material, f.rings.length]), [
    ['clubhouse-north-apron', 'unverified', 1], ['campus-service-hardstanding', 'unverified', 2], ['west-service-apron', 'unverified', 1],
  ]);
  assert.deepEqual(routingDrawProof(fixture).errors, []);
  const recolour = (from, to) => (course, points) => paintTiles(course, points).map(tile => ({
    ...tile, colour: tile.colour.map(call => call.colour === from ? { ...call, colour: to } : call),
  }));
  const oldColour = routingDrawProof({ ...fixture, paint: recolour(MAP_COLOURS.gravel, MAP_COLOURS.path) });
  for (const f of yards) assert.ok(oldColour.errors.includes(f.id + ': map colour missing the hardstanding footprint or its islands'));
  const lostIsland = routingDrawProof({ ...fixture, paint: (course, points) => {
    course.features.hardstandings = course.features.hardstandings.map(rings => [rings[0]]);
    return paintTiles(course, points);
  } });
  assert.deepEqual(lostIsland.errors, ['campus-service-hardstanding: map colour missing the hardstanding footprint or its islands']);
  const surfaceChange = yards[0];
  surfaceChange.material = 'asphalt';
  fixture.vectors.scenery.mappedFeatures.find(f => f.id === surfaceChange.id).material = 'asphalt';
  assert.deepEqual(routingDrawProof(fixture).errors, []);
  const wrongMaterial = routingDrawProof({ ...fixture, paint: recolour(MAP_COLOURS.road, MAP_COLOURS.gravel) });
  assert.deepEqual(wrongMaterial.errors, [surfaceChange.id + ': map colour missing the hardstanding footprint or its islands']);
});

test('Bro Hof compares actual hardstanding, waste and lake island colour and mask paths', () => {
  const fixture = drawingFixture('bro-hof-castle');
  const normal = routingDrawProof(fixture);
  assert.deepEqual(normal.errors.filter(s => !s.includes('bridge-stadium-13-east-path')), []);
  const broken = routingDrawProof({ ...fixture, paint: (course, points) => {
    course.features.hardstandings = course.features.hardstandings.filter(r => r.length === 1);
    course.features.wasteAreas = course.features.wasteAreas.map(r => [r[0]]);
    for (const w of course.features.water) w.islands = [];
    return paintTiles(course, points);
  } });
  assert.match(broken.errors.join('\n'), /castle-forecourt: map colour missing/);
  assert.match(broken.errors.join('\n'), /castle-waste-sand-04-1: map material mask missing/);
  assert.match(broken.errors.join('\n'), /lm-water-659_64-0-1: map material mask missing/);
  const map = buildMapCourse(fixture);
  const lake = fixture.vectors.water.find(w => w.innerRings?.length >= 20), key = lake.ring[0];
  const drawn = map.features.water.find(w => w.shoreKey?.first === key);
  assert.equal(drawn.islands.length, lake.innerRings.length, 'all islands, including short rings late in the list');
  fixture.vectors.drawRecordVersion = 1;
  delete fixture.vectors.holes[0].bunkers[0].id;
  assert.match(routingDrawProof(fixture).errors.join('\n'), /castle-bunker-01-1: missing or displaced detailed sand/);
});

test('real club model replacements distinguish masses from site pieces and reject a displaced mass', () => {
  const fix = drawingFixture('tjusta'), publicRoot = path.join(ROOT, 'apps/golf/public');
  const catalogue = JSON.parse(fs.readFileSync(path.join(publicRoot, 'models/map-buildings.json')));
  const record = JSON.parse(fs.readFileSync(path.join(publicRoot, catalogue.grounds.tjusta.file)));
  const receipt = JSON.parse(fs.readFileSync(path.join(publicRoot, 'models/tjusta/facilities-v1.json')));
  const args = { ground: fix.ground, map: buildMapCourse(fix), heightAtWorld: () => 1, record, receipt, publicRoot };
  const good = buildingDrawProof(args);
  assert.deepEqual(good.errors, []);
  assert.ok(good.masses.some(mass=>mass.id==='clubhouse-terrace'));
  assert.ok(good.masses.some(mass=>mass.id==='range-shelter'));
  for (const [id, top] of [['farm-silo', 33.85], ['farm-silo-mast', 36.51]]) {
    const item = record.buildings.find(b => b.id === id);
    assert.ok(good.masses.some(mass => mass.id === id));
    const highest = Math.max(...item.openMesh.vertices.map(([,y]) => y / 100 + item.openMesh.referenceLevel));
    assert.ok(Math.abs(highest - top) <= 0.01, id + ' published map geometry keeps the measured laser elevation');
  }
  assert.ok(!good.nonBuildings.includes('clubhouse-terrace'));
  const clubhouse = record.buildings.find(b => b.id === 'clubhouse');
  const moveEast = metres => {
    for (const point of clubhouse.openMesh.vertices) point[0] += metres * 100;
    for (const foot of clubhouse.feet) foot[0] += metres;
  };
  moveEast(10);
  assert.match(buildingDrawProof(args).errors.join('\n'), /clubhouse: map building differs from detailed GLB in (?=.*feet)(?=.*openMesh)/);
  moveEast(-10);
  const noGround = buildingDrawProof({ ...args, heightAtWorld: () => NaN });
  assert.ok(noGround.errors.includes('clubhouse: map building has no drawable faces at the sampled terrain heights'));

  assert.deepEqual(buildingDrawProof(args).errors, []);
  record.replaces.ids = record.replaces.ids.filter(id => id !== 'w48232863');
  assert.match(buildingDrawProof(args).errors.join('\n'), /w48232863: footprint remains/);
});

test('a club building on the map leaves out its small parts, never a wall, and a roof on posts keeps its posts', () => {
  const box = (x0, y0, z0, x1, y1, z1, colour = [1, 1, 1]) => {
    const p = (x, y, z) => [x, y, z], c = [p(x0,y0,z0), p(x1,y0,z0), p(x1,y1,z0), p(x0,y1,z0), p(x0,y0,z1), p(x1,y0,z1), p(x1,y1,z1), p(x0,y1,z1)];
    return [[0,1,2],[0,2,3],[4,6,5],[4,7,6],[0,4,5],[0,5,1],[3,2,6],[3,6,7],[0,3,7],[0,7,4],[1,5,6],[1,6,2]]
      .map(([a, b, d]) => ({ a: c[a], b: c[b], c: c[d], colour }));
  };
  const wall = box(0, 0, 0, 10, 4, 0.3), pane = box(2, 1, -0.05, 3.2, 2.4, 0.04), frame = box(1.9, 0.9, -0.1, 3.3, 2.5, 0);
  const kept = withoutDetail([...wall, ...pane, ...frame], 3);
  assert.equal(kept.length, wall.length);
  assert.ok(kept.every(t => wall.includes(t)));
  /* a piece is its welded faces: a frame joined to the wall to the millimetre stays with it */
  const joined = box(10, 0, 0, 11, 1, 0.3);
  assert.equal(withoutDetail([...wall, ...joined], 3).length, wall.length + joined.length);
  /* a post is under three metres, so a building on posts does not take mapDetailLeast */
  assert.equal(withoutDetail(box(0, 0, 0, 0.15, 2.3, 0.15), 3).length, 0);
});

test('near-play tree comparison exposes a dropped actual GPU-input buffer and accounts for low-quality stands separately', () => {
  const fix = drawingFixture('tjusta'), publicRoot = path.join(ROOT, 'apps/golf/public');
  const map = buildMapCourse({ ...fix, landcover: readTreeRaster(publicRoot, fix.meta.landcover) });
  map.mown = readTreeRaster(publicRoot, fix.meta.mownSurface);
  map.treePlacementRecord = JSON.parse(fs.readFileSync(path.join(publicRoot, 'models/map-tree-placement/tjusta.json')));
  const facility = JSON.parse(fs.readFileSync(path.join(publicRoot, 'models/tjusta/facilities-v1.json')));
  const args = { map, vectors: fix.vectors, publicRoot, facility, heightAtWorld: () => 20 };
  const proof = treeDrawProof(args);
  assert.ok(proof.mapCount > 3000 && proof.standThinned > 0);
  assert.deepEqual(proof.differences, []);
  assert.ok(Object.values(proof.byHole).every(h => h.recordSha256.length === 64 && h.mapRecordSha256 === h.recordSha256));
  const stale = treeDrawProof({ ...args, placementRecord: { ...map.treePlacementRecord, inputs: { ...proof.inputs, campus: 'previous campus before map-buildings' } } });
  assert.ok(stale.differences.length > 0);
  assert.deepEqual(treePlacementRecord(stale), map.treePlacementRecord);
  let dropped = false;
  const changed = treeDrawProof({ ...args, plant: data => {
    const buffer = plantTile(data);
    if (!dropped && buffer.length > 200 && data.node.id === 'l0/9/5') { dropped = true; return buffer.subarray(0, 0); }
    return buffer;
  } });
  assert.equal(dropped, true);
  assert.ok(changed.mapCount < proof.mapCount);
  assert.ok(changed.differences.some(d => d.mode.startsWith('detailed only')));
  assert.throws(() => treePlacementRecord(changed), /cannot resolve/);
});

test('a map tree standing in a club building away from play is recorded for omission, as the detailed player omits it', () => {
  const publicRoot = path.join(ROOT, 'apps/golf/public'), published = file => JSON.parse(fs.readFileSync(path.join(publicRoot, file), 'utf8'));
  const meta = published('courses/index.json').courses.find(c => c.slug === 'johannesberg');
  const course = published(published('courses/v2-index.json').courses.find(c => c.slug === 'johannesberg').manifest.url);
  const b = fs.readFileSync(path.join(publicRoot, meta.packUrl)), n = b.readUInt32LE(4), h = JSON.parse(b.subarray(8, 8 + n));
  const fix = { meta, geo: h.GEO, course, ground: published(course.groundManifest.url),
    vectors: JSON.parse(zlib.inflateRawSync(b.subarray(8 + n + h.HF0.bytes + h.HF1.bytes))) };
  const map = buildMapCourse({ ...fix, landcover: readTreeRaster(publicRoot, fix.meta.landcover) });
  const facility = JSON.parse(fs.readFileSync(path.join(publicRoot, 'models/johannesberg/facilities-v1.json')));
  const args = { map, vectors: fix.vectors, publicRoot, heightAtWorld: () => 20, placementRecord: null };
  const proof = treeDrawProof({ ...args, facility }), away = proof.differences.filter(d => d.hole === null);
  // the laser's returns off the grey hall's annex and the black barn's gable (roof-returns-2026-12-13.json), off the
  // range shelter's edge beside its wall (roof-returns-2026-12-14.json) and off the middle of the barn's gable, read on
  // three photo years (roof-returns-2026-12-14-gable.json): by the range, so away from every hole
  assert.deepEqual(away.map(d => d.id).sort(), ['tree-johannesberg-034648', 'tree-johannesberg-037318', 'tree-johannesberg-040976', 'tree-johannesberg-045848']);
  assert.ok(away.every(d => /^campus exclusion johannesberg-/.test(d.reason)));
  // the two beside the walls that the photo shows to be roof, the stable's near play
  const roofs = proof.differences.filter(d => ['tree-johannesberg-035254', 'tree-johannesberg-045848'].includes(d.id));
  assert.deepEqual(roofs.map(d => d.reason).sort(), ['campus exclusion johannesberg-old-stable tree-johannesberg-035254',
    'campus exclusion johannesberg-range-shelter tree-johannesberg-045848']);
  // a roof return the club's model names is left out, never seated on the open ground beside its roof
  const named = new Set(facility.facilities.flatMap(f => (f.vegetationExclusionsLocal ?? []).map(e => e.record)));
  assert.equal(named.size, 6);
  assert.ok(!proof.seats.some(s => named.has(s.id)), JSON.stringify(proof.seats.filter(s => named.has(s.id))));
  assert.deepEqual(treeDrawProof({ ...args, facility: null }).differences.filter(d => d.hole === null), []);
});

test('a measured crown the detailed planter seats moves the map tree with it instead of omitting it', () => {
  const at = [Math.fround(5.3), Math.fround(6.1)];
  const seats = [{ id: 'tree-1', tile: 't', at, seat: [6.55, 6.1] }];
  const differences = [
    { id: 'tree-1', tile: 't', hole: 1, mode: 'map only or different height/species', at, reason: 'detailed atlas gravel' },
    { id: 'tree-1', tile: 't', hole: 1, mode: 'detailed only or different height/species', at: [6.55, 6.1] },
    { id: 'tree-2', tile: 't', hole: 1, mode: 'map only or different height/species', at: [1, 2], reason: 'detailed atlas green' },
  ];
  assert.deepEqual(treePlacementRecord({ inputs: { ground: 'g' }, differences, seats }),
    { version: 1, inputs: { ground: 'g' }, exclude: { t: [[1, 2]] }, seats: { t: [[...at, 6.55, 6.1]] } });
  // a tree the detailed planter draws somewhere the map does not, unexplained by a seat
  assert.throws(() => treePlacementRecord({ inputs: {}, differences: differences.slice(1, 2) }), /cannot resolve/);
  assert.deepEqual(treePlacementRecord({ inputs: {}, differences: [] }), { version: 1, inputs: {}, exclude: {} });
});

test('release doctor counts native views and holes separately and keeps carried findings attached to their hole',()=>{
  const bounded={source:'survey.json',next:'Obtain a post-construction terrain survey.'};
  const record={reviewedOn:'2026-12-06',looked:Array.from({length:62},(_,i)=>'view-'+i),capture:{candidate:{routes:[{slug:'tjusta',holes:18}]}},
    doubts:{old:{fault:'Original glitter complaint.',disposition:{kind:'superseded',...bounded}}},
    cannotTell:{},carried:{'doubts@tjusta-h11':{sheet:'tjusta-h11',fault:'The bowl height needs a survey.',disposition:{kind:'needs-data',...bounded}}}};
  const accepted=releaseFindings('tjusta',ROOT,{review:record,ready:true,errors:[]});
  assert.match(accepted[0].text,/62 required views across 18 holes/);
  assert.deepEqual(accepted.filter(f=>f.about==='review').map(f=>[f.feature,f.status,f.blocking]),[['tjusta-h11','needs-data',false]]);
  record.carried['doubts@tjusta-h13']={sheet:'tjusta-h13',fault:'The approach crown is visibly sparse.'};
  const open=releaseFindings('tjusta',ROOT,{review:record,ready:false,errors:['tjusta-h13: actionable visual fault still blocks release']});
  assert.ok(open.some(f=>f.feature==='tjusta-h13' && f.status==='unresolved' && f.blocking));
});


test('Doctor checks the registered green before a course has a pack', () => {
  const findings = buildingFindings('tjusta').filter(f => f.about === 'green edges');
  const measured = findings.find(f => f.level === 'ok');
  assert.equal(measured.observed.length, 42);
  assert.ok(measured.observed.every(s => s.mode === 'trace'));
  assert.doesNotMatch(measured.run, /--pack/);
  assert.deepEqual(findings.filter(f => f.status === 'needs-data').map(f => f.feature),
    ['tjusta-green-03', 'tjusta-green-08', 'tjusta-green-10', 'tjusta-green-13',
      'tjusta-green-06', 'tjusta-green-11', 'tjusta-green-02', 'tjusta-green-16']);
});

test('the isolated blind room contains native hole details without prior verdicts or private source labels', async t => {
  const { copyBlindReleasePictures } = await import('./course-review-run.mjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'banvy-native-look-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const target = path.join(root, 'blind');
  fs.mkdirSync(target);
  const pictures = ['h01.jpg', 'h01-approach.jpg', 'phone.jpg', 'dated-source.png', 'verdicts.json'];
  for (const file of pictures) fs.writeFileSync(path.join(root, file), 'bytes of ' + file);
  const panels = [
    { role: 'map', file: 'phone.jpg', sha256: 'phone' },
    { role: 'photo', file: 'dated-source.png', sha256: 'photo' },
    { role: 'approach', file: 'h01-approach.jpg', sha256: 'approach' },
  ];
  copyBlindReleasePictures(root, target, { sheets: [
    { id: 'h01', file: 'h01.jpg', sha256: 'overview', panels },
    { id: 'h01-approach', file: 'h01-approach.jpg', sha256: 'approach', panels: [panels[2]] },
  ] });
  assert.deepEqual(fs.readdirSync(target).sort(), ['h01-approach.jpg', 'h01.jpg', 'native']);
  assert.deepEqual(fs.readdirSync(path.join(target, 'native')).sort(), ['h01-map.jpg', 'h01-photo.png']);
  assert.deepEqual(fs.readFileSync(path.join(target, 'native/h01-map.jpg')), fs.readFileSync(path.join(root, 'phone.jpg')));
});

test('the doctor names the missing pieces and the flight/next observation for documented source limitations', () => {
  const route = { build: 'brohofcastlebuild', slug: 'bro-hof-castle' };
  const report = fairwayEdgeAssessment(path.join(ROOT, route.build), { requireMeasured: true });
  const rows = fairwayFindings(route, report);
  assert.ok(rows.find(row => row.level === 'todo').features.includes('castle-fairway-02-1'));
  assert.ok(rows.some(row => row.level === 'ok' && row.text.includes('of 20 fairway pieces')));
  assert.ok(!rows.some(row => row.level === 'broken'), 'missing coverage appears once as actionable work');
  const piece = report.features.find(f => f.coverage === 'missing');
  piece.coverage = 'source-limited';
  piece.uncertain = [{ reason: 'Unreadable mowing in this test fixture', next: 'Inspect a clear flight', sources: ['orto-o2-2025'] }];
  const strict = fairwayFindings(route, report, { reference: true });
  const limit = strict.find(row => row.feature === piece.id);
  assert.equal(limit.status, 'needs-data');
  assert.equal(limit.blocking, true);
  assert.equal(limit.next, 'Inspect a clear flight');
  assert.deepEqual(limit.sources, ['orto-o2-2025']);
  assert.ok(!strict.find(row => row.level === 'todo').features.includes(piece.id));
});

test('a site prop spread over the ground is baked for the map piece by piece, each on its own ground', async () => {
  const { pieceGroups } = await import('./bake-map-buildings.mjs');
  const quad = (x, y0, z, w, h, colour = [1, 1, 0]) => [
    { a: [x, y0, z], b: [x + w, y0, z], c: [x + w, y0 + h, z], colour }, { a: [x, y0, z], b: [x + w, y0 + h, z], c: [x, y0 + h, z], colour }];
  /* two flags 40 m apart on ground 3 m apart: each a pole and a cloth that touch it, not welded to it */
  const flag = (x, g) => [...quad(x, g - 0.05, 0, 0.02, 0.81), ...quad(x + 0.02, g + 0.55, 0, 0.3, 0.2)];
  const groups = pieceGroups([...flag(40, 9), ...flag(0, 12)], 1);
  assert.equal(groups.length, 2, 'one record a flag, its cloth with its pole');
  assert.deepEqual(groups.map(g => Math.min(...g.flatMap(t => [t.a[1], t.b[1], t.c[1]]))), [11.95, 8.95], 'west first, each on its own foot');
  assert.equal(pieceGroups([...flag(0, 12), ...flag(0.5, 12)], 1).length, 1, 'pieces within the distance stay together');
});
