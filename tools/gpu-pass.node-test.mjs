import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { DEFAULT_PORT, changedRevisions, freePort, gpuPassPlan, sharedMapEdit } from './gpu-pass.mjs';
import { courseSourceRevisions } from './course-source-revision.mjs';
import { currentLand, landInputs, publishLand } from './map-land-inputs.mjs';
import { digest } from '../packages/course-workflow/io.mjs';

const ids = plan => plan.map(s => s.id);

test('the app is rebuilt between bakes, and the checks read the last build', () => {
  const plan = gpuPassPlan();
  assert.deepEqual(ids(plan).slice(0, 7), ['build', 'water', 'build', 'tints', 'build', 'vista', 'build']);
  for (const step of plan) if (step.serves) assert(step.command.some(a => a.includes('127.0.0.1')), step.id);
  assert(plan.slice(0, 7).every(s => s.bake) && !plan.slice(7).some(s => s.bake), 'only a bake stops the run');
});

test('a late start still builds first, and a filter keeps the order', () => {
  assert.deepEqual(ids(gpuPassPlan({ from: 'vista' })).slice(0, 3), ['build', 'vista', 'build']);
  assert.deepEqual(ids(gpuPassPlan({ from: 'prepared' })).slice(0, 2), ['build', 'prepared']);
  assert.deepEqual(ids(gpuPassPlan({ steps: ['boot-lo', 'water'] })), ['water', 'boot-lo']);
  assert.throws(() => gpuPassPlan({ from: 'nothing' }), /no step/);
});

test('one course narrows the bakes and the boots', () => {
  const plan = gpuPassPlan({ only: ['bro-hof-castle'] });
  for (const id of ['water', 'tints', 'vista', 'boot-hi']) assert(plan.find(s => s.id === id).command.includes('bro-hof-castle'), id);
});

test('real galleries enumerate the affected routing and one external control, including a routing without fixed detailed views', () => {
  const list = (script, ...args) => JSON.parse(execFileSync(process.execPath, ['tools/' + script, '--list', ...args], { encoding: 'utf8' }));
  for (const [file, control] of [['gfx-gallery.mjs', 'puttom-h5-green-dag'], ['map-gallery.mjs', 'puttom-h5']]) {
    const full = list(file), scoped = list(file, '--course', 'tjusta');
    assert.ok(full.length > scoped.length && scoped.includes(control));
    assert.equal(scoped.filter(v => !v.includes('tjusta')).length, 1);
    assert.deepEqual(scoped.filter(v => v !== control), full.filter(v => v.includes('tjusta')));
    assert.throws(() => list(file, '--course', 'missing-course'), /unpublished gallery course/);
  }
  assert.ok(list('gfx-gallery.mjs', '--course', 'tortuna').includes('tortuna-h1-tee-dag'));
  const scoped = gpuPassPlan({ only: ['tjusta'] }), shared = gpuPassPlan({ only: ['tjusta'], allMapViews: true });
  for (const id of ['gallery', 'map']) assert.deepEqual(scoped.find(s => s.id === id).command.slice(-2), ['--course', 'tjusta']);
  assert.equal(shared.find(s => s.id === 'map').command.includes('--course'), false);
  const frame = 'apps/golf/src/map/map-frames.mjs';
  assert.equal(sharedMapEdit([frame], '+  tjusta: grid(...)', new Set(['tjusta'])), false);
  assert.equal(sharedMapEdit([frame], '+  another: grid(...)', new Set(['tjusta'])), true);
  assert.equal(sharedMapEdit(['apps/golf/src/map/map-paint.mjs'], '', new Set(['tjusta'])), true);
});

test('the committed preparation distinguishes one scenery change from a shared change across all 16 routings', async () => {
  const read = rel => JSON.parse(fs.readFileSync(path.resolve('apps/golf/public', rel)));
  const courses = read('courses/index.json').courses, graph = read('courses/v2-index.json').courses;
  const groundOf = slug => read(graph.find(c => c.slug === slug).manifest.url).groundManifest.sha256;
  const revisions = courseSourceRevisions(process.cwd());
  assert.deepEqual(await changedRevisions(courses, groundOf, revisions), []);
  assert.deepEqual(await changedRevisions(courses, groundOf, { ...revisions, tjusta: 'different' }), ['tjusta']);
  // The actual earlier Tjusta pack was substituted while an independent Stadium change was selected.
  const priorSha = 'cd0bbe632333ef64dc3c37a01774c9cf9dc56b4382e4a46909b2490dca2fb68f';
  const geometryChanged = courses.map(c => c.slug === 'tjusta' ? { ...c, sha256: priorSha } : c);
  assert.deepEqual(await changedRevisions(geometryChanged, groundOf, revisions, courses), ['tjusta']);
  assert.deepEqual(await changedRevisions(courses, slug => slug === 'tjusta' ? priorSha : groundOf(slug), revisions, courses), ['tjusta']);
  assert.deepEqual(await changedRevisions(courses, groundOf, revisions, courses.filter(c => c.slug !== 'tjusta')), ['tjusta']);

  assert.equal((await changedRevisions(courses, groundOf, Object.fromEntries(courses.map(c => [c.slug, 'different'])))).length, courses.length);
});

test('publishing two land rows retains unrelated grounds and stale input or output bytes refuse a cache hit', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'banvy-map-land-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = 'water.png', bytes = Buffer.from([1, 2, 3]);
  fs.writeFileSync(path.join(dir, file), bytes);
  const row = { water: { file, bytes: bytes.length, sha256: digest(bytes) } };
  const catalogFile = path.join(dir, 'catalog.json'), receiptsDir = path.join(dir, 'inputs');
  fs.writeFileSync(catalogFile, JSON.stringify({ version: 1, lod: 3, grounds: { untouched: { existing: true } } }));
  const write = id => publishLand({ catalogFile, rows: [{ id, row, inputs: id }], receiptsDir, lod: 3 });
  await Promise.all([write('a'), write('b')]);
  const published = JSON.parse(fs.readFileSync(catalogFile)).grounds;
  assert.deepEqual(published, { a: row, b: row, untouched: { existing: true } });
  const receipt = JSON.parse(fs.readFileSync(path.join(receiptsDir, 'a.json')));
  assert.ok(currentLand(dir, row, 'a', receipt));
  assert.equal(currentLand(dir, row, 'b', receipt), false);
  fs.writeFileSync(path.join(dir, file), Buffer.from([3, 2, 1]));
  assert.equal(currentLand(dir, row, 'a', receipt), false);
});

test('a replaced land input fails against its old digest; a new reference changes the receipt', t => {
  const pub = fs.mkdtempSync(path.join(os.tmpdir(), 'banvy-map-inputs-'));
  t.after(() => fs.rmSync(pub, { recursive: true, force: true }));
  const file = (url, bytes) => {
    fs.writeFileSync(path.join(pub, url), bytes);
    return { url, sha256: digest(bytes), bytes: Buffer.byteLength(bytes) };
  };
  const ground = { tiles: [] }, groundRef = file('ground.json', JSON.stringify(ground));
  const manifest = file('route.json', JSON.stringify({ groundManifest: groundRef }));
  const pack = file('pack.bin', 'old');
  const meta = { slug: 'tjusta', packUrl: pack.url, sha256: pack.sha256, bytes: pack.bytes };
  const args = { root: process.cwd(), publicRoot: pub, groundId: 'tjusta', groundRef, ground,
    entries: [{ slug: 'tjusta', manifest }], layouts: [meta] };
  const before = landInputs(args), updated = file('pack.bin', 'new');
  assert.throws(() => landInputs(args), /pack.bin: input bytes differ/);
  meta.sha256 = updated.sha256;
  assert.notEqual(landInputs(args), before);
});

test('the published land catalogue has a current input receipt and matching picture bytes on every ground', () => {
  const checked = execFileSync(process.execPath, ['tools/bake-map-land.mjs', '--check'], { encoding: 'utf8' });
  const entries = JSON.parse(fs.readFileSync('apps/golf/public/courses/v2-index.json')).courses;
  for (const id of new Set(entries.map(c => c.groundId))) assert.ok(checked.includes(id + ': map-land inputs and published pictures verified'));
});

test('a pass on its own port tells every step that port, and only that one', () => {
  const plan = gpuPassPlan({ port: 8693 });
  for (const step of plan) if (step.serves) {
    assert(step.command.some(a => a.includes('127.0.0.1:8693')), step.id);
    assert(!step.command.some(a => a.includes('127.0.0.1:8641')), step.id);
  }
});

test('a pass takes the first port nothing holds, so two sessions never share one', async t => {
  assert.equal(await freePort(DEFAULT_PORT, 5, async port => port >= DEFAULT_PORT + 2), DEFAULT_PORT + 2, 'the first two are another session\'s');
  await assert.rejects(freePort(DEFAULT_PORT, 3, async () => false), /no free port from 8641 to 8643/);
  // against a real socket: a port that is held is passed over
  const held = net.createServer();
  const port = await new Promise(resolve => held.listen(0, '127.0.0.1', () => resolve(held.address().port)));
  t.after(() => held.close());
  assert.notEqual(await freePort(port, 20), port);
});
