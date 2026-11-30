/* How the map shows itself, and the test round's diary. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { activeFrameMs, displayChoices, keyColumns, resolveSunActive, sleepPreference, sunModeOf } from './map-display.mjs';
import { diaryCounts, parseDiary, trimDiary } from './map-diary.mjs';

const plain = { contrast: false, textPixels: 16 };

describe('adaptive rendering frame times', () => {
  const drawn = { start: 100, end: 120 };

  it('counts a slow frame when the next one was already requested while drawing', () => {
    expect(activeFrameMs(drawn, 115, 430)).toBe(330);
    expect(activeFrameMs({ start: 100, end: 450 }, 445, 460)).toBe(360);
  });

  it('excludes waiting for input, an idle map, and the first frame after the tab wakes', () => {
    expect(activeFrameMs(drawn, 200, 215)).toBe(35);
    expect(activeFrameMs(drawn, 1500, 1510)).toBeNull();
    expect(activeFrameMs({ start: 100, end: null }, 115, 50000)).toBeNull();
  });
});

describe('the display choices', () => {
  it('start from the phone\'s own settings', () => {
    expect(displayChoices(null, plain)).toEqual({ sun: false, large: false, left: false });
    expect(displayChoices(null, { contrast: true, textPixels: 21 })).toEqual({ sun: true, large: true, left: false });
  });

  it('leave a system text size at its default alone', () => {
    expect(displayChoices(null, { contrast: false, textPixels: 17 }).large).toBe(false);
  });

  it('keep what the player chose over the phone', () => {
    const saved = JSON.stringify({ sun: false, large: false, left: true });
    expect(displayChoices(saved, { contrast: true, textPixels: 21 })).toEqual({ sun: false, large: false, left: true });
  });

  it('take a damaged store for no choice at all', () => {
    expect(displayChoices('{', plain)).toEqual({ sun: false, large: false, left: false });
    expect(displayChoices('null', plain)).toEqual({ sun: false, large: false, left: false });
  });

  it('resolve Auto Solläge from solar elevation during active rounds and system contrast', () => {
    expect(sunModeOf(null)).toBe('auto');
    expect(sunModeOf(JSON.stringify({ sun: true }))).toBe('dag');
    expect(sunModeOf(JSON.stringify({ sun: false }))).toBe('natt');
    expect(sunModeOf(JSON.stringify({ sunMode: 'auto', sun: true }))).toBe('auto');
    expect(resolveSunActive('dag', { contrast: false, solarElevation: -5, activeRound: false })).toBe(true);
    expect(resolveSunActive('natt', { contrast: true, solarElevation: 45, activeRound: true })).toBe(false);
    expect(resolveSunActive('auto', { contrast: false, solarElevation: 22, activeRound: true })).toBe(true);
    expect(resolveSunActive('auto', { contrast: false, solarElevation: 22, activeRound: false })).toBe(false);
    expect(resolveSunActive('auto', { contrast: false, solarElevation: 4, activeRound: true })).toBe(false);
    expect(resolveSunActive('auto', { contrast: true, solarElevation: -2, activeRound: false })).toBe(true);
    expect(sleepPreference(null)).toBe(false);
    expect(sleepPreference(JSON.stringify({ allowSleep: true }))).toBe(true);
  });
});

describe('the diary', () => {
  it('keeps the newest entries', () => {
    expect(trimDiary([1, 2, 3, 4], 2)).toEqual([3, 4]);
    const short = [1];
    expect(trimDiary(short, 2)).toBe(short);
  });

  it('reads a damaged store as empty', () => {
    expect(parseDiary('{')).toEqual([]);
    expect(parseDiary('{"a":1}')).toEqual([]);
    expect(parseDiary('[[1,"lock"]]')).toEqual([[1, 'lock']]);
  });

  it('counts by kind', () => {
    expect(diaryCounts([[1, 'lock'], [2, 'slip'], [3, 'lock', 'driver']])).toEqual({ lock: 2, slip: 1 });
  });
});

describe('the bottom stack', () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const template = fs.readFileSync(path.join(here, 'map-session.js'), 'utf8');
  const css = fs.readFileSync(path.join(here, '../styles/course-map.css'), 'utf8');

  it('gives a message one home, the top of the stack, so it never covers the card the golfer reads', () => {
    /* Placed by itself 68 px over the dock, "428 km från närmaste hål" covered the measure card and cut its
       last line (owner, 27 November). */
    const stack = template.slice(template.indexOf('<section class="map-bottom">'));
    expect(stack.split('\n')[1].trim()).toBe('<div class="map-status" data-status hidden role="status"></div>');
    expect(template.match(/data-status hidden/g)).toHaveLength(1);
    const rules = [...css.matchAll(/(^|\n)([^{}\n]*\.map-status[^{}\n]*)\{([^}]*)\}/g)];
    expect(rules.length).toBeGreaterThan(0);
    for (const [, , selector, body] of rules) expect(`${selector}{${body}}`).not.toMatch(/position:\s*(absolute|fixed)|\bbottom:/);
  });

  it('keeps a message visible while a sheet is open, as before, and out of the camera\'s framing', () => {
    expect(css).toMatch(/\.has-sheet \.map-bottom > :not\(\.map-tools\):not\(\.map-status\)/);
    expect(template).toMatch(/ui\.status\.hidden \? mapFoot\.getBoundingClientRect\(\)\.top/);
  });
});

/* What the repaired HUD checks found (check-map-hud.mjs, check-map-field.mjs, 30 November). */
describe('the HUD for a finger, an ear and either hand', () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const template = fs.readFileSync(path.join(here, 'map-session.js'), 'utf8');
  const css = fs.readFileSync(path.join(here, '../styles/course-map.css'), 'utf8');
  const rule = selector => css.match(new RegExp(`(^|\\n)${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{([^}]*)\\}`))?.[2] ?? '';

  it('keeps Meny\'s camera views, Skärmläge and tee chips at the 44 px floor', () => {
    /* At 40 and 36 px they were the menu's only targets under it. */
    for (const selector of ['.map-menu-views button', '.map-sun-seg button']) expect(rule(selector)).toMatch(/min-height: var\(--bv-hit\)/);
    expect(rule('.map-chips .map-chip')).toMatch(/min-width: var\(--bv-hit\)/);
  });

  it('reads the distances out as the player\'s, not as a fix\'s accuracy', () => {
    /* The label beside a live dot is "±5 m" since 27 November; read out it gave "Till greenen ±5 m". */
    const spoken = template.slice(template.indexOf('function greenSpokenFrom()'), template.indexOf('function refreshGreenPlays()'));
    expect(spoken).toMatch(/startsWith\('±'\) \? `från dig \(\$\{shown\}\)`/);
  });

  it('stands the left hand\'s wheel beside a desk\'s docked panel, never under it', () => {
    expect(css).toMatch(/#courseMap\.is-desktop\.is-desk-open\.is-left \.map-thumb-cluster \{ left: calc\(var\(--desk-w\) \+ 24px\); \}/);
    expect(css).toMatch(/#courseMap\.is-desktop\.is-desk-open\.is-left \.map-bottom \{\s*left: calc\(var\(--desk-w\) \+ var\(--side-width\) \+ 36px\);/);
  });
});

describe('score and putt keys a fingertip wide', () => {
  /* On a 375 px phone the score prompt beside the wheel drew its six keys 33 px wide (the HUD tour, 30 November). */
  const width = (cols, key = 44) => cols * key + (cols - 1) * 5;
  it('keeps one row while every key is at least 44 px', () => {
    expect(keyColumns(6, width(6))).toBe(0);
    expect(keyColumns(5, 260)).toBe(0);
    expect(keyColumns(0, 200)).toBe(0);
    expect(keyColumns(6, 0)).toBe(0);
  });
  it('wraps into balanced rows where one row would be narrower', () => {
    expect(keyColumns(6, 223)).toBe(3); /* strokes in a 375 px prompt: three and three */
    expect(keyColumns(5, 203)).toBe(3); /* putts in a 360 px prompt: three and two */
    expect(keyColumns(7, 260)).toBe(4); /* the sheet's six and + on the narrowest phone: four and three */
    for (const [count, room] of [[6, 223], [5, 203], [7, 260], [6, 140]]) {
      const cols = keyColumns(count, room);
      expect((room - (cols - 1) * 5) / cols, `${count} keys in ${room} px`).toBeGreaterThanOrEqual(44);
    }
  });
});
