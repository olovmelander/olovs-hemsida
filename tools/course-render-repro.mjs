#!/usr/bin/env node
// Repeat the scoped approach and the same tree's ground and overhead controls.
// The observer is Three's public development hook. Only the selected instance's
// crown is moved for the second exposure. Trunk, other trees and camera stay put.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { chromium } from 'playwright-core';
import { browserArgs, browserExecutable, GPU } from './browser-args.mjs';
import { TJUSTA_13_PINES } from './course-render-coverage.mjs';

const args = process.argv.slice(2);
const arg = (key) => (args.includes(key) ? args[args.indexOf(key) + 1] : null);
const out = arg('--out'),
  base = arg('--base');
if (!GPU || !base || !out)
  throw Error('BANVY_GPU=1 node tools/course-render-repro.mjs --base <served url> --out <new private directory>');
if (fs.existsSync(out) && fs.readdirSync(out).length)
  throw Error('preserve previous captures: choose an empty output directory');
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ ...browserExecutable(), args: browserArgs() });
const files = {},
  observations = [];
const write = (file, bytes) => {
  fs.writeFileSync(path.join(out, file), bytes);
  files[file] = createHash('sha256').update(bytes).digest('hex');
};
const shots = {
  ground: [
    [-300, 1.7, 740],
    [-263.45, 8, 737.77]
  ],
  approach: [
    [-300, 15, 740],
    [-263.45, 8, 737.77]
  ],
  overhead: [
    [-262, 45, 742],
    [-263.45, 0, 737.77]
  ],
  side: [
    [-230, 15, 730],
    [-263.45, 8, 737.77]
  ],
  ditch: [
    [-494.5, 15, 599.1],
    [-542.98, 1.5, 611.35]
  ]
};
async function settled(p) {
  const start = await p.evaluate(() => V3D.frame());
  await p.waitForFunction(
    (f) => V3D.frame() >= f + 20 && V3D.settled() && !(V3D.v2Terrain().adapter?.stream?.loadingTiles ?? 0),
    start,
    { polling: 25 }
  );
  await p.evaluate(() => V3D.prepareCapture());
}
async function boot(slug, hole, params = '') {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, serviceWorkers: 'block' });
  page.setDefaultTimeout(180000);
  await page.addInitScript(() => {
    const hub = new EventTarget();
    window.__THREE_DEVTOOLS__ = hub;
    window.reviewScenes = [];
    hub.addEventListener('observe', (e) => {
      if (e.detail?.isScene) window.reviewScenes.push(e.detail);
    });
  });
  const url = new URL(base);
  url.search = new URLSearchParams({
    bana: slug,
    karta: '0',
    hal: hole,
    vy: 'tee',
    ljus: 'dag',
    q: 'hi',
    qualitylock: '1',
    det: '1',
    aa: 'traa',
    ren: '1',
    ...Object.fromEntries(new URLSearchParams(params))
  });
  await page.goto(url.href);
  await page.waitForSelector('#boot.done');
  return page;
}
async function pose(p, hole, view) {
  await p.evaluate(
    ([hole, [[x, y, z], [lx, ly, lz]]]) => {
      V3D.goHole(hole, true, true);
      V3D.setView(x, V3D.probeH(x, z) + y, z, lx, V3D.probeH(lx, lz) + ly, lz);
    },
    [hole, view]
  );
  await settled(p);
}
async function snap(p, id) {
  const jpg = await p.locator('body > canvas').screenshot({ type: 'png' });
  write(id + '.png', jpg);
  return jpg;
}
async function hideTarget(p, [x, z], quiet) {
  return p.evaluate(
    ([x, z, quiet]) => {
      const v = V3D.treeNear(1, x, z, 0, 0);
      if (!v || Math.hypot(v.x - x, v.z - z) > 0.25 || v.key !== 'tall')
        throw Error('the measured pine is absent or displaced');
      const changed = [];
      for (const scene of window.reviewScenes)
        scene.traverse((m) => {
          if (!m.isInstancedMesh || !m.visible || !m.name.includes('-crown-')) return;
          const att = m.instanceMatrix,
            a = att.array;
          for (let i = 0; i < m.count; i++) {
            const offset = i * 16;
            if (Math.hypot(a[offset + 12] - x, a[offset + 14] - z) > 0.28) continue;
            changed.push([m.name, i]);
            if (quiet) {
              (window.reviewSlots ??= []).push([att, offset + 13, a[offset + 13]]);
              a[offset + 13] -= 1000;
              att.addUpdateRange?.(offset + 13, 1);
              att.needsUpdate = true;
            }
          }
        });
      const pixels = Array.from({ length: 9 }, (_, i) =>
        V3D.project(v.x + ((i % 3) - 1) * v.radius * 0.75, v.y + v.height * (0.5 + Math.floor(i / 3) * 0.25), v.z)
      );
      return { tree: v, changed, pixels, cam: V3D.camInfo() };
    },
    [x, z, quiet]
  );
}
async function restore(p) {
  await p.evaluate(() => {
    for (const [a, i, y] of window.reviewSlots ?? []) {
      a.array[i] = y;
      a.addUpdateRange?.(i, 1);
      a.needsUpdate = true;
    }
    window.reviewSlots = [];
  });
  await settled(p);
}
function alongShot(line, distance) {
  for (let i = line.length - 1; i > 0; i--) {
    const a = line[i],
      b = line[i - 1],
      run = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (distance <= run) return [a[0] + ((b[0] - a[0]) * distance) / run, a[1] + ((b[1] - a[1]) * distance) / run];
    distance -= run;
  }
  return line[0];
}
async function broControl() {
  const p = await boot('bro-hof-stadium', 17);
  await p.evaluate(() => {
    V3D.goHole(17, true, true);
    V3D.setCam('green', true);
  });
  await settled(p);
  await snap(p, 'bro-h17-island');
  observations.push({ view: 'bro-h17-island', camera: await p.evaluate(() => V3D.camInfo()) });
  const t = await p.evaluate(() => {
    const h = V3D.HOLES[16],
      pin = h.green.c;
    return V3D.treeNear(1, ...pin, 18, 12);
  });
  if (!t) throw Error('missing measured Scots pine control near Stadium 17');
  const [x, z] = [t.x, t.z];
  for (const [name, y] of [
    ['ground', 1.7],
    ['approach', 15],
    ['overhead', 45]
  ]) {
    const rel = await p.evaluate(() => V3D.HOLES[16].green.c),
      dx = rel[0] - x,
      dz = rel[1] - z,
      len = Math.hypot(dx, dz);
    const view =
      name === 'overhead'
        ? [
            [x - 3, y, z + 6],
            [x, 0, z]
          ]
        : [
            [x + (24 * dx) / len, y, z + (24 * dz) / len],
            [x, 8, z]
          ];
    await pose(p, 17, view);
    const info = await hideTarget(p, [x, z], false);
    await snap(p, name);
    await settled(p);
    await snap(p, name + '-repeat');
    const hidden = await hideTarget(p, [x, z], true);
    await settled(p);
    await snap(p, name + '-without-crown');
    await restore(p);
    observations.push({ view: name, ...info, removed: hidden.changed });
  }
  await p.close();
}
const start = Date.now();
try {
  if (arg('--original-approach')) {
    const p = await boot('tjusta', 13);
    const line = await p.evaluate(() => V3D.strategyCheck(13).line);
    const pin = line.at(-1),
      length = line
        .slice(1)
        .reduce((total, point, i) => total + Math.hypot(point[0] - line[i][0], point[1] - line[i][1]), 0);
    for (const [suffix, reach] of [
      ['recorded', length * 0.2 + 24],
      ['current', Math.min(80, length * 0.2 + 24)]
    ]) {
      const cam = alongShot(line, reach),
        view = [
          [cam[0], 15, cam[1]],
          [pin[0], 1.5, pin[1]]
        ];
      await pose(p, 13, view);
      for (const [label, target] of [
        ['west-pine', TJUSTA_13_PINES.west],
        ['east-pine', TJUSTA_13_PINES.east]
      ]) {
        const name = suffix + '-' + label;
        const info = await hideTarget(p, target, false);
        await snap(p, name);
        await settled(p);
        await snap(p, name + '-repeat');
        const hidden = await hideTarget(p, target, true);
        await settled(p);
        await snap(p, name + '-without-crown');
        await restore(p);
        observations.push({ view: name, ...info, removed: hidden.changed, shot: line, reach });
      }
    }
    await p.close();
  } else if (arg('--ground') === 'bro-hof') await broControl();
  else {
    const pine = await boot('tjusta', 13);
    for (const name of ['ground', 'approach', 'overhead', 'side']) {
      await pose(pine, 13, shots[name]);
      const report = await hideTarget(pine, TJUSTA_13_PINES.east, false);
      await snap(pine, name);
      await settled(pine);
      await snap(pine, name + '-repeat');
      const hidden = await hideTarget(pine, TJUSTA_13_PINES.east, true);
      await settled(pine);
      await snap(pine, name + '-without-crown');
      await restore(pine);
      observations.push({ view: name, ...report, removed: hidden.changed });
    }
    await pine.close();
    for (const [name, params] of [
      ['draped', ''],
      ['undraped', 'ditchdrape=0']
    ]) {
      const p = await boot('tjusta', 12, params);
      await pose(p, 12, shots.ditch);
      await snap(p, 'ditch-' + name);
      observations.push({ view: 'ditch-' + name, camera: await p.evaluate(() => V3D.camInfo()) });
      if (name === 'draped') {
        // The first 24 m of w293867846 at the fifteenth are turf on all four
        // source flights. Sample the interior at 1 m intervals in the fixed camera.
        const start = [669317.68 - 669130.5, 6611250.5 - 6610804.29];
        const end = [669341.202 - 669130.5, 6611250.5 - 6610809.057];
        const x = (start[0] + end[0]) / 2, z = (start[1] + end[1]) / 2;
        await pose(p, 15, [[x, 36, z + 3], [x, 0, z]]);
        const stations = await p.evaluate(([a, b]) => Array.from({length: 19}, (_, index) => {
          const fraction = (index + 3) / Math.hypot(b[0] - a[0], b[1] - a[1]);
          const x = a[0] + fraction * (b[0] - a[0]), z = a[1] + fraction * (b[1] - a[1]);
          const pixel = V3D.project(x, V3D.probeH(x, z), z);
          if (!pixel.visible) throw Error('hole 15 dry crossing misses the camera');
          return {x: Math.round(pixel.x), y: Math.round(pixel.y)};
        }), [start, end]);
        await snap(p, 'dry-crossing-15');
        observations.push({view: 'dry-crossing-15', stations, camera: await p.evaluate(() => V3D.camInfo())});
      }
      await p.close();
    }
  }
} finally {
  await browser.close();
  fs.writeFileSync(
    path.join(out, 'reproduction.json'),
    JSON.stringify({ base, shots, seconds: Math.round((Date.now() - start) / 1000), observations, files }, null, 2) +
      '\n'
  );
}
