import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { createMapFrame } from '../../apps/golf/src/map/map-frames.mjs';
import { browserArgs, browserExecutable } from '../browser-args.mjs';
import { sha256 } from './crown-groups.mjs';

// The optional browser pass uses the same ground metres as the source panels.
// Require the requested manifest to have been loaded by the player itself.
export async function captureNearTreeViews(ctx, publicRoot, base, sites, dir) {
  const read = (ref) => JSON.parse(fs.readFileSync(path.join(publicRoot, ref)));
  const index = read('courses/v2-index.json');
  const browser = await chromium.launch({ ...browserExecutable(), args: browserArgs() });
  try {
    for (const slug of new Set(sites.map((s) => s.course))) {
      const course = read(index.courses.find((c) => c.slug === slug).manifest.url);
      const ref = course.groundManifest,
        ground = read(ref.url);
      const frame = createMapFrame(ctx.groundId, ground.frame),
        origin = ground.frame.origin;
      const selected = sites.filter((s) => s.course === slug);
      for (const mode of ['map', 'detailed']) {
        const page = await browser.newPage({ viewport: { width: 720, height: 720 }, serviceWorkers: 'block' });
        page.setDefaultTimeout(90000);
        const url = new URL(base);
        url.search = new URLSearchParams({
          bana: slug,
          hal: String(selected[0].hole),
          karta: mode === 'map' ? '1' : '0',
          startup: '0',
          ren: '1',
          ljus: 'dag',
          q: 'hi',
          qualitylock: '1'
        });
        const manifest = page.waitForResponse((r) => new URL(r.url()).pathname.endsWith('/' + ref.url) && r.ok());
        const [, response] = await Promise.all([page.goto(url.href, { waitUntil: 'domcontentloaded' }), manifest]);
        if (sha256(await response.body()) !== ref.sha256) throw Error(slug + ' served a different ground');
        await page.waitForFunction(
          (mode) => {
            const boot = document.getElementById('boot');
            const ready = mode === 'map' ? window.V3DMap?.stats().frames > 1 : window.V3D?.harness;
            return ready && (!boot || (boot.classList.contains('done') && Number(getComputedStyle(boot).opacity) === 0));
          },
          mode
        );
        for (const site of selected) {
          const x = site.easting - origin.easting,
            z = origin.northing - site.northing;
          const pack = frame.toPack(x, z),
            eye = frame.toPack(x, z + 3);
          const start = await page.evaluate(
            ({ mode, hole, x, z, pack, eye }) => {
              if (mode === 'map') {
                const frame = V3DMap.stats().frames;
                if (V3DMap.state.hole !== hole) V3DMap.goHole(hole, { fly: false });
                const { state, camera, heightAt, invalidate } = V3DMap;
                state.flight = null;
                state.follow = false;
                Object.assign(camera.state, {
                  x,
                  z,
                  y: heightAt(x, z) * state.exaggeration,
                  distance: 93,
                  tilt: 0.033,
                  bearing: 0,
                  atEyeLevel: false
                });
                camera.update();
                invalidate();
                return frame;
              }
              const frame = V3D.frame();
              V3D.goHole(hole, true, true);
              V3D.setView(eye[0], V3D.probeH(...eye) + 93, eye[1], pack[0], V3D.probeH(...pack), pack[1]);
              return frame;
            },
            { mode, hole: site.hole, x, z, pack, eye }
          );
          if (mode === 'map') {
            await page.waitForFunction((n) => V3DMap.stats().frames > n && !V3DMap.stats().busy, start);
          } else {
            await page.waitForFunction(
              (n) => V3D.frame() >= n + 4 && V3D.settled() && !V3D.v2Terrain().adapter?.stream?.loadingTiles,
              start
            );
            await page.evaluate(() => V3D.prepareCapture());
          }
          const file = site.signature + '-' + mode + '.png';
          await page.screenshot({ path: path.join(dir, file) });
          (site.captures ??= {})[mode === 'map' ? 'Lätt 3D' : 'Detaljerad 3D'] = file;
        }
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }
}
