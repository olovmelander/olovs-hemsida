import { describe, expect, it } from 'vitest';
import { float, vec3 } from 'three/tsl';
import { iceColour, packedSnow, snowOnGround, winterFinish } from './snow.mjs';
import { paintedSnow } from './painted-world-lighting.mjs';
import { preparedTintAllowed } from './prepared-ground-tint.mjs';
import { SURFACE } from './surface.js';

// Evaluate the colour expression itself for a fixed channel and snow level.
function sample(expr, snow, channel = 'x') {
  function value(n) {
    if (n === paintedSnow) return snow;
    if (n.isConstNode) return typeof n.value === 'number' ? n.value : n.value[channel];
    if (n.isSplitNode) return n.node.value[n.components];
    const a = value(n.aNode);
    if (n.method === 'saturate') return Math.min(1, Math.max(0, a));
    const b = value(n.bNode);
    if (n.op === '*') return a * b;
    if (n.op === '+') return a + b;
    if (n.op === '-') return a - b;
    const c = value(n.cNode);
    if (n.method === 'clamp') return Math.max(b, Math.min(c, a));
    if (n.method === 'mix') return (1 - c) * a + c * b;
    if (n.method === 'smoothstep') {
      const t = Math.min(1, Math.max(0, (c - a) / (b - a)));
      return t * t * (3 - 2 * t);
    }
    throw new Error('Unknown snow material expression ' + (n.method ?? n.op));
  }
  return value(expr);
}

describe('the ground under winter light', () => {
  const before = '?snowpack=0&snowrim=0&iceedge=0';
  const enabled = { phone: false, enabled: true };
  it('switches each finish independently without invalidating the prepared tint', () => {
    expect(winterFinish(before, enabled)).toBeNull();
    expect(winterFinish('', { ...enabled, phone: true })).toBeNull();
    expect(winterFinish('', { ...enabled, enabled: false })).toBeNull();
    expect(preparedTintAllowed(before)).toBe(true);
    for (const [param, key] of Object.entries({ snowpack: 'pack', snowrim: 'rim', iceedge: 'ice' })) {
      expect(winterFinish('?' + param + '=0', enabled)).toEqual({ pack: true, rim: true, ice: true, [key]: false });
    }
  });
  it('uses the existing cut weights including fractional pixels at the collar', () => {
    const { ROUGH, GREEN, FRINGE, FAIRWAY, SAND, WASTE, GRAVEL } = SURFACE;
    const cut = (id, distance = 2) => sample(packedSnow([id], [float(1)], [float(distance)]), 1);
    expect(cut(GREEN)).toBeGreaterThan(cut(FAIRWAY));
    expect(cut(FAIRWAY)).toBeGreaterThan(cut(FRINGE));
    expect(cut(GREEN, 0)).toBeGreaterThan(cut(FRINGE));
    expect(cut(GREEN, 0)).toBeLessThan(cut(GREEN));
    expect(sample(packedSnow([GREEN, FRINGE], [float(.3), float(.7)], [float(0), float(0)]), 1))
      .toBeCloseTo(.3 * cut(GREEN, 0) + .7 * cut(FRINGE));
    for (const id of [ROUGH, SAND, WASTE, GRAVEL]) expect(cut(id)).toBe(0);
  });
  it('leaves dry and vertical faces alone and varies only the snow on a horizontal cut', () => {
    const ground = (up, extra) => snowOnGround({ colour: vec3(.12), normal: vec3(0, up, 0), ...extra });
    for (const extra of [{ pack: packedSnow([SURFACE.GREEN], [float(1)], [float(2)]) }, { recess: float(.22) }]) {
      const level = ground(1, extra);
      expect(sample(level, 0)).toBeCloseTo(.12);
      expect(sample(ground(0, extra), 1)).toBeCloseTo(.12);
      expect(sample(level, 1)).toBeLessThan(sample(ground(1), 1));
      expect(sample(level, .5)).toBeCloseTo((sample(level, 1) + .12) / 2);
      expect(sample(level, 1, 'z')).toBeGreaterThan(sample(level, 1));
    }
  });
  it('returns to open ice away from the shore at either end of the wind scour range', () => {
    for (const b of [0, 1]) {
      const ice = shore => sample(iceColour({ light: vec3(1), blotch: float(b), shore }), 1);
      expect(ice(float(0))).toBeLessThan(ice(null));
      expect(ice(float(6))).toBeCloseTo(ice(null));
    }
  });
});
