import { describe, expect, it } from 'vitest';
import * as angso from './angso.js';

describe('Ängsö\'s scenery', () => {
  it('draws its traced granite in the grey Johannesberg\'s review measured, never the palette\'s blue-grey', async () => {
    const { groundAppearance: johannesberg } = await import('./johannesberg-ground-surfaces.mjs');
    expect(angso.groundAppearance.palette.rock).toBe(johannesberg.palette.rock);
    const rgb = hex => [hex >> 16, (hex >> 8) & 255, hex & 255];
    const [r, g, b] = rgb(angso.groundAppearance.palette.rock);
    expect(b).toBeLessThanOrEqual(Math.min(r, g));
  });
});
