import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readPack, inflateStream } from '../../../../../packages/course-pack/lib.mjs';
import { validateRing } from '../../../../../johannesbergbuild/mapping/apply-ortho-review.mjs';
import { buildGroundSurfaceFeatures } from '../surface-features.mjs';
import { rasterizeGroundAtlas } from '../atlas.js';
import { inRing } from '../geom.js';
import { SURFACE } from '../surface.js';
import { loadSceneryModule } from './index.js';
import { applyGroundSurfaceReview, JOHANNESBERG_GROUND_REVIEW as review, groundAppearance } from './johannesberg-ground-surfaces.mjs';

function pack(slug) {
  const p = readPack(fs.readFileSync(new URL(`../../../public/courses/${slug}/pack.bin`, import.meta.url)));
  return { model: JSON.parse(inflateStream(p.sv)), geo: p.header.GEO };
}
// The September ground the review was made against: the published pack carries the review
// since 13 December (johannesbergbuild/mapping/apply-ground-surface-review.mjs).
function baseline(slug) {
  const { model, geo } = pack(slug);
  const gravel = new Set(review.features.filter(f => f.material === 'gravel').map(f => f.id));
  model.surround.yard = structuredClone(review.baseline.yard);
  model.veg.rock = structuredClone(review.baseline.rock);
  delete model.rock; // the traced stones came on 14 December, after the review
  // and so did the traced hard ground (tools/hard-ground-trace.mjs): its yards, taken out here as the stones are
  const mapped = model.scenery.mappedFeatures.filter(f => !gravel.has(f.id) && f.prov !== 'hard-ground-trace');
  if (mapped.length) model.scenery.mappedFeatures = mapped; else delete model.scenery.mappedFeatures;
  return { model, geo };
}
// The published ground as the review left it, before the traced rock stood in for the review's rock, and without
// the traced hard ground's yards, as the baseline is.
function reviewedOnly(slug) {
  const { model } = pack(slug);
  model.scenery.mappedFeatures = model.scenery.mappedFeatures.filter(f => f.prov !== 'hard-ground-trace');
  model.veg.rock = review.features.filter(f => f.material === 'rock').flatMap(f => structuredClone(f.rings));
  delete model.rock;
  return model;
}
// A pack's traced rock, as its areas (packages/course-pack/traced-rock.mjs).
function inTracedRock(model, point) {
  return model.veg.rock.some(a => {
    const area = Array.isArray(a) ? { ring: a, innerRings: [] } : a;
    return inRing(...point, area.ring) && !(area.innerRings ?? []).some(hole => inRing(...point, hole));
  });
}

const CORE = { x0: -260, z0: -880, x1: 300, z1: 320 };
function atlas(model) {
  const features = buildGroundSurfaceFeatures({ holes: model.holes, model });
  const data = rasterizeGroundAtlas({ CORE, features, res: 1, classesOnly: true });
  return { features, at(x, z) {
    return data.classes[Math.floor(z - CORE.z0) * data.bounds.w + Math.floor(x - CORE.x0)];
  } };
}

describe('Johannesberg source-reviewed ground surfaces', () => {
  it.each(review.courseSlugs)('the actual %s pack carries the review, and the boot only checks it', async slug => {
    const published = pack(slug);
    expect(published.model.surround.yard).toBeNull();
    const check = JSON.stringify(published.model);
    expect(applyGroundSurfaceReview(published.model, published.geo).id).toBe(review.id);
    const { groundSurfaceReview, ...checked } = published.model;
    expect(JSON.stringify(checked)).toBe(check);
    expect(groundSurfaceReview.terrainModified).toBe(false);
  });

  it.each(review.courseSlugs)('corrects the September %s ground into the published one before atlas construction', async slug => {
    const { model, geo } = baseline(slug);
    const holes = structuredClone(model.holes), water = structuredClone(model.water), infra = structuredClone(model.infra);
    const before = atlas(model);
    const scenery = await loadSceneryModule(slug);
    scenery.applyGroundSurfaceReview(model, geo);
    const after = atlas(model);
    for (const c of review.controls) {
      const surface = after.at(...c.point);
      if (c.expectedMaterial === 'natural') {
        expect([SURFACE.GRAVEL, SURFACE.ROCK, SURFACE.ASPHALT, SURFACE.SAND], c.id).not.toContain(surface);
      } else expect(surface, c.id).toBe(c.expectedMaterial === 'rock' ? SURFACE.ROCK : SURFACE.GRAVEL);
      if (c.id.startsWith('yard-')) expect(before.at(...c.point), c.id).toBe(SURFACE.GRAVEL);
      if (c.id === 'h18-canopy') expect(before.at(...c.point)).toBe(SURFACE.ROCK);
    }
    expect(model.holes).toEqual(holes);
    expect(model.water).toEqual(water);
    expect(model.infra).toEqual(infra);
    const rendered = JSON.stringify(model);
    expect(applyGroundSurfaceReview(model, geo).id).toBe(review.id);
    expect(JSON.stringify(model)).toBe(rendered);
    const { groundSurfaceReview, ...reviewed } = model;
    expect(reviewed).toEqual(reviewedOnly(slug));
  });

  it.each(review.courseSlugs)('the traced rock on the %s pack holds the review\'s rock and its controls', slug => {
    const { model } = pack(slug);
    expect(model.rock.stones.length).toBeGreaterThan(0);
    for (const feature of review.features.filter(f => f.material === 'rock')) for (const ring of feature.rings) {
      const centre = ring.reduce((s, [x, z]) => [s[0] + x / ring.length, s[1] + z / ring.length], [0, 0]);
      expect(inTracedRock(model, centre), feature.id).toBe(true);
    }
    for (const c of review.controls.filter(c => c.expectedMaterial !== 'gravel')) {
      expect(inTracedRock(model, c.point), c.id).toBe(c.expectedMaterial === 'rock');
    }
  });

  it.each(review.courseSlugs)('the traced hard ground on the %s pack keeps every control the review measured', slug => {
    const { model } = pack(slug);
    expect(model.scenery.mappedFeatures.some(f => f.prov === 'hard-ground-trace')).toBe(true);
    const { at } = atlas(model);
    for (const c of review.controls) {
      if (c.expectedMaterial === 'natural') expect([SURFACE.GRAVEL, SURFACE.ROCK, SURFACE.ASPHALT, SURFACE.SAND], c.id).not.toContain(at(...c.point));
      else expect(at(...c.point), c.id).toBe(c.expectedMaterial === 'rock' ? SURFACE.ROCK : SURFACE.GRAVEL);
    }
  });

  it('refuses a carried pack whose rock changed without the traced stones', () => {
    const { model, geo } = pack('johannesberg');
    delete model.rock;
    expect(() => applyGroundSurfaceReview(model, geo)).toThrow('geometry changed');
  });

  it('preserves the unpaved island as an interior exclusion, including through the compiler feature path', () => {
    const { model, geo } = pack('johannesberg');
    applyGroundSurfaceReview(model, geo);
    const feature = atlas(model).features.find(f => f.sourceId === 'works-north-access');
    const source = review.features.find(f => f.id === 'works-north-access');
    expect(feature.polygons).toEqual([{ rings: source.rings }]);
    const island = review.controls.find(c => c.id === 'yard-central-island').point;
    expect(inRing(...island, source.rings[0])).toBe(true);
    expect(inRing(...island, source.rings[1])).toBe(true);
  });

  it('has valid source polygons and pixel evidence without claiming an unknown capture date', () => {
    for (const feature of review.features) {
      const source = review.sources.find(s => s.id === feature.sourceId);
      expect(source.sha256).toMatch(/^[a-f0-9]{64}$/);
      // a September mosaic carries no verified date; a pinned acquisition window carries its flight's
      if (source.acquisition) {
        const acquisition = JSON.parse(fs.readFileSync(new URL(`../../../../../${source.acquisition.path}`, import.meta.url), 'utf8'));
        const window = acquisition.windows.find(w => w.id === source.acquisition.window);
        expect(window.rgbSha256).toBe(source.sha256);
        expect([window.width, window.height]).toEqual([source.width, source.height]);
        expect(source.captureDate).toBe('2025-06-14');
      } else expect(source.captureDate).toBeNull();
      expect(feature.rings.length).toBe(feature.pixelRings.length);
      feature.rings.forEach(r => validateRing(r, feature.id));
      for (const ring of feature.pixelRings) for (const [x, y] of ring) {
        expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThanOrEqual(source.width);
        expect(y).toBeGreaterThanOrEqual(0); expect(y).toBeLessThanOrEqual(source.height);
      }
    }
  });

  it('refuses a different frame or revised baseline before changing anything', () => {
    const { model, geo } = baseline('johannesberg');
    const before = JSON.stringify(model);
    expect(() => applyGroundSurfaceReview(model, { origin: { lat: 60, lon: 18 } })).toThrow('frame');
    expect(JSON.stringify(model)).toBe(before);
    model.surround.yard[0][0] += 1;
    const changed = JSON.stringify(model);
    expect(() => applyGroundSurfaceReview(model, geo)).toThrow('geometry changed');
    expect(JSON.stringify(model)).toBe(changed);
  });

  it('keeps mineral colours neutral and stops slope-only rock inference in both courses', async () => {
    for (const slug of review.courseSlugs) {
      expect((await loadSceneryModule(slug)).groundAppearance).toBe(groundAppearance);
    }
    expect(groundAppearance.rockFromSlope).toBe(false);
    for (const hex of Object.values(groundAppearance.palette)) {
      const red = hex >> 16, green = (hex >> 8) & 255, blue = hex & 255;
      expect(blue).toBeLessThanOrEqual(Math.min(red, green));
    }
    expect((await loadSceneryModule('puttom')).groundAppearance).toBeUndefined();
  });
});
