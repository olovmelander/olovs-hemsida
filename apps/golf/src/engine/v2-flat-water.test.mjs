import { describe, expect, it } from 'vitest';
import { detectFlatWater, mappedFields, mappedWetlands, rasterFromRingTiles } from './v2-flat-water.mjs';

function raster(width, height, spacing, fill) {
  const heights = new Float32Array(width * height);
  for (let row = 0; row < height; row++) for (let column = 0; column < width; column++) heights[row * width + column] = fill(column, row);
  return { width, height, spacing, x0: -width * spacing / 2, z0: -height * spacing / 2, heights };
}

describe('flat water from the ground', () => {
  /* a 400 x 400 m raster at 4 m: a sloping hillside, a 200 x 120 m lake at 50 m
     with 1 cm noise, and a tiny 20 x 20 m puddle that is too small to count */
  const lake = (c, r) => c >= 20 && c < 70 && r >= 30 && r < 60;
  const puddle = (c, r) => c >= 80 && c < 85 && r >= 80 && r < 85;
  const field = raster(100, 100, 4, (c, r) => (lake(c, r) ? 50 + ((c * 7 + r * 3) % 3) * 0.005 : puddle(c, r) ? 60 : 40 + c * 0.05 + r * 0.02));

  it('finds the lake, not the slope and not the puddle', () => {
    const water = detectFlatWater({ raster: field, minimumCells: 100 });
    expect(water.components.length).toBe(1);
    const [component] = water.components;
    /* the rim cells touch the slope and are not flat; the rest is the lake */
    expect(component.cells).toBeGreaterThanOrEqual(48 * 28);
    expect(component.level).toBeCloseTo(50, 1);
    expect(component.hectares).toBeCloseTo(2.4, 0);
    expect(water.isWaterAt(field.x0 + 45 * 4, field.z0 + 45 * 4)).toBe(true);
    expect(water.isWaterAt(field.x0 + 82 * 4, field.z0 + 82 * 4)).toBe(false);
    expect(water.isWaterAt(field.x0 + 10 * 4, field.z0 + 10 * 4)).toBe(false);
  });

  it('refuses a level flat that lies on land mapped as a field, and keeps the lake beside it', () => {
    /* Tjusta, 6 December: a clay field flooded on the day the laser flew is as level as
       a lake, and was drawn as one. The farmland ring covers the lake's left half and
       all of a level field south of it. */
    const flats = raster(100, 100, 4, (c, r) => (lake(c, r) ? 50 + ((c * 7 + r * 3) % 3) * 0.005
      : c >= 20 && c < 70 && r >= 70 && r < 95 ? 30 : 40 + c * 0.05 + r * 0.02));
    const at = (c, r) => [flats.x0 + c * 4, flats.z0 + r * 4];
    const farmland = [at(15, 45), at(75, 45), at(75, 98), at(15, 98)];
    const without = detectFlatWater({ raster: flats, minimumCells: 100 });
    expect(without.components.length).toBe(2);
    const water = detectFlatWater({ raster: flats, minimumCells: 100, fields: [farmland] });
    expect(water.components.length).toBe(1);
    expect(water.components[0].level).toBeCloseTo(50, 1);
    expect(water.refusedOnField).toHaveLength(1);
    expect(water.refusedOnField[0].fieldShare).toBe(1);
    expect(water.isWaterAt(...at(45, 82))).toBe(false);
    expect(water.isFlatAt(...at(45, 82))).toBe(false);
    /* the lake keeps its half on the field: a field's ring may run over a pond's edge */
    expect(water.isWaterAt(...at(45, 50))).toBe(true);
    const island = [at(15, 65), at(75, 65), at(75, 97), at(15, 97)];
    const fields = mappedFields([{ kind: 'farmland', ring: farmland, innerRings: [island] }]);
    const insideHole = detectFlatWater({ raster: flats, minimumCells: 100, fields });
    expect(insideHole.isWaterAt(...at(45, 82))).toBe(true);
  });

  it('refuses a level flat that lies on land mapped as wetland, and keeps the lake beside it', () => {
    /* Ängsö, 15 December: Mälaren's shore meadows and alder carr lie a hand above the lake and
       level for hectares, and were drawn as lakes with their alders standing in them. The
       wetland ring runs from the lake's shore over the shore plain south of it. */
    const flats = raster(100, 100, 4, (c, r) => (lake(c, r) ? 50 + ((c * 7 + r * 3) % 3) * 0.005
      : c >= 20 && c < 70 && r >= 70 && r < 95 ? 50.1 : 40 + c * 0.05 + r * 0.02));
    const at = (c, r) => [flats.x0 + c * 4, flats.z0 + r * 4];
    const meadow = [at(15, 55), at(75, 55), at(75, 98), at(15, 98)];
    const water = detectFlatWater({ raster: flats, minimumCells: 100, wetlands: mappedWetlands([meadow]) });
    expect(water.components.length).toBe(1);
    expect(water.components[0].level).toBeCloseTo(50, 1);
    expect(water.refusedOnWetland).toHaveLength(1);
    expect(water.refusedOnWetland[0].wetlandShare).toBe(1);
    expect(water.refusedOnField).toHaveLength(0);
    expect(water.isWaterAt(...at(45, 82))).toBe(false);
    /* the lake keeps the part of it the wetland's ring runs over */
    expect(water.isWaterAt(...at(45, 58))).toBe(true);
    /* an area with an island: the island is not wetland, and its flat is a lake again */
    const island = [at(15, 65), at(75, 65), at(75, 97), at(15, 97)];
    const holed = detectFlatWater({ raster: flats, minimumCells: 100, wetlands: mappedWetlands([{ ring: meadow, innerRings: [island] }]) });
    expect(holed.isWaterAt(...at(45, 82))).toBe(true);
    /* nothing mapped as wetland, nothing refused */
    expect(detectFlatWater({ raster: flats, minimumCells: 100 }).components.length).toBe(2);
  });

  it('refuses a gently sloping field, which is smooth everywhere but level nowhere', () => {
    /* The neighbour test only says SMOOTH. A field falling 0.5% is flat to
       2 cm between 4 m neighbours everywhere and still drops 2 m across
       itself; before the level test it was drawn as a lake, which is how
       Ängsö came to paint 46 ha of field, clearing and one road as water. */
    const slope = raster(100, 100, 4, (c, r) => (r >= 20 && r < 70 && c >= 20 && c < 70 ? 10 + r * 0.02 : 40 + c * 0.4));
    const water = detectFlatWater({ raster: slope, minimumCells: 100 });
    expect(water.components.length).toBe(0);
    expect(water.refusedNotLevel.length).toBe(1);
    expect(water.refusedNotLevel[0].levelFraction).toBeLessThan(0.5);
    expect(water.isWaterAt(slope.x0 + 45 * 4, slope.z0 + 45 * 4)).toBe(false);
  });

  it.each([0.04, 0.08])('does not mistake %f m height bins on a field for separate lakes', heightScaleMetres => {
    const slope = raster(180, 100, 8, (c, r) =>
      heightScaleMetres * Math.round((16.1 + c * 0.004) / heightScaleMetres));
    slope.heightScaleMetres = heightScaleMetres;
    // Reproduce the old terraces; changing the physical-level criterion is
    // not necessary once neighbouring bins belong to the same component.
    expect(detectFlatWater({ raster: slope }).components.length).toBeGreaterThan(3);
    const water = detectFlatWater({ raster: slope, quantizationAware: true });
    expect(water.components).toHaveLength(0);
    expect(water.refusedNotLevel).toHaveLength(1);
    expect(water.mask.some(Boolean)).toBe(false);
  });

  it('keeps a real level lake beside a quantized sloping field', () => {
    const heightScaleMetres = 0.08;
    const ground = raster(180, 100, 8, (c, r) =>
      c >= 110 && c < 160 && r >= 20 && r < 80 ? 204
        : c < 90 ? heightScaleMetres * Math.round((208 + c * 0.004) / heightScaleMetres)
          : 210 + c * 0.4 + r * 0.5);
    ground.heightScaleMetres = heightScaleMetres;
    const water = detectFlatWater({ raster: ground, quantizationAware: true });
    expect(water.components).toHaveLength(1);
    expect(water.isWaterAt(ground.x0 + 130 * 8, ground.z0 + 50 * 8)).toBe(true);
    expect(water.isWaterAt(ground.x0 + 40 * 8, ground.z0 + 50 * 8)).toBe(false);
    expect(water.components[0].level).toBe(204);
  });

  it('keeps a lake that is level even where its own noise straddles the tolerance', () => {
    /* the discriminator is the FRACTION at one height, not the extreme: a real
       surface with a few disturbed cells is still a surface */
    const noisy = raster(100, 100, 4, (c, r) => (c >= 20 && c < 70 && r >= 30 && r < 60
      ? (c === 21 && r === 31 ? 50.4 : 50 + ((c * 7 + r * 3) % 3) * 0.005)
      : 40 + c * 0.05 + r * 0.02));
    const water = detectFlatWater({ raster: noisy, minimumCells: 100 });
    expect(water.components.length).toBe(1);
    expect(water.components[0].levelFraction).toBeGreaterThan(0.95);
  });

  it('leaves the part of the lake a known ring already draws, and takes that ring\'s level', () => {
    /* a ring covering the western half of the lake, on the legacy datum */
    const ring = [[field.x0 + 20 * 4, field.z0 + 30 * 4], [field.x0 + 45 * 4, field.z0 + 30 * 4], [field.x0 + 45 * 4, field.z0 + 60 * 4], [field.x0 + 20 * 4, field.z0 + 60 * 4]];
    const water = detectFlatWater({ raster: field, minimumCells: 100, knownBodies: [{ ring, level: 50.4 }], ringMarginMetres: 0 });
    const [component] = water.components;
    expect(component.level).toBe(50.4);
    expect(component.knownCells).toBeGreaterThan(0);
    expect(water.isWaterAt(field.x0 + 30 * 4, field.z0 + 45 * 4)).toBe(false);
    expect(water.isWaterAt(field.x0 + 60 * 4, field.z0 + 45 * 4)).toBe(true);
    expect(water.isFlatAt(field.x0 + 30 * 4, field.z0 + 45 * 4)).toBe(true);
  });

  it.each([4, 8, 16])('keeps the lake area threshold in metres on a %i m ring', spacing => {
    const n = 512 / spacing + 1;
    const ground = raster(n, n, spacing, (c, r) => {
      const x = c * spacing, z = r * spacing;
      if (x >= 64 && x <= 208 && z >= 64 && z <= 208) return 12;
      if (x >= 320 && x <= 368 && z >= 320 && z <= 368) return 18;
      return 20 + x * 0.1 + z * 0.03;
    });
    const water = detectFlatWater({ raster: ground });
    expect(water.components).toHaveLength(1);
    expect(water.isWaterAt(ground.x0 + 128, ground.z0 + 128)).toBe(true);
    expect(water.isWaterAt(ground.x0 + 344, ground.z0 + 344)).toBe(false);
  });

  it('does not infer a water corridor along missing terrain samples', () => {
    const ground = raster(20, 20, 8, (c, r) => c === 10 && r > 1 && r < 18 ? 12 : NaN);
    const water = detectFlatWater({ raster: ground, minimumCells: 4 });
    expect(water.components).toHaveLength(0);
  });
});

describe('a level raster from ring tiles', () => {
  it('places every tile on the lattice and carries the datum', () => {
    const grid = { width: 3, height: 3, sampleSpacingMetres: 4, heightOffsetMetres: 30, heightScaleMetres: 0.04, noDataValue: 65535 };
    const payloadOf = q => { const p = new Uint8Array(18); for (let i = 0; i < 9; i++) { p[i * 2] = q & 0xff; p[i * 2 + 1] = q >> 8; } return p; };
    const tiles = [
      { bounds: { minEasting: 1000, maxEasting: 1008, minNorthing: 1992, maxNorthing: 2000 }, grid, payload: payloadOf(100) },
      { bounds: { minEasting: 1008, maxEasting: 1016, minNorthing: 1992, maxNorthing: 2000 }, grid, payload: payloadOf(200) },
    ];
    const out = rasterFromRingTiles(tiles, { legacyOrigin: { easting: 1000, northing: 2000 }, verticalDatumOffsetMetres: 10 });
    expect([out.width, out.height, out.spacing, out.x0, out.z0]).toEqual([5, 3, 4, 0, 0]);
    expect(out.heightScaleMetres).toBe(0.04);
    expect(out.heights[0]).toBeCloseTo(30 + 4 + 10, 6);
    expect(out.heights[4]).toBeCloseTo(30 + 8 + 10, 6);
  });
});

describe('a seam between two laser strips is the lake', () => {
  /* a 640 x 320 m lake at 8 m whose two halves read 0.96 and 0.88, with the step between them
     two cells wide (the Bro Hof seam), and a causeway two cells wide standing 1.5 m above it */
  const lake = (causeway = false) => raster(80, 40, 8, (column, row) => {
    if (row < 2 || row > 37 || column < 2 || column > 77) return 5 + column * 0.3;
    if (causeway && column >= 20 && column <= 21) return 2.5;
    if (column === 40) return 0.93;
    if (column === 41) return 0.9;
    return column < 40 ? 0.96 : 0.88;
  });
  it('joins the strip to the nearer flat, between their levels', () => {
    const flat = detectFlatWater({ raster: lake(), minimumAreaSquareMetres: 1000 });
    const at = column => flat.isWaterAt(-320 + (column + 0.5) * 8, -160 + 20.5 * 8);
    expect(at(39) && at(40) && at(41) && at(42)).toBe(true);
    expect(flat.seamCells).toBeGreaterThanOrEqual(2 * 30);
    /* the before: the strip is no one's water */
    const before = detectFlatWater({ raster: lake(), minimumAreaSquareMetres: 1000, seamMetres: 0 });
    expect(before.isWaterAt(-320 + 40.5 * 8, -160 + 20.5 * 8)).toBe(false);
    expect(before.seamCells).toBe(0);
  });
  it('never takes ground standing above both levels', () => {
    const flat = detectFlatWater({ raster: lake(true), minimumAreaSquareMetres: 1000 });
    expect(flat.isWaterAt(-320 + 20.5 * 8, -160 + 20.5 * 8)).toBe(false);
    expect(flat.isWaterAt(-320 + 21.5 * 8, -160 + 20.5 * 8)).toBe(false);
  });
});
