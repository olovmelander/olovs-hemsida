import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { RAKE_RUNS, STONE_FOOT, WEAR_BANDS, wornGroundOptions } from './worn-ground.mjs';
import { preparedTintAllowed } from './prepared-ground-tint.mjs';
import { SURFACE } from './surface.js';

const source = name => fs.readFileSync(new URL(name, import.meta.url), 'utf8');

describe('sand and worn edges', () => {
  const before = '?rakerun=0&wearband=0&stonefoot=0';
  const controls = { rakerun: 'rake', wearband: 'wear', stonefoot: 'foot' };

  it('switches each part on its own and leaves the prepared tint valid', () => {
    expect(wornGroundOptions('')).toEqual({ rake: true, wear: true, foot: true });
    expect(wornGroundOptions(before)).toBeNull();
    expect(preparedTintAllowed(before)).toBe(true);
    for (const [param, key] of Object.entries(controls)) {
      expect(wornGroundOptions(`?${param}=0`)).toEqual({ rake: true, wear: true, foot: true, [key]: false });
      expect(preparedTintAllowed(`?${param}=0`)).toBe(true);
    }
  });

  it('leaves a phone its earlier graph, also at high quality', () => {
    expect(wornGroundOptions('?q=hi', { phone: true })).toBeNull();
    expect(wornGroundOptions('?q=lo', { phone: false })).toEqual({ rake: true, wear: true, foot: true });
  });

  it('rakes the rim and the bowl apart, and quieter than the one sheet was', () => {
    const R = RAKE_RUNS;
    /* the rim pass has left before the bowl's passes are whole: at most a hand of both */
    expect(R.rim[3] - R.bowl[0]).toBeLessThan(0.05);
    expect(R.bowl[1]).toBeGreaterThan(R.rim[3]);
    /* the teeth: less tone and less tilt than the sheet's 0.062 and 0.24, and gone sooner than its 2.5 radians a pixel */
    expect(R.tone).toBeLessThan(0.062);
    expect(R.slope).toBeLessThan(0.24);
    expect(R.resolved[1]).toBeLessThan(2.5);
    /* a pass is the lane the playing-height materials draw, and leaves its neighbours by a few degrees only */
    expect(R.head).toBe(0.58);
    expect(R.swing).toBeLessThan(0.1);
  });

  it('keeps the bands gentle at a way\'s middle, where its distance field ripples', () => {
    const W = WEAR_BANDS;
    expect(W.line[3] - W.line[2]).toBeGreaterThanOrEqual(0.8);
    expect(W.crown[1] - W.crown[0]).toBeGreaterThanOrEqual(1.2);
    expect(Object.keys(W.classes).map(Number).sort((a, b) => a - b))
      .toEqual([SURFACE.PATH, SURFACE.ASPHALT, SURFACE.GRAVEL, SURFACE.DIRT].sort((a, b) => a - b));
    for (const k of Object.values(W.classes)) {
      expect(k.packed).toBeLessThanOrEqual(0.15);
      expect(k.patch).toBeLessThanOrEqual(0.25);
    }
    /* tarmac stays dark: a little grit on its lines, not a grey road */
    expect(W.classes[SURFACE.ASPHALT].dust).toBeLessThan(0.15);
  });

  it('stands a stone\'s foot in metres', () => {
    expect(STONE_FOOT.skirt).toBeGreaterThan(0.1);
    expect(STONE_FOOT.skirt).toBeLessThan(0.4);
    expect(STONE_FOOT.shadeDepth).toBeLessThanOrEqual(0.2);
    const mesh = source('./rock-stones-mesh.mjs');
    expect(mesh).toContain("geometry.setAttribute('aStoneHeight'");
    expect(mesh).toContain("positionGeometry.y.mul(attribute('aStoneHeight', 'float'))");
  });

  it('reaches the ground and the stones from the one choice made at boot', () => {
    const main = source('../main.js');
    expect(main).toContain('const WORN_GROUND = wornGroundOptions(location.search, { phone: phoneDevice });');
    expect(main).toContain('wornGround: WORN_GROUND,');
    expect(main).toContain('foot: !!WORN_GROUND?.foot');
    expect(source('./material.js')).toContain('wornGround: options.wornGround');
    const core = source('./ground-material-core.mjs');
    expect(core).toContain('shading.wornGround?.rake ? rakeRuns(');
    expect(core).toContain('const wearBands = !!(shading.wornGround?.wear && taps);');
  });
});
