/* Adopt reviewed Lantmateriet pixel-edge traces in the frozen legacy frame.
 * Complete surface sets replace the historical OSM/satellite choices. The
 * scorecard is metadata: it never stretches the image geometry. */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { sweref99TmToLatLon } from '../../packages/course-geo/chmv2/projection.mjs';
import { ORIGIN, M_PER_LAT, M_PER_LON, centroid, polyArea, polyLen, pointInPoly } from '../lib.mjs';

const FRAME = 'local metres about ORIGIN; north -z, east +x';
// Match the stored model/pack scale, rather than its unrounded precursor.
const STORED_M_PER_LON = Math.round(M_PER_LON * 100) / 100;
const SHA256 = /^[a-f0-9]{64}$/;
const finitePair = p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const rounded = n => Math.round(n * 1000) / 1000;
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const MAX_TEE_ASSOCIATION_DISTANCE_METRES = 10;

function distanceToRing(point, ring) {
  if (pointInPoly(...point, ring)) return 0;
  let closest = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const fraction = Math.max(0, Math.min(1,
      ((point[0] - a[0]) * dx + (point[1] - a[1]) * dz) / (dx * dx + dz * dz || 1)));
    closest = Math.min(closest, Math.hypot(point[0] - a[0] - fraction * dx, point[1] - a[1] - fraction * dz));
  }
  return closest;
}

function checkedSource(review, key) {
  const source = review?.sources?.[key];
  const sourceIds = source?.sourceIds ?? source?.sources?.map(s => s.id);
  if (!source || source.horizontalCrs !== 'EPSG:3006' || !SHA256.test(source.sha256) ||
      !SHA256.test(source.requestSha256) || !sourceIds?.length ||
      !sourceIds.every(id => typeof id === 'string' && id.length > 0) || new Set(sourceIds).size !== sourceIds.length) {
    throw new Error('Orthophoto trace needs a checked native EPSG:3006 source and SHA-256 hashes');
  }
  const { width, height, geoTransform: t } = source;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0 ||
      !Array.isArray(t) || t.length !== 6 || !t.every(Number.isFinite) ||
      t[1] <= 0 || t[2] !== 0 || t[4] !== 0 || t[5] >= 0) {
    throw new Error('Orthophoto source requires its native north-up pixel-edge affine');
  }
  const bounds = [t[0], t[3] + height * t[5], t[0] + width * t[1], t[3]];
  if (source.boundsEpsg3006 && (!Array.isArray(source.boundsEpsg3006) || source.boundsEpsg3006.length !== 4 ||
      !source.boundsEpsg3006.every((v, i) => Number.isFinite(v) && Math.abs(v - bounds[i]) < 1e-6))) {
    throw new Error('Orthophoto pixel affine disagrees with its source bounds');
  }
  return { ...source, sourceIds };
}

/** Continuous coordinates address pixel edges; a sample centre is c+.5,r+.5. */
export function orthophotoPointEpsg3006(review, key, pixel) {
  const source = checkedSource(review, key);
  if (!finitePair(pixel) || pixel[0] < 0 || pixel[0] > source.width || pixel[1] < 0 || pixel[1] > source.height) {
    throw new Error('Invalid orthophoto image coordinates');
  }
  const t = source.geoTransform;
  return [t[0] + pixel[0] * t[1], t[3] + pixel[1] * t[5]];
}

export function orthophotoPoint(review, key, pixel) {
  const [e, n] = orthophotoPointEpsg3006(review, key, pixel);
  const [lat, lon] = sweref99TmToLatLon(e, n);
  return [(lon - ORIGIN.lon) * STORED_M_PER_LON, -(lat - ORIGIN.lat) * M_PER_LAT];
}

function provenance(review, entry) {
  if (typeof entry?.id !== 'string' || !entry.id) throw new Error('Orthophoto feature needs a stable review id');
  const source = checkedSource(review, entry.sourceKey);
  return { prov: 'lm-orthophoto', reviewId: entry.id, sourceKey: entry.sourceKey,
    sourceIds: [...source.sourceIds], sourceSha256: source.sha256 };
}

function assertSimplePixelRing(points) {
  if (!points.every(finitePair)) throw new Error('Invalid orthophoto image coordinates');
  const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const on = (a, b, p) => Math.abs(cross(a, b, p)) < 1e-8 &&
    p[0] >= Math.min(a[0], b[0]) - 1e-8 && p[0] <= Math.max(a[0], b[0]) + 1e-8 &&
    p[1] >= Math.min(a[1], b[1]) - 1e-8 && p[1] <= Math.max(a[1], b[1]) + 1e-8;
  const vertices = points.slice(0, -1), count = vertices.length;
  if (new Set(vertices.map(p => p.join(','))).size !== count) throw new Error('Orthophoto polygon has repeated vertices');
  for (let i = 0; i < count; i++) {
    const a = vertices[i], b = vertices[(i + 1) % count], next = vertices[(i + 2) % count];
    if (on(a, b, next) || on(b, next, a)) throw new Error('Orthophoto polygon has overlapping edges');
    for (let j = i + 2; j < count; j++) {
      if (i === 0 && j === count - 1) continue;
      const c = vertices[j], d = vertices[(j + 1) % count];
      if ((cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0) ||
          on(a, b, c) || on(a, b, d) || on(c, d, a) || on(c, d, b)) {
        throw new Error('Orthophoto polygon has self-intersections or overlapping edges');
      }
    }
  }
}

export function orthophotoRing(review, entry) {
  const trace = provenance(review, entry), pixels = entry.ringPixels;
  if (!Array.isArray(pixels) || pixels.length < 4 || !same(pixels[0], pixels.at(-1))) {
    throw new Error('Orthophoto polygon must be a closed pixel ring');
  }
  assertSimplePixelRing(pixels);
  const ring = pixels.map(p => orthophotoPoint(review, entry.sourceKey, p));
  if (Math.abs(polyArea(ring)) < 0.01) throw new Error('Orthophoto polygon has no usable area');
  return { ring, ...trace };
}

/** Verify actual cached bytes at adoption; committed reviews remain rebuildable. */
export function verifyOrthophotoSources(review, { sourceDirectory } = {}) {
  if (!sourceDirectory) throw new Error('Orthophoto source cache directory is required');
  const root = path.resolve(sourceDirectory), checked = [];
  for (const key of Object.keys(review.sources ?? {})) {
    const source = checkedSource(review, key), file = source.rasterFile ?? `${key}.tif`;
    if (path.basename(file) !== file || !/^[a-z0-9_-]+\.tif$/.test(file)) throw new Error('Invalid cached orthophoto filename');
    const raster = path.join(root, file);
    const sidecar = JSON.parse(fs.readFileSync(raster.replace(/\.tif$/, '.json'), 'utf8'));
    for (const field of ['sha256', 'requestSha256', 'width', 'height', 'geoTransform']) {
      if (!same(source[field], sidecar[field])) throw new Error(`Orthophoto source ${key} changed ${field}`);
    }
    if (!same(source.sourceIds, sidecar.sourceIds ?? sidecar.sources?.map(s => s.id))) {
      throw new Error(`Orthophoto source ${key} changed sourceIds`);
    }
    if (createHash('sha256').update(fs.readFileSync(raster)).digest('hex') !== source.sha256) {
      throw new Error(`Orthophoto source ${key} failed its image SHA-256 check`);
    }
    checked.push(key);
  }
  return checked;
}

function markBearing(mark, line) {
  let nearest = Infinity, target = line.at(-1);
  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i], b = line[i + 1], dx = b[0] - a[0], dz = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((mark.c[0] - a[0]) * dx + (mark.c[1] - a[1]) * dz) / (dx * dx + dz * dz || 1)));
    const d = Math.hypot(mark.c[0] - a[0] - t * dx, mark.c[1] - a[1] - t * dz);
    if (d < nearest) { nearest = d; target = b; }
  }
  return Math.round(Math.atan2(target[0] - mark.c[0], mark.c[1] - target[1]) * 1800 / Math.PI) / 10;
}

function applyGuideReferences(hole, entry, review) {
  if (!Array.isArray(entry.teeReferences) || entry.teeReferences.length !== hole.tees.marks.length) {
    throw new Error('Guide tee review requires an explicit decision for every colour');
  }
  const seen = new Set();
  for (const ref of entry.teeReferences) {
    if (!Number.isInteger(ref.index) || !hole.tees.marks[ref.index] || seen.has(ref.index) ||
        ref.sourceKey !== entry.tees.sourceKey || !['platform', 'fairway'].includes(ref.kind)) {
      throw new Error('Invalid or duplicate guide tee reference');
    }
    seen.add(ref.index);
    const source = checkedSource(review, ref.sourceKey), evidence = ref.evidence;
    const assets = evidence?.assetIds?.map(id => id === ref.sourceKey ? source : review.teeEvidenceAssets?.[id]);
    if (!assets?.length || !assets.every(a => a && SHA256.test(a.sha256)) ||
        !assets.some(a => a.hole === hole.n && a.role === 'club-linked-schematic') ||
        !evidence.assetIds.includes(ref.sourceKey) || !evidence.note ||
        !['high', 'medium', 'low', 'unresolved'].includes(evidence.confidence)) {
      throw new Error('Guide tee reference requires registered hole-specific evidence and native imagery');
    }
    const mark = hole.tees.marks[ref.index], original = mark.orthophotoReference.originalPosition;
    delete mark.sourcePadId; delete mark.referenceSurfaceKind;
    // A diagnostic candidate is deliberately never adopted. Retain the old
    // camera reference with explicit uncertainty rather than a guessed pad.
    if (ref.pixel === null) {
      if (ref.status !== 'unresolved' || evidence.confidence !== 'unresolved' || ref.padReviewId !== null) {
        throw new Error('Unresolved tee decision must be explicit');
      }
      mark.c = [...original];
      mark.orthophotoReference = { kind: 'unresolved-guide-tee-reference', originalPosition: [...original],
        selectedPadReviewId: null, distanceMetres: 0, identityStatus: 'unresolved',
        positionStatus: 'retained-unverified-virtual-reference', ambiguous: true, evidence: structuredClone(evidence) };
      continue;
    }
    if (ref.status === 'unresolved' || evidence.confidence === 'unresolved') throw new Error('Cannot adopt an unresolved candidate');
    const c = orthophotoPoint(review, ref.sourceKey, ref.pixel);
    const pad = hole.tees.pads.find(p => p.reviewId === ref.padReviewId);
    if (ref.kind === 'platform' ? !pad || !pointInPoly(...c, pad.ring)
        : ref.padReviewId !== null || !hole.fairway.rings.some(r => pointInPoly(...c, r))) {
      throw new Error(`H${hole.n} tee ${ref.index} guide reference leaves its reviewed ${ref.kind}`);
    }
    if (hole.tees.marks.some((m, i) => i !== ref.index && seen.has(i) &&
        m.orthophotoReference.kind === 'guide-orthophoto-reference' && distance(c, m.c) < 0.3)) {
      throw new Error('Distinct colour references must not collapse to one coordinate');
    }
    mark.c = c;
    mark.referenceSurfaceKind = ref.kind;
    if (pad) mark.sourcePadId = pad.reviewId;
    mark.orthophotoReference = { kind: 'guide-orthophoto-reference', originalPosition: [...original],
      selectedPadReviewId: pad?.reviewId ?? null, distanceMetres: rounded(distance(original, c)),
      identityStatus: 'guide-orthophoto-correspondence', positionStatus: 'representative-reference-on-mown-turf',
      ambiguous: evidence.confidence === 'low', sourceKey: ref.sourceKey, sourceSha256: source.sha256,
      evidence: structuredClone(evidence) };
  }
  hole.tees.status = entry.teeReferences.some(r => r.pixel === null)
    ? 'guide-orthophoto-reviewed-with-unresolved-references' : 'guide-orthophoto-representative-references';
}

export function applyReviewedOrthophoto(input, review) {
  if (review?.schemaVersion !== 1 || review.groundId !== 'angso' ||
      input?.origin?.lat !== ORIGIN.lat || input?.origin?.lon !== ORIGIN.lon ||
      input.mPerLat !== M_PER_LAT || input.mPerLon !== STORED_M_PER_LON || input.frame !== FRAME) {
    throw new Error('Orthophoto review requires the immutable Angso legacy frame');
  }
  for (const key of Object.keys(review.sources ?? {})) checkedSource(review, key);
  const model = structuredClone(input), ids = new Set(), reviewedHoles = new Set();
  const summary = { holes: 0, greens: 0, fairways: 0, teePads: 0, bunkers: 0, water: 0,
    provisionalTeeReferences: 0, unresolvedTeeReferences: 0 };
  const convert = entry => {
    if (ids.has(entry.id)) throw new Error('Duplicate orthophoto feature id');
    const converted = orthophotoRing(review, entry);
    ids.add(entry.id);
    return converted;
  };
  const completeSet = (entry, label) => {
    if (entry?.replaceAll !== true || !Array.isArray(entry.accepted)) throw new Error(`${label} review requires a complete accepted replacement set`);
    checkedSource(review, entry.sourceKey);
    return entry.accepted.map(feature => ({ ...feature, sourceKey: feature.sourceKey ?? entry.sourceKey }));
  };
  for (const entry of review.holes ?? []) {
    const hole = model.holes.find(h => h.n === entry.n);
    if (!hole || reviewedHoles.has(entry.n)) throw new Error('Unknown or duplicate reviewed hole');
    reviewedHoles.add(entry.n); summary.holes++;
    let routeChanged = false;
    if (entry.green) {
      const green = convert(entry.green);
      const c = entry.green.referencePixels ? orthophotoPoint(review, entry.green.sourceKey, entry.green.referencePixels) : centroid(green.ring);
      if (!finitePair(c) || !pointInPoly(...c, green.ring)) throw new Error('Green reference leaves its reviewed putting surface; supply an interior referencePixels');
      hole.green = { ...green, c, area: Math.round(Math.abs(polyArea(green.ring))) };
      hole.pin = [...c]; hole.line[hole.line.length - 1] = [...c];
      routeChanged = true; summary.greens++;
    }
    if (entry.fairways) {
      const surfaces = completeSet(entry.fairways, 'Fairway').map(convert);
      hole.fairway = { rings: surfaces.map(s => s.ring), prov: 'lm-orthophoto',
        orthophotoSources: surfaces.map(({ ring, ...source }) => source) };
      summary.fairways += surfaces.length;
    }
    if (entry.bunkers) {
      hole.bunkers = completeSet(entry.bunkers, 'Bunker').map(convert);
      hole.bunkerReview = { sourceKey: entry.bunkers.sourceKey, sourceSha256: review.sources[entry.bunkers.sourceKey].sha256 };
      summary.bunkers += hole.bunkers.length;
    }
    if (entry.tees) {
      const entries = completeSet(entry.tees, 'Tee');
      const pads = entries.map(tee => { const pad = convert(tee), c = centroid(pad.ring);
        return { ...pad, cx: c[0], cz: c[1], preserveTerrain: true }; });
      if (!pads.length) throw new Error('Reviewed tee set must contain at least one physical pad');
      const associated = new Map();
      entries.forEach((tee, padIndex) => {
        for (const [key, pixel] of Object.entries(tee.cameraReferencesPixels ?? {})) {
          const index = Number(key);
          if (!/^\d+$/.test(key) || !hole.tees.marks[index] || !tee.numberedSourceAssetId || associated.has(index)) {
            throw new Error('Tee reference requires unique numbered platform evidence and a valid mark index');
          }
          const c = orthophotoPoint(review, tee.sourceKey, pixel);
          if (!pointInPoly(...c, pads[padIndex].ring)) throw new Error('Tee reference leaves its reviewed platform');
          associated.set(index, { c, padIndex, numberedSourceAssetId: tee.numberedSourceAssetId });
        }
      });
      hole.tees.marks.forEach((mark, index) => {
        const original = mark.orthophotoReference?.originalPosition ?? mark.c;
        if (!finitePair(original)) throw new Error('Tee reference needs a finite original position');
        const explicit = associated.get(index);
        const containing = pads.map((p, i) => pointInPoly(...original, p.ring) ? i : -1).filter(i => i >= 0);
        const ranked = pads.map((p, i) => ({ index: i, distance: distance(original, [p.cx, p.cz]),
          edgeDistance: distanceToRing(original, p.ring) }))
          .sort((a, b) => a.edgeDistance - b.edgeDistance || a.distance - b.distance || a.index - b.index);
        // A distant forward reference can be a fairway tee without a separate
        // platform. The image does not justify moving it hundreds of metres to
        // another colour's pad. Retain it, and keep that association unresolved.
        const unresolved = !explicit && !containing.length && ranked[0].edgeDistance > MAX_TEE_ASSOCIATION_DISTANCE_METRES;
        const selected = unresolved ? null : explicit?.padIndex ?? containing[0] ?? ranked[0].index;
        const pad = selected === null ? null : pads[selected];
        const relocated = !explicit && !containing.length && !unresolved;
        const c = explicit?.c ?? (relocated ? [pad.cx, pad.cz] : [...original]);
        if (!unresolved && !pointInPoly(...c, pad.ring)) throw new Error('Tee pad centroid lies outside its surface; supply a reviewed camera reference');
        mark.c = [...c]; delete mark.shore;
        mark.orthophotoReference = {
          kind: explicit ? 'numbered-platform-reference' : unresolved ? 'unresolved-virtual-tee-reference'
            : relocated ? 'provisional-virtual-tee-reference' : 'legacy-reference-inside-reviewed-pad',
          originalPosition: [...original], selectedPadReviewId: pad?.reviewId ?? null,
          distanceMetres: rounded(distance(original, c)),
          nearestPadEdgeDistanceMetres: rounded(ranked[0].edgeDistance),
          maximumAssociationDistanceMetres: MAX_TEE_ASSOCIATION_DISTANCE_METRES,
          identityStatus: explicit ? 'source-associated' : unresolved ? 'unsupported-platform-association' : 'unverified-colour-association',
          positionStatus: unresolved ? 'retained-unverified-virtual-reference' : explicit ? 'source-associated' : relocated ? 'provisionally-relocated' : 'retained-inside-reviewed-pad',
          ambiguous: explicit ? false : unresolved || containing.length > 1 || (!containing.length && ranked.length > 1 && ranked[1].edgeDistance - ranked[0].edgeDistance < 5),
          candidates: ranked.map(item => ({ reviewId: pads[item.index].reviewId,
            distanceMetres: rounded(item.distance), edgeDistanceMetres: rounded(item.edgeDistance) })),
          ...(explicit ? { numberedSourceAssetId: explicit.numberedSourceAssetId } : {}),
        };
        if (relocated) summary.provisionalTeeReferences++;
        if (unresolved) summary.unresolvedTeeReferences++;
      });
      hole.tees.pads = pads; hole.tees.inferPads = false;
      hole.tees.status = 'orthophoto-platforms-colour-associations-unverified';
      if (entry.teeReferences !== undefined) applyGuideReferences(hole, entry, review);
      hole.line[0] = [...hole.tees.marks[0].c]; routeChanged = true; summary.teePads += pads.length;
    }
    if (routeChanged) {
      hole.lineLen = Math.round(polyLen(hole.line) * 10) / 10;
      hole.lenDev = Math.round(Math.abs(polyLen(hole.line) - hole.t[0]) / hole.t[0] * 10000) / 100;
      hole.lineSrc = 'lm-orthophoto-reviewed-endpoints';
      delete hole.teeSlide; delete hole.teePadDist;
      for (const mark of hole.tees.marks) mark.b = markBearing(mark, hole.line);
    }
  }
  const waterIds = new Set();
  for (const entry of review.water ?? []) {
    if (typeof entry.replaceId !== 'string' || waterIds.has(entry.replaceId)) throw new Error('Reviewed water requires a unique existing replacement id');
    waterIds.add(entry.replaceId);
    const water = model.water.find(w => w.id === entry.replaceId);
    if (!water || !Number.isFinite(water.level)) throw new Error('Reviewed water replacement is stale or has no measured level');
    const surface = convert(entry);
    Object.assign(water, surface, { area: Math.round(Math.abs(polyArea(surface.ring))) });
    summary.water++;
  }
  if (ids.size || (review.holes ?? []).some(h => h.fairways || h.tees || h.bunkers)) {
    (model.infra ??= {}).preserveMappedBoundaries = true;
  }
  model.orthophotoReview = { schemaVersion: 1, groundId: 'angso', reviewedAt: review.reviewedAt ?? null,
    sources: structuredClone(review.sources), featureIds: [...ids], summary };
  const references = model.holes.flatMap(h => h.tees.marks).map(m => m.orthophotoReference).filter(Boolean);
  summary.provisionalTeeReferences = references.filter(r => r.kind === 'provisional-virtual-tee-reference').length;
  summary.unresolvedTeeReferences = references.filter(r => r.kind.startsWith('unresolved-')).length;
  summary.guideTeeReferences = references.filter(r => r.kind === 'guide-orthophoto-reference').length;
  return model;
}

/* TEE DECISIONS (pipeline v2, 27 November 2026). The guide-to-photo review of 9 September chose each colour's
 * deck from the club's schematic and left six colours unresolved. A later decision file (tee-decisions.json) puts
 * a colour on another deck, or places one the review could not, where the card, two or more photo years and the
 * laser agree; and it stands each colour where its card length falls on its deck. Decks never move here: a
 * decision names a deck the review already accepted, or the hole's reviewed fairway, and the point must lie on
 * it. The reference keeps the kind the player draws (`guide-orthophoto-reference`); the decision's own record
 * is `decision`. Applied after the review, so the review stays the record of what September saw. */
function epsg3006ToModel([easting, northing]) {
  const [lat, lon] = sweref99TmToLatLon(easting, northing);
  return [(lon - ORIGIN.lon) * STORED_M_PER_LON, -(lat - ORIGIN.lat) * M_PER_LAT];
}

export function applyTeeDecisions(input, decisions) {
  if (decisions?.schemaVersion !== 1 || decisions.groundId !== 'angso' || !/^\d{4}-\d{2}-\d{2}$/.test(decisions.decidedOn ?? '')) {
    throw new Error('Tee decisions need schema 1, the Angso ground and a date');
  }
  if (!input.orthophotoReview) throw new Error('Tee decisions apply after the orthophoto review');
  const model = structuredClone(input), names = model.card.teeNames, seen = new Set();
  for (const d of decisions.marks ?? []) {
    const hole = model.holes.find(h => h.n === d.hole), index = names.indexOf(d.tee);
    if (!hole || index < 0 || !hole.tees.marks[index] || seen.has(`${d.hole}:${index}`)) throw new Error(`Invalid or duplicate tee decision ${d.hole} ${d.tee}`);
    seen.add(`${d.hole}:${index}`);
    if (typeof d.why !== 'string' || d.why.length < 20 || !['high', 'medium', 'low'].includes(d.confidence) || !finitePair(d.at)) {
      throw new Error(`H${d.hole} ${d.tee}: a tee decision needs a place, a reason and a confidence`);
    }
    const c = epsg3006ToModel(d.at), mark = hole.tees.marks[index], before = mark.orthophotoReference ?? {};
    const pad = d.surface === 'platform' ? hole.tees.pads.find(p => p.reviewId === d.deck) : null;
    if (d.surface === 'platform' ? !pad || !pointInPoly(...c, pad.ring)
      : d.surface !== 'fairway' || d.deck !== null || !(hole.fairway?.rings ?? []).some(r => pointInPoly(...c, r))) {
      throw new Error(`H${d.hole} ${d.tee}: the decision leaves its ${d.surface === 'platform' ? `deck ${d.deck}` : d.surface}`);
    }
    delete mark.sourcePadId; delete mark.referenceSurfaceKind;
    mark.c = c;
    mark.referenceSurfaceKind = d.surface;
    if (pad) mark.sourcePadId = pad.reviewId;
    mark.orthophotoReference = { kind: 'guide-orthophoto-reference', originalPosition: [...(before.originalPosition ?? mark.c)],
      selectedPadReviewId: pad?.reviewId ?? null, distanceMetres: rounded(distance(before.originalPosition ?? c, c)),
      identityStatus: d.identity ?? 'card-and-photo-years', positionStatus: `card-length-on-reviewed-${d.surface}`,
      ambiguous: d.confidence === 'low', ...(before.sourceKey ? { sourceKey: before.sourceKey, sourceSha256: before.sourceSha256 } : {}),
      evidence: { note: d.why, confidence: d.confidence, cardMetres: hole.t[index] },
      decision: { file: 'angsobuild/mapping/tee-decisions.json', decidedOn: decisions.decidedOn,
        previous: { kind: before.kind ?? null, selectedPadReviewId: before.selectedPadReviewId ?? null, identityStatus: before.identityStatus ?? null } } };
  }
  for (const hole of model.holes) {
    const marks = hole.tees.marks;
    for (let i = 0; i < marks.length; i++) for (let j = i + 1; j < marks.length; j++) {
      if ((seen.has(`${hole.n}:${i}`) || seen.has(`${hole.n}:${j}`)) && distance(marks[i].c, marks[j].c) < 0.3) {
        throw new Error(`H${hole.n}: two colours collapse to one place`);
      }
    }
    if (![...seen].some(key => key.startsWith(`${hole.n}:`))) continue;
    hole.line[0] = [...marks[0].c];
    hole.lineLen = Math.round(polyLen(hole.line) * 10) / 10;
    hole.lenDev = Math.round(Math.abs(polyLen(hole.line) - hole.t[0]) / hole.t[0] * 10000) / 100;
    for (const mark of marks) mark.b = markBearing(mark, hole.line);
    const open = marks.filter(m => m.orthophotoReference?.kind?.startsWith('unresolved-')).length;
    hole.tees.status = open ? 'tee-decisions-with-unresolved-references' : 'tee-decisions-card-length-references';
  }
  const references = model.holes.flatMap(h => h.tees.marks).map(m => m.orthophotoReference).filter(Boolean);
  model.orthophotoReview.teeDecisions = { file: 'angsobuild/mapping/tee-decisions.json', decidedOn: decisions.decidedOn, marks: seen.size,
    unresolved: references.filter(r => r.kind.startsWith('unresolved-')).length };
  return model;
}

/** Rings put right after the review (surface-redraws.json, 14 December 2026): a deck onto the laser's level platform,
 * a fairway or bunker to the edge the photo years agree on, and the practice area the model never had. Each item
 * names the reviewed ring it replaces by its review id, once; a deck keeps its terrain (`preserveTerrain`) and its
 * centre follows its ring. Apply after the review and before the tee decisions, which place colours on the decks. */
export function applySurfaceRedraws(input, redraws) {
  if (redraws?.schemaVersion !== 1 || redraws.groundId !== 'angso' || !/^\d{4}-\d{2}-\d{2}$/.test(redraws.decidedOn ?? '')) {
    throw new Error('Surface redraws need schema 1, the Angso ground and a date');
  }
  if (!input.orthophotoReview) throw new Error('Surface redraws apply after the orthophoto review');
  const model = structuredClone(input), seen = new Set();
  const ringOf = (item, label) => {
    const ring = item.ring;
    if (!Array.isArray(ring) || ring.length < 5 || !ring.every(finitePair) || !same(ring[0], ring.at(-1))) throw new Error(`${label}: a redraw needs a closed ring of at least four points`);
    if (typeof item.why !== 'string' || item.why.length < 40 || !['high', 'medium', 'low'].includes(item.confidence)) throw new Error(`${label}: a redraw needs its evidence and a confidence`);
    const local = ring.map(epsg3006ToModel);
    if (!(Math.abs(polyArea(local)) > 4)) throw new Error(`${label}: the ring has no area`);
    return local;
  };
  const stamp = item => ({ file: 'angsobuild/mapping/surface-redraws.json', decidedOn: redraws.decidedOn, confidence: item.confidence });
  for (const item of redraws.redraws ?? []) {
    const label = `${item.kind} ${item.reviewId}`;
    if (seen.has(item.reviewId)) throw new Error(`${label}: redrawn twice`);
    seen.add(item.reviewId);
    const hole = model.holes.find(h => h.n === item.hole);
    if (!hole) throw new Error(`${label}: no hole ${item.hole}`);
    const ring = ringOf(item, label);
    if (item.kind === 'tee') {
      const pad = hole.tees.pads.find(p => p.reviewId === item.reviewId);
      if (!pad) throw new Error(`${label}: no such deck on hole ${item.hole}`);
      const c = centroid(ring);
      Object.assign(pad, { ring, cx: c[0], cz: c[1], preserveTerrain: true, redrawn: stamp(item) });
    } else if (item.kind === 'fairway') {
      const index = (hole.fairway?.orthophotoSources ?? []).findIndex(s => s.reviewId === item.reviewId);
      if (index < 0 || !hole.fairway.rings[index]) throw new Error(`${label}: no such fairway ring on hole ${item.hole}`);
      hole.fairway.rings[index] = ring;
      hole.fairway.orthophotoSources[index] = { ...hole.fairway.orthophotoSources[index], redrawn: stamp(item) };
    } else if (item.kind === 'bunker') {
      const bunker = (hole.bunkers ?? []).find(b => b.reviewId === item.reviewId);
      if (!bunker) throw new Error(`${label}: no such bunker on hole ${item.hole}`);
      Object.assign(bunker, { ring, redrawn: stamp(item) });
    } else throw new Error(`${label}: unknown kind`);
  }
  const practice = redraws.practice ?? {};
  const greens = (practice.greens ?? []).map(item => ringOf(item, item.id));
  const bunkers = (practice.bunkers ?? []).map(item => ringOf(item, item.id));
  /* Applied again to a model that has them (make-tee-decisions.mjs reads the built model, and the review's re-adoption
     keeps the scenery but not the stamp): a practice ring already there is taken off first, so none is ever doubled. */
  const added = new Set([...greens, ...bunkers].map(r => JSON.stringify(r)));
  const without = list => (list ?? []).filter(r => !added.has(JSON.stringify(r)));
  if (greens.length || bunkers.length) {
    model.scenery = { ...model.scenery, greens: [...without(model.scenery?.greens), ...greens], bunkers: [...without(model.scenery?.bunkers), ...bunkers] };
    if (greens.length) model.scenery.practiceGreens = [...without(model.scenery.practiceGreens), ...greens];
  }
  model.orthophotoReview.surfaceRedraws = { file: 'angsobuild/mapping/surface-redraws.json', decidedOn: redraws.decidedOn,
    rings: seen.size, practiceGreens: greens.length, practiceBunkers: bunkers.length };
  return model;
}
