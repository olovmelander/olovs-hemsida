import { describe, expect, it } from 'vitest';
import { readChannel, buildStreamWater, STREAM_WATER } from './stream-water.mjs';

/* a ditch running east along z = 0.8 (the traced line at z = 0 is 0.8 m off it): a 1.2 m
   wide cut 0.6 m deep in ground at 10 m, falling 1 cm a metre; a road crosses it at
   x = 60-66 on a culvert, and from x = 120 it is piped (no cut) */
const ground = (x, z) => {
  const fall = -0.01 * x;
  if (x >= 60 && x <= 66) return 10.3 + fall;
  if (x >= 120) return 10 + fall;
  const off = Math.abs(z - 0.8);
  return off <= 0.6 ? 9.4 + fall : off <= 1.6 ? 9.4 + (off - 0.6) * 0.6 + fall : 10 + fall;
};
const line = [[0, 0], [160, 0]];

describe('water in the ditches', () => {
  const samples = readChannel(line, 1.5, ground);
  const at = x => samples.reduce((best, s) => (Math.abs(s.x - x) < Math.abs(best.x - x) ? s : best));

  it('stands a little over the floor of the cut, on the cut itself', () => {
    const s = at(30);
    expect(s.wet).toBe(true);
    expect(Math.abs(s.z - 0.8)).toBeLessThanOrEqual(0.6);
    const floor = 9.4 - 0.3;
    expect(s.surface - floor).toBeGreaterThanOrEqual(STREAM_WATER.minimumDepthMetres - 1e-6);
    expect(s.surface - floor).toBeLessThanOrEqual(STREAM_WATER.maximumDepthMetres + 1e-6);
    /* across to where the ground rises over it, no further */
    expect(s.left + s.right).toBeGreaterThan(1);
    expect(s.left + s.right).toBeLessThan(3);
  });

  it('keeps a drain to its mapped width on a broad flat-bottomed trough', () => {
    /* Tjusta's 12th (6 December): the laser's 1 m ground reads a 1 m drain as a trough 6 m
       across at its floor, 0.4 m deep */
    const trough = (x, z) => (Math.abs(z) <= 3 ? 9.6 : 10) - 0.01 * x;
    const wide = readChannel(line, 1, trough).find(s => s.wet && s.x > 20);
    expect(wide.left + wide.right).toBeLessThanOrEqual(1 + 2 * STREAM_WATER.widthReachMetres + 1e-6);
    const before = readChannel(line, 1, trough, { widthReachMetres: null }).find(s => s.wet && s.x > 20);
    expect(before.left + before.right).toBeGreaterThan(5);
  });

  it('keeps a ditch whole over a short stretch read shallow, and not over a long one or one with no cut', () => {
    /* the banks over x = 99-101 stand 0.2 m over the floor: one 2 m sample of the line, its floor level with the rest */
    const low = (lo, hi, top = 9.6) => (x, z) => (x > lo && x < hi ? Math.min(ground(x, z), top - 0.01 * x) : ground(x, z));
    const dip = low(99, 101);
    const whole = readChannel(line, 1.5, dip);
    expect(whole.find(s => Math.abs(s.x - 100) < 0.5).wet).toBe(true);
    expect(whole.filter(s => s.x > 70 && s.x < 118).every(s => s.wet)).toBe(true);
    /* over 6 m and over 12 m too, as in front of Ängsö's 9th green (15 December) */
    for (const [lo, hi] of [[97, 103], [93, 105]]) {
      const shallow = readChannel(line, 1.5, low(lo, hi));
      expect(shallow.filter(s => s.x > 70 && s.x < 118).every(s => s.wet)).toBe(true);
      /* the before, ?ditchgaps=1: the lone sample alone */
      expect(readChannel(line, 1.5, low(lo, hi), { bridgeMetres: 2 }).find(s => Math.abs(s.x - 100) < 0.5).wet).toBe(false);
    }
    /* longer than 12 m it is a stretch the laser shows filled, and stays dry */
    expect(readChannel(line, 1.5, low(85, 105)).find(s => Math.abs(s.x - 96) < 0.5).wet).toBe(false);
    /* and with banks under half the rule's cut (a pipe at grade) it stays dry however short */
    expect(readChannel(line, 1.5, low(97, 103, 9.5)).find(s => Math.abs(s.x - 100) < 0.5).wet).toBe(false);
  });

  it('leaves a ditch to the lake it runs into', () => {
    const wet = readChannel(line, 1.5, ground, {}, x => x < 20);
    expect(wet.filter(s => s.x < 19).every(s => !s.wet)).toBe(true);
    expect(wet.some(s => s.x > 25 && s.wet)).toBe(true);
  });

  it('keeps the road over its culvert dry, and a piped stretch', () => {
    expect(at(63).wet).toBe(false);
    expect(at(140).wet).toBe(false);
    expect(at(80).wet).toBe(true);
  });

  it('draws the wet runs as one geometry, fading at their edges', () => {
    const water = buildStreamWater([{ line, w: 1.5 }, { line: [[0, 50]], w: 1 }], ground);
    expect(water.runs).toBe(2);
    expect(water.metres).toBeGreaterThan(90);
    expect(water.positions.length / 3).toBe(water.shore.length);
    expect(water.indices.length % 3).toBe(0);
    /* the banks' vertices fade to nothing, the middle's are water */
    expect(water.shore[0]).toBe(0);
    /* a run begins from nothing, and is water a few samples in */
    expect(water.shore[1]).toBe(0);
    expect(water.shore[3 * 5 + 1]).toBeGreaterThan(1.5);
    expect(Math.max(...water.indices)).toBeLessThan(water.positions.length / 3);
  });
});
