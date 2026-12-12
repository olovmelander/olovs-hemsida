/* Exercise the shared production UI. Pass [baseUrl] [--setup-only] to run the
   lobby header, club search, setup, scorecard recovery and cached-layout checks alone. */
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { browserArgs, browserExecutable } from './browser-args.mjs';

const base = process.argv.slice(2).find(arg => /^https?:\/\//.test(arg)) || 'http://127.0.0.1:8711/';

async function checkLobbyHeader(browser) {
  for (const [width, route] of [[360, ''], [320, '#karta'], [390, '#spela'], [1366, '#3d']]) {
    const phone = width < 600;
    const page = await browser.newPage({
      viewport: { width, height: phone ? 740 : 768 }, hasTouch: phone, isMobile: phone,
      reducedMotion: 'reduce', serviceWorkers: 'block',
    });
    try {
      await page.goto(new URL(route, base).href);
      await page.locator('#home .home-club').first().waitFor();
      await page.evaluate(() => document.fonts.ready);
      const bar = page.locator('.lobby-top');
      if (width === 320) {
        const quickMap = bar.locator('[data-view-quick]');
        const fontSize = () => quickMap.evaluate(el => parseFloat(getComputedStyle(el).fontSize));
        const normal = await fontSize();
        await page.addStyleTag({ content: 'html { font-size: 200% !important }' });
        assert.ok(await fontSize() >= normal * 1.95, 'the phone view label follows the enlarged root text size');
        const search = page.locator('#homeClubQuery');
        await search.fill('Bro Hof');
        assert.ok(await search.evaluate(input => input.scrollWidth <= input.clientWidth + 1),
          'Bro Hof fits in the enlarged search field without horizontal scrolling');
        await search.fill('');
      }
      const issues = await bar.evaluate((header, phone) => {
        const issues = [];
        const items = [...header.querySelectorAll('.hub-brand, button, a.lobby-nav-link, input')]
          .filter(el => el.getClientRects().length && !el.closest('[hidden]'));
        for (const [i, item] of items.entries()) {
          const r = item.getBoundingClientRect();
          if (r.left < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight) issues.push((item.id || item.className) + ' outside viewport');
          if (phone && item.matches('button, a') && (r.width < 44 || r.height < 44)) issues.push((item.id || item.className) + ' small target');
          for (const other of items.slice(i + 1)) {
            if (item.contains(other) || other.contains(item)) continue;
            const s = other.getBoundingClientRect();
            if (r.left < s.right - 1 && s.left < r.right - 1 && r.top < s.bottom - 1 && s.top < r.bottom - 1) {
              issues.push((item.id || item.className) + ' overlaps ' + (other.id || other.className));
            }
          }
        }
        return issues;
      }, phone);
      assert.deepEqual(issues, [], width + 'px lobby header');
      if (phone) {
        const toggle = bar.locator('[data-view-quick]');
        await toggle.tap();
        await page.locator('#lobbyMapWrap:visible').waitFor();
        assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
        await toggle.tap();
        await page.locator('#lobbyListWrap:visible').waitFor();
        assert.equal(await toggle.getAttribute('aria-pressed'), 'false');
      } else {
        const map = page.locator('#lobbyViewMap');
        const list = page.locator('#lobbyViewList');
        for (const [active, inactive, view] of [[map, list, '#lobbyMapWrap'], [list, map, '#lobbyListWrap']]) {
          await active.click();
          await page.locator(view + ':visible').waitFor();
          assert.equal(await active.getAttribute('aria-pressed'), 'true');
          assert.equal(await inactive.getAttribute('aria-pressed'), 'false');
        }
      }
    } finally { await page.close(); }
  }
  console.log('PASS · unified lobby controls and labels fit and switch views on phones, with enlarged text, and on desktop');
}

// The published Castle scorecard has four measured tees. Keep this independent
// of the setup payload so an accidental Stadium payload cannot satisfy the test.
async function checkLobbyNavigation(browser, phone) {
  const size = phone ? { width: 390, height: 844 } : { width: 1440, height: 900 };
  const page = await browser.newPage({ viewport: size, isMobile: phone, hasTouch: phone,
    reducedMotion: 'reduce', serviceWorkers: 'block' });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const select = selector => phone ? page.locator(selector).tap() : page.locator(selector).click();
  const focused = selector => page.waitForFunction(s => document.activeElement?.matches(s), selector);
  const filter = phone ? '#lobbyFilterBtn' : '[data-filter-trigger]';
  const panel = page.locator('#lobbyFilterPop[open]');
  const sheet = page.locator('#courseSheet[open]');
  const choose = id => select('#courseSheet label:has(#' + id + ')');
  try {
    await page.goto(base);
    await page.locator('#homeClub-bro-hof').waitFor();
    await select(filter);
    await panel.waitFor();
    if (phone) {
      await select('[data-filter=slott]');
      await page.goBack();
      await panel.waitFor({ state: 'hidden' });
      await focused(filter);
      assert.equal(await page.locator('[data-cat-chip=slott]').getAttribute('aria-pressed'), 'true');
      await page.goForward();
      await panel.waitFor();
      assert.equal(await panel.locator('[data-filter=slott]').getAttribute('aria-pressed'), 'true');
      await select('[data-filter-reset]');
      await select('[data-filter-done]');
    } else {
      await page.locator('[data-filter-done]').press('Tab');
      await panel.waitFor({ state: 'hidden' });
      assert.ok(await page.evaluate(() => document.activeElement !== document.body), 'Tab advances beyond Klar');
      await select(filter);
      await page.keyboard.press('Escape');
    }
    await focused(filter);
    await page.locator('#homeClubQuery').fill('castle');
    const pill = '[data-club-layout="bro-hof-castle"]';
    await select(pill);
    await sheet.waitFor();
    assert.ok(await sheet.locator('#csLayout-bro-hof-castle').isChecked());
    if (!phone) await choose('csMode-map');
    await choose('csLayout-bro-hof-stadium');
    await choose('csTee-0');
    await choose('csStart-10');
    const ten = await sheet.locator('label:has(#csStart-10)').boundingBox();
    const minus = await sheet.locator('[data-hcp-step="-1"]').boundingBox();
    assert.ok(ten.height >= 48 && ten.width >= 48 && minus.width >= 48 && minus.height >= 48);
    assert.ok(ten.x + ten.width <= minus.x || ten.y + ten.height <= minus.y);
    await choose('csLayout-bro-hof-castle');
    assert.ok(await sheet.locator('#csStart-1').isChecked());
    await choose('csTee-3');
    await choose('csLayout-bro-hof-stadium');
    assert.ok(await sheet.locator('#csTee-0').isChecked() && await sheet.locator('#csStart-10').isChecked());
    await choose('csLayout-bro-hof-castle');
    assert.ok(await sheet.locator('#csTee-3').isChecked());
    await page.reload();
    await sheet.waitFor();
    await choose('csLayout-bro-hof-stadium');
    assert.ok(await sheet.locator('#csTee-0').isChecked() && await sheet.locator('#csStart-10').isChecked());
    await page.keyboard.press('Escape');
    await sheet.waitFor({ state: 'hidden' });
    await focused(pill);
    assert.equal(await page.locator('#homeClubQuery').inputValue(), 'castle');
    await page.locator('#homeClubQuery').fill('upsala');
    await select('[data-club-layout="upsala"]');
    await choose('csStart-10');
    await choose('csLayout-upsala-mellanbanan');
    assert.equal(await sheet.locator('#csStart-10').count(), 0);
    assert.equal(await page.evaluate(() => history.state.setup.hole), 1);
    await choose('csLayout-upsala');
    assert.ok(await sheet.locator('#csStart-10').isChecked());
    await page.goBack();
    await sheet.waitFor({ state: 'hidden' });

    await select(phone ? '#hubTabBar [data-tab=settings]' : '#home [data-nav=settings]');
    await page.locator('#settings:visible').waitFor();
    const before = await page.evaluate(() => [location.hash, history.length]);
    await select('#settingsNav-spelare');
    assert.deepEqual(await page.evaluate(() => [location.hash, history.length]), before);
    for (const section of ['visning', 'offline', 'konto']) {
      await select('#settingsNav-' + section);
      await page.waitForURL('**/#installningar/' + section);
    }
    for (const section of ['offline', 'visning', 'spelare']) {
      await page.goBack();
      await page.locator('#settingsNav-' + section + '[aria-current=page]').waitFor();
    }
    await checkHandicap(page, phone);
    if (phone) await checkLandscape(page);
    assert.deepEqual(errors, []);
    console.log('PASS · ' + size.width + 'px filters, layout drafts, focus return, settings history and handicap edits');
  } finally { await page.close(); }
}

async function checkHandicap(page, phone) {
  const exact = page.locator('#settings [data-exact-hcp]');
  const plus = page.locator('#settings [data-exact-step="0.1"]');
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('banvy-map-hcp-profile-v1'))?.exact);
  const enter = async value => { await exact.fill(value); await exact.press('Tab'); };
  await enter('18.7');
  assert.equal(await exact.inputValue(), '18,7');
  await enter('18,,7');
  assert.equal(await saved(), 18.7);
  assert.ok(await page.locator('#exactHcpError').isVisible());
  assert.equal(await page.locator('#settings [data-saved].is-on').count(), 0);
  await exact.press('Escape');
  assert.equal(await exact.inputValue(), '18,7');
  await plus.press('Enter');
  assert.equal(await saved(), 18.8);
  await plus.press('Space');
  assert.equal(await saved(), 18.9);
  await enter('18,7');
  await plus.scrollIntoViewIfNeeded();
  const box = await plus.boundingBox();
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  if (phone) {
    // A real touch scroll passes pointercancel, even when it starts on the stepper.
    const client = await page.context().newCDPSession(page);
    const touch = (type, offset = 0) => client.send('Input.dispatchTouchEvent', {
      type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: y - offset, id: 1 }],
    });
    await touch('touchStart');
    for (let i = 1; i <= 8; i++) await touch('touchMove', i * 14);
    await touch('touchEnd');
    await page.waitForFunction(() => document.getElementById('settings').scrollTop > 0);
    await client.detach();
    assert.equal(await saved(), 18.7);
    await page.reload();
    assert.equal(await exact.inputValue(), '18,7');
    await plus.tap();
    assert.equal(await saved(), 18.8);
  } else {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.waitForFunction(() => document.querySelector('#settings [data-exact-hcp]').value !== '18,7');
    assert.equal(await saved(), 18.7, 'a hold previews without saving');
    await page.mouse.move(1, 1);
    await page.mouse.up();
    assert.equal(await exact.inputValue(), '18,7');
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.waitForFunction(() => document.querySelector('#settings [data-exact-hcp]').value !== '18,7');
    await page.mouse.up();
    assert.ok(await saved() > 18.7, 'release commits the preview');
  }
  await enter('');
  assert.equal(await saved(), null);
  const reserve = page.locator('#settings [data-hcp]');
  await reserve.fill('15');
  await reserve.press('Tab');
  await page.locator('#settings [data-hcp-step="1"]').click();
  assert.equal(await reserve.inputValue(), '16');
  await reserve.fill('100');
  await reserve.press('Tab');
  assert.ok(await page.locator('#hcpError').isVisible());
  await page.reload();
  assert.equal(await reserve.inputValue(), '16');
}

async function checkLandscape(page) {
  await page.setViewportSize({ width: 844, height: 390 });
  const links = page.locator('.hub-top-nav:visible .hub-nav-link');
  const verifyLinks = async () => {
    await links.first().waitFor();
    assert.deepEqual(await links.allTextContents(), ['Klubbar', 'Statistik', 'Vänner', 'Inställningar']);
    assert.ok(await links.evaluateAll(items => items.every(item => {
      const r = item.getBoundingClientRect();
      return r.height >= 44 && r.width >= 44 && r.right <= innerWidth && r.bottom <= innerHeight;
    })));
  };
  await verifyLinks();
  for (const [width, height, destination] of [[740, 360, '#stats'], [667, 375, '#friends'], [568, 320, '#home']]) {
    await page.setViewportSize({ width, height });
    const button = page.locator('.hub-menu-trigger:visible');
    await button.tap();
    await verifyLinks();
    await page.keyboard.press('Escape');
    await page.locator('.hub-menu[open]').waitFor({ state: 'hidden' });
    await button.tap();
    await links.nth(['#home', '#stats', '#friends'].indexOf(destination)).tap();
    await page.locator(destination + ':visible').waitFor();
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('#hubTabBar:visible').waitFor();
  assert.equal(await page.locator('#homeClubQuery').inputValue(), 'upsala');
}

async function checkLayoutSetup(browser) {
  const context = await browser.newContext({
    viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true,
    reducedMotion: 'reduce', serviceWorkers: 'block',
  });
  try {
    const page = await context.newPage();
    const packs = [];
    const summaries = [];
    page.on('request', request => {
      const path = new URL(request.url()).pathname;
      if (path.endsWith('/pack.bin')) packs.push(path);
      const layout = path.match(/\/courses\/([^/]+)\/scorecard-[a-f0-9]{64}\.json$/);
      if (layout) summaries.push(layout[1]);
    });
    let failCastle = true;
    await page.route('**/courses/bro-hof-castle/scorecard-*.json', route => failCastle
      ? route.fulfill({ status: 503, body: '' })
      : route.continue());
    await page.goto(new URL('#karta', base).href);
    const search = page.locator('#homeClubQuery');
    const cards = page.locator('.home-club-card:visible');
    const setup = page.locator('#courseSheet[open]');
    await search.fill('Stadium Castle');
    assert.equal(await cards.count(), 0, 'tokens from two sibling layouts cannot be combined');
    await search.fill('  UPPSALA 9 HAL ');
    await cards.first().waitFor();
    assert.equal(await cards.count(), 1);
    assert.match(await cards.first().locator('.hc-layout-pill.is-hit').innerText(), /Mellanbanan/,
      'place, hole count and unaccented text identify the nine-hole layout');
    await cards.first().locator('.home-club').click();
    await setup.waitFor();
    assert.equal(new URL(page.url()).hash, '#klubb/upsala?bana=upsala-mellanbanan&lage=karta');
    await page.waitForFunction(() => /\d/.test(document.querySelector('#courseSheet [data-length]')?.textContent ?? ''));
    await page.goBack();
    await setup.waitFor({ state: 'hidden' });

    await search.fill('Castle Bro Hof');
    await cards.first().waitFor();
    assert.equal(await cards.count(), 1);
    assert.match(await cards.first().locator('.hc-layout-pill.is-hit').innerText(), /Castle/);
    await cards.first().locator('.home-club').click();
    await setup.waitFor();
    assert.equal(new URL(page.url()).hash, '#klubb/bro-hof?bana=bro-hof-castle&lage=karta');
    await setup.locator('#csCardTitle').click();
    const retry = setup.locator('[data-card-retry]');
    await retry.waitFor();
    failCastle = false;
    await retry.click();
    const lengths = [['Vit', '6\\s*133'], ['Gul', '5\\s*535'], ['Blå', '5\\s*023'], ['Röd', '4\\s*218']];
    for (const [name, length] of lengths) {
      const tee = setup.getByRole('radio', { name: new RegExp(name + '.*' + length + '\\s*m(?:eter)?\\b', 'i') });
      await tee.waitFor({ state: 'attached' });
      assert.equal(await tee.count(), 1, `${name} exposes its measured total in the radio's accessible name`);
    }
    const footer = await setup.locator('.cs-actions').boundingBox();
    assert.ok(footer && footer.height <= 125 && footer.y >= 0 && footer.y + footer.height <= 668,
      `GPS setup keeps the fixed controls compact on a 375×667 phone (measured ${footer?.height} px)`);
    for (const [name, distance] of [['Vit', '563'], ['Röd', '386']]) {
      const tee = setup.getByRole('radio', { name: new RegExp('^' + name, 'i') });
      await tee.locator('..').click();
      assert.ok(await tee.isChecked());
      const tables = setup.locator('.cs-sc');
      assert.equal(await tables.count(), 2, 'both nines appear');
      assert.equal(await tables.first().locator('.cs-sc-len td').first().innerText(), distance, `hole 1 from the ${name} tee`);
    }
    await setup.locator('#csGuideTitle').click();
    const firstHole = setup.locator('.cs-hole[data-hole="1"]');
    assert.equal(await firstHole.locator('.cs-hole-name').innerText(), 'Ut från gården');
    assert.match(await firstHole.locator('.cs-hole-facts').innerText(), /Par 5.*386 m.*index 5/i);
    assert.equal(await setup.locator('.cs-hole[data-hole]').count(), 18);
    await setup.locator('.cs-scroll').evaluate(scroll => { scroll.scrollTop = scroll.scrollHeight; });
    const afterScroll = await setup.locator('.cs-actions').boundingBox();
    assert.ok(afterScroll && Math.abs(afterScroll.y - footer.y) < 1, 'the primary actions stay in place while reading the guide');
    assert.deepEqual(packs, [], 'browsing clubs, comparing tees and reading the guide never load full course packs');
    assert.deepEqual(summaries, ['upsala-mellanbanan', 'bro-hof-castle', 'bro-hof-castle'],
      'only selected layouts load their compact scorecard and the failed Castle request can be retried');
    console.log('PASS · per-layout search, tee distances, compact GPS setup and retryable pack-free scorecard and guide');
  } finally { await context.close(); }
}

// Simulate an upgrade from a GPS download completed before compact cards were published.
async function checkCachedLayout(browser) {
  const context = await browser.newContext({ serviceWorkers: 'block', reducedMotion: 'reduce' });
  try {
    const page = await context.newPage();
    await page.goto(new URL('#statistik', base).href);
    const manifest = await context.request.get(new URL('courses/index.json', base).href);
    const { courses } = await manifest.json();
    const castle = courses.find(course => course.slug === 'bro-hof-castle');
    const url = new URL(castle.packUrl, base);
    url.searchParams.set('v', castle.sha256.slice(0, 16));
    const fixture = await context.request.get(url.href);
    assert.ok(fixture.ok());
    await page.evaluate(async ({ url, bytes }) => {
      const cache = await caches.open('banvy-map-offline-v1');
      const pack = Uint8Array.from(atob(bytes), char => char.charCodeAt(0));
      await cache.put(url, new Response(pack));
    }, { url: url.href, bytes: (await fixture.body()).toString('base64') });

    const requests = [];
    page.on('request', request => { if (new URL(request.url()).pathname.endsWith('/pack.bin')) requests.push(request.url()); });
    await page.route('**/courses/bro-hof-castle/scorecard-*.json', route => route.abort('internetdisconnected'));
    await page.goto(new URL('#karta/bro-hof-castle', base).href);
    const setup = page.locator('#courseSheet[open]');
    await setup.getByRole('radio', { name: /Vit.*6\s*133\s*m/i }).waitFor({ state: 'attached' });
    await setup.locator('#csGuideTitle').click();
    assert.equal(await setup.locator('.cs-hole[data-hole="1"] .cs-hole-name').innerText(), 'Ut från gården');
    assert.deepEqual(requests, [], 'a downloaded layout opens its guide while the network scorecard is unavailable');
    console.log('PASS · offline setup reads the previously saved layout');
  } finally { await context.close(); }
}

/* The unified lobby: lists clubs by Swedish name, shows inline course pills for
   multi-course venues, opens the Club View over the lobby in the golfer's last mode
   or device default, and Back returns focus to that club card. */
async function checkLobby(browser) {
  for (const { label, options, lastMode, mode, route } of [
    { label: 'phone', options: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, lastMode: null, mode: 'map', route: 'karta' },
    { label: 'desktop', options: { viewport: { width: 1440, height: 900 } }, lastMode: 'play', mode: 'play', route: 'spela' },
  ]) {
    const context = await browser.newContext({ ...options, reducedMotion: 'reduce', serviceWorkers: 'block' });
    try {
      if (lastMode) await context.addInitScript(value => localStorage.setItem('banvy-last-mode', value), lastMode);
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(base);
      const rows = page.locator('#home .home-club');
      await rows.first().waitFor();
      const names = await rows.locator('strong').allInnerTexts();
      assert.ok(names.length > 1, `${label}: the lobby lists the clubs`);
      assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b, 'sv')), `${label}: by Swedish name`);
      const broHofCard = page.locator('#home .home-club-card:has(#homeClub-bro-hof)');
      const pills = await broHofCard.locator('.hc-layout-pill').allInnerTexts();
      assert.ok(pills.length === 2 && /Stadium/.test(pills[0]) && /Castle/.test(pills[1]),
        `${label}: Bro Hof's card exposes both layout pills, the host course first`);
      await page.locator('#homeClub-bro-hof').click();
      const sheet = page.locator('#courseSheet[open]');
      await sheet.waitFor();
      assert.equal(new URL(page.url()).hash, `#klubb/bro-hof?bana=bro-hof-stadium&lage=${route}`,
        `${label}: a club with no history opens on its host course, in ${mode}`);
      assert.equal(await sheet.locator('[name="cs-mode"]:checked').inputValue(), mode, `${label}: the club page shows the mode it opened in`);
      assert.ok(await page.locator('#home').isVisible(), `${label}: the club page lies over the unified lobby`);
      await page.goBack();
      await sheet.waitFor({ state: 'hidden' });
      await page.waitForFunction(() => document.activeElement?.id === 'homeClub-bro-hof');
      assert.ok(await page.locator('#home').isVisible(), `${label}: one Back returns to the lobby`);
      assert.deepEqual(errors, [], `${label}: no page errors`);
    } finally { await context.close(); }
  }
  console.log('PASS · the lobby lists the clubs by name, exposes multi-course pills, opens Club View over itself, and Back returns to the card');
}

async function checkHubHistory(browser) {
  const context = await browser.newContext({ viewport: { width: 360, height: 608 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce', serviceWorkers: 'block' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => { errors.push(error.message); console.error(error.message); });
  const sheet = page.locator('#courseSheet[open]');
  const layoutsOn = dialog => dialog.locator('input[name="cs-layout"]').evaluateAll(inputs => inputs.map(input => input.value));
  const chooseLayout = (dialog, slug) => dialog.locator(`label.cs-layout:has(input[value="${slug}"])`).click();
  const tagged = new URL(base);
  tagged.searchParams.set('utm_source', 'course-guide');
  await page.goto(tagged.href);
  const tabs = page.locator('#hubTabBar .htb-item');
  await tabs.first().waitFor();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  assert.deepEqual(await tabs.evaluateAll(items => items.map(item => [item.dataset.tab, item.getAttribute('href')])), [
    ['home', '#'], ['stats', '#statistik'], ['friends', '#vanner'], ['settings', '#installningar'],
  ], 'the bottom bar exposes each published top-level destination');
  const smallTabs = await tabs.evaluateAll(items => items.filter(item => {
    const rect = item.getBoundingClientRect();
    return rect.width < 44 || rect.height < 44 || rect.left < 0 || rect.right > innerWidth + 1;
  }).map(item => item.innerText));
  assert.deepEqual(smallTabs, [], 'every mobile navigation tab remains touch-sized at 360×608');
  const friendsTab = tabs.filter({ hasText: 'Vänner' });
  await friendsTab.click();
  await page.locator('#friends:visible').waitFor();
  assert.equal(await friendsTab.getAttribute('aria-current'), 'page');
  await page.goBack();
  await page.locator('#home:visible').waitFor();
  await page.setViewportSize({ width: 375, height: 667 });
  const search = page.locator('#homeClubQuery');
  const matchingClubs = () => page.locator('.home-club-card:visible .home-club').evaluateAll(cards => cards.map(card => card.dataset.club));
  await search.fill('Bro Hof');
  const broHof = page.locator('#homeClub-bro-hof');
  /* Count the list once it has filtered: counted at once it raced the render (PR #221's run
     46419774217 failed here and passed on a rerun). It must still come to exactly one. */
  await page.waitForFunction(() => [...document.querySelectorAll('.home-club-card')].filter(card => {
    const box = card.getBoundingClientRect();
    return box.width > 0 && box.height > 0 && getComputedStyle(card).visibility !== 'hidden';
  }).length === 1, null, { timeout: 10000 }).catch(() => {});
  assert.equal(await page.locator('.home-club-card:visible').count(), 1, 'Bro Hof appears once in the catalogue');
  await broHof.click();
  await sheet.waitFor();
  assert.deepEqual(await layoutsOn(sheet), ['bro-hof-stadium', 'bro-hof-castle'],
    'both published layouts belong to the same club page, the host course first');
  assert.match(page.url(), /#klubb\/bro-hof\?bana=bro-hof-stadium&lage=karta/, 'a club with no history opens on its host course');
  await chooseLayout(sheet, 'bro-hof-castle');
  await page.waitForURL(/#klubb\/bro-hof\?bana=bro-hof-castle&lage=karta/);
  assert.equal(await sheet.locator('#csTitle').textContent(), 'The Castle Course', 'the club page switches layout in place');
  await page.goBack();
  await sheet.waitFor({ state: 'hidden' });
  assert.equal(await search.inputValue(), 'Bro Hof', 'one Back leaves the club page for the lobby');
  await search.fill('Castle');
  await broHof.click();
  await sheet.waitFor();
  assert.match(page.url(), /#klubb\/bro-hof\?bana=bro-hof-castle&lage=karta/, 'an unambiguous layout search opens that layout');
  await page.goBack();
  await sheet.waitFor({ state: 'hidden' });
  assert.equal(await search.inputValue(), 'Castle');
  await search.fill('ornskoldsvik');
  const cityMatches = await matchingClubs();
  assert.ok(cityMatches.includes('puttom') && cityMatches.includes('veckefjarden'));
  await search.fill('  ÖRNSKÖLDSVIK  ');
  await page.locator('#hubTabBar [data-tab="stats"]').click();
  await page.locator('#stats:visible').waitFor();
  await page.goBack();
  await page.locator('#home:visible').waitFor();
  assert.equal(await search.inputValue(), '  ÖRNSKÖLDSVIK  ');
  assert.deepEqual(await matchingClubs(), cityMatches);
  await search.fill('norrfallsviken');
  assert.deepEqual(await matchingClubs(), ['norrfallsviken']);
  await search.fill('Upsala');
  assert.equal(await page.locator('.home-club-card:visible').count(), 1);
  await page.locator('[data-view-quick]').click();
  await page.locator('.golf-map-pin').first().waitFor();
  assert.equal(await page.locator('.golf-map-pin').count(), 1);
  await page.locator('.golf-map-pin').first().click();
  await sheet.waitFor();
  assert.match(page.url(), /#klubb\/upsala\?bana=upsala&lage=karta/, 'the pin opens the club page on its host course');
  await chooseLayout(sheet, 'upsala-mellanbanan');
  await page.waitForURL(/#klubb\/upsala\?bana=upsala-mellanbanan&lage=karta/);
  await page.goBack();
  await sheet.waitFor({ state: 'hidden' });
  assert.equal(await search.inputValue(), 'Upsala');
  await page.goForward();
  await sheet.waitFor();
  assert.equal(await sheet.locator('input[name="cs-layout"]:checked').inputValue(), 'upsala-mellanbanan', 'Forward returns to the layout chosen on the club page');
  await page.reload();
  await sheet.waitFor();
  assert.equal(await sheet.locator('input[name="cs-layout"]:checked').inputValue(), 'upsala-mellanbanan', 'and so does a reload');
  await sheet.locator('[data-close]').first().click();
  await sheet.waitFor({ state: 'hidden' });
  const active = { version: 1, startedAt: '2026-05-12', begunAt: Date.now(), playingHole: 3, scores: { 2: { strokes: 4, putts: 2 } } };
  await page.evaluate(round => {
    localStorage.setItem('banvy-map-round-v1:upsala', JSON.stringify(round));
    localStorage.setItem('banvy-map-tee-v1:upsala', '0');
    localStorage.setItem('banvy-map-quality-v1', '3');
  }, active);
  await page.goto(base);
  await page.locator('#homeClub-upsala').click();
  await sheet.waitFor();
  assert.match(page.url(), /#klubb\/upsala\?bana=upsala&lage=karta/, 'a club opens on the layout with its round under way, over the one last chosen');
  const tee = sheet.locator('input[name="cs-tee"]').nth(1);
  await tee.check({ force: true });
  await sheet.locator('#csGuideTitle').click();
  await sheet.locator('[data-guide-preview="7"]').waitFor({ state: 'attached' });
  const destination = page.waitForRequest(request => request.isNavigationRequest() && new URL(request.url()).searchParams.get('bana') === 'upsala');
  await sheet.locator('[data-guide-preview="7"]').click();
  const query = new URL((await destination).url()).searchParams;
  assert.equal(query.get('hal'), '7');
  assert.equal(query.get('tee'), '2');
  assert.equal(query.get('runda'), 'visa');
  await page.waitForFunction(() => globalThis.V3DMap?.state.guidance, undefined, { timeout: 60000 });
  const inspectPreview = () => page.evaluate(() => ({
    hole: V3DMap.state.hole, tee: V3DMap.state.tee, playing: V3DMap.state.playing,
    storedTee: localStorage.getItem('banvy-map-tee-v1:upsala'),
    round: JSON.parse(localStorage.getItem('banvy-map-round-v1:upsala')),
    gps: document.querySelector('[data-gps]').getAttribute('aria-pressed'),
  }));
  const expected = { hole: 7, tee: 1, playing: 3, storedTee: '0', round: active, gps: 'false' };
  assert.deepEqual(await inspectPreview(), expected);
  await page.reload();
  await page.waitForFunction(() => globalThis.V3DMap?.state.guidance, undefined, { timeout: 60000 });
  assert.deepEqual(await inspectPreview(), expected);
  await page.goBack();
  await sheet.waitFor();
  assert.equal(await sheet.locator('input[name="cs-tee"]:checked').inputValue(), '1');
  await page.goForward();
  await page.waitForFunction(() => globalThis.V3DMap?.state.guidance, undefined, { timeout: 60000 });
  assert.deepEqual(await inspectPreview(), expected);
  const viewerURL = page.url();
  await page.locator('[data-menu]').click();
  await page.locator('[data-menu-pane="runda"] a[href$="#statistik"]').first().click();
  await page.locator('#stats:visible').waitFor();
  await page.goBack();
  await page.waitForFunction(() => globalThis.V3DMap?.state.guidance, undefined, { timeout: 60000 });
  assert.equal(page.url(), viewerURL);
  await page.goForward();
  await page.locator('#stats:visible [data-back]').click();
  await page.waitForFunction(() => globalThis.V3DMap?.state.guidance, undefined, { timeout: 60000 });
  assert.equal(page.url(), viewerURL, 'Tillbaka and native Back both return to the course that opened Statistics');
  assert.deepEqual(await inspectPreview(), expected);

  await page.goto(base);
  await page.locator('#hubTabBar [data-tab="settings"]').click();
  await page.locator('[data-bag-edit]').click();
  await page.locator('#bagDialog[open]').waitFor();
  const carry = page.locator('.bag-distance:not(:disabled)').first();
  await carry.fill('199');
  await page.reload();
  await page.locator('#bagDialog[open]').waitFor();
  assert.equal(await carry.inputValue(), '199');
  await page.goBack();
  await page.locator('#bagDialog[open]').waitFor({ state: 'hidden' });
  assert.match(page.url(), /#installningar$/);
  await page.goForward();
  await page.locator('#bagDialog[open]').waitFor();
  assert.equal(await carry.inputValue(), '199');
  await page.goBack();
  await page.locator('#bagDialog[open]').waitFor({ state: 'hidden' });
  await page.goBack();
  await page.locator('#home:visible').waitFor();
  await page.goForward();
  await page.locator('#settings:visible').waitFor();
  await context.close();

  const nearby = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce', permissions: ['geolocation'], geolocation: { latitude: 59.8415, longitude: 17.4955 }, serviceWorkers: 'block' });
  const local = await nearby.newPage();
  await local.goto(base);
  await local.locator('[data-near]').click();
  const localSheet = local.locator('#courseSheet[open]');
  await localSheet.waitFor();
  assert.match(local.url(), /#klubb\/upsala\?bana=upsala&lage=karta/, 'Nära dig opens the club page on its host course');
  assert.equal((await layoutsOn(localSheet)).length, 2);
  await chooseLayout(localSheet, 'upsala-mellanbanan');
  await local.waitForURL(/#klubb\/upsala\?bana=upsala-mellanbanan&lage=karta/);
  await nearby.close();

  const desktop = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  const wide = await desktop.newPage();
  for (const mode of ['3d', 'spela']) {
    await wide.goto(base + '#' + mode + '/klubb/bro-hof');
    const selected = wide.locator('#courseSheet[open]');
    await selected.waitFor();
    await chooseLayout(selected, 'bro-hof-castle');
    await wide.waitForURL(new RegExp('#klubb/bro-hof\\?bana=bro-hof-castle&lage=' + mode));
    assert.equal(await selected.locator('[name="cs-mode"]:checked').inputValue(), mode === '3d' ? 'detailed' : 'play');
  }
  await wide.goto(base);
  await wide.locator('#home [data-nav="friends"]').click();
  await wide.locator('#friends:visible .hub-nav-link[aria-current="page"][href="#vanner"]').waitFor();
  await wide.goBack();
  await wide.locator('#home [data-nav="stats"]').click();
  await wide.locator('#stats [data-play]').click();
  await wide.locator('#home:visible').waitFor();
  await wide.goForward().catch(() => {});
  await desktop.close();

  const cold = await browser.newContext({ serviceWorkers: 'block' });
  const offline = await cold.newPage();
  let available = false;
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  await offline.route('**/courses/index.json', async route => {
    if (available) return route.continue();
    await pending;
    return route.fulfill({ status: 503, body: '' });
  });
  await offline.goto(base, { waitUntil: 'domcontentloaded' });
  await offline.locator('#home [data-nav="stats"]:visible, #hubTabBar [data-tab="stats"]:visible').first().click({ timeout: 5000 });
  await offline.locator('#stats:visible').waitFor({ timeout: 5000 });
  release();
  await offline.locator('.hub-catalogue-error button').waitFor();
  await offline.goto(base + '#installningar');
  await offline.locator('[data-bag-edit]').click();
  await offline.locator('#bagDialog[open]').waitFor();
  await offline.locator('#bagCloseBtn').click();
  available = true;
  await offline.locator('.hub-catalogue-error:visible button').click();
  await offline.locator('.hub-ready').waitFor();
  await offline.goto(base);
  await offline.locator('.home-club-card:visible').first().waitFor();
  const { courses } = await (await fetch(new URL('courses/index.json', base))).json();
  const clubs = new Set(courses.map(course => course.club));
  assert.equal(await offline.locator('.home-club-card:visible').count(), clubs.size, 'every published club is listed after recovery');
  for (const club of clubs) {
    const layouts = courses.filter(course => course.club === club);
    const card = offline.locator(`.home-club-card:has(.home-club strong:text-is("${club}")) .home-club`);
    await card.click();
    const clubPage = offline.locator('#courseSheet[open]');
    await clubPage.waitFor();
    if (layouts.length === 1) {
      assert.match(new URL(offline.url()).hash, new RegExp(`bana=${layouts[0].slug}\\b`));
    } else {
      assert.deepEqual((await layoutsOn(clubPage)).sort(), layouts.map(course => course.slug).sort());
    }
    await offline.goBack();
    await offline.locator('dialog[open]').waitFor({ state: 'hidden' });
  }
  assert.deepEqual(errors, []);
  console.log('PASS · searchable layouts, restorable setup, exact guide preview, bag draft and catalogue recovery');
}

const browser = await chromium.launch({ ...browserExecutable(), args: browserArgs() });
try {
  await checkLobbyHeader(browser);
  for (const phone of [true, false]) await checkLobbyNavigation(browser, phone);
  await checkLayoutSetup(browser);
  await checkCachedLayout(browser);
  await checkLobby(browser);
  if (!process.argv.includes('--setup-only')) await checkHubHistory(browser);
} finally { await browser.close(); }
