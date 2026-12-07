/* Detaljerad 3D's caddie tools: the pure parts (no slope line in #facts, the rings'
   direction and dashes). */
import { describe, expect, it } from 'vitest';
import { dashedArc, ringBearing, RING_DISTANCES, RINGS_KEY, tidyFactsHtml } from './detailed-caddie-tools.mjs';

const base = 'Tee <b>12 m</b> · Green <b>15 m</b> ö.h.';
const line = (mean, max) => `<br>Greenlutning: snitt <b>${mean}%</b> · max <b>${max}%</b>`;

describe('the green slope line in #facts', () => {
  it('leaves none in the rail however often the grid was built, and hands the legend the newest', () => {
    const tidy = tidyFactsHtml(base + line('1.2', '3.4') + line('1.2', '3.4') + line('1.3', '3.6'));
    expect(tidy.html).toBe(base);
    expect(tidy.numbers).toEqual({ meanSlope: 1.3, maxSlope: 3.6 });
  });

  it('leaves a card without one as it is', () => {
    expect(tidyFactsHtml(base)).toEqual({ html: base, numbers: null });
  });
});

describe('the distance rings', () => {
  const path = [[0, 0], [0, 200], [150, 350]];
  it('face along the way the hole is played', () => {
    expect(ringBearing([0, 0], path)).toBeCloseTo(0, 5);
    /* past the bend they turn toward the green */
    const bend = ringBearing([0, 210], path);
    expect(bend).toBeGreaterThan(0.3);
    expect(bend).toBeLessThan(Math.PI / 2);
  });

  it('are dashes on their radius, spread either side of the bearing', () => {
    const dashes = dashedArc([10, 20], 150, 0);
    expect(dashes.length).toBeGreaterThan(10);
    for (const [a, b] of dashes) {
      expect(Math.hypot(a[0] - 10, a[1] - 20)).toBeCloseTo(150, 6);
      expect(Math.hypot(b[0] - 10, b[1] - 20)).toBeCloseTo(150, 6);
      expect(Math.hypot(b[0] - a[0], b[1] - a[1])).toBeLessThanOrEqual(5.0001);
    }
    const xs = dashes.flat().map(p => p[0] - 10);
    expect(Math.min(...xs)).toBeCloseTo(-Math.max(...xs), 0);
  });

  it('are 100, 150 and 200 m and kept under their own key', () => {
    expect(RING_DISTANCES).toEqual([100, 150, 200]);
    expect(RINGS_KEY).toBe('banvy-det-rings-v1');
  });
});
