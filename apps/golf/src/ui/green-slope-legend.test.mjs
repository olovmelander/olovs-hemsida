/* The slope legend names the map's own five steps in the grid's own colours. */
import { describe, expect, it } from 'vitest';
import { SLOPE_STEPS, slopeColor } from '../map/map-greengrid.mjs';
import { SLOPE_LEGEND_TITLE, slopeLegendSteps, slopeSummaryText } from './green-slope-legend.mjs';

describe('green slope legend', () => {
  it('has the five steps of the map, each in the colour the grid draws it', () => {
    const steps = slopeLegendSteps();
    expect(steps.map(step => step.label)).toEqual(SLOPE_STEPS.map(step => step.label));
    steps.forEach((step, i) => {
      expect(step.rgb).toEqual(slopeColor(SLOPE_STEPS[i].slope).map(channel => Math.round(channel * 255)));
      for (const channel of step.rgb) expect(channel).toBeGreaterThanOrEqual(0);
    });
    expect(SLOPE_LEGEND_TITLE).toBe('Lutning %');
  });

  it('says the green\'s mean and steepest slope with a decimal comma', () => {
    expect(slopeSummaryText({ meanSlope: 2.14, maxSlope: 4.56 })).toBe('Snitt 2,1 % · max 4,6 %');
    expect(slopeSummaryText({ meanSlope: '1.0', maxSlope: '3.5' })).toBe('Snitt 1,0 % · max 3,5 %');
  });

  it('says nothing without both numbers', () => {
    expect(slopeSummaryText(null)).toBe('');
    expect(slopeSummaryText({ meanSlope: 2 })).toBe('');
    expect(slopeSummaryText({ meanSlope: NaN, maxSlope: 3 })).toBe('');
  });
});
