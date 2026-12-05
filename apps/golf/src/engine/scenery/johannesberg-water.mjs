import review from '../../../../../johannesbergbuild/mapping/water-source-review.json' with { type: 'json' };
import { MEASURED_WATER_CLEARANCE_METRES } from '../water-render-policy.mjs';

export const JOHANNESBERG_WATER_REVIEW = review;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const byId = new Map(review.bodies.map(body => [body.id, body]));

/** A ring's whole geometry in a few bytes: its point count, its first point and an FNV-1a hash of every
 * coordinate as the pack writes them. A traced pond's ring runs to thousands of points; pinned whole, the review
 * this module bundles grew from 30 KB to 577 KB. */
export function ringFingerprint(ring) {
  const text = JSON.stringify(ring);
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { hash ^= text.charCodeAt(i); hash = Math.imul(hash, 0x01000193); }
  return `${ring.length}|${ring[0][0]}|${ring[0][1]}|${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

/** The pieces a pond is drawn as: since the water was traced (5 December 2026), its trace's pieces, each pinned by
 * its fingerprint at the index every layout draws it at; before, its baseline ring. A pond merged into another is
 * drawn as part of that one, and is not matched. */
const piecesOf = source => source.traced?.pieces
  ?? [{ packIndex: source.packIndex, fingerprint: ringFingerprint(source.baseline.ring) }];
export const reviewedPonds = () => review.bodies.filter(source => !source.mergedInto);

/** The historical GPK1 stream omits water IDs. Match its complete, pinned
 * geometry before adding source identities; never identify a pond by height
 * or proximity alone. This runs before water, tint and vegetation consumers. */
export function applyWaterSourceReview(model, geo) {
  if (!same(geo?.origin, review.frame.origin) || !Number.isFinite(geo?.mPerLon)
    || Math.abs(geo.mPerLon - review.frame.metresPerLongitude) > .02) {
    throw new Error('Johannesberg water review: coordinate frame mismatch');
  }
  const matches = reviewedPonds().flatMap(source => piecesOf(source).map(piece => {
    const water = model.water?.[piece.packIndex];
    if (!water?.ring?.length || ringFingerprint(water.ring) !== piece.fingerprint
      || (water.waterReviewId !== review.id && water.level !== source.baseline.level)
      || (water.id !== undefined && water.id !== source.id)) {
      throw new Error(`Johannesberg water review: changed pond baseline ${source.id} (water traced again? `
        + 'node johannesbergbuild/mapping/rebind-water-review.mjs --write)');
    }
    return { source, water };
  }));
  for (const { source, water } of matches) Object.assign(water, {
    id: source.id, waterReviewId: review.id, vegetatedBank: true,
  });
  return { id: review.id, ponds: reviewedPonds().length, pieces: matches.length };
}

/** Read the uncarved terrain at dispersed, imagery-contained interior controls.
 * Boundary vertices can be reeds, a raised bank or a culvert. A bank percentile
 * plus 25 cm must not replace this independently checked flat surface.
 * Return null on partial coverage or changed terrain; the normal measurement
 * remains the fallback. These are source-era estimates, not live water levels. */
export function reviewedWaterLevel(water, groundProbe, datum) {
  const source = byId.get(water.id);
  if (water.waterReviewId !== review.id || !source || !Number.isFinite(datum)) return null;
  const heights = source.controls.map(({ point }) => {
    const result = groundProbe(...point);
    return Number.isFinite(result) ? result : result?.height;
  });
  if (!heights.every(Number.isFinite)
    || Math.max(...heights) - Math.min(...heights) > .08
    || heights.some(h => Math.abs(h - datum - source.levelRH2000Metres) > .08)) return null;
  heights.sort((a, b) => a - b);
  const measured = heights[heights.length >> 1];
  return {
    level: measured + MEASURED_WATER_CLEARANCE_METRES,
    sourceLevelRH2000Metres: measured - datum,
    displayClearanceMetres: MEASURED_WATER_CLEARANCE_METRES,
    method: 'reviewed-interior-terrain-controls',
  };
}
