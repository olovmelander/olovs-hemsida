/* A recorded round, through the real Statistics, detailed renderer and replay menu.
   Run with node tools/check-relive-navigation.mjs [baseUrl]. */
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { browserArgs, browserExecutable, GPU } from './browser-args.mjs';
import { roundRecord, storeRounds } from '../apps/golf/src/map/map-rounds.mjs';
import { storeHistory } from '../apps/golf/src/map/map-shots.mjs';

const base = new URL(process.argv[2] || 'http://127.0.0.1:5173/');
const { courses } = await (await fetch(new URL('courses/index.json', base))).json();
// The ordinary viewer drops the first course from its camera URL. A replay
// bookmark still needs that course to find the stored round after a reload.
const course = courses[0], slug = course.slug, id = 42;
const holes = Array.from({ length: course.holes }, (_, i) => ({ n: i + 1, par: 4, index: i + 1 }));
const round = roundRecord({ id, startedAt: new Date().toISOString().slice(0, 10), scores: { 1: { strokes: 1, putts: 0 } } }, { ...course, holes });
const shots = [{ course: slug, round: id, hole: 1, club: 'iron-7', at: Date.now(), from: [0, 0], to: [80, 20], outcome: 'played' }];
const stored = [
  { name: 'banvy-map-rounds-v1', value: storeRounds([round]) },
  { name: 'banvy-map-shots-v1', value: storeHistory(shots) },
  { name: 'banvy-quality', value: 'lo' },
];
const browser = await chromium.launch({ ...browserExecutable(), args: browserArgs() });
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true,
    reducedMotion: 'reduce', serviceWorkers: 'block', storageState: { cookies: [], origins: [{ origin: base.origin, localStorage: stored }] } });
  context.setDefaultTimeout(120_000);
  const page = await context.newPage();
  const stats = page.locator('#stats'), menu = page.locator('.pl-sheet[open]');
  const menuButton = page.locator('.pl-top [data-menu]');
  const latest = stats.locator('.st-latest a[id^="replay-"]');
  const originalHash = `#statistik/${slug}/${id}`;
  const replayId = `replay-card-${slug}-${id}`;
  const action = stats.locator('#' + replayId);
  async function ready() {
    if (!GPU) await page.setViewportSize({ width: 390, height: 320 });
    const status = await page.waitForFunction(() => {
      if (window.BANVY_PLAY && window.BANVY_PLAY.state().state !== 'idle') return 'ready';
      return document.querySelector('#bmsg[role="alert"],.pl-hud.is-loading ~ .pl-sheet[open]')?.textContent.trim();
    }, null, { timeout: 360_000, polling: 300 });
    assert.equal(await status.jsonValue(), 'ready');
    // The real course and golfer have drawn. Leave the controls live without
    // spending each DOM interaction drawing another frame on the CI CPU.
    if (!GPU) {
      await page.evaluate(() => window.V3D.harness().renderer.setAnimationLoop(null));
      await page.setViewportSize({ width: 390, height: 844 });
    }
    assert.equal(new URL(page.url()).searchParams.get('bana'), slug);
  }
  async function reachable(locator) {
    assert.ok(await locator.evaluate(el => {
      const r = el.getBoundingClientRect();
      return r.width >= 44 && r.height >= 44 && r.left >= 0 && r.right <= innerWidth + 1 && r.top >= 0 && r.bottom <= innerHeight + 1
        && el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    }), `${await locator.textContent()} reachable`);
  }
  await page.goto(base.href);
  await page.locator('#hubTabBar [data-tab="stats"]:visible').click();
  await stats.locator('[data-filter-toggle]').click();
  await stats.getByRole('radio', { name: 'Senaste 5' }).check();
  await stats.locator('[data-filter-close]').click();
  const filtered = await page.evaluate(() => navigation.currentEntry.key);
  const statsTab = page.locator('#hubTabBar [data-tab="stats"]');
  await statsTab.click();
  await statsTab.click();
  assert.equal(await stats.locator('[name="st-period"]:checked').inputValue(), 'last5');
  assert.equal(await page.evaluate(() => navigation.currentEntry.key), filtered);
  await latest.click();
  await page.locator('#bootReturn').click();
  await latest.waitFor();
  assert.equal(new URL(page.url()).hash, '#statistik');
  assert.equal(await stats.locator('[name="st-period"]:checked').inputValue(), 'last5');
  console.log('Cancelling during loading restores the filtered Statistics overview.');

  await stats.locator('.st-latest [data-jump-round]').click();
  // The overview also owns a copy of the replay link. Wait for navigation to
  // open the destination scorecard and focus its summary before using its link.
  await page.waitForFunction(({ hash, id }) => {
    const details = document.getElementById(id)?.closest('details');
    return location.hash === hash && details?.open && details.querySelector('summary') === document.activeElement;
  }, { hash: originalHash, id: replayId });
  // Capture what the player actually sees at activation, after the browser
  // scrolls its target into view and before the route hides the scorecard.
  await stats.evaluate((stats, id) => {
    stats.addEventListener('pointerdown', event => {
      if (event.target.closest('#' + id)) sessionStorage.setItem('replay-test-scroll', String(stats.scrollTop));
    }, { capture: true, once: true });
  }, replayId);
  await action.click();
  const scroll = await page.evaluate(() => Number(sessionStorage.getItem('replay-test-scroll')));
  assert.ok(scroll > 0, 'the player scrolled down to the scorecard replay');
  await ready();
  await page.getByRole('button', { name: 'Pausa', exact: true }).click();
  await menuButton.click();
  await menu.waitFor();
  await page.goBack();
  await menu.waitFor({ state: 'hidden' });
  assert.equal(await page.evaluate(() => window.BANVY_PLAY.state().paused), true);
  assert.ok(await menuButton.evaluate(el => el === document.activeElement));
  await page.goForward();
  await menu.waitFor();
  await page.keyboard.press('Escape');
  await menu.waitFor({ state: 'hidden' });
  for (const [width, height] of [[320, 568], [667, 375], [1280, 800], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await reachable(page.locator('.pl-rv-back'));
    await reachable(menuButton);
    await menuButton.click();
    await reachable(menu.locator('[data-relive-exit="stats"]'));
    await reachable(menu.locator('[data-relive-exit="home"]'));
    if (width !== 390) await menu.locator('[data-resume]').click();
  }
  await page.reload({ waitUntil: 'domcontentloaded' });
  await ready();
  await menu.waitFor();
  await menu.locator('[data-relive-exit="stats"]').click();
  await page.waitForFunction(id => document.activeElement?.id === id, replayId);
  assert.equal(new URL(page.url()).hash, originalHash);
  assert.equal(await action.evaluate(el => el.closest('details').open), true);
  const restoredScroll = await stats.evaluate(el => el.scrollTop);
  assert.ok(Math.abs(restoredScroll - scroll) <= 2, `restored scorecard at ${restoredScroll}px, clicked at ${scroll}px`);
  console.log('Menu Back, Forward and Escape preserve pause and focus. Reloading the menu still returns to the open scorecard and scroll position.');

  await action.click();
  await ready();
  await page.evaluate(() => {
    const game = window.BANVY_PLAY;
    for (let frame = 0; frame < 3000 && game.state().state !== 'done'; frame++) game.update(1 / 45);
  });
  await menu.getByText('Uppspelningen är klar').waitFor();
  assert.ok(await menu.locator('[data-relive-exit="stats"]').evaluate(el => el === document.activeElement));
  await menu.getByRole('button', { name: 'Spela upp igen' }).click();
  await page.waitForFunction(() => window.BANVY_PLAY.state().state === 'address' && !window.BANVY_PLAY.state().paused);
  await menuButton.click();
  await menu.getByRole('link', { name: 'Alla klubbar' }).click();
  await page.locator('#home:visible').waitFor();
  await page.goBack();
  await action.waitFor();
  assert.equal(new URL(page.url()).hash, originalHash);
  const records = stored.slice(0, 2);
  assert.deepEqual(await page.evaluate(keys => keys.map(k => localStorage.getItem(k)), records.map(item => item.name)), records.map(item => item.value));
  console.log('Replay again and exit to the club lobby. Back returns to the scorecard and the stored round is intact.');

  const desktop = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
  const examples = await desktop.newPage();
  await examples.goto(new URL('#statistik?exempel=1', base).href);
  const example = examples.locator('.st-latest');
  const [exampleSlug, exampleId] = (await example.locator('[data-jump-round]').getAttribute('data-jump-round')).split('|');
  const bookmark = await desktop.newPage();
  await bookmark.goto(await example.getByRole('link', { name: /Återupplev i 3D/ }).evaluate(link => link.href), { waitUntil: 'domcontentloaded' });
  await bookmark.locator('#bootReturn').click();
  await bookmark.locator(`#stats details[data-round-key="${exampleSlug}|${exampleId}"][open]`).waitFor();
  assert.equal(new URL(bookmark.url()).hash, `#statistik/${exampleSlug}/${exampleId}?exempel=1`);
  console.log('An example replay opened in a fresh tab returns to its example scorecard.');

  await examples.locator('#stats a[data-hub-home]').click();
  await examples.locator('#home:visible').waitFor();

  // The map's archive includes rounds from every layout.
  const sourceCourse = courses.find(c => c.slug !== slug && c.status !== 'mapping').slug;
  await page.goto(new URL(`?bana=${sourceCourse}&karta=1&runda=visa`, base).href);
  await page.locator('[data-menu]:visible').click();
  await page.locator('[data-rounds-open]:visible').click();
  await page.locator(`[data-review-round="${id}"]:visible`).click();
  const gpsCard = page.locator('[data-round-sheet]:visible');
  const replay = gpsCard.locator('[data-round-relive]');
  const gpsEntry = await page.evaluate(() => navigation.currentEntry.key);
  await replay.click();
  const fallback = await page.locator('#bootReturn').evaluate(link => link.href);
  await page.locator('#bootReturn').click();
  await gpsCard.waitFor();
  assert.equal(await page.evaluate(() => navigation.currentEntry.key), gpsEntry);
  await replay.click();
  await ready();
  await menuButton.click();
  await menu.getByRole('link', { name: 'Till statistiken' }).waitFor();
  await menu.getByRole('link', { name: 'Tillbaka till rundan' }).click();
  await gpsCard.waitFor();
  assert.equal(await page.evaluate(() => navigation.currentEntry.key), gpsEntry);
  await page.goBack();
  await page.locator('[data-rounds-sheet]:visible').waitFor();
  const shared = await context.newPage();
  await shared.goto(fallback);
  await shared.locator('[data-round-sheet]:visible').waitFor();
  assert.equal(new URL(shared.url()).searchParams.get('bana'), sourceCourse);
  assert.equal(await shared.locator('[data-round-sheet] [data-round-relive]').evaluate(link => new URL(link.href).searchParams.get('aterupplev')), String(id));
  assert.equal(await shared.locator('[data-gps]').getAttribute('aria-pressed'), 'false');
  await shared.close();
  console.log('The GPS replay returns to its original card and archive, including a card from another layout.');

  const oldUrl = new URL(base);
  oldUrl.search = new URLSearchParams({ karta: '0', aterupplev: String(id) });
  const legacy = await context.newPage();
  await legacy.goto(oldUrl.href, { waitUntil: 'domcontentloaded' });
  await legacy.waitForFunction(hash => new URL(document.getElementById('bootReturn').href).hash === hash, originalHash);
  await legacy.locator('#bootReturn').click();
  await legacy.locator('#' + replayId).waitFor();
  assert.equal(new URL(legacy.url()).hash, originalHash);
  console.log('A legacy replay URL without a course opens the saved scorecard from the loading screen.');
} finally { await browser.close(); }
