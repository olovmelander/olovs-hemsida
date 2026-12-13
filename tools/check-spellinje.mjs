/* Run against the reviewed build. With --course, check every tee on that
   layout. The default also exercises the original Upsala UI regressions. */
import fs from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';
import { browserArgs, browserExecutable } from './browser-args.mjs';

const { positionals, values } = parseArgs({ allowPositionals: true, options: {
  course: { type: 'string' }, quality: { type: 'string' },
} });
const [base = 'http://localhost:5173', directory = 'output/spellinje'] = positionals;
const output = path.resolve(directory);
const course = values.course ?? 'upsala';
const tier = values.quality ?? 'hi';
if (!course || !['hi', 'lo'].includes(tier) || (!values.course && values.quality) || positionals.length > 2) {
  throw Error('Usage: node tools/check-spellinje.mjs [BASE] [OUTPUT] [--course SLUG [--quality hi|lo]]');
}
const query = values.course
  ? `bana=${encodeURIComponent(course)}&hal=1&vy=tee&tee=1&ljus=dag&vind=270,0&det=1&karta=0&qualitylock=1&q=${tier}`
  : 'bana=upsala&hal=1&vy=ovan&ljus=kvall&tee=2&det=1';
await fs.mkdir(output, { recursive: true });
const browser = await chromium.launch({ ...browserExecutable(), args: browserArgs() });
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
  page.on('pageerror', error => errors.push(String(error)));
  await page.goto(`${base}/?${query}`, { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction(() => !!window.V3D?.strategyCheck, null, { timeout: 240000 });
  await page.waitForFunction(() => {
    const boot = document.getElementById('boot');
    return !boot || (boot.classList.contains('done') && Number(getComputedStyle(boot).opacity) < 0.01);
  }, null, { timeout: 120000 });
  const { slug, holes, quality } = await page.evaluate(() => ({
    slug: V3D.course().slug, holes: V3D.HOLES.length, quality: V3D.quality().lowq ? 'lo' : 'hi',
  }));
  if (slug !== course || !holes) throw Error(`Expected ${course}, loaded ${slug} with ${holes} holes`);
  if (values.course && quality !== tier) throw Error(`Expected ${tier}, got ${quality}`);
  const reports = [];
  for (let n = 1; n <= holes; n++) {
    const row = await page.evaluate(number => {
      const h = V3D.HOLES[number - 1];
      return h.tees.marks.map((_, tee) => ({ hole: number, tee: tee + 1, ...V3D.strategyCheck(number, tee) }));
    }, n);
    if (!row.length) errors.push(`Hole ${n} has no tee marks`);
    reports.push(...row);
    console.log(`Hole ${n}: ${row.map(r => `${r.tee}:${r.status}(${Math.round(r.elapsedMs)}ms)`).join(' ')}`);
  }
  if (!values.course) await checkUpsalaUI(page, reports);
  const playable = reports.filter(r => r.status === 'playable');
  const invalid = playable.filter(r => !r.primary || !r.zones?.length || !r.segmentsClear || !r.landingsAllowed);
  if (invalid.length) errors.push(`${invalid.length} invalid recommendations`);
  const blocked = reports.filter(r => r.status !== 'playable').map(r => [r.hole, r.tee, r.status]);
  if (values.course && blocked.length) errors.push(`${blocked.length} tees without a playable line`);
  // The planner can find a legal start beside the reference mark. Show it
  // separately so a usable route doesn't conceal an obstructed mark.
  const shifted = playable.flatMap(({ hole, tee, zones, origin }) => {
    const from = zones[0]?.from;
    if (!from) return [];
    const metres = Math.hypot(from[0] - origin[0], from[1] - origin[1]);
    return metres > 0.01 ? [{ hole, tee, metres: +metres.toFixed(2) }] : [];
  });
  const summary = { course, quality, total: reports.length, playable: playable.length - invalid.length, blocked, shifted,
    maxMs: Math.max(...reports.map(r => r.elapsedMs)), errors };
  await fs.writeFile(path.join(output, 'audit.json'), JSON.stringify({ summary, reports }, null, 2));
  console.log(JSON.stringify(summary, null, 2));
  if (errors.length) process.exitCode = 1;
} finally {
  await browser.close();
}

async function checkUpsalaUI(page, reports) {
  for (const n of [1, 7, 11]) {
    await page.evaluate(number => { V3D.goHole(number, true, true); V3D.setCam('top', true); }, n);
    await page.waitForTimeout(1000);
    await page.screenshot({ path: path.join(output, `hole-${n}.png`) });
  }
  // Rebuild on a changed tee and on bag edits; the minimap and 3D must agree.
  await page.evaluate(() => { V3D.goHole(1, false, true); document.querySelectorAll('.tee')[4].click(); });
  const changedTee = await page.evaluate(() => ({ strategy: V3D.caddie().strategy, origin: V3D.HOLES[0].tees.marks[4].c }));
  if (JSON.stringify(changedTee.strategy.origin) !== JSON.stringify(changedTee.origin)) errors.push('Selected tee not used');
  await page.click('#bagBtn');
  await page.locator('#bagList .bag-distance').first().fill('225');
  await page.click('.bag-save');
  const bagChanged = await page.evaluate(() => V3D.caddie());
  if (bagChanged.bag[0].carry !== 225) errors.push('Bag update failed');
  await page.click('#strategyBtn');
  await page.click('#strategyBtn');
  if (!await page.evaluate(() => V3D.caddie().strategyOn)) errors.push('Strategy toggle failed');
  const blocked = reports.find(r => r.status !== 'playable' && !r.originClear);
  if (blocked) {
    await page.evaluate(({ hole, tee }) => {
      V3D.goHole(hole, false, true); document.querySelectorAll('.tee')[tee - 1].click();
    }, blocked);
    if (!await page.locator('#strategyStatus').isVisible()) errors.push('Missing blocked-route status');
    if (await page.evaluate(() => V3D.caddie().strategy.primary !== null)) errors.push('Blocked route has a target');
    await page.click('#strategyBtn');
    if (await page.locator('#strategyStatus').isVisible()) errors.push('Status remains visible when strategy is off');
  }
  for (const n of [1, 7, 11]) {
    if (reports.find(r => r.hole === n && r.tee === 2)?.status !== 'playable') errors.push(`Reported hole ${n} has no playable line`);
  }
}
