import { describe, expect, it } from 'vitest';
import { clippedShoreline, waterShoreDistance } from './water-shore.mjs';

describe('a lake clipped by its extract is not shored by the clip', () => {
  /* a lake cut by the window along x = 200, its real shore a curve on the other three sides */
  const ring = [[200, 0], [200, 300], [120, 310], [40, 280], [0, 150], [30, 30], [110, -10]];
  it('drops the long straight cut on the ring\'s own box from its shore', () => {
    const shoreline = clippedShoreline(ring);
    expect(shoreline.cuts).toBe(1);
    const water = { ring, shoreline };
    expect(waterShoreDistance(198, 150, water)).toBeGreaterThan(60);
    expect(waterShoreDistance(198, 150, { ring })).toBeCloseTo(2, 6);
    expect(waterShoreDistance(5, 150, water)).toBeLessThan(6);
  });
  it('leaves a lake with no such edge alone', () => {
    expect(clippedShoreline([[0, 0], [100, 10], [90, 90], [5, 80]])).toBe(null);
    /* short, or not on the box */
    expect(clippedShoreline([[0, 0], [50, 0], [100, 40], [60, 90]])).toBe(null);
  });
});
