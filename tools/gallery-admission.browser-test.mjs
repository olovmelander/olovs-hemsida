import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { FLAG_CLOTH_ASSET } from '../apps/golf/src/engine/flag-cloth-asset.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const run = promisify(execFile);

test('both gallery CLIs reject real HTTP faults and retain the healthy control picture', async t => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'banvy-gallery-errors-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const pub = 'apps/golf/public';
  const buildings = JSON.parse(fs.readFileSync(path.join(root, pub, 'models/map-buildings.json')));
  const galleryInputs = ['courses/index.json', 'courses/v2-index.json', 'models/map-buildings.json',
    ...Object.values(buildings.grounds).map(entry => entry.file)];
  for (const file of galleryInputs) {
    fs.mkdirSync(path.join(tmp, pub, path.dirname(file)), { recursive: true });
    fs.copyFileSync(path.join(root, pub, file), path.join(tmp, pub, file));
  }
  const flag = '/' + FLAG_CLOTH_ASSET.path;
  const bytes = fs.readFileSync(path.join(root, 'apps/golf/public', FLAG_CLOTH_ASSET.path));
  // The small canvas exercises capture, 40 frames, the JSON report and the process exit without a course bake.
  const scene = `<link rel="icon" href="data:,"><body><canvas width="96" height="64"></canvas><script type="module">
    await fetch('/api/health');
    const cloth = await fetch(${JSON.stringify(flag)});
    const ctx = document.querySelector('canvas').getContext('2d');
    ctx.fillStyle = cloth.ok ? 'green' : 'darkgreen'; ctx.fillRect(0, 0, 96, 64);
    let frame = 0; function tick() { frame++; requestAnimationFrame(tick); } tick();
    window.V3D = {frame:()=>frame, settled:()=>true, v2Terrain:()=>({}), prepareCapture:()=>{},
      stats:{backend:'canvas-fixture'}, rendererInfo:()=>({drawCalls:1,triangles:2})};
    window.V3DMap = {state:{flight:null}, stats:()=>({frames:frame,busy:0,triangles:2,patches:1,metreTiles:1,resident:1,bytesFetched:0})};
    document.body.insertAdjacentHTML('beforeend', '<div id="boot" class="done">ready</div>');
  </script>`;
  const flags = new Map();
  const server = http.createServer((request, response) => {
    if (request.url.startsWith('/?')) return response.writeHead(200, { 'content-type': 'text/html' }).end(scene);
    const referrer = new URL(request.headers.referer || 'http://localhost/');
    const course = referrer.searchParams.get('bana'), map = referrer.searchParams.get('karta') === '1';
    if (request.url === '/api/health' && map && course === 'tjusta') return response.writeHead(500).end();
    if (request.url === flag) {
      flags.set(course, true);
      if (map || course === 'bro-hof-stadium') return response.writeHead(200).end(bytes);
    }
    response.writeHead(404).end();
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const galleries = async (tool, args) => {
    const failure = await run(process.execPath, [path.join(root, 'tools', tool), '--label', 'admission', ...args], {
      cwd: tmp, env: { ...process.env, BANVY_GPU: '0' }, timeout: 60000
    }).then(() => null, error => error);
    assert.equal(failure?.code, 1, failure?.stderr || `${tool} accepted an HTTP failure`);
  };
  await galleries('gfx-gallery.mjs', ['--base', base, '--adhoc', 'tjusta:1:tee:dag,bro-hof-stadium:1:tee:dag']);
  const out = path.join(tmp, 'tools/goldens/gfx/admission');
  const { views } = JSON.parse(fs.readFileSync(path.join(out, 'gallery.json')));
  const [broken, healthy] = views;
  assert.equal(broken.fail, 'HTTP 404 GET ' + base + flag);
  assert.deepEqual(broken.errors, [broken.fail]);
  assert.deepEqual(healthy.errors, []);
  assert.equal(healthy.fail, undefined);
  assert.deepEqual([...flags.keys()], ['tjusta', 'bro-hof-stadium']);
  for (const view of views) {
    assert.equal(view.draws, 1);
    assert.ok(fs.statSync(path.join(out, view.id + '.png')).size > 0);
  }
  await galleries('map-gallery.mjs', ['--url', base + '/', '--views', 'tjusta-h18,bro-hof-stadium-h17']);
  const mapOut = path.join(tmp, 'tools/goldens/map/admission');
  const mapViews = JSON.parse(fs.readFileSync(path.join(mapOut, 'gallery.json')));
  const faultyMap = mapViews.find(view => view.id === 'tjusta-h18');
  assert.deepEqual(faultyMap.problems, ['HTTP 500 GET ' + base + '/api/health']);
  assert.equal(faultyMap.fail, faultyMap.problems[0]);
  assert.deepEqual(mapViews.find(view => view.id === 'bro-hof-stadium-h17').problems, []);
  for (const view of mapViews) assert.ok(fs.statSync(path.join(mapOut, view.id + '.png')).size > 0);
});
