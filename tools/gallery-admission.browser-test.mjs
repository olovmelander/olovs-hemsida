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

test('the real gallery CLI returns 1 for a drawn fallback and retains the healthy control picture', async t => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'banvy-gallery-errors-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const catalogue = 'apps/golf/public/courses/index.json';
  fs.mkdirSync(path.join(tmp, path.dirname(catalogue)), { recursive: true });
  fs.copyFileSync(path.join(root, catalogue), path.join(tmp, catalogue));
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
    document.body.insertAdjacentHTML('beforeend', '<div id="boot" class="done">ready</div>');
  </script>`;
  const flags = new Map();
  const server = http.createServer((request, response) => {
    if (request.url.startsWith('/?')) return response.writeHead(200, { 'content-type': 'text/html' }).end(scene);
    if (request.url === flag) {
      const course = new URL(request.headers.referer).searchParams.get('bana');
      flags.set(course, true);
      if (course === 'bro-hof-stadium') return response.writeHead(200).end(bytes);
    }
    response.writeHead(404).end();
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const failure = await run(process.execPath, [path.join(root, 'tools/gfx-gallery.mjs'), '--base', base,
    '--label', 'admission', '--adhoc', 'tjusta:1:tee:dag,bro-hof-stadium:1:tee:dag'], {
    cwd: tmp, env: { ...process.env, BANVY_GPU: '0' }, timeout: 60000
  }).then(() => null, error => error);
  assert.equal(failure?.code, 1, failure?.stderr || 'gallery accepted the missing flag');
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
});
