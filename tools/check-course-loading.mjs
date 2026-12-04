/* A golfer can return to the exact setup while the first course request is pending. */
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { browserArgs, browserExecutable } from './browser-args.mjs';

const base = process.argv[2] || 'http://127.0.0.1:5173/';
const browser = await chromium.launch({ ...browserExecutable(), args: browserArgs() });
try {
  for (const [mode, query, label, selection] of [
    ['karta', 'karta=1', 'Lätt 3D med GPS', 'hal=4&tee=2'],
    ['3d', 'karta=0', 'Detaljerad 3D', 'hal=4&tee=2'],
    ['spela', 'karta=0&spela=1', 'Simulator', 'hal=4&tee=2'],
    ['karta', '', 'Lätt 3D med GPS', 'hal=4'],
  ]) {
    const page = await browser.newPage({
      serviceWorkers: 'block', reducedMotion: 'reduce',
      ...(query ? {} : { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }),
    });
    if (mode === '3d') await page.addInitScript(() => Object.defineProperty(window, 'navigation', { value: undefined }));
    let release;
    const waiting = new Promise(resolve => { release = resolve; });
    await page.route('**/courses/index.json*', async route => {
      if (new URL(route.request().frame().url()).searchParams.has('bana')) {
        await waiting;
        return route.abort().catch(() => {});
      }
      return route.continue();
    });
    try {
      const search = [query, 'bana=bro-hof-castle', selection].filter(Boolean).join('&');
      await page.goto(new URL('?' + search, base).href, { waitUntil: 'domcontentloaded' });
      await page.locator('#bootMode').waitFor();
      assert.equal(await page.locator('#bootMode').textContent(), label + ' · Hål 4');
      assert.equal(await page.locator('#bootRetry').isVisible(), false);
      const back = page.getByRole('link', { name: 'Avbryt' });
      const setupHash = '#klubb/bro-hof?bana=bro-hof-castle&lage=' + mode + '&' + selection;
      assert.equal(new URL(await back.getAttribute('href'), base).hash, setupHash);
      await back.click();
      await page.locator('#courseSheet[open]').waitFor();
      assert.equal(new URL(page.url()).hash, setupHash);
      assert.equal(await page.locator('#courseSheet input[name="cs-layout"]:checked').inputValue(), 'bro-hof-castle');
      await page.locator('#courseSheet .cs-close').click();
      await page.locator('#courseSheet').waitFor({ state: 'hidden' });
      await page.locator('#home:visible').waitFor();
      assert.equal(new URL(page.url()).search, '');
      if (query) {
        const searchBox = page.locator('#homeClubQuery');
        await searchBox.fill('Castle Bro Hof');
        await page.locator('#homeClub-bro-hof').click();
        const sheet = page.locator('#courseSheet[open]');
        const key = { karta: 'map', '3d': 'detailed', spela: 'play' }[mode];
        await sheet.locator(`label:has(#csMode-${key})`).click();
        await sheet.locator('label:has(#csTee-1)').click();
        await sheet.locator('#csInfoTitle').click();
        const setup = page.url();
        await page.evaluate(() => history.replaceState({ ...history.state, launching: 'castle' }, ''));
        await sheet.locator('[data-go]').click();
        await page.locator('#bootReturn').click();
        await sheet.waitFor();
        assert.equal(page.url(), setup);
        assert.equal(await page.evaluate(() => history.state.launching), 'castle');
        assert.equal(await sheet.locator('#csInfoTitle').getAttribute('aria-selected'), 'true');
        await sheet.locator('.cs-close').click();
        await sheet.waitFor({ state: 'hidden' });
        assert.equal(await searchBox.inputValue(), 'Castle Bro Hof');
        assert.equal(new URL(page.url()).search, '');
      }
      console.log(label + ' returns to ' + setupHash + ' during loading.');
    } finally {
      release();
      await page.close();
    }
  }
} finally { await browser.close(); }
