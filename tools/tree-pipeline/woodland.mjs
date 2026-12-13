import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { inRing } from '../../apps/golf/src/engine/geom.js';
import { segmentsIntersect } from '../../packages/course-geo/mapping/segments.mjs';
import { subtractIsolatedCrowns } from '../../packages/course-v2/vegetation/isolated-crowns.mjs';
import {
  OPEN_GROUND,
  CONFLICTING_CANOPY,
  UNRESOLVED_CANOPY,
  SURVEYED_OR_SPARSE,
  VERIFIED_STAND
} from '../../packages/course-v2/vegetation/reviewed-canopy.mjs';

export const insidePolygon = (e, n, rings) =>
  inRing(e, n, rings[0]) && !rings.slice(1).some((ring) => inRing(e, n, ring));

/* How a round judges what its readers traced as forest rather than tree by tree (`matchingRule.woods`):
   - 'as-forest' (the owner's decision of 7 December 2026): a wood's drawn stand tree left over inside a stand core
     the readers traced is no extra. A tree a reader marked inside a core still wants a drawn tree of its own.
   - 'as-canopy' (the owner's decision of 7 December 2026, evening): groups and forest edges as well as woods. The
     canopy the readers traced in the round's woodland qualification is judged as canopy, by its cover, height and
     edge in both players (woodland-proof.mjs). Only the trees outside it are counted one by one: a mark inside it is
     not scored, and no drawn tree inside it is an extra. */
export const WOODS_AS_FOREST = 'as-forest';
export const WOODS_AS_CANOPY = 'as-canopy';
export const WOODS_RULES = Object.freeze([WOODS_AS_FOREST, WOODS_AS_CANOPY]);

export function checkWoodlandPolygon(rings, bbox) {
  assert(Array.isArray(rings) && rings.length, 'woodland needs polygon geometry');
  for (const ring of rings) {
    assert(
      Array.isArray(ring) &&
        ring.length >= 4 &&
        isDeepStrictEqual(ring[0], ring.at(-1)) &&
        ring.every(
          (p) =>
            p.length === 2 &&
            p.every(Number.isFinite) &&
            p[0] >= bbox[0] &&
            p[0] <= bbox[2] &&
            p[1] >= bbox[1] &&
            p[1] <= bbox[3]
        ),
      'woodland ring outside the dated source patch or unclosed'
    );
    const area = ring
      .slice(1)
      .reduce(
        (sum, p, i) => sum + (ring[i][0] - bbox[0]) * (p[1] - bbox[1]) - (p[0] - bbox[0]) * (ring[i][1] - bbox[1]),
        0
      );
    assert(Math.abs(area) > 0.01, 'empty woodland ring');
    for (let i = 0; i < ring.length - 1; i++)
      for (let j = i + 2; j < ring.length - 1; j++) {
        if (i === 0 && j === ring.length - 2) continue;
        assert(!segmentsIntersect(ring[i], ring[i + 1], ring[j], ring[j + 1]), 'self-intersecting woodland polygon');
      }
  }
  for (let k = 1; k < rings.length; k++) {
    const hole = rings[k];
    assert(inRing(...hole[0], rings[0]), 'woodland cutout outside its polygon');
    for (const other of rings.slice(0, k)) {
      for (let i = 0; i < hole.length - 1; i++)
        for (let j = 0; j < other.length - 1; j++)
          assert(!segmentsIntersect(hole[i], hole[i + 1], other[j], other[j + 1]), 'intersecting woodland cutout');
      if (other !== rings[0])
        assert(!inRing(...other[0], hole) && !inRing(...hole[0], other), 'nested woodland cutout');
    }
  }
}

export function woodlandLaserPin({ grid, values }, bbox) {
  const { minEasting, maxNorthing, sampleSpacingMetres: s, width, height } = grid;
  const [west, south, east, north] = bbox;
  const x = Math.floor((west - minEasting) / s),
    y = Math.floor((maxNorthing - north) / s);
  const endX = Math.ceil((east - minEasting) / s),
    endY = Math.ceil((maxNorthing - south) / s);
  assert(x >= 0 && y >= 0 && endX <= width && endY <= height, 'woodland review outside laser coverage');
  const hash = createHash('sha256').update(
    JSON.stringify([minEasting + x * s, maxNorthing - y * s, s, endX - x, endY - y])
  );
  for (let r = y; r < endY; r++) {
    const row = values.subarray(r * width + x, r * width + endX);
    hash.update(Buffer.from(row.buffer, row.byteOffset, row.byteLength));
  }
  return hash.digest('hex');
}

// Review footprints are source observations in ground coordinates. A hole
// in a polygon can protect an identifiable leader or a glade.
export function readWoodlandAreas(review, groundId, evidence) {
  assert(
    review.schemaVersion === 1 && review.groundId === groundId && review.patches?.length,
    'invalid woodland review'
  );
  const ids = new Set(),
    areas = [];
  for (const patch of review.patches) {
    const { bbox, photos, laserSha256, features } = patch;
    assert(
      bbox?.length === 4 && bbox.every(Number.isFinite) && bbox[0] < bbox[2] && bbox[1] < bbox[3],
      'invalid woodland bounds'
    );
    assert(
      features?.length &&
        /^[a-f0-9]{64}$/.test(laserSha256) &&
        photos?.length >= 2 &&
        photos.every(
          (p, i) =>
            /^\d{4}-\d{2}-\d{2}$/.test(p.date) &&
            (i === 0 || p.date > photos[i - 1].date) &&
            /^[a-f0-9]{64}$/.test(p.pixelsSha256) &&
            /^[a-f0-9]{64}$/.test(p.fieldSha256)
        ),
      'missing dated woodland evidence'
    );
    if (evidence)
      assert(
        isDeepStrictEqual(evidence(bbox), { photos, laserSha256 }),
        'woodland photo, displacement or laser changed; review this patch again'
      );
    for (const f of features) {
      assert(
        f.id &&
          !ids.has(f.id) &&
          Number.isInteger(f.hole) &&
          f.hole > 0 &&
          f.note?.trim() &&
          ['stand', 'open', 'unresolved'].includes(f.treatment),
        'invalid or duplicate woodland treatment'
      );
      ids.add(f.id);
      const rings = f.geometry?.coordinates;
      assert(f.geometry?.type === 'Polygon', 'woodland needs polygon geometry');
      checkWoodlandPolygon(rings, bbox);
      areas.push({ ...f, rings, bbox, date: photos.at(-1).date });
    }
  }
  return areas;
}

export function woodlandAt(areas, e, n) {
  let found = null;
  for (const area of areas) {
    const [w, s, x, y] = area.bbox;
    if (e < w || e > x || n < s || n > y || !insidePolygon(e, n, area.rings)) continue;
    assert(!found, 'overlapping woodland decisions at ' + e + ', ' + n);
    found = area;
  }
  return found;
}

// A finite extent outside the approved patch still needs its own evidence.
// A positive stand review can resolve uncertain canopy inside its polygon.
// A confirmed non-tree footprint stays excluded even in a verified stand.
export function reviewedCanopyLabels({ labels, grid, decisions, sparse, surveyed, areas }) {
  const { width, height, originEasting: west, originNorthing: north, sampleSpacingMetres: s } = grid;
  const out = new Int32Array(labels.length);
  for (let i = 0; i < out.length; i++) {
    const owner = labels[i];
    out[i] = owner < 0 ? -1 : (decisions.get(owner) ?? UNRESOLVED_CANOPY);
  }
  for (const tree of sparse) {
    const limit = Math.ceil(tree.radiusMetres / s);
    const cc = Math.floor((tree.easting - west) / s),
      rr = Math.floor((north - tree.northing) / s);
    for (let r = Math.max(0, rr - limit); r <= Math.min(height - 1, rr + limit); r++)
      for (let c = Math.max(0, cc - limit); c <= Math.min(width - 1, cc + limit); c++) {
        if (((r - rr) ** 2 + (c - cc) ** 2) * s * s > tree.radiusMetres ** 2) continue;
        const i = r * width + c;
        if (tree.unclaimedOnly && out[i] !== -1) continue;
        if (out[i] === OPEN_GROUND || (out[i] >= 0 && out[i] <= SURVEYED_OR_SPARSE)) continue;
        if (tree.claim === SURVEYED_OR_SPARSE || out[i] === -1 || tree.claim === OPEN_GROUND ||
            (tree.claim === CONFLICTING_CANOPY && out[i] === UNRESOLVED_CANOPY)) out[i] = tree.claim;
      }
  }
  // Rasterize just the source patches. Never scan a course once per polygon.
  const visited = areas.length ? new Uint8Array(labels.length) : null;
  for (const area of areas) {
    const [w, b, e, t] = area.bbox;
    const c0 = Math.max(0, Math.floor((w - west) / s)),
      c1 = Math.min(width, Math.ceil((e - west) / s));
    const r0 = Math.max(0, Math.floor((north - t) / s)),
      r1 = Math.min(height, Math.ceil((north - b) / s));
    for (let r = r0; r < r1; r++)
      for (let c = c0; c < c1; c++) {
        if (!insidePolygon(west + (c + 0.5) * s, north - (r + 0.5) * s, area.rings)) continue;
        const i = r * width + c;
        assert(!visited[i], 'overlapping woodland reviews: ' + area.id);
        visited[i] = 1;
        if (area.treatment === 'open') out[i] = OPEN_GROUND;
        else if (area.treatment === 'unresolved') out[i] = UNRESOLVED_CANOPY;
        else if (out[i] === UNRESOLVED_CANOPY || out[i] === -1) out[i] = VERIFIED_STAND;
      }
  }
  // True measured footprints win over tentative detector boundaries.
  subtractIsolatedCrowns(surveyed, [{ raster: grid, individualExtents: out }], SURVEYED_OR_SPARSE, () => true);
  return out;
}
