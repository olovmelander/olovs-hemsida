#!/usr/bin/env node
/* Does the map's HUD fit every phone? Drives each state of a hole, on phones with and
 * without a notch and on their side, in each display setting, and measures: panels on
 * panels, panels off the screen, words cut off, small targets, and what on the course
 * lies behind a panel. A phone's height says little: a notch and a home bar take over
 * 90 px, and that is where this went wrong before it was measured.
 *
 * pnpm --filter @banvy/golf build && node tools/serve.mjs apps/golf/dist 8620
 * node tools/check-map-hud.mjs [--url http://localhost:8620/] [--phone se3] [--setting left-large] [--concurrency 1] [--quality 3] [--label hud]
 * Pass --manual-card to run only the portrait browser-height and pinned-target regression,
 * and --far-card to run only the far-away note over an open measure card (412x915, 360x740,
 * a tablet's 768x1024 and a 1280x800 desk); CI runs both. The tour also ends on that note.
 *
 * Build at the root path: check-basepath leaves a build the map cannot boot from here.
 * Fails on a real clash. A question over the wheel, or a passing note over a mark on the
 * map, is by design. The full report and any failing screens go to
 * tools/goldens/map/<label>/ (ignored). */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { browserArgs, browserExecutable } from './browser-args.mjs';

const args = process.argv.slice(2);
const flag = (name, fallback) => { const i = args.indexOf(`--${name}`); return i < 0 ? fallback : args[i + 1]; };
const LABEL = flag('label', 'hud');
const OUT = path.resolve('tools/goldens/map', LABEL);
fs.mkdirSync(OUT, { recursive: true });
const BASE = flag('url', 'http://localhost:8620/');
const pageUrl = new URL(BASE);
pageUrl.searchParams.set('bana', 'veckefjarden');
pageUrl.searchParams.set('karta', '1');
pageUrl.searchParams.set('hal', '5');
const quality = flag('quality', null);
if (quality !== null) pageUrl.searchParams.set('mapquality', quality);

const PHONES = [
  ['se3', 375, 667, 0, 0], ['side-notch', 844, 390, 0, 21], ['iphone-notch', 390, 844, 59, 34], ['android-small', 360, 640, 0, 0],
  ['side-small', 667, 375, 0, 0], ['se1', 320, 568, 0, 0], ['android', 360, 800, 24, 0], ['pixel', 412, 915, 0, 0],
  ['pro-max', 430, 932, 59, 34], ['tablet', 768, 1024, 0, 0],
];
const SETTINGS = [['plain', {}], ['sun', { sun: true }], ['left-large', { left: true, large: true }], ['sun-left-large', { sun: true, left: true, large: true }]];

/* What may lie on what by design: a sheet covers the game until it is closed. */
const collect = stateName => {
  const HUD = { hole: '.map-hole', green: '.map-green', wind: '.map-wind', wheel: '.map-wheel', log: '[data-wheel-lock]:not(.map-sr)', hint: '[data-wheel-hint]', recentre: '.map-recentre', viewToggle: '[data-view-toggle]', viewMenu: '[data-view-menu]', float: '.map-float', note: '[data-locked]', same: '[data-same]', prompt: '[data-prompt]', reading: '[data-reading]', profile: '[data-profile]', legend: '[data-legend]', pending: '[data-pending-shot]', tools: '.map-tools', status: '[data-status]', sheet: '.map-sheet:not([hidden])', deskRail: '[data-desk-rail]', deskBar: '[data-desk-collapsed-bar]' };
  /* Drawn, by the browser's own reckoning: a HUD under an open sheet keeps its place
     at opacity 0 (has-sheet), and a desk's inline camera row is shown over its hidden
     attribute, so neither the attribute nor display alone says what is seen. */
  const shown = element => {
    if (!element) return false;
    const style = getComputedStyle(element);
    if (style.display === 'none' || style.visibility === 'hidden' || !element.getClientRects().length) return false;
    for (let node = element; node && node !== document.body; node = node.parentElement) {
      if (Number(getComputedStyle(node).opacity) === 0) return false;
    }
    return true;
  };
  const rects = {}, elements = {};
  for (const [name, selector] of Object.entries(HUD)) {
    const element = document.querySelector(selector);
    if (!shown(element)) continue;
    elements[name] = element;
    const box = element.getBoundingClientRect();
    rects[name] = { l: box.left, t: box.top, r: box.right, b: box.bottom };
  }
  const issues = [];
  /* Since the HUD of 22 November a phone's camera views are in Meny, not a popover. */
  if (innerWidth > innerHeight && stateName === 'menu') {
    const choices = [...document.querySelectorAll('[data-menu-views] button')].filter(shown);
    if (choices.length !== 4) issues.push('missing landscape camera choices');
    for (const choice of choices) {
      const { x, y, width, height } = choice.getBoundingClientRect();
      if (Math.min(width, height) < 44 || !choice.contains(document.elementFromPoint(x + width / 2, y + height / 2))) {
        issues.push(`unreachable landscape camera choice "${choice.textContent}"`);
      }
    }
  }
  if (innerWidth > innerHeight && stateName === 'reading+note') {
    const label = document.querySelector('[data-locked-text]');
    if (!shown(label) || !label.textContent.includes('Förra:')) issues.push('missing landscape shot confirmation with previous shot');
    else if (label.scrollHeight > label.clientHeight + 1) issues.push('clipped landscape shot confirmation height');
  }
  /* The owner's phone, 27 November: "428 km från närmaste hål" drawn over the measure
     card. Both must be up for the overlap test below to mean anything. */
  if (stateName.startsWith('far-card')) {
    if (!rects.status || !/km från närmaste hål/.test(elements.status.textContent)) issues.push('missing far-away status');
    if (!rects.reading) issues.push('missing measure card');
  }
  /* A sheet on a phone is modal, over a scrim: what it covers is by design. A desk's
     docked panel is not, and must cover nothing. */
  const modal = document.querySelector('#courseMap').classList.contains('has-sheet');
  const names = Object.keys(rects);
  for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) {
    const first = elements[names[i]], second = elements[names[j]];
    if (first.contains(second) || second.contains(first)) continue;
    if (modal && (names[i] === 'sheet' || names[j] === 'sheet')) continue;
    const a = rects[names[i]], b = rects[names[j]];
    const w = Math.min(a.r, b.r) - Math.max(a.l, b.l), h = Math.min(a.b, b.b) - Math.max(a.t, b.t);
    if (w > 1 && h > 1) issues.push(`overlap ${names[i]}/${names[j]} ${Math.round(w)}x${Math.round(h)}`);
  }
  for (const name of names) {
    const r = rects[name];
    if (r.l < -1 || r.t < -1 || r.r > innerWidth + 1 || r.b > innerHeight + 1) issues.push(`offscreen ${name} ${Math.round(r.l)},${Math.round(r.t)},${Math.round(r.r)},${Math.round(r.b)}`);
  }
  /* Words cut off & hero green distance stays largest on screen. */
  const root = document.querySelector('#courseMap');
  if (shown(root.querySelector('[data-shot-distance]')) && shown(root.querySelector('[data-green]:not(.is-on)'))) {
    const font = selector => parseFloat(getComputedStyle(root.querySelector(selector)).fontSize);
    if (font('[data-mid-number]') <= font('[data-shot-distance]')) issues.push('green yardage smaller than or equal to shot distance');
  }
  for (const element of root.querySelectorAll('b, span, small, button, p, output')) {
    if (!shown(element) || element.closest('.map-sheet[hidden]') || element.closest('.map-sr') || element.closest('.map-wheel-list')) continue;
    if (element.children.length && element.tagName !== 'BUTTON') continue;
    if (element.scrollWidth > element.clientWidth + 1 && element.clientWidth > 0) issues.push(`clipped "${(element.textContent ?? '').trim().slice(0, 24)}" ${element.clientWidth}<${element.scrollWidth}`);
  }
  /* Targets, for a finger: a desk's rail is sized for a mouse. */
  if (matchMedia('(pointer: coarse)').matches) for (const button of root.querySelectorAll('button, a, input')) {
    if (!shown(button) || button.closest('.map-sr') || button.closest('[hidden]')) continue;
    /* A switch is hit through the whole row of its label. */
    const box = (button.matches('input') && button.closest('label') || button).getBoundingClientRect();
    if (box.height < 40 || box.width < 40) issues.push(`small "${(button.getAttribute('aria-label') ?? button.textContent ?? '').trim().slice(0, 18)}" ${Math.round(box.width)}x${Math.round(box.height)}`);
  }
  /* What on the course lies behind a panel. */
  const { camera, state, course, heightAt } = V3DMap;
  const hole = course.holes[state.hole - 1];
  const screen = point => camera.project(point[0], heightAt(point[0], point[1]) * state.exaggeration, point[1]);
  const under = at => Object.entries(rects).find(([name, r]) => !(modal && name === 'sheet') && at.x > r.l && at.x < r.r && at.y > r.t && at.y < r.b)?.[0];
  if (state.mode === 'hole' && !state.atEye) {
    const marks = { pin: hole.pin, greenCentre: hole.green.c, you: state.player?.point };
    if (!state.viewMoved && !state.greenView) marks.target = state.guidance?.target;
    for (const [name, point] of Object.entries(marks)) {
      if (!point) continue;
      const at = screen(point);
      if (!Number.isFinite(at.x) || !Number.isFinite(at.y)) {
        if (name === 'target') issues.push('outside target behind camera');
        continue;
      }
      const behind = under(at);
      if (behind) issues.push(`hidden ${name} behind ${behind}`);
      else if (at.x < 0 || at.y < 0 || at.x > innerWidth || at.y > innerHeight) issues.push(`outside ${name}`);
    }
    if (state.showHazards && !state.greenView) {
      const anchors = state.hazards.map(each => under(screen(each.at))).filter(Boolean);
      if (anchors.length) issues.push(`hazard locations behind ${[...new Set(anchors)].join('+')}: ${anchors.length}/${state.hazards.length}`);
    }
  }
  const hint = rects.hint;
  const covered = hint && window.mapPillBoxes.find(box => box.l < hint.r && box.r > hint.l && box.t < hint.b && box.b > hint.t);
  if (covered) issues.push(`painted map label behind walking distance: ${covered.text}`);
  return { issues, rects };
};

/* The map declutters landmarks according to reach and priority. Capture the actual
   rounded labels, including their width, on the most recent canvas frame. */
const watchPills = context => context.addInitScript(() => {
  window.mapPillBoxes = [];
  const ctx = CanvasRenderingContext2D.prototype;
  const clear = ctx.clearRect, rounded = ctx.roundRect, write = ctx.fillText;
  ctx.clearRect = function (...args) {
    if (this.canvas.matches('.map-marks')) window.mapPillBoxes.length = 0;
    return clear.apply(this, args);
  };
  ctx.roundRect = function (x, y, w, h, ...radii) {
    if (this.canvas.matches('.map-marks')) window.mapPillBoxes.push({ l: x, t: y, r: x + w, b: y + h });
    return rounded.call(this, x, y, w, h, ...radii);
  };
  ctx.fillText = function (text, ...position) {
    const pill = this.canvas.matches('.map-marks') && window.mapPillBoxes.at(-1);
    if (pill && !pill.text) pill.text = text;
    return write.call(this, text, ...position);
  };
});
/* A real fix far from the course: Sergels torg, 444 km from Puttom's 1st and 441 km from
   Veckefjärden (the owner's phone said 428 km). */
const FAR_AWAY = [59.3326, 18.0649];

const browser = await chromium.launch({ ...browserExecutable(), args: browserArgs() });
const report = {};
const add = (phone, setting, state, found) => {
  for (const issue of found) {
    const key = issue.replace(/\s[\d,x<]+$/, '').replace(/\d+\/\d+$/, '');
    (report[key] ??= { count: 0, where: new Set(), example: issue }).count++;
    report[key].where.add(`${phone}/${setting}/${state}`);
  }
};
/* A software renderer can run one phone at a time without starving its frames. */
const CONCURRENT = Number(flag('concurrency', 4));
if (!Number.isInteger(CONCURRENT) || CONCURRENT < 1) throw new Error('--concurrency must be a positive integer');
let pending = [];
const only = flag('phone', null);
const onlySetting = flag('setting', null);
const jobs = PHONES.filter(phone => !only || phone[0] === only).flatMap(phone => SETTINGS
  .filter(([name]) => onlySetting ? name === onlySetting : name !== 'sun-left-large' || ['se1', 'side-small'].includes(phone[0]))
  .map(setting => [phone, setting]));
if (!jobs.length) throw new Error('No matching phone or display setting');
const write = () => {
  const rows = Object.entries(report).sort((a, b) => b[1].count - a[1].count).map(([key, value]) => ({ key, count: value.count, example: value.example, where: [...value.where] }));
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(rows, null, 1));
  return rows;
};

const settledOn = page => page.waitForFunction(() => { const s = globalThis.V3DMap?.stats(); return s && s.frames > 0 && s.busy === 0 && !V3DMap.state.flight && !V3DMap.state.opening; }, null, { timeout: 180000, polling: 150 });
/* A slow first frame can start the card's 12 px slide after the wait.
   Measure the controls in their resting positions. */
const restingOn = page => page.evaluate(async () => {
  const animations = document.querySelector('#courseMap').getAnimations({ subtree: true });
  await Promise.all(animations.filter(a => a.animationName === 'map-rise' || a.animationName === 'map-fall')
    .map(a => a.finished.catch(() => {})));
});
const exposedGroundOn = page => page.evaluate(() => {
  const { camera, state, heightAt } = V3DMap;
  const target = state.guidance?.target;
  const mark = target && camera.project(target[0], heightAt(...target) * state.exaggeration, target[1]);
  for (const row of [.42, .33, .52, .25]) for (const col of [.35, .5, .65]) {
    const x = Math.round(innerWidth * col), y = Math.round(innerHeight * row);
    if (!document.elementFromPoint(x, y)?.matches('.map-marks') || (mark && Math.hypot(mark.x - x, mark.y - y) < 35)) continue;
    if (camera.pick(x, y, heightAt, state.exaggeration)) return { x, y };
  }
  throw new Error('No exposed ground available for a map gesture');
});
/* Since 22 November a phone's camera views are in Meny (Hålet, Green, Ovan, Banan),
   and choosing one closes it. */
async function pickViewOn(page, view) {
  await page.click('[data-menu]');
  await page.click(`[data-menu-sheet] [data-quick-view="${view}"]`);
  await page.locator('[data-menu-sheet]').waitFor({ state: 'hidden' });
}
/* A tap that measures, then a fix far from the course while the card is open, the
   order of the owner's phone: GPS keeps sending its far fixes as the golfer measures. */
async function measureFarAway(page, touch) {
  if (await page.evaluate(() => V3DMap.state.guidance?.mode !== 'manual')) {
    const at = await exposedGroundOn(page);
    if (touch) await page.touchscreen.tap(at.x, at.y);
    else await page.mouse.click(at.x, at.y);
    await page.waitForFunction(() => V3DMap.state.guidance?.mode === 'manual');
  }
  await page.evaluate(([lat, lon]) => V3DMap.fix(lat, lon, 5), FAR_AWAY);
  await page.waitForFunction(() => {
    const note = document.querySelector('[data-status]');
    return !note.hidden && /km från närmaste hål/.test(note.textContent);
  });
}

/* The far-away note over an open measure card, on the phones the owner and most golfers
   hold, a tablet's centred column and a computer's desk. On Puttom's 1st, as the manual
   card: it boots in half Veckefjärden's time, which keeps this quick enough for CI. */
async function checkFarCard() {
  const farUrl = new URL(pageUrl);
  farUrl.searchParams.set('bana', 'puttom');
  farUrl.searchParams.set('hal', '1');
  const [setting, display] = SETTINGS.find(([name]) => name === onlySetting) ?? SETTINGS[0];
  const screens = [
    ['phone', true, [[412, 915], [360, 740], [768, 1024]]],
    ['desk', false, [[1280, 800]]],
  ];
  for (const [kind, touch, sizes] of screens) {
    const [first] = sizes;
    const context = await browser.newContext({ viewport: { width: first[0], height: first[1] }, deviceScaleFactor: touch ? 2 : 1,
      hasTouch: touch, isMobile: touch, reducedMotion: 'reduce' });
    try {
      await watchPills(context);
      await context.addInitScript(values => {
        localStorage.setItem('banvy-map-hint-v1', '1');
        localStorage.setItem('banvy-map-display-v1', JSON.stringify(values));
      }, display);
      const page = await context.newPage();
      const problems = [];
      page.on('pageerror', error => problems.push(error.message));
      await page.goto(farUrl.href, { waitUntil: 'domcontentloaded' });
      await settledOn(page);
      for (const [width, height] of sizes) {
        const label = `${kind}-${width}x${height}`;
        try {
          await page.setViewportSize({ width, height });
          await page.waitForFunction(([w, h]) => V3DMap.camera.state.width === w && V3DMap.camera.state.height === h, [width, height]);
          await settledOn(page);
          await measureFarAway(page, touch);
          await page.waitForTimeout(260);
          await restingOn(page);
          const { issues } = await page.evaluate(collect, 'far-card');
          add(kind, setting, `far-card-${width}x${height}`, issues);
          await page.screenshot({ path: path.join(OUT, `far-card-${setting}-${label}.png`) });
          console.log(`${label}: far-away note with the measure card open, ${issues.length ? issues.join('; ') : 'nothing covers anything'}`);
        } catch (error) {
          add(kind, setting, `far-card-${width}x${height}`, [`script in far card: ${String(error.message).slice(0, 60).replace(/\s+/g, ' ')}`]);
        }
      }
      if (problems.length) add(kind, setting, 'far-card', [`pageerror ${problems[0].slice(0, 90)}`]);
    } finally { await context.close(); }
  }
}

// Expanding a phone's browser bars shrinks the map even without a rotation.
// Puttom's first yellow tee is 309 m from the middle of the green; a tap just
// beside it gives a real out-of-range shot, remaining distance and a reset action.
async function checkManualCard() {
  const context = await browser.newContext({ viewport: { width: 360, height: 608 },
    hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
  try {
    const display = SETTINGS.find(([name]) => name === onlySetting)?.[1] ?? {};
    await context.addInitScript(display => {
      localStorage.setItem('banvy-map-hint-v1', '1');
      localStorage.setItem('banvy-map-display-v1', JSON.stringify(display));
    }, display);
    const page = await context.newPage();
    const url = new URL(pageUrl);
    url.searchParams.set('bana', 'puttom');
    url.searchParams.set('hal', '1');
    url.searchParams.set('runda', 'visa');
    await page.goto(url.href, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => globalThis.V3DMap?.state.guidance?.target &&
      !V3DMap.state.flight && !V3DMap.state.opening, null, { timeout: 180000 });
    const tap = await page.evaluate(() => {
      const { course, camera, state, heightAt } = V3DMap;
      const [x, z] = course.holes[0].green.c;
      const green = camera.project(x, heightAt(x, z) * state.exaggeration, z);
      return { x: Math.round(green.x) - 30, y: Math.round(green.y) + 5 };
    });
    assert.ok(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.matches('.map-marks'), tap),
      'there is exposed terrain beside the green');
    await page.touchscreen.tap(tap.x, tap.y);
    await page.waitForFunction(() => V3DMap.state.guidance?.mode === 'manual' && !V3DMap.state.guidance.reachable);
    const pinned = await page.evaluate(() => V3DMap.state.guidance.target);
    const card = page.locator('[data-reading]');
    const auto = card.locator('[data-reading-close]');
    for (const [width, height, changeClub] of [[360, 608], [320, 568], [320, 568, true], [390, 844], [360, 608]]) {
      await page.setViewportSize({ width, height });
      await page.waitForFunction(([w, h]) => V3DMap.camera.state.width === w && V3DMap.camera.state.height === h, [width, height]);
      if (changeClub) {
        await page.locator('[data-wheel-list]').press('ArrowDown');
        await card.locator('[data-club-auto]').waitFor();
      }
      const layout = await card.evaluate(el => {
        const rect = el.getBoundingClientRect();
        const dock = document.querySelector('.map-bottom').getBoundingClientRect();
        const primary = el.querySelector('.map-shot-main').getBoundingClientRect();
        const actions = [...el.querySelectorAll('button:not([hidden])')].map(button => button.getBoundingClientRect());
        const fields = ['[data-shot-title]', '[data-shot-source]', '[data-shot-distance]', '[data-shot-club]', '[data-shot-detail]'];
        const unreadable = fields.filter(selector => {
          const node = el.querySelector(selector), range = document.createRange();
          range.selectNodeContents(node);
          const boxes = [...range.getClientRects()];
          return !node.innerText.trim() || getComputedStyle(node).visibility !== 'visible' || !boxes.length ||
            boxes.some(box => box.left < rect.left - 1 || box.right > rect.right + 1 || box.top < rect.top - 1 || box.bottom > rect.bottom + 1 ||
              actions.some(action => box.left < action.right && box.right > action.left && box.top < action.bottom && box.bottom > action.top));
        });
        // This journey opened a preview. Scoring becomes available after starting a round.
        const previewScoreHidden = document.querySelector('[data-menu-score]')?.hidden === true
          && !document.querySelector('.map-tools [data-score]')?.getClientRects().length;
        const controls = document.querySelectorAll('.map-shot-actions button:not([hidden]), [data-wheel-list], [data-wheel-lock], .map-tools [data-menu]');
        const covered = [...controls].filter(button => {
          const box = button.getBoundingClientRect();
          return Math.min(box.width, box.height) < 40 || !button.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
        }).map(button => button.getAttribute('aria-label') || button.innerText);
        const overlaps = ['.map-hole', '.map-green', '.map-wheel', '[data-wheel-lock]', '.map-tools']
          .filter(selector => {
            const node = document.querySelector(selector);
            if (!node || !node.getClientRects().length) return false;
            const box = node.getBoundingClientRect();
            return Math.min(rect.right, box.right) - Math.max(rect.left, box.left) > 1 &&
              Math.min(rect.bottom, box.bottom) - Math.max(rect.top, box.top) > 1;
          });
        return { width: rect.width, height: rect.height, dockWidth: dock.width, previewScoreHidden,
          inlineAction: actions.length === 1 && actions[0].top < primary.bottom,
          inset: Math.max(Math.abs(rect.left - dock.left), Math.abs(rect.right - dock.right)), unreadable, covered, overlaps };
      });
      const label = `${width}×${height}`;
      assert.ok(layout.width > 0 && layout.width <= layout.dockWidth + 1 && layout.inset <= layout.dockWidth, `${label}: pinned card fits inside the ${Math.round(layout.dockWidth)}px bottom column (${Math.round(layout.width)}px)`);
      assert.deepEqual(layout.unreadable, [], label + ': manual reading fields fit inside their card');
      assert.deepEqual(layout.overlaps, [], label + ': card clears the rail and controls');
      assert.ok(layout.previewScoreHidden, label + ': a preview shows one start action and keeps score entry closed');
      assert.deepEqual(layout.covered, [], label + ': all controls are touch-sized and their centres accept touch');
      if (width === 360) assert.ok(layout.inlineAction, 'Rensa fits beside the main shot reading at the browser-bar height');
      assert.deepEqual(await page.evaluate(() => V3DMap.state.guidance.target), pinned, label + ': resize keeps the chosen point');
      const detail = await card.locator('[data-shot-detail]').innerText();
      assert.match(detail, /\d+ m kvar/);
      assert.match(detail, /Utanför räckvidd/);
      if (changeClub) {
        assert.match(detail, /Förslag:/);
        await card.locator('[data-club-auto]').tap();
      }
      console.log(`${label}: out-of-range manual card ${Math.round(layout.width)}×${Math.round(layout.height)}px`);
    }
    await page.locator('[data-menu]').tap();
    await page.locator('[data-quick-view="above"]').tap();
    await page.waitForFunction(() => V3DMap.state.view === 'above' && !V3DMap.state.flight);
    assert.deepEqual(await page.evaluate(() => V3DMap.state.guidance.target), pinned, 'changing the camera keeps the manual point');
    await auto.tap();
    await page.waitForFunction(() => V3DMap.state.guidance?.mode === 'auto' && V3DMap.state.guidance.target);
    assert.ok(!await auto.isVisible(), 'Rensa returns to automatic guidance');
  } finally { await context.close(); }
}
let finished = 0;
pending = jobs.slice();
const runOne = async ([[phone, width, height, top, bottom], [setting, display]]) => {
      const checkRotation = phone === 'se1' || phone === 'side-small';
      const before = Object.values(report).reduce((sum, value) => sum + value.count, 0);
      const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, permissions: ['geolocation'], geolocation: { latitude: 59.6, longitude: 17.8 } });
      await watchPills(context);
      await context.addInitScript(values => { try { localStorage.setItem('banvy-map-display-v1', JSON.stringify(values)); localStorage.setItem('banvy-map-hint-v1', '1'); } catch {} }, display);
      const page = await context.newPage();
      const problems = [];
      page.on('pageerror', e => problems.push(e.message));
      const cdp = await context.newCDPSession(page);
      if (top || bottom) await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top, left: 0, bottom, right: 0 } }).catch(() => {});
      const settled = () => settledOn(page);
      let lastStep = 'boot';
      const record = async state => {
        lastStep = state;
        await page.waitForTimeout(260);
        await restingOn(page);
        const { issues } = await page.evaluate(collect, state);
        add(phone, setting, state, issues);
        if (issues.some(each => each.startsWith('overlap') || each.startsWith('offscreen') || each.startsWith('clipped')) && setting !== 'sun') await page.screenshot({ path: path.join(OUT, `${phone}-${setting}-${state}.png`) }).catch(() => {});
      };
      const rotate = async (w, h) => {
        await page.setViewportSize({ width: w, height: h });
        await page.waitForFunction(([w, h]) => V3DMap.camera.state.width === w && V3DMap.camera.state.height === h, [w, h]);
        await settled();
      };
      const exposedGround = () => exposedGroundOn(page);
      const stand = async share => {
        const point = await page.evaluate(t => { const h = V3DMap.course.holes[V3DMap.state.hole - 1]; const [a, b] = [h.line[0], h.green.c]; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }, share);
        await page.evaluate(([x, z]) => {
          const { origin, mPerLon } = V3DMap.course.geo;
          let latitude = origin.lat, longitude = origin.lon;
          for (let i = 0; i < 40; i++) { const at = V3DMap.worldOf(latitude, longitude); longitude += (x - at[0]) / mPerLon; latitude -= (z - at[1]) / 111320; }
          V3DMap.fix(latitude, longitude, 5);
        }, point);
        await page.waitForTimeout(200);
      };
      const hold = async () => {
        await page.evaluate(() => V3DMap.refix());
        await page.locator('[data-wheel-lock]').tap();
        await page.waitForTimeout(220);
      };
      const pickView = view => pickViewOn(page, view);
      try {
        await page.goto(pageUrl.href, { waitUntil: 'domcontentloaded' });
        await settled();
        await record('idle');
        if (checkRotation) {
          await page.waitForFunction(() => V3DMap.state.guidance?.mode === 'auto' && V3DMap.state.guidance.status !== 'loading');
          if (!await page.evaluate(() => Boolean(V3DMap.state.guidance.target))) add(phone, setting, 'idle', ['missing automatic tee target on hole 5']);
          await rotate(height, width);
          await record('automatic-rotated');
          await rotate(width, height);
        }
        await page.locator('[data-menu]').focus();
        await page.keyboard.press('Enter');
        await page.keyboard.press('Shift+Tab');
        const tabInside = () => page.evaluate(() => Boolean(document.activeElement.closest('[role="dialog"][aria-modal="true"]')));
        if (!await tabInside()) add(phone, setting, 'menu', ['focus escaped the sheet going backwards']);
        await page.keyboard.press('Tab');
        if (!await tabInside()) add(phone, setting, 'menu', ['focus escaped the sheet going forwards']);
        await page.keyboard.press('Escape');
        if (!await page.locator('[data-menu]').evaluate(button => button === document.activeElement)) add(phone, setting, 'menu', ['focus did not return to the menu']);
        await page.click('[data-menu]');
        await page.locator('[data-menu-sheet]').waitFor();
        await record('menu');
        await page.click('[data-menu-sheet] [data-close]');
        await page.locator('[data-menu-sheet]').waitFor({ state: 'hidden' });
        await stand(0.12);
        await settled();
        await record('gps');
        await hold();
        await record('locked-note');
        await hold();
        await record('same-spot');
        await page.click('[data-same-shot]').catch(() => {});
        await page.waitForTimeout(200);
        await stand(0.5);
        await settled();
        await page.evaluate(() => { document.querySelector('[data-locked]').hidden = true; });
        const recordWalk = async name => {
          await record(name);
          const hint = page.locator('[data-wheel-hint]');
          if (!await hint.isVisible() || !(await hint.locator('[data-hint-note]').innerText()).trim() || !/\d+ m/.test(await hint.innerText())) {
            add(phone, setting, name, ['missing walking distance or club in the shot card']);
          }
        };
        await recordWalk('walking');
        if (checkRotation) {
          await rotate(height, width);
          await stand(0.5);
          await settled();
          await recordWalk('walking-rotated');
          await rotate(width, height);
        }
        await page.locator('.map-marks').tap({ position: await exposedGround() });
        await page.waitForFunction(() => V3DMap.state.guidance?.mode === 'manual');
        await record('reading');
        if (checkRotation) {
          const target = () => page.evaluate(() => V3DMap.state.guidance?.target);
          const pinned = await target();
          await rotate(height, width);
          await record('reading-rotated');
          if (!pinned || JSON.stringify(await target()) !== JSON.stringify(pinned)) add(phone, setting, 'reading-rotated', ['rotation lost the pinned target']);
          await rotate(width, height);
        }
        await hold();
        await record('reading+note');
        await page.locator('[data-reading-close]').click().catch(() => {});
        await page.evaluate(() => { document.querySelector('[data-locked]').hidden = true; });
        const box = await exposedGround();
        await page.mouse.move(box.x, box.y);
        await page.mouse.down();
        await page.mouse.move(box.x + 40, box.y + 30, { steps: 4 });
        await page.mouse.up();
        await page.waitForTimeout(300);
        await record('moved-view');
        if (checkRotation) {
          const pan = () => page.evaluate(() => {
            const { x, z, bearing, tilt, distance } = V3DMap.camera.state;
            return [V3DMap.state.viewMoved, x, z, bearing, tilt, distance];
          });
          const beforeRotation = await pan();
          await rotate(height, width);
          if (!beforeRotation[0] || JSON.stringify(await pan()) !== JSON.stringify(beforeRotation)) add(phone, setting, 'pan-rotated', ['rotation reset the panned camera']);
          await rotate(width, height);
        }
        await pickView('hole');
        await settled();
        const green = await page.evaluate(() => V3DMap.course.holes[V3DMap.state.hole - 1].green.c);
        await page.evaluate(([x, z]) => {
          const { origin, mPerLon } = V3DMap.course.geo;
          let latitude = origin.lat, longitude = origin.lon;
          for (let i = 0; i < 40; i++) { const at = V3DMap.worldOf(latitude, longitude); longitude += (x - at[0]) / mPerLon; latitude -= (z - at[1]) / 111320; }
          V3DMap.fix(latitude, longitude, 5);
        }, green);
        await page.waitForTimeout(900);
        await settled();
        await record('on-green');
        await hold();
        await record('putts-prompt');
        await page.click('[data-putts-key="2"]').catch(() => {});
        await record('hole-note');
        await page.evaluate(() => { document.querySelector('[data-locked]').hidden = true; });
        await pickView('green');
        await settled();
        await page.waitForTimeout(400);
        await record('green-view');
        await pickView('above');
        await settled();
        await record('above-view');
        await pickView('hole');
        /* Browsing ahead asks nothing (the preview of 22 November): playing on from a hole
           left unscored is what asks for its score. */
        const playNext = async () => {
          await page.click('[data-next]');
          await settled();
          await page.click('[data-hole-text]');
          await page.click('[data-play-hole]');
          await settled();
        };
        await playNext();
        await playNext();
        await page.locator('[data-prompt]').waitFor();
        await record('score-prompt');
        await page.locator('[data-prompt-close]').click().catch(() => {});
        await pickView('course');
        await settled();
        await record('overview');
        await page.evaluate(() => V3DMap.fix(62.5, 18, 5));
        await page.waitForTimeout(120);
        await record('far-status');
        await pickView('hole');
        await settled();
        await measureFarAway(page, true);
        await record('far-card');
      } catch (error) {
        const seen = await page.evaluate(() => { const s = globalThis.V3DMap?.stats(); return s ? { frames: s.frames, busy: s.busy, flight: Boolean(V3DMap.state.flight), opening: V3DMap.state.opening } : null; }).catch(() => null);
        add(phone, setting, 'script', [`script after ${lastStep}: ${String(error.message).slice(0, 60).replace(/\s+/g, ' ')} ${JSON.stringify(seen)}`]);
      }
      if (problems.length) add(phone, setting, 'page', [`pageerror ${problems[0].slice(0, 90)}`]);
      await context.close();
      write();
      console.log('done', ++finished, 'of', jobs.length, phone, setting, 'new issues', Object.values(report).reduce((sum, value) => sum + value.count, 0) - before);
};
try {
  const manualCard = args.includes('--manual-card'), farCard = args.includes('--far-card');
  const everything = !manualCard && !farCard;
  if (manualCard || (everything && !only && !onlySetting)) await checkManualCard();
  if (farCard || (everything && !only)) await checkFarCard();
  if (everything) await Promise.all(Array.from({ length: CONCURRENT }, async () => { while (jobs.length > finished + 0 && pending.length) await runOne(pending.shift()); }));
} finally { await browser.close(); }
const rows = write();
for (const row of rows) console.log(String(row.count).padStart(4), row.example.slice(0, 80), '|', row.where.slice(0, 3).join(' '));
/* The clashes that fail it. The rest is reported for reading. */
const BY_DESIGN = /overlap (prompt|same)\/(prompt|same)/;
const clashes = rows.filter(row => /^(overlap|offscreen|clipped|script|pageerror|small|focus|rotation|unreachable landscape camera choice|painted map label behind walking distance|shot distance smaller|missing (landscape|walking distance|automatic tee target|far-away status|measure card)|outside target|hidden target behind (hole|green|wind|wheel|log|reading|profile|viewToggle|tools|sheet)|hidden (pin|greenCentre) behind (hole|viewToggle|tools|sheet))/.test(row.example) && !BY_DESIGN.test(row.example));
console.log(clashes.length ? `${clashes.length} kinds of clash` : 'the HUD fits every phone measured');
process.exitCode = clashes.length ? 1 : 0;
