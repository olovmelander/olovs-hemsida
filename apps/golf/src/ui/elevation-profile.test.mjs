/* The height profile is the map's (map-session.js refreshProfile), for any strip height. */
import { describe, expect, it } from 'vitest';
import { buildProfileViewModel, ON_THE_STRIP_METRES, PROFILE_HEIGHT } from './elevation-profile.mjs';

/* a 300 m hole running north (z up), the ground rising 6 m over its last 100 m */
const path = [[0, 0], [0, 150], [0, 300]];
const rising = (x, z) => (z > 200 ? (z - 200) * 0.06 : 0);
const coords = curve => curve.split(/[ML]/).filter(Boolean).map(pair => pair.trim().split(' ').map(Number));

describe('elevation profile view model', () => {
  it('draws the whole hole from the tee, rising to the green', () => {
    const model = buildProfileViewModel({ path, heightAt: rising });
    expect(model.distance).toBeCloseTo(300, 5);
    expect(model.walked).toBe(0);
    expect(model.walkedWidth).toBe(0);
    expect(model.you).toBeNull();
    const points = coords(model.curve);
    expect(points[0][0]).toBe(0);
    expect(points.at(-1)[0]).toBeCloseTo(300, 1);
    /* SVG y grows downward: the green end stands higher than the tee */
    expect(points.at(-1)[1]).toBeLessThan(points[0][1]);
    expect(model.fill.endsWith('L300 44 L0 44 Z')).toBe(true);
    expect(model.text).toBe('6 m uppför till green');
    expect(model.aria).toContain('Höjdprofil över hålet, 300 meter');
  });

  it('keeps every point inside the strip, at either height', () => {
    for (const height of [PROFILE_HEIGHT.standard, PROFILE_HEIGHT.compact]) {
      const model = buildProfileViewModel({ path, heightAt: (x, z) => Math.sin(z / 20) * 30, height });
      for (const [x, y] of coords(model.curve)) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(300.05);
        expect(y).toBeGreaterThanOrEqual(5 * height / 44 - 1e-9);
        expect(y).toBeLessThanOrEqual(37 * height / 44 + 1e-9);
      }
    }
  });

  it('marks the player and steps back what is behind them', () => {
    const model = buildProfileViewModel({ path, heightAt: rising, from: [3, 150], target: [0, 250] });
    expect(model.you).not.toBeNull();
    expect(model.you.share).toBeCloseTo(0.5, 2);
    expect(model.walked).toBeCloseTo(0.5, 2);
    expect(model.walkedWidth).toBeGreaterThan(0);
    expect(model.aim.share).toBeCloseTo(250 / 300, 2);
    expect(model.aim.x).toBeGreaterThan(model.you.x);
    expect(model.aria).toMatch(/Du är 150 av 300 meter in på hålet/);
  });

  it('leaves a player far off the hole off the strip', () => {
    const model = buildProfileViewModel({ path, heightAt: rising, from: [ON_THE_STRIP_METRES + 40, 150] });
    expect(model.you).toBeNull();
    expect(model.walked).toBe(0);
  });

  it('calls flat ground flat and reads what the rest plays like in the air', () => {
    const flat = buildProfileViewModel({ path, heightAt: () => 12 });
    expect(flat.text).toBe('Plant till green');
    const into = buildProfileViewModel({ path, heightAt: () => 12, weather: { windFromDeg: 0, windMs: 8, tempC: 15 } });
    const behind = buildProfileViewModel({ path, heightAt: () => 12, weather: { windFromDeg: 180, windMs: 8, tempC: 15 } });
    expect(into.plays).not.toBe(behind.plays);
    expect(into.playsText).toMatch(/^Spelas \d+ m$/);
  });

  it("says the caller's own plays-as number when it gives one", () => {
    const own = buildProfileViewModel({ path, heightAt: () => 12, plays: 163.6 });
    expect(own.plays).toBe(163.6);
    expect(own.playsText).toBe('Spelas 164 m');
    const unset = buildProfileViewModel({ path, heightAt: () => 12, plays: null });
    expect(unset.playsText).toMatch(/^Spelas \d+ m$/);
  });

  it('draws nothing without a path or ground', () => {
    expect(buildProfileViewModel({ path: [[0, 0]], heightAt: rising })).toBeNull();
    expect(buildProfileViewModel({ path, heightAt: null })).toBeNull();
    expect(buildProfileViewModel({ path, heightAt: () => NaN })).toBeNull();
  });
});
