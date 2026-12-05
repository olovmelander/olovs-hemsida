import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readPack, inflateStream } from '../../../../../packages/course-pack/lib.mjs';
import { loadSceneryModule } from './index.js';
import { applyWaterSourceReview, reviewedWaterLevel, reviewedPonds, ringFingerprint, JOHANNESBERG_WATER_REVIEW as review } from './johannesberg-water.mjs';
import { MEASURED_WATER_CLEARANCE_METRES } from '../water-render-policy.mjs';

const datum = 5.6676;
function pack(slug) {
  const p = readPack(fs.readFileSync(new URL(`../../../public/courses/${slug}/pack.bin`, import.meta.url)));
  return { model: JSON.parse(inflateStream(p.sv)), geo: p.header.GEO };
}

describe('Johannesberg source-reviewed water levels', () => {
  /* nine ponds were reviewed; since the water was traced (5 December 2026) the ninth, the 18th's north pond, is drawn
     as part of the first, at its level, and each pond is matched as its trace's pieces (rebind-water-review.mjs) */
  it.each(review.courseSlugs)('identifies all eight ponds, every piece of each, in %s and preserves every footprint', async slug => {
    const { model, geo } = pack(slug), before = structuredClone(model);
    const scenery = await loadSceneryModule(slug);
    expect(reviewedPonds()).toHaveLength(8);
    expect(scenery.applyWaterSourceReview(model, geo)).toMatchObject({ ponds: 8, pieces: 10 });
    expect(applyWaterSourceReview(model, geo)).toMatchObject({ ponds: 8, pieces: 10 });
    expect(model.holes).toEqual(before.holes);
    expect(model.infra).toEqual(before.infra);
    model.water.forEach((w,i) => {
      expect(w.ring).toEqual(before.water[i].ring);
      expect(w.level).toBe(before.water[i].level);
      if (i<3) expect(w).toEqual(before.water[i]);
    });
    for (const source of reviewedPonds()) for (const piece of source.traced.pieces) {
      const w = model.water[piece.packIndex];
      expect(ringFingerprint(w.ring)).toBe(piece.fingerprint);
      expect(w.id).toBe(source.id);
      expect(w.vegetatedBank).toBe(true);
      const resolved = scenery.reviewedWaterLevel(w, () => ({ height: source.levelRH2000Metres + datum }), datum);
      expect(resolved.level).toBeCloseTo(source.levelRH2000Metres + datum + MEASURED_WATER_CLEARANCE_METRES, 8);
      expect(resolved.method).toBe('reviewed-interior-terrain-controls');
    }
    for (const merged of review.bodies.filter(b => b.mergedInto)) {
      const into = reviewedPonds().find(b => b.id === merged.mergedInto);
      expect(into.levelRH2000Metres).toBe(merged.levelRH2000Metres);
      expect(model.water.some(w => w.id === merged.id)).toBe(false);
    }
  });

  it('refuses changed geometry atomically instead of relabelling another pond', () => {
    for (const nudge of [ring => { ring[0][0] += 1; }, ring => { ring[ring.length >> 1][1] += 0.01; }]) {
      const { model, geo } = pack('johannesberg');
      nudge(model.water[reviewedPonds().at(-1).traced.pieces[0].packIndex].ring);
      const before = JSON.stringify(model);
      expect(() => applyWaterSourceReview(model, geo)).toThrow('baseline');
      expect(JSON.stringify(model)).toBe(before);
    }
    const { model, geo } = pack('johannesberg');
    expect(() => applyWaterSourceReview(model, { ...geo, origin:{lat:60,lon:18} })).toThrow('frame');
  });

  it('requires all controls, a flat plate, and agreement with the pinned source', () => {
    const { model, geo } = pack('johannesberg');
    applyWaterSourceReview(model, geo);
    const s=reviewedPonds()[0], w=model.water[s.traced.pieces[0].packIndex], h=s.levelRH2000Metres+datum;
    expect(reviewedWaterLevel(w, () => NaN, datum)).toBeNull();
    expect(reviewedWaterLevel(w, () => h+1, datum)).toBeNull();
    let calls=0;
    expect(reviewedWaterLevel(w, () => ++calls===1 ? NaN : h, datum)).toBeNull();
    calls=0;
    expect(reviewedWaterLevel(w, () => h + (++calls===1 ? .07 : -.07), datum)).toBeNull();
    expect(reviewedWaterLevel(model.water[0], () => h, datum)).toBeNull();
  });
});
