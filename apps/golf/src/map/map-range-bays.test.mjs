import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { TRACED_TEE_LINE, stationsAlong, tracedTeeLine } from './map-range-bays.mjs';
import { centroidOf } from '../engine/geom.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const model = build => JSON.parse(fs.readFileSync(path.resolve(HERE, `../../../../${build}/course-model.json`), 'utf8'));
const centre = ring => ring.reduce((sum, p) => [sum[0] + p[0] / ring.length, sum[1] + p[1] / ring.length], [0, 0]);
const MAIN = fs.readFileSync(path.resolve(HERE, '../main.js'), 'utf8');

describe('a tee line traced as a line, in the map', () => {
  it('lays a mat in every bay along Johannesberg\'s line, on its strip, toward the field', () => {
    const { scenery } = model('johannesbergbuild');
    const range = scenery.rangeFacilities, field = scenery.range[0];
    expect(range.placement).not.toBe('mat-centres');
    const line = tracedTeeLine(range, field);
    const [a, b] = range.bays, length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    // The two traced points 49.4 m apart, a bay every 5 m: ten bays, where the map drew one mat at each end.
    expect(line.stations).toHaveLength(Math.ceil(length / range.bayPitch) + 1);
    expect(line.mats).toHaveLength(line.stations.length - 1);
    expect(line.paving).toHaveLength(line.stations.length - 1);
    const fieldCentre = centroidOf(field);
    for (const [i, mat] of line.mats.entries()) {
      const [x, z] = line.stations[i], [mx, mz] = centre(mat);
      expect(Math.hypot(mat[1][0] - mat[0][0], mat[1][1] - mat[0][1])).toBeCloseTo(2 * TRACED_TEE_LINE.matHalf, 6);
      expect(Math.hypot(mat[2][0] - mat[1][0], mat[2][1] - mat[1][1])).toBeCloseTo(TRACED_TEE_LINE.matFront + TRACED_TEE_LINE.matBack, 6);
      // in front of the line, toward the field
      expect((mx - x) * (fieldCentre[0] - x) + (mz - z) * (fieldCentre[1] - z)).toBeGreaterThan(0);
      if (i) expect(Math.hypot(x - line.stations[i - 1][0], z - line.stations[i - 1][1])).toBeLessThanOrEqual(range.bayPitch + 1e-9);
    }
  });

  it('follows Puttom\'s bent line at its 3 m pitch', () => {
    const { scenery } = model('puttombuild');
    const line = tracedTeeLine(scenery.rangeFacilities, scenery.range?.[0]);
    expect(line.stations).toEqual(stationsAlong(scenery.rangeFacilities.bays, 3));
    expect(line.mats.length).toBeGreaterThan(scenery.rangeFacilities.bays.length);
  });

  it('leaves measured mats to their own survey', () => {
    expect(tracedTeeLine(model('tjustabuild').scenery.rangeFacilities)).toBeNull();
  });

  it('keeps the detailed course\'s numbers', () => {
    const block = MAIN.slice(MAIN.indexOf('The tee line is one prepared strip'), MAIN.indexOf('The ball-stop net is drawn'));
    expect(block).toContain('quad(A(-1.6), Bq(-1.6), Bq(2.4), A(2.4), STRIP)');
    expect(block).toContain('const back = measured ? -0.9 : -0.1, front = back + 1.8');
    expect(block).toContain('quad(M4(-0.9, back), M4(0.9, back), M4(0.9, front), M4(-0.9, front), MAT)');
    expect(MAIN).toContain('const pitch = RF.bayPitch || 3;');
    expect(TRACED_TEE_LINE).toMatchObject({ pitch: 3, stripBack: 1.6, stripFront: 2.4, matHalf: 0.9, matBack: 0.1, matFront: 1.7 });
  });
});
