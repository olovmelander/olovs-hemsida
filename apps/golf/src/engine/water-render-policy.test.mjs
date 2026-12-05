import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LessDepth, LessEqualDepth, Matrix4, MeshBasicNodeMaterial, Vector3, WebGPUCoordinateSystem } from 'three/webgpu';
import { configureWaterDepth, configureWaterRenderPasses, measuredSheetLift, MEASURED_SHEET, waterSheetIsOpaque, MEASURED_WATER_CLEARANCE_METRES } from './water-render-policy.mjs';
import { coastalCameraNear } from './coastal-camera-depth.mjs';

const projection = (reversed, near = 1) => {
  const top = near * Math.tan(48 * Math.PI / 360);
  return new Matrix4().makePerspective(-top, top, top, -top, near, 14000, WebGPUCoordinateSystem, reversed);
};
const projectedDepth = (matrix, distance) => new Vector3(0, 0, -distance).applyMatrix4(matrix).z;
const fixed24 = depth => Math.round(depth * (2 ** 24 - 1)) / (2 ** 24 - 1);

describe.each([
  { label: 'conventional 24-bit', reversed: false, storeDepth: fixed24, unit: 1 / (2 ** 24 - 1) },
  // A large ocean triangle clipped at the near plane has max depth 1.
  // Float bias is calculated from that triangle maximum (23 mantissa bits),
  // even when the fragment in question is kilometres away at depth ~0.0002.
  { label: 'reversed float with a near-clipped ocean triangle', reversed: true, storeDepth: Math.fround, unit: 2 ** -23 },
])('coastal occlusion: $label', ({ reversed, storeDepth, unit }) => {
  it('keeps low foreground land in front of water across distance and view pitch', () => {
    const matrix = projection(reversed), sign = reversed ? 1 : -1;
    const material = configureWaterDepth(new MeshBasicNodeMaterial(), { measuredOnly: true, depthSign: sign });
    let oldLeaks = 0;
    for (const distance of [250, 1000, 4200]) for (const pitch of [2, 8, 30]) {
      // The same viewing ray meets low land, then the sea sheet behind it.
      // Six centimetres above the displayed sea is still dry land.
      const seaDistance = distance + MEASURED_WATER_CLEARANCE_METRES / Math.sin(pitch * Math.PI / 180);
      const land = storeDepth(projectedDepth(matrix, distance));
      const sea = projectedDepth(matrix, seaDistance);
      const inFront = (depth, strict) => reversed
        ? (strict ? depth > land : depth >= land)
        : (strict ? depth < land : depth <= land);
      const offset = material.polygonOffset ? material.polygonOffsetUnits * unit : 0;
      expect(inFront(storeDepth(sea + offset), material.depthFunc === LessDepth), `${distance} m / ${pitch}°`).toBe(false);
      // Negative control: the previous constant-only policy must reproduce
      // the failure, or this regression would pass without the fix.
      if (inFront(storeDepth(sea + sign * 2 * unit))) oldLeaks++;
    }
    expect(oldLeaks).toBeGreaterThan(0);
    expect(material.depthTest).toBe(true);
    expect(material.depthFunc).toBe(LessDepth);
    expect(material.polygonOffsetFactor).toBe(0);
    expect(material.polygonOffsetUnits).toBe(0);
  });
});

it('keeps physically separated sea visible above the laser surface with reversed float depth', () => {
  const matrix = projection(true);
  for (const distance of [250, 1000, 4200]) for (const pitch of [2, 8, 30]) {
    // Visby: measured sea 0.23 m, laser plate 0.24 m, displayed sea 0.29 m.
    const clearance = 0.23 + MEASURED_WATER_CLEARANCE_METRES - 0.24;
    const bedDistance = distance + clearance / Math.sin(pitch * Math.PI / 180);
    expect(Math.fround(projectedDepth(matrix, distance)))
      .toBeGreaterThan(Math.fround(projectedDepth(matrix, bedDistance)));
  }
});

it('retains carved inland water depth policy and flat-mask pass behavior', () => {
  for (const depthSign of [-1, 1]) {
    const material = configureWaterDepth(new MeshBasicNodeMaterial(), { depthSign });
    expect(material.polygonOffset).toBe(true);
    expect(material.polygonOffsetFactor).toBe(depthSign);
    expect(material.polygonOffsetUnits).toBe(depthSign * 2);
    expect(material.depthFunc).toBe(LessEqualDepth);
    configureWaterRenderPasses(material);
    expect(material.forceSinglePass).toBe(true);
    configureWaterRenderPasses(material, { mask: {} });
    expect(material.forceSinglePass).toBe(false);
  }
});

it.each([false, true])('separates coastal sea and dry land with fixed 24-bit depth (reversed=%s)', reversed => {
  let oldSeaTies = 0;
  for (const distance of [250, 1000, 2500, 4200]) for (const pitch of [2, 8, 30]) {
    const sine = Math.sin(pitch * Math.PI / 180);
    const near = coastalCameraNear({ enabled: true, cameraHeight: distance * sine + 0.29,
      terrainCeiling: 58.06, focusDistance: distance });
    const matrix = projection(reversed, near), old = projection(reversed);
    const bedDistance = distance + 0.05 / sine;
    const sea = fixed24(projectedDepth(matrix, distance));
    const bed = fixed24(projectedDepth(matrix, bedDistance));
    const dry = fixed24(projectedDepth(matrix, distance - 0.06 / sine));
    expect(reversed ? sea > bed : sea < bed, `${distance} m / ${pitch}° sea`).toBe(true);
    expect(reversed ? sea > dry : sea < dry, `${distance} m / ${pitch}° dry land`).toBe(false);
    if (fixed24(projectedDepth(old, distance)) === fixed24(projectedDepth(old, bedDistance))) oldSeaTies++;
  }
  expect(oldSeaTies).toBeGreaterThan(0);
});

describe('a sheet is see-through only where a bed is drawn under it', () => {
  it('draws a measured sea (no bed) and the connected ocean opaque, a carved lake through its ramp', () => {
    /* Visby: measured-only ground, showBed false -- the sheet must not paint
       the coastal mask's 32 m cells (plate behind it) against the sky (nothing
       behind it) as two tones of sea */
    expect(waterSheetIsOpaque({ ocean: false, showBed: false })).toBe(true);
    expect(waterSheetIsOpaque({ ocean: true, showBed: false })).toBe(true);
    expect(waterSheetIsOpaque({ ocean: true, showBed: true })).toBe(true);
    /* the carved inland lakes and the flat-water sheets keep their bed read-through */
    expect(waterSheetIsOpaque({ ocean: false, showBed: true })).toBe(false);
    expect(waterSheetIsOpaque()).toBe(false);
  });
});

const square = (half) => [[-half, -half], [half, -half], [half, half], [-half, half]];

describe("a measured ground's sheet", () => {
  /* Tortuna's pond by the 1st, in small: a plate at the level, and inside the traced outline
     a notch 5-10 cm over it and a margin to 20 cm, which the photos see as water */
  const level = 21.66;
  const pond = (x, z) => (x > 10 && x < 16 && z < 0 ? level + 0.08 : x < -16 ? level + 0.18 : level);

  it('stands over the ground inside its outline that the game calls water, and no higher', () => {
    const sheet = measuredSheetLift({ ring: square(20), level, heightAt: pond });
    expect(sheet.lift).toBe(0.2);
    expect(sheet.coveredShare).toBe(1);
    expect(sheet.lift).toBeLessThanOrEqual(MEASURED_SHEET.gameWaterMetres);
  });

  it('keeps its 6 cm over a plate the outline holds, and gives no lift to ground the game calls dry', () => {
    expect(measuredSheetLift({ ring: square(20), level, heightAt: () => level }).lift).toBe(MEASURED_WATER_CLEARANCE_METRES);
    expect(MEASURED_SHEET.minimumMetres).toBe(MEASURED_WATER_CLEARANCE_METRES);
    /* a mound 0.6 m over the water: the laser's ground over the game's water stays above the sheet */
    const mound = (x, z) => (Math.hypot(x, z) < 6 ? level + 0.6 : level);
    expect(measuredSheetLift({ ring: square(20), level, heightAt: mound }).lift).toBe(MEASURED_WATER_CLEARANCE_METRES);
  });

  it('leaves the last share of a rise to the bank, and reads no ground on an island', () => {
    /* a fortieth of the inside rises to 25 cm: that is past the share the sheet covers */
    const strip = (x) => (x > 19 ? level + 0.25 : level);
    expect(measuredSheetLift({ ring: square(20), level, heightAt: strip }).lift).toBe(MEASURED_WATER_CLEARANCE_METRES);
    const islanded = (x, z) => (Math.hypot(x, z) < 8 ? level + 0.2 : level);
    expect(measuredSheetLift({ ring: square(20), level, heightAt: islanded }).lift).toBe(0.22);
    expect(measuredSheetLift({ ring: square(20), islands: [square(9)], level, heightAt: islanded }).lift).toBe(MEASURED_WATER_CLEARANCE_METRES);
  });

  it('is how the detailed course stands every measured lake, and what stands on the water stands on the sheet', () => {
    const main = fs.readFileSync(new URL('../main.js', import.meta.url), 'utf8');
    expect(main).toContain("measuredSheetLift({ ring: w.ring, islands: w.innerRings ?? [], level: w.level, heightAt: terrainH }).lift");
    expect(main).toContain('m.position.y = w.sheetLift;');
    expect(main.split('level: drawnWaterLevel(w)').length - 1).toBe(3);
    expect(main).not.toMatch(/\.map\(w => \(\{ id: w\.id, ring: w\.ring, level: w\.level \}\)\)/);
  });
});
