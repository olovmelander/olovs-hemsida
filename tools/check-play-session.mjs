/* Exercise the rendered simulator, including real course terrain, golfer animation
   and the same physics callback that commits regular shots. No GPS permission. */
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { browserArgs, browserExecutable, GPU } from './browser-args.mjs';

const base = process.argv[2] || 'http://127.0.0.1:5173';
// Both course launches submit a real frame. Keep that work small on CI's
// software adapter, then exercise the full phone and desktop sizes below.
const bootViewport = { width: 390, height: GPU ? 844 : 320 };
const browser = await chromium.launch({ ...browserExecutable(),
  args: browserArgs() });
try {
  const page = await browser.newPage({ viewport: bootViewport, deviceScaleFactor: 1,
    hasTouch: true, reducedMotion: 'reduce' });
  page.setDefaultTimeout(120_000);
  const errors = [];
  page.on('pageerror', e => { errors.push(e.message); console.error(e.message); });
  const { courses } = await (await fetch(new URL('courses/index.json', base))).json();
  const slug = courses[0].slug;
  const url = new URL('?karta=0&spela=1&hal=1&q=lo&sim=ny', base);
  const setupUrl = new URL(`#klubb/${slug}?bana=${slug}&lage=spela`, base);
  page.on('console', message => { if (message.type() === 'error' && message.text().startsWith('Spela:')) console.error(message.text()); });
  const ready = async () => {
    const state = () => page.evaluate(() => ({ boot: document.querySelector('#bmsg')?.innerText?.trim(),
      game: window.BANVY_PLAY?.state().state, banner: document.querySelector('.pl-banner')?.textContent }));
    const progress = setInterval(() => { void state().then(s => console.log('Waiting for address', s), () => {}); }, 30_000);
    try {
      await page.waitForFunction(() => window.BANVY_PLAY?.state().state === 'address' ||
        document.getElementById('bmsg')?.getAttribute('role') === 'alert', null, { polling: 350, timeout: 360_000 });
      const status = await state();
      if (status.game !== 'address') throw new Error(status.boot || 'Simulator failed to open');
    } catch (error) {
      console.error(await state());
      throw error;
    } finally { clearInterval(progress); }
  };
  const model = () => page.evaluate(() => {
    const p = window.BANVY_PLAY.state();
    return { hole: p.hole, ball: p.ball, lie: p.lie, yaw: p.yaw, club: p.club, setup: p.setup,
      target: p.targetDist, strokes: p.strokes, id: p.round.id, card: p.round.holes[p.hole], practice: p.practice };
  });
  const scored = p => ({ ...p, practice: null });
  const playStroke = async power => {
    await page.evaluate(power => {
      const game = window.BANVY_PLAY;
      game.swing({ power, face: 0, path: 0 });
      // Deterministically run the normal update loop; software GPU speed varies.
      for (let i = 0; i < 3200 && game.state().state !== 'address'; i++) game.update(1 / 45);
    }, power);
    await ready();
  };
  await page.route('**/models/golfer/golfer.json', route => route.fulfill({ status: 503, body: 'Unavailable' }));
  await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  const failure = page.getByRole('dialog', { name: 'Golfaren kunde inte laddas' });
  await failure.waitFor({ timeout: 360_000 });
  await failure.getByRole('link', { name: 'Till klubbsidan' }).waitFor();
  await failure.getByRole('link', { name: 'Alla klubbar' }).waitFor();
  const retry = failure.getByRole('button', { name: 'Försök igen' });
  assert.ok(await retry.evaluate(el => el === document.activeElement));
  const loadedCourse = await page.evaluate(() => performance.timeOrigin);
  await page.unroute('**/models/golfer/golfer.json');
  await retry.click();
  await ready();
  assert.equal(new URL(page.url()).searchParams.get('bana'), slug);
  assert.equal(await page.evaluate(() => performance.timeOrigin), loadedCourse);
  const stopSoftwareDrawing = async () => {
    if (GPU) return;
    // A real frame, golfer and ground have loaded. Keep the live simulator's
    // clock, physics and input running, without drawing trees for every DOM
    // interaction on the software adapter.
    await page.evaluate(async () => {
      await V3D.harness().renderer.setAnimationLoop(null);
      let previous = performance.now();
      function tick(now) {
        window.BANVY_PLAY.update(Math.min(.1, Math.max(0, now - previous) / 1000));
        previous = now;
        requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });
  };
  await stopSoftwareDrawing();
  console.log('Simulator loaded.');
  const mapKeys = () => page.evaluate(() => Object.entries(localStorage).filter(([k]) => k.startsWith('banvy-map-') || k.startsWith('banvy:round')));
  const gpsBefore = await mapKeys();
  // From the aim/club buttons to the swing, the active controls must receive the contact.
  for (const [width, height] of [[320,568], [390,844], [568,320], [667,375], [844,390], [1366,768], [1440,900]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const errors = await page.evaluate(() => {
      const issues = [];
      const mapToggle = document.querySelector('[data-map-toggle]');
      const toggleVisible = Boolean(mapToggle && mapToggle.getBoundingClientRect().width > 0 && getComputedStyle(mapToggle).display !== 'none');
      if (toggleVisible) {
        const r = mapToggle.getBoundingClientRect();
        if (r.left < 0 || r.top < 0 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1 ||
            !mapToggle.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))) {
          issues.push('map-toggle unreachable');
        }
        mapToggle.click();
      }
      const map = document.querySelector('.pl-map-size');
      for (let size = 0; size < 2; size++) {
        for (const method of ['tap', 'drag']) {
          document.querySelector(`[data-swing-method="${method}"]`).click();
          for (const selector of ['[data-menu]', '.pl-map-size', '[data-club="1"]', '[data-setup]', method === 'tap' ? '.pl-tap' : '.pl-pad',
            '[data-swing-method=drag]', '[data-swing-method=tap]']) {
            const el = document.querySelector(selector), r = el.getBoundingClientRect();
            if (r.left < 0 || r.top < 0 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1 ||
                !el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))) issues.push(method + ' ' + selector + ' unreachable');
          }
          const swing = document.querySelector('.pl-swing').getBoundingClientRect();
          for (const selector of ['.pl-cond', '.pl-map', '.pl-dock']) {
            const el = document.querySelector(selector);
            if (!el || getComputedStyle(el).display === 'none') continue;
            const r = el.getBoundingClientRect();
            if (Math.min(r.right, swing.right) - Math.max(r.left, swing.left) > 1 &&
                Math.min(r.bottom, swing.bottom) - Math.max(r.top, swing.top) > 1) issues.push(method + ' ' + selector + ' overlaps swing');
          }
        }
        map.click();
      }
      if (toggleVisible) mapToggle.click();
      return issues;
    });
    assert.deepEqual(errors, [], 'Simulator HUD at ' + width + '×' + height);
    console.log('Controls passed at', width, '×', height);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  console.log('Viewport controls passed.');
  await page.locator('[data-menu]').tap();
  assert.ok(await page.getByRole('dialog', { name: courses[0].name }).isVisible());
  console.log('Simulator menu opened.');
  const menu = page.locator('dialog.pl-sheet[open]');
  await menu.getByRole('tab', { name: 'Scorekort' }).click();
  await page.goBack();
  await menu.waitFor({ state: 'hidden' });
  assert.ok(await page.locator('[data-menu]').evaluate(el => el === document.activeElement));
  await page.goForward();
  await menu.getByRole('tab', { name: 'Scorekort', selected: true }).waitFor();
  await menu.getByRole('tab', { name: 'Spelet' }).click();
  await page.locator('[data-end]').click();
  assert.ok(await page.getByRole('dialog', { name: 'Avsluta rundan?' }).isVisible());
  assert.ok(await page.locator('[data-cancel-end]').evaluate(el => el === document.activeElement));
  await page.keyboard.press('Escape');
  await page.keyboard.press('Tab');
  assert.ok(await page.locator('dialog.pl-sheet[open]').evaluate(el => el.contains(document.activeElement)));
  await page.keyboard.press('Shift+Tab');
  assert.ok(await page.locator('[data-end]').evaluate(el => el === document.activeElement));
  await page.keyboard.press('Escape');
  assert.ok(await page.locator('[data-menu]').evaluate(el => el === document.activeElement));
  console.log('Menu focus and Escape passed.');
  await page.keyboard.press('Space');
  await page.locator('[data-clean]').tap();
  const beforeClean = await model();
  await page.locator('[data-clean-exit]').tap();
  assert.deepEqual(await model(), beforeClean);
  console.log('Clean view returned to the same shot.');
  await page.locator('[data-menu]').tap();
  await page.locator('[data-practice]').tap();
  console.log('Practice started.');
  for (let i = 1; i <= 3; i++) {
    if (i <= 2) {
      const method = page.getByRole('button', { name: 'Tryck', exact: true });
      const action = page.locator('.pl-tap');
      if (i === 1) {
        await page.setViewportSize({ width: 568, height: 320 });
        await method.tap();
        assert.equal(await method.getAttribute('aria-pressed'), 'true');
      } else {
        await page.setViewportSize({ width: 1366, height: 768 });
        await method.focus();
        await page.keyboard.press('Enter');
        assert.ok(await action.evaluate(el => el === document.activeElement));
      }
      const press = async () => { if (i === 1) await action.tap(); else await page.keyboard.press('Space'); };
      assert.equal(await action.innerText(), 'Starta sving'); await press();
      assert.equal(await action.innerText(), 'Lås kraft');
      await page.waitForFunction(() => Number(document.querySelector('.pl-meter-marker').style.getPropertyValue('--m')) > .45);
      await press(); assert.equal(await action.innerText(), 'Träffa'); await press();
      await ready();
    } else await playStroke(.58);
    const after = await model();
    assert.equal(after.practice.attempts, i);
    console.log('Practice attempt', i);
    assert.deepEqual(scored(after), beforeClean);
    assert.match(await page.locator('[data-stats]').innerText(), /Carry|Längd/i);
    if (i === 1) {
      for (const [width, height] of [[568,320], [390,844], [1366,768]]) {
        await page.setViewportSize({ width, height });
        const result = page.getByRole('button', { name: /Försök 1.*Slagdata/ });
        if (width >= 1000) { await result.focus(); await page.keyboard.press('Enter'); }
        else await result.tap();
        const dialog = page.getByRole('dialog', { name: 'Slagdata' });
        assert.ok(await dialog.isVisible());
        await dialog.getByText('Bollfart', { exact: true }).scrollIntoViewIfNeeded();
        await dialog.getByText('Sida', { exact: true }).scrollIntoViewIfNeeded();
        if (width < 1000) await dialog.getByRole('button', { name: 'Stäng' }).tap();
        else await page.keyboard.press('Escape');
        assert.ok(await result.evaluate(el => el === document.activeElement));
        assert.deepEqual(await model(), after);
      }
      await page.setViewportSize({ width: 390, height: 844 });
    }
  }
  await page.locator('[data-practice-exit]').tap();
  assert.deepEqual(await model(), beforeClean);
  await playStroke(.65);
  const settled = await model();
  assert.ok(settled.strokes > beforeClean.strokes);
  assert.notDeepEqual(settled.ball, beforeClean.ball);
  assert.match(await page.locator('[data-stats]').innerText(), /Carry .*Totalt/s);
  await page.locator('[data-replay]').tap();
  await page.getByRole('button', { name: 'Avsluta reprisen' }).tap();
  await ready();
  assert.deepEqual(await model(), settled);
  assert.ok(await page.locator('[data-stats]').isVisible());
  console.log('Scored stroke settled. Saving and leaving through the menu.');
  await page.locator('[data-menu]').click();
  const checkpointKey = 'banvy-play-checkpoint-v1:' + slug;
  await page.getByRole('tab', { name: 'Scorekort' }).click();
  await page.setViewportSize(bootViewport);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await ready(); await stopSoftwareDrawing();
  assert.deepEqual(await model(), settled);
  assert.equal(await page.evaluate(() => BANVY_PLAY.state().round.slug), slug);
  await page.getByRole('tab', { name: 'Scorekort', selected: true }).waitFor();
  console.log('Reload restored the same ball, round, strokes and scorecard tab.');
  await page.getByRole('tab', { name: 'Spelet' }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  const stored = await page.evaluate(key => localStorage.getItem(key), checkpointKey);
  const save = page.getByRole('button', { name: 'Spara och lämna' });
  await page.evaluate(key => {
    const row = JSON.parse(localStorage.getItem(key)); row.revision = 'other-tab'; localStorage.setItem(key, JSON.stringify(row));
  }, checkpointKey);
  await save.click();
  await page.locator('[data-save-error]').filter({ hasText: /annan flik/ }).waitFor();
  assert.ok(await page.getByRole('button', { name: 'Öppna senast sparade rundan' }).isVisible());
  assert.deepEqual(await model(), settled);
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [checkpointKey, stored]);
  await save.click();
  await page.waitForURL(setupUrl.href);
  const resume = page.getByRole('button', { name: /Fortsätt simuleringen.*hål 1/ });
  await resume.waitFor();
  assert.equal(await page.evaluate(() => localStorage.getItem('banvy-play-rounds-v1')), null);
  await page.setViewportSize(bootViewport);
  await resume.click(); await ready(); await stopSoftwareDrawing();
  await page.setViewportSize({ width: 390, height: 844 });
  assert.deepEqual(await model(), settled);
  await page.locator('[data-menu]').click();
  await page.locator('[data-end]').click();
  const finish = page.locator('[data-confirm-end]');
  await page.evaluate(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'banvy-play-rounds-v1') { Storage.prototype.setItem = set; throw new Error('simulated quota'); }
      return set.call(this, key, value);
    };
  });
  await finish.click();
  await page.locator('[data-save-error]').filter({ hasText: /webbläsarens lagring/ }).waitFor();
  assert.deepEqual(await model(), settled);
  await finish.click();
  await page.waitForURL(setupUrl.href);
  await page.getByRole('button', { name: 'Starta simuleringen' }).waitFor();
  assert.equal(await page.evaluate(key => localStorage.getItem(key), checkpointKey), null);
  const history = await page.evaluate(() => JSON.parse(localStorage.getItem('banvy-play-rounds-v1')).rounds);
  assert.equal(history.length, 1); assert.equal(history[0].id, settled.id); assert.ok(history[0].endedAt);
  assert.deepEqual(await mapKeys(), gpsBefore);
  assert.deepEqual(errors, []);
  console.log('Simulator controls, staged touch/keyboard swings, practice, resume, save errors and confirmed finish passed.');
} finally {
  await browser.close();
}
