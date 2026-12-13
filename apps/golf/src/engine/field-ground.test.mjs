/* A mapped field is a field in both modes (field-ground.mjs), on every published course. */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { cropToneKey, fieldCropWeight, fieldsBefore, isFieldKind, PLAYED_OVER_FIELD, PLAYED_OVER_FIELD_WIDTH } from './field-ground.mjs';
import { decodeLandcover, isTreeClass, LANDCOVER, landcoverSampler } from './landcover.mjs';
import { inRing, ringSD } from './geom.js';
import { pointInPolygon } from './polygon-geometry.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.resolve(HERE, '../../public');
const SRC = path.resolve(HERE, '..');
const readJson = relative => JSON.parse(fs.readFileSync(path.join(PUBLIC, relative), 'utf8'));

function vectorsOf(meta) {
  const bytes = fs.readFileSync(path.join(PUBLIC, meta.packUrl));
  const headerBytes = bytes.readUInt32LE(4);
  const header = JSON.parse(bytes.subarray(8, 8 + headerBytes).toString('utf8'));
  const start = 8 + headerBytes + header.HF0.bytes + header.HF1.bytes;
  return JSON.parse(zlib.inflateRawSync(bytes.subarray(start, start + header.VEC.bytes)).toString('utf8'));
}

function distanceToLines(x, z, lines) {
  let best = Infinity;
  for (const line of lines) for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]], dx = b[0] - a[0], dz = b[1] - a[1], length2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / length2));
    best = Math.min(best, Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz));
  }
  return best;
}

describe('field ground rule', () => {
  it('lets the land-cover record choose the crop, never refuse the field', () => {
    for (const lc of Object.values(LANDCOVER)) for (const k of [0, 0.3, 0.6, 0.9]) {
      expect(cropToneKey(lc, k)).toMatch(/^(cropA|cropB|cropC|hay)$/);
    }
    expect(cropToneKey(LANDCOVER.TREES, 0.9)).toBe('cropB');
    expect(cropToneKey(LANDCOVER.LIGHT_TREES, 0.1)).toBe('cropB');
    expect(cropToneKey(LANDCOVER.OPEN_GREEN, 0.1)).toBe('cropB');
    expect(cropToneKey(LANDCOVER.OPEN_PALE, 0.2)).toBe('cropA');
    expect(cropToneKey(LANDCOVER.OPEN_PALE, 0.7)).toBe('hay');
    /* the before: a cell read as trees refused the crop */
    expect(cropToneKey(LANDCOVER.TREES, 0.5, { before: true })).toBeNull();
    expect(cropToneKey(LANDCOVER.OPEN_GREEN, 0.5, { before: true })).toBe('cropB');
  });

  it('gives a field under a hole to the rough over the width Lätt 3D strokes', () => {
    const { reach, ramp } = PLAYED_OVER_FIELD;
    expect(PLAYED_OVER_FIELD_WIDTH).toBe(2 * reach);
    expect(fieldCropWeight(1, 0)).toBe(0);
    expect(fieldCropWeight(1, reach - ramp)).toBe(0);
    expect(fieldCropWeight(1, reach)).toBeCloseTo(0.5, 6);
    expect(fieldCropWeight(1, reach + ramp)).toBe(1);
    expect(fieldCropWeight(1, Infinity)).toBe(1);
    expect(fieldCropWeight(0.5, 400)).toBe(0.5);
    expect(fieldCropWeight(1, 0, { before: true })).toBe(1);
    expect(fieldsBefore('?bana=tjusta&fields=before')).toBe(true);
    expect(fieldsBefore('?bana=tjusta')).toBe(false);
    expect(isFieldKind('farmland') && isFieldKind('farmyard') && !isFieldKind('meadow')).toBe(true);
  });

  it('is the rule both modes draw with', () => {
    const main = fs.readFileSync(path.join(SRC, 'main.js'), 'utf8');
    const paint = fs.readFileSync(path.join(SRC, 'map/map-paint.mjs'), 'utf8');
    /* the near ground's crop (cropToneAt), its weight in groundAt, and the far ground's field test */
    expect(main).toMatch(/cropToneKey\(lc, k, \{ before: FIELDS_BEFORE \}\)/);
    expect(main).toMatch(/fieldCropWeight\(cover, c\.dLine, \{ before: FIELDS_BEFORE \}\)/);
    expect(main).toMatch(/const fieldCrop = !FIELDS_BEFORE && !wet && isTreeClass\(read\)/);
    expect(main).not.toMatch(/q\.kind === 'farmland'/);
    expect(paint).toMatch(/stroke\(holes, MAP_COLOURS\.rough, \(\) => PLAYED_OVER_FIELD_WIDTH\)/);
  });
});

/* Every published layout's mapped fields, sampled every 12 m (the record's cell) away from
   their edges and from play: every sample takes a crop, whatever the record read there. */
describe('every published course draws its mapped fields as fields', () => {
  const layouts = readJson('courses/index.json').courses.filter(meta => meta.packUrl);
  const STEP = 12, EDGE = 6;
  const tally = {};
  for (const meta of layouts) {
    it(meta.slug, async () => {
      const vectors = vectorsOf(meta);
      const far = meta.surroundings ? readJson(meta.surroundings.url) : null;
      const fields = [...(vectors.infra?.landuse ?? []), ...(far?.landuse ?? [])]
        .filter(item => isFieldKind(item?.kind) && item.ring?.length >= 3);
      const cover = meta.landcover?.url
        ? await decodeLandcover(readJson(meta.landcover.url), async text => new Uint8Array(zlib.inflateRawSync(Buffer.from(text, 'base64'))))
        : null;
      const landAt = landcoverSampler(cover);
      const lines = (vectors.holes ?? []).map(hole => hole.line).filter(line => line?.length >= 2);
      const count = { samples: 0, readAsTrees: 0, refusedBefore: 0, refused: 0, underPlay: 0 };
      for (const field of fields) {
        const xs = field.ring.map(p => p[0]), zs = field.ring.map(p => p[1]);
        for (let x = Math.min(...xs) + STEP / 2; x < Math.max(...xs); x += STEP) {
          for (let z = Math.min(...zs) + STEP / 2; z < Math.max(...zs); z += STEP) {
            if (!pointInPolygon(x, z, field, inRing)) continue;
            if (ringSD(x, z, field.ring) > -EDGE) continue;
            const lc = landAt(x, z);
            const dLine = distanceToLines(x, z, lines);
            if (dLine < PLAYED_OVER_FIELD.reach - PLAYED_OVER_FIELD.ramp) {
              count.underPlay++;
              expect(fieldCropWeight(1, dLine)).toBe(0);
              continue;
            }
            count.samples++;
            if (isTreeClass(lc)) count.readAsTrees++;
            if (cropToneKey(lc, 0.5, { before: true }) === null) count.refusedBefore++;
            if (cropToneKey(lc, 0.5) === null || !(fieldCropWeight(1, dLine) > 0)) count.refused++;
          }
        }
      }
      tally[meta.slug] = count;
      expect(count.refused, `${meta.slug}: mapped field land drawn without its crop`).toBe(0);
      expect(count.refusedBefore).toBe(count.readAsTrees);
    });
  }
  it('measures the case it guards on the reference course', () => {
    /* Tjusta's June crop is dark: before 13 December 45% of its mapped field land read as trees
       and was drawn as rough. If this stops holding, the test no longer exercises the rule. */
    const tjusta = tally.tjusta;
    expect(tjusta?.samples).toBeGreaterThan(1000);
    expect(tjusta.refusedBefore / tjusta.samples).toBeGreaterThan(0.25);
  });
});
