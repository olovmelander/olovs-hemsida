/* Stage `candidates`: the decided candidate table for the inner window (from
   the Johannesberg pilot's build-candidates and type-check).

   1. The round's locked detector over the whole pit-free CHM; crowns owned by
      the inner window (position inside it). A typed round's detector reads
      its conifer map from the leaf-off photo before detection.
   2. Evidence per crown: leaf-off return structure, the leaf-off and presence
      photos' statistics in the crown disc widened for relief displacement,
      the conifer/broadleaf rule, a presence score, the course's semantic
      surfaces under the crown position, and a structure check (no vegetation
      in the presence photo, no ground return, all pulses stopped).
   3. Sparse-laser recovery: clusters of >= 3 m returns the detector left
      outside every crown, proposed at the highest return when the presence
      photo shows a crown there; photo-only canopy with no return >= 2 m goes
      to the unresolved list, never placed.
   4. Stable identity against the baseline generation's records: one-to-one
      within 1.5 m keeps the ID (retain, or adjust with before/after); a
      second pass to 3 m keeps an ID with an explicit larger move; new crowns
      get new IDs after the ground's highest sequence. An earlier
      generation's IDs are carried as lineage where a record stands within
      0.5 m of one of its records.
   5. Decisions: retain / adjust / add / merge / remove / hold / not placed,
      with reasons. A record with no crown is removed only where the laser
      shows no canopy within 2 m and the presence photo shows no tree-like
      crown; a record whose canopy is now carried by a neighbouring crown is
      merged into it. Felling since the laser is screened outside closed
      stands (the crown's own shadow present in the leaf-off photo, absent in
      the presence photo, little crown there) and every screened crown is
      decided by the interpreter in felling-review.json: absent -> remove,
      else kept. Pole-like crowns (holds.poleLike) are held until
      pole-review.json decides them.
   6. Type: a logistic fit of conifer probability on the leaf-off vegetated
      share (type rule's calibration examples only); confidence max(p, 1 - p),
      unknown below typeRule.unknownBelowConfidence, and a broadleaf call also
      needs a clearly leafless crown (share below
      typeRule.broadleafMaximumAprilShare). Between the two calls the type is
      unknown and the runtime's own species mix chooses.
   Tree bases sample the baseline generation's published terrain.          */
import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { readChunk } from '../../packages/course-v2/chunk-node.mjs';
import { createRaster } from '../../packages/course-v2/vegetation/canopy-fields.mjs';
import { createGroundHeightLookup } from '../../packages/course-v2/vegetation/ground-sampler.mjs';
import { courseExclusionFeatures, rasterizeExclusions } from '../../packages/course-v2/vegetation/semantic-exclusions.mjs';
import { parseTreeId, treeId } from '../../packages/course-v2/vegetation/registry-identity.mjs';
import { confirmedSingleCandidate } from '../../packages/course-v2/vegetation/isolated-crowns.mjs';
import { crownOutlines, crownReturnMetrics, detectTreesTyped, detectTreesV2, matchOneToOne, typeMapFromPhoto } from '../../packages/course-v2/vegetation/tree-detect-v2.mjs';
import { REFINE_DEFAULTS, detectTreesRefined, overSegmentedTops, suppressedTops } from './tree-refine.mjs';
import { smoothChm } from '../../packages/course-v2/vegetation/pit-free-chm.mjs';
import { detectTreesFused, loadPhotoCrowns, photoCentres } from './photo-fusion.mjs';
import { crownsFile, photoRecordPath } from './photo-detect.mjs';
import { crownPhotoDisc, crownPresence, loadPresenceEvidence, meetsPresence, comparePhotoPresence, wideMinimumShare } from './photo-presence.mjs';
import crypto from 'node:crypto';
import { refereeFor, refereeInputs, subtypeRulePath } from './benchmark.mjs';
import { crownSubtypeFeatures, packPixel, subtypeCall } from './subtype.mjs';
import { openCampaignPacks } from './panels.mjs';
import { loadMosaic, loadRaster } from './panels.mjs';
import { closedness, defaultVegetationContrast, displacementAllowance, loadPointsFor, openGroundBrightness, photoDisc, photoEvidenceKey, photoLabel, shadowEvidenceKey, shadowProbe } from './crown-evidence.mjs';
import { buildingMask, buildingRings, nearPlay, playGeometry } from './geometry.mjs';
import { readCampaigns } from './acquire.mjs';
import { partBoxes, partIndexAt } from './laser-parts.mjs';
import { publishedGround, publishedPopulation } from './published-population.mjs';
import { CONFLICTING_CANOPY, OPEN_GROUND, UNRESOLVED_CANOPY, SURVEYED_OR_SPARSE, VERIFIED_STAND } from '../../packages/course-v2/vegetation/reviewed-canopy.mjs';
import { readWoodlandAreas, woodlandAt, reviewedCanopyLabels, woodlandLaserPin } from './woodland.mjs';
import { REVIEWED_PLACED_DECISIONS } from '../../packages/course-v2/vegetation/compile-vegetation.mjs';
import { retainedSurvey } from './retained-survey.mjs';
import { applyCrownFits, applyGroupReviews, groupPatch, sha256 } from './crown-groups.mjs';
import { groupPhotos } from './crown-group-panels.mjs';
import { writeReceipt } from './receipts.mjs';

const round = (v, d = 2) => (Number.isFinite(v) ? Math.round(v * 10 ** d) / 10 ** d : null);

/** The pole-like hold (holds.poleLike): a tall crown narrower than a tree of its height. */
export function poleLike(tree, rule) {
  return Boolean(rule) && tree.radiusMetres < rule.maximumRadiusMetres && tree.heightMetres >= rule.minimumHeightMetres;
}

// The ground's photo calibration is fixed before scoring. Either sign of a
// crown keeps the proposal, even when the two laser returns are coincident.
export function lacksSparseCrownSupport(pair) {
  return Number.isFinite(pair?.nirTexture) && Number.isFinite(pair.darkShare) &&
    pair.nirTexture < pair.referenceNirTexture && pair.darkShare < pair.referenceDarkShare;
}

function ruleFrom(typeRule) {
  const term = ({ name, dir, t }) => f => (Number.isFinite(f[name]) ? (dir === '>=' ? f[name] >= t : f[name] < t) : null);
  const terms = typeRule.chosen.terms.map(term);
  return f => {
    const values = terms.map(fn => fn(f));
    if (values.some(v => v === null)) return null;
    return typeRule.chosen.op === 'OR' ? values.some(Boolean) : values.every(Boolean);
  };
}

/** A presence-photo (leaf-on) tree-likeness score in [0, 1] from the disc statistics, scaled by the reference crowns' own distribution. */
export function presenceScore(june, scale) {
  if (!june) return null;
  const veg = Math.min(1, june.vegetatedShare / scale.vegetatedShare);
  const texture = Math.min(1, june.nirTexture / scale.nirTexture);
  const shade = Math.min(1, june.darkShare / Math.max(0.01, scale.darkShare));
  return round(0.4 * veg + 0.4 * texture + 0.2 * shade, 3);
}

export function buildCandidates(ctx, { groupReviewFile = null, woodlandReviewFile = null } = {}) {
  const started = performance.now();
  /* evidence keys name each photo by its month and year (april2021, june2025) */
  const leafOffKey = photoEvidenceKey(ctx.leafOff), presenceKey = photoEvidenceKey(ctx.presence);
  const shadowLeafOffKey = shadowEvidenceKey(ctx.leafOff, ctx.presence), shadowPresenceKey = shadowEvidenceKey(ctx.presence, ctx.leafOff);
  const W = ctx.innerWindow;
  const inInner = (e, n) => e >= W.minEasting && e < W.maxEasting && n >= W.minNorthing && n < W.maxNorthing;
  const { broadleafMaximumAprilShare: BROADLEAF_MAXIMUM_APRIL_SHARE, unknownBelowConfidence } = ctx.config.typeRule;
  /* the published detector: the round's own lock, or the earlier lock its selection chose (round.publishes) */
  const lockPath = ctx.reviewFile(ctx.sampleFile('detector-lock', 'json', ctx.round.publishes || ctx.round.id));
  const typeRulePath = ctx.reviewFile(ctx.sampleFile('type-rule', 'json', ctx.config.typeRule.round));
  const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
  const typeRule = JSON.parse(fs.readFileSync(typeRulePath, 'utf8'));
  const isConifer = ruleFrom(typeRule);
  const chm = loadRaster(ctx, 'chm-pitfree-050');
  const grid = chm.grid;
  /* 1. detection over the whole halo window: the type-aware detector for a
     typed lock (per-type settings), else detector v2 */
  const typed = Boolean(lock.selected?.parameters?.conifer);
  const m21early = typed ? loadMosaic(ctx, ctx.leafOff.key) : null;
  /* a refined lock (round 3 on): the typed detector, then its suppressed tops
     refereed by the laser apex and the photos (tree-refine.mjs) */
  const refined = Boolean(lock.selected?.refine);
  const typeMapEarly = typed ? typeMapFromPhoto(grid, chm.values, m21early, lock.selected.parameters.type).type : null;
  /* a fused lock (round 4): the refined detector, then the suppressed tops a
     learned photo crown confirms (photo-fusion.mjs) */
  const fused = Boolean(lock.selected?.fuse);
  const fusedPhoto = () => {
    const record = JSON.parse(fs.readFileSync(photoRecordPath(ctx), 'utf8'));
    const file = crownsFile(ctx, lock.selected.photo.source, 'all');
    const digest = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
    if (digest !== lock.selected.photo.allCrownsSha256 || record.sources[lock.selected.photo.source].all.sha256 !== digest) throw new Error(`${ctx.rel(file)} is not the photo crowns the fused lock names`);
    const relief = JSON.parse(fs.readFileSync(ctx.reviewFile('relief-displacement.json'), 'utf8'));
    return { centres: photoCentres(loadPhotoCrowns(file).crowns), field: relief.campaigns[ctx.presence.key].field };
  };
  const detected = fused
    ? (() => { const photo = fusedPhoto(); return detectTreesFused(grid, chm.values, typeMapEarly, lock.selected.parameters, lock.selected.refine, refereeFor(refereeInputs(ctx, grid), lock.selected.refine), photo.centres, photo.field, lock.selected.fuse, { smoothChmFn: smoothChm, overSegmentedTops, suppressedTops, REFINE_DEFAULTS, split: lock.selected.split || null, typical: lock.selected.typical || null, buildings: lock.selected.split?.excludeBuildings ? buildingMask(grid, buildingRings(playGeometry(ctx).geometry), 0.5) : null }); })()
    : refined
    ? detectTreesRefined(grid, chm.values, typeMapEarly, lock.selected.parameters, lock.selected.refine, refereeFor(refereeInputs(ctx, grid), lock.selected.refine))
    : typed
      ? detectTreesTyped(grid, chm.values, typeMapEarly, lock.selected.parameters)
      : detectTreesV2(grid, chm.values, { parameters: lock.selected.parameters });
  if (refined) console.log(`refined: ${detected.suppressed} suppressed tops refereed, ${detected.recovered} recovered${fused ? `, ${detected.confirmed} confirmed by a photo crown` : ''}${detected.split ? `, ${detected.split} split from crowns too wide for one tree` : ''}`);
  const groupFile = groupReviewFile ?? ctx.reviewFile(ctx.sampleFile('crown-group-review'));
  if (groupReviewFile && !fs.existsSync(groupFile)) throw Error('Crown group review missing: ' + groupFile);
  const groupInputs = [];
  const review = fs.existsSync(groupFile) ? JSON.parse(fs.readFileSync(groupFile)) : undefined;
  if (review !== undefined) {
    groupInputs.push(groupFile, ctx.reviewFile('relief-displacement.json'));
    applyGroupReviews(detected, chm, review, { groundId: ctx.groundId, detectorSha256: sha256(fs.readFileSync(lockPath)),
      photos: (bbox, tops) => groupPhotos(ctx, bbox, tops).map(photo => photo.pin) });
  }
  const woodlandFile = woodlandReviewFile ?? ctx.reviewFile(ctx.sampleFile('woodland-review'));
  if (woodlandReviewFile && !fs.existsSync(woodlandFile)) throw Error('Missing woodland review: ' + woodlandFile);
  const woodlandInputs = fs.existsSync(woodlandFile) ? [woodlandFile, ctx.reviewFile('relief-displacement.json')] : [];
  const woodlandReview = woodlandInputs.length ? JSON.parse(fs.readFileSync(woodlandFile)) : null;
  if (woodlandReview && !['development', 'placement'].includes(woodlandReview.purpose)) {
    throw Error('candidate generation requires a development or placement review; keep qualification evidence separate');
  }
  const areas = woodlandReview ? readWoodlandAreas(woodlandReview, ctx.groundId, bbox => ({
    laserSha256: woodlandLaserPin(chm, bbox), photos: groupPhotos(ctx, bbox).map(photo => photo.pin)
  })) : [];
  const position = c => (typed ? c.position : lock.selected.position === 'centroid' ? c.centroid : c.apex);
  const positionWord = typed ? 'per-type position (conifer and broadleaf: crown centroid)' : lock.selected.position;
  /* owned by the inner window as the table records it (2 decimals): a crown
     a hair inside the edge must not round onto it */
  const crowns = detected.crowns.filter(c => inInner(round(position(c).easting, 2), round(position(c).northing, 2)));
  console.log(`detector: ${detected.maxima.length} maxima, ${detected.crowns.length} crowns, ${crowns.length} owned by the inner window`);
  /* 2. evidence */
  const points = loadPointsFor(ctx, grid);
  const returnMetrics = crownReturnMetrics(grid, detected.labels, crowns, points);
  const m21 = loadMosaic(ctx, ctx.leafOff.key);
  const m25 = loadMosaic(ctx, ctx.presence.key);
  const outlines = crownOutlines(grid, detected.labels, crowns.map(c => c.id));
  const publicDir = ctx.paths.publicDir;
  const baselineManifest = ctx.config.published.baselineGroundManifest;
  const { ground } = publishedGround(ctx, baselineManifest);
  const lookupReady = createGroundHeightLookup(ground, async url => fs.readFileSync(path.join(publicDir, url)));
  return lookupReady.then(lookup => decide(lookup));
  function decide(lookup) {
  /* play zone: the app's zone A (main.js LEGACY_ZONE_A_METRES, playZone.nearMetres
     from a hole's tee-to-green line), every routing, plus the practice areas
     (driving range and practice greens) by the same distance */
  const { geometry, holeLines, practiceRings } = playGeometry(ctx);
  const nearMetres = ctx.config.playZone.nearMetres;
  const playOf = (e, n) => nearPlay(e, n, holeLines, practiceRings, nearMetres) ? 'near' : 'woodland';
  /* where campaigns meet (laser.parts), each crown names the campaign that measured it */
  const parts = partBoxes(ctx.config.laser, readCampaigns(ctx));
  const laserLabelAt = (e, n) => parts[partIndexAt(parts, e, n)]?.label ?? ctx.config.laser.label;
  const laserYear = [...new Set(parts.map(part => part.capturedOn.slice(0, 4)))].join('/');
  const leafOffLabel = photoLabel(ctx.leafOff);
  const presenceLabel = photoLabel(ctx.presence);
  const typeRoundLabel = ctx.config.typeRule.round === 'r1' ? 'round-1' : `${ctx.config.typeRule.round}`;
  /* conifer probability from the leaf-off vegetated share: a logistic fit on
     the type round's CALIBRATION examples only; confidence = max(p, 1 - p).
     A BROADLEAF CALL NEEDS A CLEARLY LEAFLESS CROWN (share below
     typeRule.broadleafMaximumAprilShare). Between that and the conifer call
     the crown is 'unknown' and the runtime's own species mix chooses. At
     Johannesberg (0.2) the logistic alone called broadleaf up to a share of
     0.41, and a spot check of
     24 such calls within 90 m of holes 1 and 17 (type-panels.mjs) found 8
     shaded or edge conifers (3 uncertain), all with shares of 0.26-0.40: in leaf-off April
     a conifer in its neighbour's shadow, or a narrow one whose disc takes in
     brown ground, reads as partly leafless. Below 0.2 lie 17 of the 35
     reference broadleaves and none of the 60 reference conifers, and none of
     the 11 spot-checked calls there was a conifer (owner-requested species
     check, 2026-11-08). */
  const typeExamplesAll = typeRule.examplesTable;
  const logistic = fitLogistic(typeExamplesAll.filter(x => x.role === 'calibration' && Number.isFinite(x.features.aprilVegetatedShare)).map(x => [x.features.aprilVegetatedShare, x.type === 'conifer' ? 1 : 0]));
  /* typeRule.broadleafMinimumPresenceShare (optional; Norrfällsviken, 2026-11-09): a broadleaf call also needs
     a crown in leaf in the presence photo. A conifer in deep shadow is dark in both photos; a broadleaf is bare
     in the leaf-off one and green in the leaf-on one. Without it, the shaded pines a hold review passed as
     present were called broadleaf. */
  const BROADLEAF_MINIMUM_PRESENCE_SHARE = ctx.config.typeRule.broadleafMinimumPresenceShare ?? null;
  const typeOf = (share, presenceShare = null) => {
    if (!Number.isFinite(share)) return { type: 'unknown', typeConfidence: null, coniferProbability: null };
    const pc = 1 / (1 + Math.exp(-(logistic.w0 + logistic.w1 * share)));
    const confidence = Math.max(pc, 1 - pc);
    const leafy = BROADLEAF_MINIMUM_PRESENCE_SHARE === null || (presenceShare ?? 0) >= BROADLEAF_MINIMUM_PRESENCE_SHARE;
    const type = confidence >= unknownBelowConfidence && pc >= 0.5 ? 'conifer' : confidence >= unknownBelowConfidence && share < BROADLEAF_MAXIMUM_APRIL_SHARE && leafy ? 'broadleaf' : 'unknown';
    return { type, typeConfidence: type === 'unknown' ? null : round(confidence, 3), coniferProbability: round(pc, 3) };
  };
  /* semantic surfaces at 1 m with no buffers beyond the surface itself
     (buildings 0.5 m): these are where a crown's BASE would be, not overhang */
  const ex1 = createRaster({ width: Math.round(W.maxEasting - W.minEasting), height: Math.round(W.maxNorthing - W.minNorthing), sampleSpacingMetres: 1, originEasting: W.minEasting, originNorthing: W.maxNorthing });
  const features = courseExclusionFeatures(geometry).map(f => ({ ...f, bufferMetres: f.kind === 'building' ? 0.5 : 0 }));
  const exclusions = rasterizeExclusions(ex1, features, { groundHeightAt: lookup.heightAt });
  const surfaceAt = (e, n) => {
    const c = Math.floor(e - W.minEasting), r = Math.floor(W.maxNorthing - n);
    if (c < 0 || r < 0 || c >= ex1.width || r >= ex1.height) return null;
    const code = exclusions.reason[r * ex1.width + c];
    return code ? exclusions.legend[code] : null;
  };
  /* presence scale from the reference crowns' June statistics (all present) */
  const typeExamples = typeRule.examplesTable;
  // The placement pass can run before a new evaluation is annotated. Estimate
  // its photo thresholds only from the fixed type-training round's calibration.
  const referencePath = ctx.reviewFile(ctx.sampleFile('reference', 'geojson', ctx.config.typeRule.round));
  const calibration = JSON.parse(fs.readFileSync(referencePath, 'utf8')).features
    .filter(f => f.properties.scored && f.properties.role === 'calibration');
  const refJune = calibration.map(f => photoDisc(m25, f.properties.easting, f.properties.northing, (f.properties.segment?.equivalentRadiusMetres || 2) + displacementAllowance(f.properties.heightMetres))).filter(Boolean);
  if (!refJune.length) throw Error('Presence calibration requires dated photo coverage of the type-training calibration crowns');
  const median = values => { const s = [...values].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
  const scale = { vegetatedShare: median(refJune.map(j => j.vegetatedShare)), nirTexture: median(refJune.map(j => j.nirTexture)), darkShare: median(refJune.map(j => j.darkShare)) };
  const refScores = refJune.map(j => presenceScore(j, scale)).sort((a, b) => a - b);
  const presenceFloor = refScores[Math.floor(0.02 * (refScores.length - 1))];
  const dark25 = 0.7 * openGroundBrightness(m25, chm), dark21 = 0.7 * openGroundBrightness(m21, chm);
  const fellingReviewPath = ctx.reviewFile('felling-review.json');
  const fellingReview = fs.existsSync(fellingReviewPath) ? JSON.parse(fs.readFileSync(fellingReviewPath, 'utf8')) : { decisions: {} };
  const poleRule = ctx.config.holds.poleLike;
  const poleReviewPath = ctx.reviewFile('pole-review.json');
  const poleReview = fs.existsSync(poleReviewPath) ? JSON.parse(fs.readFileSync(poleReviewPath, 'utf8')) : { decisions: {} };
  const poles = [];
  const keyOf = (e, n) => `${e.toFixed(1)}_${n.toFixed(1)}`;
  const screened = [];
  const holds = [];
  let trees = crowns.map(crown => {
    const at = position(crown);
    const returns = returnMetrics.get(crown.id);
    const radius = crown.equivalentRadiusMetres + displacementAllowance(crown.heightMetres);
    const april = photoDisc(m21, crown.apex.easting, crown.apex.northing, radius);
    const june = photoDisc(m25, crown.apex.easting, crown.apex.northing, radius);
    const featuresForType = { firstCanopyShare: returns?.firstCanopyShare, groundShare: returns?.groundShare, aprilContrastP90: april?.contrastP90, aprilVegetatedShare: april?.vegetatedShare };
    const conifer = isConifer(featuresForType);
    const presence = presenceScore(june, scale);
    const structure = june && returns && june.vegetatedShare < 0.2 && (returns.groundShare ?? 1) < 0.02 && (returns.firstCanopyShare ?? 0) > 0.95;
    const closed = closedness(chm, crown.apex.easting, crown.apex.northing);
    const shadow25 = shadowProbe(m25, crown.apex.easting, crown.apex.northing, crown.heightMetres, crown.equivalentRadiusMetres, ctx.presence.sun, dark25);
    const shadow21 = shadowProbe(m21, crown.apex.easting, crown.apex.northing, crown.heightMetres, crown.equivalentRadiusMetres, ctx.leafOff.sun, dark21);
    const fellingScreen = closed < 0.6 && shadow21 >= 0.25 && shadow25 < 0.02 && presence !== null && presence < presenceFloor;
    return {
      crownId: crown.id,
      wideRadiusMetres: radius,
      easting: round(at.easting, 2), northing: round(at.northing, 2),
      apex: { easting: crown.apex.easting, northing: crown.apex.northing },
      heightMetres: round(crown.heightMetres, 2),
      radiusMetres: round(crown.equivalentRadiusMetres, 2),
      areaSquareMetres: crown.areaSquareMetres,
      type: conifer === null ? 'unknown' : conifer ? 'conifer' : 'broadleaf',
      evidence: {
        laser: { campaign: parts.length > 1 ? laserLabelAt(crown.apex.easting, crown.apex.northing) : ctx.config.laser.label, segmentId: crown.id, returns: returns?.returns ?? 0, firstReturns: returns?.firstReturns ?? 0, firstCanopyShare: returns?.firstCanopyShare ?? null, groundShare: returns?.groundShare ?? null },
        [leafOffKey]: april ? { contrastP90: round(april.contrastP90, 3), vegetatedShare: round(april.vegetatedShare, 3) } : null,
        [presenceKey]: june ? { vegetatedShare: round(june.vegetatedShare, 3), nirTexture: round(june.nirTexture, 1), darkShare: round(june.darkShare, 3), presence } : null,
        surface: surfaceAt(at.easting, at.northing),
        structureSuspect: Boolean(structure),
        closedness: round(closed, 2), [shadowLeafOffKey]: round(shadow21, 3), [shadowPresenceKey]: round(shadow25, 3),
        fellingScreen,
        ...(crown.groupObservation ? { groupObservation: crown.groupObservation } : {}),
        ...(crown.recovered ? { recoveredTop: 'a top the type-aware detector suppressed, taken back on its laser cone and apex and a separate crown in the photo' } : {}),
      },
      source: 'detector',
    };
  });
  /* 3. sparse-laser recovery: >= 3 m returns outside every crown (and every
        crown's 1 m fringe), clustered on a 1 m lattice */
  const g1 = { minEasting: W.minEasting, maxNorthing: W.maxNorthing, width: ex1.width, height: ex1.height };
  const tall = new Uint16Array(g1.width * g1.height);
  const topH = new Float32Array(g1.width * g1.height);
  const topE = new Float64Array(g1.width * g1.height), topN = new Float64Array(g1.width * g1.height);
  // For sparse recoveries the 1 m grouping lattice can hide two echoes in
  // one native laser pixel. Store that pixel, or -1 once the cell spans two.
  const sourcePixels = ctx.config.holds.singlePixelSparsePair ? new Map() : null;
  const labels = detected.labels;
  const nearCrown = (column, row) => {
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const c = column + dx, r = row + dy;
      if (c >= 0 && r >= 0 && c < grid.width && r < grid.height && labels[r * grid.width + c] >= 0) return true;
    }
    return false;
  };
  for (let i = 0; i < points.count; i++) {
    if (!(points.hag[i] >= 3)) continue;
    if (!inInner(points.easting[i], points.northing[i])) continue;
    if (nearCrown(points.column[i], points.row[i])) continue;
    const c = Math.floor(points.easting[i] - g1.minEasting), r = Math.floor(g1.maxNorthing - points.northing[i]);
    const k = r * g1.width + c;
    if (sourcePixels) {
      const pixel = points.row[i] * grid.width + points.column[i];
      if (!tall[k]) sourcePixels.set(k, pixel);
      else if (sourcePixels.get(k) !== pixel) sourcePixels.set(k, -1);
    }
    tall[k]++;
    if (points.hag[i] > topH[k]) { topH[k] = points.hag[i]; topE[k] = points.easting[i]; topN[k] = points.northing[i]; }
  }
  const seen = new Uint8Array(tall.length);
  const recovered = [];
  const sparseUnresolved = [];
  for (let k = 0; k < tall.length; k++) {
    if (!tall[k] || seen[k]) continue;
    const queue = [k]; seen[k] = 1;
    let count = 0, best = k, cells = 0;
    for (let h = 0; h < queue.length; h++) {
      const q = queue[h]; cells++; count += tall[q];
      if (topH[q] > topH[best]) best = q;
      const r = Math.floor(q / g1.width), c = q - r * g1.width;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const rr = r + dy, cc = c + dx;
        if (rr < 0 || cc < 0 || rr >= g1.height || cc >= g1.width) continue;
        const n = rr * g1.width + cc;
        if (tall[n] && !seen[n]) { seen[n] = 1; queue.push(n); }
      }
    }
    if (count < 2) continue;
    const e = topE[best], n = topN[best], h = topH[best];
    const disc = Math.sqrt(cells / Math.PI) + displacementAllowance(h);
    const june = photoDisc(m25, e, n, disc);
    const april = photoDisc(m21, e, n, disc);
    const presence = presenceScore(june, scale);
    const entry = { easting: round(e, 2), northing: round(n, 2), heightMetres: round(h, 2), tallReturns: count, cells, [presenceKey]: june ? { vegetatedShare: round(june.vegetatedShare, 3), nirTexture: round(june.nirTexture, 1), presence } : null, [leafOffKey]: april ? { contrastP90: round(april.contrastP90, 3), vegetatedShare: round(april.vegetatedShare, 3) } : null, surface: surfaceAt(e, n) };
    if (june && sourcePixels && count === 2) {
      const pixel = sourcePixels.get(best);
      if (pixel >= 0 && queue.every(cell => sourcePixels.get(cell) === pixel)) {
        entry.singlePixelPair = {
          sampleSpacingMetres: grid.sampleSpacingMetres,
          nirTexture: june.nirTexture, darkShare: june.darkShare,
          referenceNirTexture: scale.nirTexture, referenceDarkShare: scale.darkShare,
        };
      }
    }
    if (presence !== null && presence >= presenceFloor && june.vegetatedShare >= 0.5) recovered.push(entry);
    else sparseUnresolved.push({ ...entry, reason: `laser returns >= 3 m without a crown in the ${presenceLabel} photo` });
  }
  for (const r of recovered) {
    trees.push({
      crownId: null, easting: r.easting, northing: r.northing, apex: { easting: r.easting, northing: r.northing },
      heightMetres: r.heightMetres, radiusMetres: round(Math.max(1.5, Math.min(4, 0.25 * r.heightMetres + 0.5)), 2), areaSquareMetres: null,
      type: (r[leafOffKey]?.contrastP90 ?? 0) >= 0.2 ? 'conifer' : 'broadleaf',
      evidence: { laser: { campaign: parts.length > 1 ? laserLabelAt(r.easting, r.northing) : ctx.config.laser.label, tallReturns: r.tallReturns, ...(r.singlePixelPair ? { singlePixelPair: r.singlePixelPair } : {}), note: 'sparse leaf-off returns: no crown on the CHM' }, [leafOffKey]: r[leafOffKey], [presenceKey]: r[presenceKey], surface: r.surface, structureSuspect: false },
      source: 'sparse-laser-recovery',
    });
  }
  /* photo-only canopy: presence-photo tree-like 1 m cells with no return >= 2 m within 3 m */
  const tallAny = new Uint8Array(g1.width * g1.height);
  for (let i = 0; i < points.count; i++) {
    if (!(points.hag[i] >= 2) || !inInner(points.easting[i], points.northing[i])) continue;
    const c = Math.floor(points.easting[i] - g1.minEasting), r = Math.floor(g1.maxNorthing - points.northing[i]);
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const rr = r + dy, cc = c + dx; if (rr >= 0 && cc >= 0 && rr < g1.height && cc < g1.width) tallAny[rr * g1.width + cc] = 1; }
  }
  const photoTree = new Uint8Array(g1.width * g1.height);
  for (let r = 0; r < g1.height; r++) for (let c = 0; c < g1.width; c++) {
    const k = r * g1.width + c;
    if (tallAny[k]) continue;
    if (exclusions.reason[k]) continue;
    const j = photoDisc(m25, g1.minEasting + c + 0.5, g1.maxNorthing - r - 0.5, 0.8);
    if (j && j.vegetatedShare > 0.9 && j.nirTexture > scale.nirTexture && j.darkShare > 0.1) photoTree[k] = 1;
  }
  const photoOnly = [];
  const seenP = new Uint8Array(photoTree.length);
  for (let k = 0; k < photoTree.length; k++) {
    if (!photoTree[k] || seenP[k]) continue;
    const queue = [k]; seenP[k] = 1;
    let se = 0, sn = 0;
    for (let h = 0; h < queue.length; h++) {
      const q = queue[h]; const r = Math.floor(q / g1.width), c = q - r * g1.width; se += c; sn += r;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const rr = r + dy, cc = c + dx; if (rr < 0 || cc < 0 || rr >= g1.height || cc >= g1.width) continue; const n = rr * g1.width + cc; if (photoTree[n] && !seenP[n]) { seenP[n] = 1; queue.push(n); } }
    }
    if (queue.length < 6) continue;
    photoOnly.push({ easting: round(g1.minEasting + se / queue.length + 0.5, 1), northing: round(g1.maxNorthing - sn / queue.length - 0.5, 1), areaSquareMetres: queue.length, reason: `tree-like canopy in the ${presenceLabel} photo with no laser return >= 2 m within 3 m: photo-only, never placed` });
  }
  /* 3b. the bank rule (holds.bank; owner report of 2026-11-09: shore trees
     missing at the 18th). A crown whose position (its centroid) lies on mapped
     water, a path, a road or a played surface while its own laser crown
     reaches ground no feature maps is a tree leaning over the feature: its
     stem moves to the nearest cell of its own crown segment that stands
     insetMetres clear of every mapped surface, when the presence photo shows
     vegetation in its crown disc. Buildings are never banked by the rule: the
     pit-free CHM keeps roofs (round 5's farmyard window), so a crown on a
     building, like a crown with no presence vegetation, is decided on the
     photo chips in hold-review.json (bank, present, absent, not-tree,
     unclear). The photo never places a tree: every banked stem stands inside
     its own laser crown. */
  const bankRule = ctx.config.holds.bank || null;
  const holdReviewPath = ctx.reviewFile('hold-review.json');
  const holdReview = fs.existsSync(holdReviewPath) ? JSON.parse(fs.readFileSync(holdReviewPath, 'utf8')) : { decisions: {} };
  for (const decision of [...Object.values(holdReview.decisions), ...Object.values(fellingReview.decisions)]) {
    if (decision.patchSha256) {
      if (!Array.isArray(decision.photos)) throw Error('Reviewed laser segment requires its dated photographs');
      if (groupPatch(chm, detected.labels, decision.bbox).digest !== decision.patchSha256)
        throw Error('Reviewed laser segment changed at ' + decision.easting + ', ' + decision.northing);
    }
    if (decision.photos && !isDeepStrictEqual(decision.photos, groupPhotos(ctx, decision.bbox).map(p => p.pin)))
      throw Error('Tree review photos or registration changed at ' + decision.easting + ', ' + decision.northing);
  }
  /* a stem may stand where no hold would hold it: clear of buildings, water, roads, paths, railways and played surfaces (a stream's 6 m band, farmland or a power corridor do not hold a tree) */
  const HOLDING = new Set(['building', 'water', 'road', 'path', 'railway', 'green', 'tee', 'bunker', 'fairway', 'practice']);
  /* a traced water outline can lie metres over its bank (the 18th: about 4 m).
     Water returns almost no laser pulses; where the scan hit ground inside a
     mapped water outline (holds.bank.groundReturnsForLand within 0.75 m),
     the bank is land for a stem */
  const groundReturns = bankRule?.groundReturnsForLand ? loadRaster(ctx, 'returns-ground-050') : null;
  const landByLaser = (e, n) => {
    if (!groundReturns) return false;
    const gg = groundReturns.grid, s = gg.sampleSpacingMetres;
    let count = 0;
    for (let y = n - 0.75 + s / 2; y < n + 0.75; y += s) for (let x = e - 0.75 + s / 2; x < e + 0.75; x += s) {
      const c = Math.floor((x - gg.minEasting) / s), r = Math.floor((gg.maxNorthing - y) / s);
      if (c >= 0 && r >= 0 && c < gg.width && r < gg.height) count += groundReturns.values[r * gg.width + c];
    }
    return count >= bankRule.groundReturnsForLand;
  };
  const clearAt = (e, n) => { const s = surfaceAt(e, n); return !HOLDING.has(s) || (s === 'water' && landByLaser(e, n)); };
  const clearOfSurfaces = (e, n, inset) => [[0, 0], [inset, 0], [-inset, 0], [0, inset], [0, -inset]].every(([dx, dy]) => clearAt(e + dx, n + dy));
  /* the nearest cell of the tree's own crown segment clear of every mapped
     surface; failing that (a traced outline drawn over its bank), the nearest
     laser canopy cell (at least 2 m) within reachMetres of the crown's edge */
  const bankOf = (tree, inset, beyond) => {
    if (tree.crownId === null || tree.crownId === undefined) return null;
    const s = grid.sampleSpacingMetres, reach = tree.radiusMetres + Math.max(4, beyond);
    const c0 = Math.max(0, Math.floor((tree.easting - reach - grid.minEasting) / s)), c1 = Math.min(grid.width - 1, Math.floor((tree.easting + reach - grid.minEasting) / s));
    const r0 = Math.max(0, Math.floor((grid.maxNorthing - tree.northing - reach) / s)), r1 = Math.min(grid.height - 1, Math.floor((grid.maxNorthing - tree.northing + reach) / s));
    let own = null, near = null;
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const i = r * grid.width + c;
      const e = grid.minEasting + (c + 0.5) * s, n = grid.maxNorthing - (r + 0.5) * s;
      const d = Math.hypot(e - tree.easting, n - tree.northing);
      if (detected.labels[i] === tree.crownId) {
        if ((!own || d < own.d) && clearOfSurfaces(e, n, inset)) own = { e, n, d, within: 'its own crown' };
      } else if (beyond > 0 && d <= tree.radiusMetres + beyond && chm.values[i] >= 2 && (!near || d < near.d) && clearOfSurfaces(e, n, inset)) {
        near = { e, n, d, within: `laser canopy within ${beyond} m of its crown` };
      }
    }
    return own || near;
  };
  // Measure at the observed crown centre before any stem is moved onto the bank.
  // Both detector crowns and later sparse-laser recoveries use the same test.
  if (lock.selected.presence) {
    const presence = loadPresenceEvidence(ctx, lock.inputs, m25);
    for (const tree of trees) {
      const crown = { easting: tree.easting, northing: tree.northing, height: tree.heightMetres, radius: tree.radiusMetres };
      const rule = lock.selected.presence;
      const footprint = crownPhotoDisc(presence.field, crown, rule);
      const share = crownPresence(presence, crown, rule, footprint);
      tree.evidence.lockedPhotoPresence = { vegetatedShare: share, meetsRule: meetsPresence(share, lock.selected.presence) };
      const wideShare = tree.evidence[presenceKey]?.vegetatedShare;
      const direction = comparePhotoPresence(wideShare, share, tree.evidence.lockedPhotoPresence.meetsRule);
      if (tree.source === 'detector' && direction && direction !== 'agree') {
        tree.evidence.photoConflict = {
          direction, date: ctx.presence.date, inputs: presence.identity,
          wide: { ...tree.apex, radiusMetres: tree.wideRadiusMetres, vegetatedShare: wideShare, minimumShare: wideMinimumShare, contrastThreshold: defaultVegetationContrast },
          crown: { ...footprint, vegetatedShare: share, minimumShare: rule.minimumShare, contrastThreshold: rule.ndvi }
        };
      }
    }
  }
  const banked = [];
  for (const tree of trees) {
    const surface = tree.evidence.surface;
    if (!surface) continue;
    const verdict = surface === 'building' ? heldVerdict(holdReview, tree) : null;
    const byRule = Boolean(bankRule) && bankRule.surfaces.includes(surface) && !tree.evidence.structureSuspect && (tree.evidence[presenceKey]?.vegetatedShare ?? 0) >= bankRule.minimumPresenceVegetatedShare;
    if (!byRule && verdict?.verdict !== 'bank') continue;
    const to = bankOf(tree, bankRule?.insetMetres ?? 0.5, bankRule?.reachMetres ?? 0);
    if (!to) continue;
    const from = { easting: tree.easting, northing: tree.northing };
    tree.easting = round(to.e, 2); tree.northing = round(to.n, 2);
    const mapped = surfaceAt(tree.easting, tree.northing);
    /* a stem on bank the laser proves (ground hits inside a traced water outline) is not on water */
    const landByScan = mapped === 'water' && landByLaser(tree.easting, tree.northing);
    tree.evidence.surface = landByScan ? null : mapped;
    tree.evidence.bank = { surface, from, movedMetres: round(to.d, 2), stemOn: to.within, ...(landByScan ? { land: 'laser ground returns inside the traced water outline' } : {}), by: byRule ? 'holds.bank' : `hold-review: ${verdict.note || 'a tree beside the building'}` };
    banked.push({ easting: tree.easting, northing: tree.northing, ...tree.evidence.bank });
  }
  if (banked.length) console.log(`bank rule: ${banked.length} crowns over ${[...new Set(banked.map(b => b.surface))].join(', ')} given a stem on the bank`);
  /* 4. identities */
  const population = publishedPopulation(ctx, { bbox: [W.minEasting, W.minNorthing, W.maxEasting, W.maxNorthing], groundManifestUrl: baselineManifest });
  const allRecords = publishedPopulation(ctx, { groundManifestUrl: baselineManifest }).records;
  let sequence = allRecords.reduce((max, r) => Math.max(max, parseTreeId(r.id)?.sequence || 0), 0);
  const retained = retainedSurvey(ctx, population.records);
  const reserved = new Set(retained.entries.map(({ record }) => record.id));
  const records = population.records.filter(record => !reserved.has(record.id));
  // An individual can share a low canopy with its neighbour. Only the
  // measured cells of the confirmed tree can supersede a fresh proposal.
  if (reserved.size) trees = trees.filter(t => !retained.entries.some(({ crown }) =>
    crown.contains(t.easting, t.northing) && crown.contains(t.apex.easting, t.apex.northing)));
  const pass1 = matchOneToOne(records, trees, 1.5);
  const recordFor = new Map();
  for (const m of pass1.matches) recordFor.set(m.pi, { record: records[m.ri], distance: m.d, pass: 1 });
  const leftRecords = pass1.unmatchedReference.map(i => records[i]);
  const leftTrees = pass1.unmatchedPredicted;
  const pass2 = matchOneToOne(leftRecords, leftTrees.map(i => trees[i]), 3);
  for (const m of pass2.matches) recordFor.set(leftTrees[m.pi], { record: leftRecords[m.ri], distance: m.d, pass: 2 });
  const unmatchedRecords = pass2.unmatchedReference.map(i => leftRecords[i]);
  /* lineage from an earlier generation (published.lineage), when there is one */
  const lineageConfig = ctx.config.published.lineage || null;
  const previousManifest = lineageConfig ? JSON.parse(fs.readFileSync(path.join(publicDir, lineageConfig.groundManifest), 'utf8')) : { tiles: [] };
  const previous = [];
  for (const tile of previousManifest.tiles.filter(t => t.lod === 0 && t.layers.objects)) {
    const file = path.join(publicDir, tile.layers.objects.url);
    if (!fs.existsSync(file)) continue;
    for (const r of readChunk(fs.readFileSync(file)).content.records) if (r.class === 'tree') previous.push(r);
  }
  const lineage = new Map();
  const lin = matchOneToOne(records, previous, 0.5);
  for (const m of lin.matches) lineage.set(records[m.ri].id, previous[m.pi].id);
  /* 5. decisions */
  const out = [], canopyDecisions = new Map(), sparseClaims = [];
  trees.forEach((tree, index) => {
    const match = recordFor.get(index);
    const base = lookup.heightAt(tree.easting, tree.northing);
    const holdReasons = [];
    if (tree.evidence.structureSuspect) holdReasons.push('structure suspect: no June vegetation, no ground return, every pulse stopped');
    const surface = tree.evidence.surface;
    /* the hold review (hold-review.json) decides crowns on buildings and
       crowns with no presence vegetation, by exact key (or within 0.5 m) */
    const observed = heldVerdict(holdReview, tree.evidence.bank?.from ?? tree);
    const proposedId = match?.record.id ?? treeId(ctx.groundId, sequence + 1);
    const held = observed?.sourceTreeId && observed.sourceTreeId !== proposedId ? null : observed;
    const area = woodlandAt(areas, tree.easting, tree.northing);
    if (!match && !area && held?.kind === 'spot' && held.verdict === 'unclear' && held.sourceTreeId === proposedId) {
      holdReasons.push(`individual crown unresolved in the dated spot review: ${held.note}`);
    }
    if (!match && !area && held?.verdict !== 'present' && lacksSparseCrownSupport(tree.evidence.laser.singlePixelPair)) {
      holdReasons.push('two returns in one laser pixel, with neither crown texture nor shade at the calibration median in the leaf-on photo');
    }
    let notTreeHeld = null;
    if (surface === 'building') {
      holds.push({ key: keyOf(tree.easting, tree.northing), kind: 'building', easting: tree.easting, northing: tree.northing, heightMetres: tree.heightMetres, radiusMetres: tree.radiusMetres, verdict: held?.verdict ?? 'unreviewed' });
      if (held?.verdict === 'not-tree') notTreeHeld = `not a tree (hold review): ${held.note || ''}`;
      else if (held?.verdict === 'absent') notTreeHeld = `felled after ${laserYear} (hold review): ${held.note || ''}`;
      else holdReasons.push(held ? `position on a mapped building, reviewed ${held.verdict}: ${held.note || ''}` : 'position on a mapped building');
    } else if (['green', 'tee', 'bunker', 'fairway', 'practice'].includes(surface)) holdReasons.push(`position on a mapped ${surface}: crown over a played surface, base unproven`);
    else if (['water', 'road', 'path', 'railway'].includes(surface)) holdReasons.push(`position on mapped ${surface}`);
    let felled = false;
    if (tree.evidence.fellingScreen) {
      const key = keyOf(tree.easting, tree.northing);
      const verdict = reviewedVerdict(fellingReview, tree.easting, tree.northing);
      screened.push({ key, easting: tree.easting, northing: tree.northing, heightMetres: tree.heightMetres, radiusMetres: tree.radiusMetres, verdict: verdict?.verdict ?? 'unreviewed' });
      if (!verdict) holdReasons.push(`felling screen: own shadow in ${leafOffLabel}, none in ${presenceLabel}; not yet reviewed`);
      else if (verdict.verdict === 'absent' || verdict.verdict === 'structure') felled = verdict.verdict;
      else if (verdict.verdict === 'unclear') holdReasons.push(`felling screen reviewed unclear: ${verdict.note || ''}`);
    }
    /* pole-like crowns: a tall crown narrower than a tree of its height is a
       pole, mast or lamp as often as a narrow tree; held until pole-review.json
       decides it (tree -> placed, not-tree -> removed / not placed) */
    let notTreePole = null;
    if (!felled && poleLike(tree, poleRule)) {
      const verdict = reviewedVerdict(poleReview, tree.easting, tree.northing);
      poles.push({ key: keyOf(tree.easting, tree.northing), easting: tree.easting, northing: tree.northing, heightMetres: tree.heightMetres, radiusMetres: tree.radiusMetres, verdict: verdict?.verdict ?? 'unreviewed' });
      if (!verdict) holdReasons.push(`pole-like crown (radius ${tree.radiusMetres} m, height ${tree.heightMetres} m): pole, mast or narrow tree? unreviewed`);
      else if (verdict.verdict === 'not-tree') notTreePole = `not a tree (pole review): ${verdict.note || ''}`;
      else if (verdict.verdict === 'unclear') holdReasons.push(`pole-like crown reviewed unclear: ${verdict.note || ''}`);
    }
    if (notTreePole) felled = 'pole';
    /* no vegetation at all in the presence photo's crown disc: every reference crown
       but one has a vegetated share above 0.7; roofs, vehicles, heaps and
       felled trees do not. Held until reviewed. */
    const sparsePhoto = tree.evidence.lockedPhotoPresence?.meetsRule === false ||
      (tree.source === 'detector' && (tree.evidence[presenceKey]?.vegetatedShare ?? 1) < wideMinimumShare);
    if (!felled && !notTreeHeld && surface !== 'building' && !tree.evidence.fellingScreen && sparsePhoto) {
      holds.push({ key: keyOf(tree.easting, tree.northing), kind: 'no-vegetation', easting: tree.easting, northing: tree.northing, heightMetres: tree.heightMetres, radiusMetres: tree.radiusMetres, verdict: held?.verdict ?? 'unreviewed' });
      if (held?.verdict === 'not-tree') notTreeHeld = `not a tree (hold review): ${held.note || ''}`;
      else if (held?.verdict === 'absent') notTreeHeld = `felled after ${laserYear} (hold review): ${held.note || ''}`;
      else if (held?.verdict !== 'present') {
        const conflict = tree.evidence.photoConflict;
        const reason = conflict ? `${presenceLabel} photo checks disagree (${conflict.direction})` : `low vegetation in the ${presenceLabel} crown disc`;
        holdReasons.push(reason + (held ? `, reviewed ${held.verdict}: ${held.note || ''}` : ' (roof, vehicle, heap or felled?): unreviewed'));
      }
    }
    /* a placed crown the review's spot checks found not to be a tree (hold-review.json, kind 'spot': a roof
       the map lacks, among green surroundings no hold catches; Norrfällsviken, 2026-11-09) */
    if (!felled && !notTreeHeld && held?.kind === 'spot' && (held.verdict === 'not-tree' || held.verdict === 'absent')) notTreeHeld = `${held.verdict === 'absent' ? `felled after ${laserYear}` : 'not a tree'} (spot check): ${held.note || ''}`;
    if (!felled && notTreeHeld) felled = 'held';
    const notTree = felled ? (felled === 'pole' ? notTreePole : felled === 'held' ? notTreeHeld : felled === 'structure' ? `not a tree: ${reviewedVerdict(fellingReview, tree.easting, tree.northing).note}` : `felled after ${laserYear}: ${reviewedVerdict(fellingReview, tree.easting, tree.northing).note}`) : null;
    let decision, id, before = null;
    if (match) {
      id = match.record.id;
      const r = match.record;
      const dh = tree.heightMetres - r.objectHeightMetres, dr = tree.radiusMetres - r.radiusMetres;
      before = { easting: r.easting, northing: r.northing, heightMetres: r.objectHeightMetres, radiusMetres: r.radiusMetres, moveMetres: round(match.distance, 2) };
      decision = felled ? 'remove' : holdReasons.length ? 'hold' : match.distance <= 0.5 && Math.abs(dh) <= 1.5 && Math.abs(dr) <= 1 ? 'retain' : 'adjust';
      if (felled) { holdReasons.length = 0; holdReasons.push(notTree); }
    } else {
      sequence++;
      id = treeId(ctx.groundId, sequence);
      decision = felled ? 'not-placed' : holdReasons.length ? 'hold' : 'add';
      if (felled) { holdReasons.length = 0; holdReasons.push(notTree); }
    }
    const sourceHold = decision === 'hold';
    if (!felled && area) {
      // A boundary tree whose measured top is outside the core remains an
      // individual. A displaced top alone cannot prove a trunk in a clearing.
      const apexArea = woodlandAt(areas, tree.apex.easting, tree.apex.northing);
      if (area.treatment !== 'stand' || (apexArea === area && !tree.evidence.bank && !sourceHold)) {
        if (area.treatment === 'stand') decision = 'stand';
        else if (area.treatment === 'open') decision = match ? 'remove' : 'not-placed';
        else decision = 'hold';
        holdReasons.unshift(area.id + ' (' + area.date + '): ' + area.note);
      }
    }
    const placed = REVIEWED_PLACED_DECISIONS.includes(decision);
    const claim = placed ? (tree.crownId ?? SURVEYED_OR_SPARSE)
      : felled ? OPEN_GROUND : sourceHold ? CONFLICTING_CANOPY : UNRESOLVED_CANOPY;
    if (tree.crownId != null) canopyDecisions.set(tree.crownId, claim);
    else sparseClaims.push({ ...tree, claim });
    const typed = typeOf(tree.evidence[leafOffKey]?.vegetatedShare, tree.evidence[presenceKey]?.vegetatedShare);
    const row = {
      id, decision, ...(holdReasons.length ? { reasons: holdReasons } : {}),
      play: playOf(tree.easting, tree.northing), typeConfidence: typed.typeConfidence, coniferProbability: typed.coniferProbability,
      easting: tree.easting, northing: tree.northing, positionSemantics: tree.source === 'detector' ? `${positionWord} of the laser crown segment (not a surveyed stem)` : 'highest leaf-off return (not a surveyed stem)',
      heightRH2000: Number.isFinite(base) ? round(base, 3) : null,
      objectHeightMetres: tree.heightMetres, radiusMetres: tree.radiusMetres, type: typed.type, typeRule1: tree.type, source: tree.source,
      ...(before ? { before } : {}),
      ...(match && lineage.has(match.record.id) ? { lineage: { previousGenerationId: lineage.get(match.record.id), previousGeneration: lineageConfig.label } } : {}),
      evidence: tree.evidence,
      outline: tree.crownId !== null ? outlines.get(tree.crownId) || null : null,
    };
    if (placed && held?.verdict === 'present' && held.isolatedCrown && held.sourceTreeId === id && !tree.evidence.bank) {
      out.push(confirmedSingleCandidate(row, { window: held.isolatedCrown, photos: held.photos }, { ...chm.sidecar, values: chm.values }));
    } else {
      out.push(row);
    }
  });
  for (const r of unmatchedRecords) {
    /* is there canopy at the record at all, in the laser? */
    let maxChm = 0;
    const s = grid.sampleSpacingMetres;
    for (let dy = -2; dy <= 2; dy += s) for (let dx = -2; dx <= 2; dx += s) {
      const c = Math.floor((r.easting + dx - grid.minEasting) / s), rr = Math.floor((grid.maxNorthing - r.northing - dy) / s);
      const v = chm.values[rr * grid.width + c];
      if (v > maxChm) maxChm = v;
    }
    const june = photoDisc(m25, r.easting, r.northing, 2 + displacementAllowance(r.objectHeightMetres));
    const presence = presenceScore(june, scale);
    const noCanopy = maxChm < 2 && (presence === null || presence < presenceFloor);
    /* the nearest placed crown that now carries this canopy */
    let host = null, hostDistance = Infinity;
    for (const t of out) {
      if (!['retain', 'adjust', 'add'].includes(t.decision)) continue;
      const d = Math.hypot(t.easting - r.easting, t.northing - r.northing);
      if (d < hostDistance) { hostDistance = d; host = t; }
    }
    const merge = !noCanopy && host && hostDistance <= Math.max(6, host.radiusMetres + 2);
    out.push({
      id: r.id, decision: noCanopy ? 'remove' : merge ? 'merge' : 'hold',
      reasons: [noCanopy ? `no canopy >= 2 m within 2 m in the ${laserYear} laser (max ${round(maxChm, 2)} m) and no tree-like crown in ${presenceLabel} (presence ${presence})` : merge ? `canopy (max ${round(maxChm, 2)} m) carried by crown ${host.id} ${round(hostDistance, 2)} m away; ID retired into it` : `canopy present (max ${round(maxChm, 2)} m within 2 m) but no placed crown within 6 m`],
      ...(merge ? { mergedInto: host.id } : {}),
      play: playOf(r.easting, r.northing), typeConfidence: null, coniferProbability: null,
      easting: r.easting, northing: r.northing, heightRH2000: r.heightRH2000, objectHeightMetres: r.objectHeightMetres, radiusMetres: r.radiusMetres, type: 'unknown', source: 'published-record',
      ...(lineage.has(r.id) ? { lineage: { previousGenerationId: lineage.get(r.id), previousGeneration: lineageConfig.label } } : {}),
    });
  }
  for (const { record, crown } of retained.entries) {
    const area = woodlandAt(areas, record.easting, record.northing);
    if (area) throw Error(area.id + ': carve the surveyed individual ' + record.id + ' out of the woodland review');
    out.push({ id: record.id, decision: 'retain', source: 'surveyed-baseline', easting: record.easting, northing: record.northing,
      objectHeightMetres: record.objectHeightMetres, radiusMetres: record.radiusMetres, heightRH2000: record.heightRH2000,
      play: record.play ?? playOf(record.easting, record.northing), type: record.subtype ?? 'unknown',
      typeConfidence: record.typeConfidence ?? null, evidence: { observation: crown.id, baselineManifest } });
  }
  if (review?.fits) {
    const additions = applyCrownFits(review.fits, out, {
      points, playOf, nextId: () => treeId(ctx.groundId, ++sequence),
      verifySite(site, tops) {
        if (groupPatch(chm, detected.labels, site.bbox).digest !== site.patchSha256 ||
            !isDeepStrictEqual(site.photos, groupPhotos(ctx, site.bbox, tops).map(p => p.pin)))
          throw Error('Crown review laser, photos or registration changed at ' + site.bbox);
      },
      baseAt(e, n) {
        if (!inInner(e, n) || HOLDING.has(surfaceAt(e, n)) || woodlandAt(areas, e, n))
          throw Error('Reviewed recovery conflicts with mapped ground at ' + [e, n]);
        return lookup.heightAt(e, n);
      }
    });
    for (const tree of additions) sparseClaims.push({ ...tree, claim: SURVEYED_OR_SPARSE, unclaimedOnly: true });
  }
  /* counts */
  const count = (list, key) => list.reduce((a, t) => { const k = key(t); a[k] = (a[k] || 0) + 1; return a; }, {});
  const placed = out.filter(t => ['retain', 'adjust', 'add'].includes(t.decision));
  const summary = {
    schemaVersion: 1,
    kind: 'inner-ring-tree-candidates',
    state: 'candidate, not published',
    groundId: ctx.groundId,
    innerWindowEpsg3006: [W.minEasting, W.minNorthing, W.maxEasting, W.maxNorthing],
    detectorLockSha256: lock.selected,
    ...(areas.length ? { woodlandReview: { file: ctx.rel(woodlandFile), sha256: sha256(fs.readFileSync(woodlandFile)),
      areas: areas.map(a => ({ id: a.id, hole: a.hole, treatment: a.treatment, date: a.date })) } } : {}),
    publishedGroundManifest: population.groundManifestUrl,
    today: { individualRecords: population.records.length, standTreesHighQuality: population.standTrees.length, total: population.records.length + population.standTrees.length },
    notPlacedOrRemovedByReview: count(out.filter(t => t.decision === 'not-placed' || (t.decision === 'remove' && /felled|not a tree/.test((t.reasons || [''])[0]))), t => `${t.decision}:${/felled/.test(t.reasons[0]) ? `felled after ${laserYear}` : 'not a tree'}`),
    candidates: { total: out.length, byDecision: count(out, t => t.decision), placedTrees: placed.length, placedByType: count(placed, t => t.type), placedBySource: count(placed, t => t.source), holdByReason: count(out.filter(t => t.decision === 'hold'), t => { const r = (t.reasons || ['?'])[0]; return /photo checks disagree/.test(r) ? 'photo checks disagree' : /pole-like/.test(r) ? 'pole-like crown' : /crown disc \(roof, vehicle/.test(r) ? `low ${presenceLabel} vegetation (unreviewed)` : /crown disc, reviewed/.test(r) ? `low ${presenceLabel} vegetation (reviewed unclear)` : /building, reviewed/.test(r) ? 'on a mapped building (reviewed unclear)' : /played surface/.test(r) ? 'crown over a played surface' : /building/.test(r) ? 'on a mapped building' : /structure/.test(r) ? 'structure suspect' : /felling/.test(r) ? 'felling screen' : /mapped (water|road|path|railway)/.test(r) ? 'on water, road or path' : /no placed crown/.test(r) ? 'record without crown' : 'other'; }) },
    fellingScreen: { screened: screened.length, byVerdict: count(screened, t => t.verdict) },
    ...(poleRule ? { poleScreen: { rule: poleRule, screened: poles.length, byVerdict: count(poles, t => t.verdict) } } : {}),
    ...(bankRule ? { bank: { rule: bankRule, banked: banked.length, bySurface: count(banked, t => t.surface), byWho: count(banked, t => (t.by === 'holds.bank' ? 'rule' : 'hold review')), placed: out.filter(t => t.evidence?.bank && ['retain', 'adjust', 'add'].includes(t.decision)).length } } : {}),
    heldPhotoConflicts: count(out.filter(t => t.decision === 'hold' && t.evidence?.photoConflict), t => t.evidence.photoConflict.direction),
    holdScreen: { screened: holds.length, byKind: count(holds, t => t.kind), byVerdict: count(holds, t => `${t.kind}:${t.verdict}`) },
    playTypeDecision: (() => {
      const table = {};
      for (const t of out) { const key = `${t.play}|${t.type}`; table[key] = table[key] || {}; table[key][t.decision] = (table[key][t.decision] || 0) + 1; }
      return table;
    })(),
    typeModel: { feature: `share of vegetated pixels ((NIR-red)/(NIR+red) > 0.12) in the ${leafOffLabel} crown disc (crown radius + 0.3 h + 1 m)`, fit: `logistic, ${typeRoundLabel} calibration examples only`, w0: round(logistic.w0, 4), w1: round(logistic.w1, 4), examples: logistic.n, unknownBelowConfidence, broadleafBelowAprilShare: BROADLEAF_MAXIMUM_APRIL_SHARE, ...(BROADLEAF_MINIMUM_PRESENCE_SHARE === null ? {} : { broadleafMinimumPresenceShare: BROADLEAF_MINIMUM_PRESENCE_SHARE }), unknownTypeConfidence: null },
    playZone: { rule: `near = within ${nearMetres} m of any hole tee-to-green line of ${ctx.config.courseSlugs.length === 2 ? 'either routing' : ctx.config.courseSlugs.length > 2 ? 'any routing' : 'the routing'} (the app zone A) or of the driving range / practice greens; woodland otherwise`, holeLines: holeLines.length, practiceRings: practiceRings.length },
    identity: { matchedWithin15m: pass1.matches.length, matchedWithin3m: pass2.matches.length, newIds: out.filter(t => t.decision === 'add' || (t.decision === 'hold' && t.source !== 'published-record' && !t.before)).length, nextSequence: sequence + 1, previousGenerationRecords: previous.length, previousGenerationLineageCarried: out.filter(t => t.lineage).length },
    presence: { referenceFloor: round(presenceFloor, 3), scale },
    unresolved: { sparseLaserWithoutPhotoCrown: sparseUnresolved.length, photoOnlyCanopy: photoOnly.length },
    elapsedSeconds: round((performance.now() - started) / 1000, 1),
  };
  const files = { summary: ctx.reviewFile('candidates-summary.json'), csv: ctx.reviewFile('candidates.csv'), unresolved: ctx.reviewFile('unresolved.json'), outlines: path.join(ctx.paths.candidates, 'candidates-outlines.geojson'), full: path.join(ctx.paths.candidates, 'candidates-full.json'), felling: path.join(ctx.paths.candidates, 'felling-screen.json'), poles: path.join(ctx.paths.candidates, 'pole-screen.json'), holds: path.join(ctx.paths.candidates, 'hold-screen.json'), residualChm: path.join(ctx.paths.rasters, 'residual-chm-050.bin'), residualLabels: path.join(ctx.paths.rasters, 'residual-labels-050.bin'), surveyed: ctx.reviewFile('surveyed-records.json') };
  fs.writeFileSync(files.summary, JSON.stringify(summary, null, 2) + '\n');
  /* committed: the surveyed trees the table retains, as the population's chunks record them (without the tile
     the population reader notes beside each). A ground whose published
     baseline predates their survey pins this file in production.json (vegetation.reviewed.surveyed), so the
     reviewed import can restate them. */
  if (retained.entries.length) fs.writeFileSync(files.surveyed, JSON.stringify({ schemaVersion: 1, kind: 'retained-surveyed-tree-records', groundId: ctx.groundId,
    populationGroundManifest: baselineManifest, records: retained.entries.map(({ record: { tile, ...record } }) => record).sort((a, b) => a.id.localeCompare(b.id)) }, null, 1) + '\n');
  else fs.rmSync(files.surveyed, { force: true });
  /* committed: a compact CSV (a QGIS delimited-text layer in EPSG:3006);
     ignored cache: the full records with evidence and crown outlines, and
     the same layer as GeoJSON with outlines */
  /* pine or spruce: only when the round's pine/spruce rule passed its
     held-out check (subtype-rule<suffix>.json publish: true); then a placed
     conifer crown the rule calls gets a 'species' column, which the compiler
     carries as a measured subtype. Otherwise the table keeps its columns. */
  const subtypeRule = fs.existsSync(subtypeRulePath(ctx)) ? JSON.parse(fs.readFileSync(subtypeRulePath(ctx), 'utf8')) : null;
  if (subtypeRule?.publish) assignSpecies(ctx, { out, trees, detected, grid, chm, points });
  const withSpecies = out.some(t => t.species);
  const withConfirmed = out.some(t => t.evidence?.confirmedSingle);
  const csvColumns = ['id', 'decision', 'play', 'easting', 'northing', 'heightRH2000', 'objectHeightMetres', 'radiusMetres', 'type', 'typeConfidence', 'source', 'previousGenerationId', 'mergedInto', 'moveMetres', 'beforeHeightMetres', 'beforeRadiusMetres', 'reason', ...(withSpecies ? ['species'] : []), ...(withConfirmed ? ['confirmedSingle'] : [])];
  const csvValue = value => (value === null || value === undefined ? '' : /[",\n]/.test(String(value)) ? `"${String(value).replaceAll('"', '""')}"` : String(value));
  const csvRows = out.map(t => [t.id, t.decision, t.play, t.easting, t.northing, t.heightRH2000, t.objectHeightMetres, t.radiusMetres, t.type, t.typeConfidence, t.source, t.lineage?.previousGenerationId, t.mergedInto, t.before?.moveMetres, t.before?.heightMetres, t.before?.radiusMetres, t.reasons?.[0], ...(withSpecies ? [t.species] : []), ...(withConfirmed ? [JSON.stringify(t.evidence?.confirmedSingle)] : [])].map(csvValue).join(','));
  fs.writeFileSync(files.csv, `${csvColumns.join(',')}\n${csvRows.join('\n')}\n`);
  const geojson = { type: 'FeatureCollection', name: `${ctx.groundId}-candidates-${ctx.reviewDate}`, crs: { type: 'name', properties: { name: 'urn:ogc:def:crs:EPSG::3006' } }, features: out.map(t => ({ type: 'Feature', geometry: t.outline ? { type: 'Polygon', coordinates: [t.outline] } : { type: 'Point', coordinates: [t.easting, t.northing] }, properties: { id: t.id, decision: t.decision, type: t.type, easting: t.easting, northing: t.northing, h: t.objectHeightMetres, r: t.radiusMetres, src: t.source, base: t.heightRH2000, reason: t.reasons?.[0] ?? null, prev: t.lineage?.previousGenerationId ?? null, move: t.before?.moveMetres ?? null } })) };
  fs.mkdirSync(ctx.paths.candidates, { recursive: true });
  fs.writeFileSync(files.outlines, JSON.stringify(geojson) + '\n');
  fs.writeFileSync(files.unresolved, JSON.stringify({ schemaVersion: 1, note: 'never placed; next evidence: field check, newer leaf-on laser, or club confirmation', sparseLaserWithoutPhotoCrown: sparseUnresolved, photoOnlyCanopy: photoOnly }, null, 1) + '\n');
  fs.writeFileSync(files.full, JSON.stringify(out));
  fs.writeFileSync(files.felling, JSON.stringify(screened, null, 1));
  fs.writeFileSync(files.holds, JSON.stringify(holds, null, 1));
  if (poleRule) fs.writeFileSync(files.poles, JSON.stringify(poles, null, 1));
  /* Keep the detector segments for crown review. Give the stand compiler a
     separate raster of accepted individuals, openings and unresolved cells. */
  {
    const s = grid.sampleSpacingMetres;
    const c0 = Math.round((W.minEasting - grid.minEasting) / s), r0 = Math.round((grid.maxNorthing - W.maxNorthing) / s);
    const width = Math.round((W.maxEasting - W.minEasting) / s), height = Math.round((W.maxNorthing - W.minNorthing) / s);
    const chmOut = new Float32Array(width * height);
    const detectorLabels = new Int32Array(width * height);
    for (let r = 0; r < height; r++) for (let c = 0; c < width; c++) {
      const i = (r0 + r) * grid.width + c0 + c;
      chmOut[r * width + c] = chm.values[i];
      detectorLabels[r * width + c] = Math.max(-1, detected.labels[i]);
    }
    const sidecar = { width, height, sampleSpacingMetres: s, originEasting: W.minEasting, originNorthing: W.maxNorthing, crs: 'EPSG:3006 / RH2000' };
    const labelOut = reviewedCanopyLabels({ labels: detectorLabels, grid: sidecar, decisions: canopyDecisions,
      sparse: sparseClaims, surveyed: retained.entries.map(entry => entry.crown), areas });
    const dir = ctx.paths.rasters;
    files.detectorLabels = path.join(dir, 'detector-labels-050.bin');
    fs.writeFileSync(files.detectorLabels, Buffer.from(detectorLabels.buffer));
    fs.writeFileSync(path.join(dir, 'detector-labels-050.json'), JSON.stringify({ ...sidecar, layer: 'detector crown segments before placement decisions', dtype: 'int32' }, null, 2) + '\n');
    fs.writeFileSync(path.join(dir, 'residual-chm-050.bin'), Buffer.from(chmOut.buffer));
    fs.writeFileSync(path.join(dir, 'residual-chm-050.json'), JSON.stringify({ ...sidecar, layer: 'pit-free CHM, inner window', dtype: 'float32' }, null, 2) + '\n');
    fs.writeFileSync(path.join(dir, 'residual-labels-050.bin'), Buffer.from(labelOut.buffer));
    fs.writeFileSync(path.join(dir, 'residual-labels-050.json'), JSON.stringify({ ...sidecar, layer: 'individual footprints, open ground and unresolved canopy', dtype: 'int32', surveyedOrSparse: SURVEYED_OR_SPARSE, openGround: OPEN_GROUND, unresolved: UNRESOLVED_CANOPY, conflicting: CONFLICTING_CANOPY, verifiedStand: VERIFIED_STAND, eligibleStand: -1 }, null, 2) + '\n');
  }
  return { summary, out, screened, poles, holds, files, groupReviewFile: groupInputs.length ? groupFile : null, woodlandReviewFile: woodlandInputs[0] ?? null, inputs: [...woodlandInputs, ...retained.inputs, ...groupInputs, lockPath, typeRulePath, referencePath, fellingReviewPath, poleReviewPath, holdReviewPath, path.join(ctx.paths.rasters, 'chm-pitfree-050.bin'), path.join(ctx.paths.rasters, 'points.bin')] };
  }
}

/** One-feature logistic regression by Newton's method: [[x, y]] -> { w0, w1, n }. */
/** Measured pine/spruce on placed conifer crowns from the published rule (subtype.mjs). */
function assignSpecies(ctx, { out, trees, detected, grid, chm, points }) {
  const rule = JSON.parse(fs.readFileSync(subtypeRulePath(ctx), 'utf8'));
  const relief = JSON.parse(fs.readFileSync(ctx.reviewFile('relief-displacement.json'), 'utf8'));
  const photos = Object.fromEntries([['presence', ctx.presence], ['leafOff', ctx.leafOff]].map(([role, c]) => [role, { field: relief.campaigns[c.key].field, pixel: packPixel(openCampaignPacks(ctx, c.key)) }]));
  const cellsOf = new Map(), returnsOf = new Map();
  for (let i = 0; i < detected.labels.length; i++) { const k = detected.labels[i]; if (k < 0) continue; if (!cellsOf.has(k)) cellsOf.set(k, []); cellsOf.get(k).push(i); }
  for (let i = 0; i < points.count; i++) {
    const c = points.column[i], r = points.row[i];
    if (c < 0 || r < 0 || c >= grid.width || r >= grid.height) continue;
    const k = detected.labels[r * grid.width + c]; if (k < 0) continue;
    if (!returnsOf.has(k)) returnsOf.set(k, []);
    returnsOf.get(k).push({ hag: points.hag[i], first: points.returnNumber[i] === 1, intensity: points.intensity[i] });
  }
  const crownsById = new Map(detected.crowns.map(c => [c.id, c]));
  let called = 0;
  out.forEach((row, index) => {
    const tree = trees[index];
    if (!tree || row.type !== 'conifer' || !['retain', 'adjust', 'add'].includes(row.decision) || tree.crownId === null) return;
    const crown = crownsById.get(tree.crownId);
    if (!crown) return;
    const species = subtypeCall(rule, crownSubtypeFeatures({ grid, values: chm.values, crown, cells: cellsOf.get(crown.id) || [], returns: returnsOf.get(crown.id) || [], photos }));
    if (species) { row.species = species; called++; }
  });
  console.log(`pine/spruce (${rule.publishedBy}): ${called} placed conifers called`);
}

export function fitLogistic(rows) {
  let w0 = 0, w1 = 0;
  for (let iteration = 0; iteration < 50; iteration++) {
    let g0 = 0, g1 = 0, h00 = 1e-6, h01 = 0, h11 = 1e-6;
    for (const [x, y] of rows) {
      const p = 1 / (1 + Math.exp(-(w0 + w1 * x)));
      g0 += y - p; g1 += (y - p) * x;
      const w = p * (1 - p);
      h00 += w; h01 += w * x; h11 += w * x * x;
    }
    const det = h00 * h11 - h01 * h01;
    const d0 = (h11 * g0 - h01 * g1) / det, d1 = (h00 * g1 - h01 * g0) / det;
    w0 += d0; w1 += d1;
    if (Math.abs(d0) + Math.abs(d1) < 1e-9) break;
  }
  return { w0, w1, n: rows.length };
}

/** Held crowns can be closer together than the 2 m used by the other screens. */
export function heldVerdict(review, { easting, northing }) {
  return reviewedVerdict(review, easting, northing, 0.5);
}

/** A photo-pinned review belongs only to its exact position, even inside a rounded key. */
export function reviewedVerdict(review, easting, northing, distance = 2) {
  const exact = review.decisions[`${easting.toFixed(1)}_${northing.toFixed(1)}`];
  if (exact && (!exact.photos || (exact.easting === easting && exact.northing === northing))) return exact;
  let best = null;
  for (const verdict of Object.values(review.decisions)) {
    if (verdict.photos) continue;
    const d = Math.hypot(verdict.easting - easting, verdict.northing - northing);
    if (d <= distance) { distance = d; best = verdict; }
  }
  return best;
}

/**
 * How well the candidate set's type agrees with the interpreter's typed
 * reference crowns, per role of the active round (from the pilot's
 * type-check). Adds `typeCheck` to candidates-summary.json.
 */
export function typeCheck(ctx, full, summaryPath) {
  const placedOrHeld = full.filter(t => ['retain', 'adjust', 'add', 'hold'].includes(t.decision));
  const reference = JSON.parse(fs.readFileSync(ctx.reviewFile(ctx.sampleFile('reference', 'geojson')), 'utf8'));
  const windows = JSON.parse(fs.readFileSync(ctx.reviewFile(ctx.sampleFile('reference-windows')), 'utf8'));
  const minimum = windows.minimumScoredHeightMetres;
  const summary = JSON.parse(fs.readFileSync(summaryPath, 'utf8'));
  const unseen = ctx.round.roles.filter(role => role !== 'calibration');
  const result = { method: `placed or held candidates matched (nearest within 4 m) to reference crowns typed conifer/broadleaf by the interpreter; calibration was used to fit the model, ${unseen.join(' and ')} ${unseen.length === 1 ? 'was' : 'were'} not` };
  for (const role of ctx.round.roles) {
    const refs = reference.features.filter(f => f.properties.role === role && ['conifer', 'broadleaf'].includes(f.properties.type) && f.properties.heightMetres >= minimum).map(f => f.properties);
    let matched = 0, correct = 0, unknown = 0, high = 0, highCorrect = 0;
    for (const r of refs) {
      let best = null, distance = 4;
      for (const t of placedOrHeld) { const d = Math.hypot(t.easting - r.easting, t.northing - r.northing); if (d < distance) { distance = d; best = t; } }
      if (!best) continue;
      matched++;
      if (best.type === 'unknown') { unknown++; continue; }
      if (best.type === r.type) correct++;
      if (best.typeConfidence >= 0.8) { high++; if (best.type === r.type) highCorrect++; }
    }
    result[role] = { matched, typed: matched - unknown, correct, accuracyOfTyped: Math.round((1000 * correct) / Math.max(1, matched - unknown)) / 1000, unknown, confidence80: { n: high, accuracy: Math.round((1000 * highCorrect) / Math.max(1, high)) / 1000 } };
  }
  summary.typeCheck = result;
  fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2) + '\n');
  return result;
}

export async function run(ctx, options = {}) {
  if (options['population-root']) {
    const publicDir = path.resolve(ctx.root, options['population-root']);
    ctx = { ...ctx, paths: { ...ctx.paths, publicDir } };
    const { groundManifestUrl } = publishedGround(ctx);
    ctx = { ...ctx, config: { ...ctx.config, published: { ...ctx.config.published, baselineGroundManifest: groundManifestUrl } } };
  }
  for (const [what, file] of [['detector lock', ctx.reviewFile(ctx.sampleFile('detector-lock', 'json', ctx.round.publishes || ctx.round.id))], ['type rule', ctx.reviewFile(ctx.sampleFile('type-rule', 'json', ctx.config.typeRule.round))], ['calibration reference', ctx.reviewFile(ctx.sampleFile('reference', 'geojson', ctx.config.typeRule.round))]]) {
    if (!fs.existsSync(file)) return { status: 'stop', message: `no ${what} (${ctx.rel(file)}): run the reference and benchmark stages first` };
  }
  const groupReviewFile = options['group-review'] ? path.resolve(ctx.root, options['group-review']) : null;
  const woodlandReviewFile = options['woodland-review'] ? path.resolve(ctx.root, options['woodland-review']) : null;
  const built = await buildCandidates(ctx, { groupReviewFile, woodlandReviewFile });
  const check = typeCheck(ctx, built.out, built.files.summary);
  console.log(JSON.stringify({ candidates: built.summary.candidates, typeCheck: check }, null, 1));
  const f = built.files;
  writeReceipt(ctx, 'candidates', {
    inputs: built.inputs.filter(file => fs.existsSync(file)),
    outputs: [f.csv, f.summary, f.unresolved, ...(fs.existsSync(f.surveyed) ? [f.surveyed] : []), f.full, f.outlines, f.felling, ...(ctx.config.holds.poleLike ? [f.poles] : []),
      ...[f.residualChm, f.residualLabels, f.detectorLabels].flatMap(file => [file, file.replace(/\.bin$/, '.json')])],
    perRound: false,
    result: { round: ctx.round.id, ...(built.groupReviewFile ? { groupReview: ctx.rel(built.groupReviewFile) } : {}), ...(built.woodlandReviewFile ? { woodlandReview: ctx.rel(built.woodlandReviewFile) } : {}), byDecision: built.summary.candidates.byDecision, placedByType: built.summary.candidates.placedByType, fellingScreen: built.summary.fellingScreen, poleScreen: built.summary.poleScreen ?? null },
  });
  const unreviewedFelling = built.screened.filter(s => s.verdict === 'unreviewed').length;
  const unreviewedPoles = built.poles.filter(s => s.verdict === 'unreviewed').length;
  const felled = built.out.filter(t => (t.decision === 'remove' || t.decision === 'not-placed') && /felled/.test((t.reasons || [''])[0])).length;
  const lines = [`${built.summary.candidates.placedTrees} placed (${Object.entries(built.summary.candidates.placedByType).map(([k, v]) => `${k} ${v}`).join(', ')}); decisions ${JSON.stringify(built.summary.candidates.byDecision)}`];
  if (Object.keys(built.summary.heldPhotoConflicts).length) lines.push('Inspect held crowns where the dated photo checks disagree with --stage review --only photo-conflicts.');
  if (unreviewedFelling || unreviewedPoles) {
    lines.push(`HUMAN REVIEW: ${unreviewedFelling} felling-screened and ${unreviewedPoles} pole-like crowns are unreviewed (held). Draw their chips with --stage review --only screens, record each verdict in felling-review.json (absent | structure | present | unclear) and pole-review.json (tree | not-tree | unclear), keyed "<easting.1>_<northing.1>" with easting, northing and note, then rerun this stage.`);
    return { status: 'stop', message: lines.join('\n') };
  }
  if (felled) lines.push(`${felled} crowns are decided felled since the laser: the owner confirms that list before publication (review checklist).`);
  return { status: 'done', message: lines.join('\n') };
}
