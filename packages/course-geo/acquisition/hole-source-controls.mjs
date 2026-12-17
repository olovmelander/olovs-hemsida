import { EXPECTED_GROUNDS } from '../manifest.mjs';
import { rectangleUnionArea } from './stac.mjs';

export const HOLE_SOURCE_CONTROL_VERSION = 1;
export const DEFAULT_HOLE_PADDING_METRES = 48;
export const DEFAULT_CONTROL_SPAN_METRES = 256;

export const COURSE_MODEL_PATHS = Object.freeze({
  tjusta: 'geo_data/course-v2/tjusta/migration/course-model.epsg3006.json',
  'bro-hof-stadium': 'geo_data/course-v2/bro-hof/migration/course-model.epsg3006.json',
  'bro-hof-castle': 'geo_data/course-v2/bro-hof/migration/castle-model.epsg3006.json',
  tortuna: 'geo_data/course-v2/tortuna/migration/course-model.epsg3006.json',
  visby: 'geo_data/course-v2/visby/migration/course-model.epsg3006.json',
  lidingo: 'geo_data/course-v2/lidingo/migration/course-model.epsg3006.json',
  angso: 'geo_data/course-v2/angso/migration/course-model.epsg3006.json',
  norrfallsviken: 'geo_data/course-v2/norrfallsviken/migration/course-model.epsg3006.json',
  puttom: 'geo_data/course-v2/puttom/migration/course-model.epsg3006.json',
  ribbingsfors: 'geo_data/course-v2/ribbingsfors/migration/course-model.epsg3006.json',
  upsala: 'geo_data/course-v2/upsala/migration/course-model.epsg3006.json',
  'upsala-mellanbanan': 'geo_data/course-v2/upsala/migration/mellanbanan-course-model.epsg3006.json',
  johannesberg: 'geo_data/course-v2/johannesberg/migration/course-model.epsg3006.json',
  'johannesberg-9': 'geo_data/course-v2/johannesberg/migration/nine-course-model.epsg3006.json',
  veckefjarden: 'geo_data/course-v2/veckefjarden/migration/course-model.epsg3006.json',
  'veckefjarden-korthalsbanan': 'geo_data/course-v2/veckefjarden/migration/short-course-model.epsg3006.json',
});

// Keep the immutable migration candidates fail-closed even when CI has to
// reconstruct a model from an already committed legacy course model.
export const COURSE_MODEL_SHA256 = Object.freeze({
  tjusta: 'd166b0dab644c069fcc5506208243d5cfedb410e997a07befe53c65351a83941',
  'bro-hof-stadium': '87e362fdf22a79263c292f7b53768703301fd710c93452be5c583c5165b1d69a',
  'bro-hof-castle': 'bfccc5d77faa54296f7aac89e6b0f1944de436b87f041a238c72067bba179ee4',
  tortuna: 'de4db215cfb5a918566eb5cd7042b2b5376a3dd2061105d3a5b193585376cd2a',
  /* 2026-09-08: re-migrated through PROJ 9.5.1 (pyproj 3.7.2) four times. Hole
     16's fairway ring was re-synced from mapping/geometry.json, which the model
     had never been rebuilt against; the seven rings the national water break
     geometry calls sea were flagged isSea and isLake with the measured vista
     band recorded beside seaLevel; 48 of the 65 observed bunkers were given the
     hole that owns them; and the six numbered tees, which had all shared one
     point per hole against a card spanning 112 m a hole, were walked up each
     observed route by the card's own difference from the back tee. Only the
     last moves coordinates, and it moves 85 tee cameras and nothing else --
     no green, route, fairway, bunker or water vertex changes, which the
     residual report shows as an unchanged pair count. A fifth pass added the
     wide OSM land cover -- 24 forest, 6 wood, 3 scrub, 4 wetland, 5 sand rings
     and 311 landuse rings out to 6 km -- which is the first geometry in this
     model that lies OUTSIDE the 2,048 m acquired terrain, by design: it is the
     horizon's dressing, not the property's survey.
     2026-09-10: re-emitted through the CANONICAL migrator. The committed
     artifact carried generator "tortuna/source-authoring@1" and 3,846 numbers;
     migrate-legacy --check regenerates it and had been calling it stale, which
     is the one thing CI could see and this machine could too -- a grid-authored
     ground needs no PROJ, so the check runs anywhere. The canonical file writes
     15,821 coordinate pairs, and it moves nothing: Tortuna is local metres about
     an EPSG:3006 origin, so the transform is an exact translation and the
     residual report reads 0 m over all 1,720 playing-geometry pairs, 0.0007 m
     worst inside 5 km, and ZERO pairs outside it -- the check that would have
     caught an Upsala-style source-frame coordinate being migrated as local.
     2026-09-10 (later): the 2026 geometry review. Every hole's four card tees
     stood on ONE point; they stand on named platforms now -- the 22 observed
     2026 pads, two laser-flat decks at the card distance (the 1st's forward
     tee, the 15th's back tee) and 18 card-derived 14 x 7 m platforms on the
     mown corridor, each mark carrying its platform id and reference kind --
     and the 15 partial fairway strips became 23 rule-traced 2026 fairways
     (tortunabuild/trace-fairways.mjs). Greens, bunkers, water and everything
     else are byte-identical. The migration follows the model through the
     canonical migrator, still an exact translation. */
  visby: 'da127e2d8c70d127570f8b37ee04411dc463d37f3742790e6e07b7add58a5847',
  lidingo: 'e806bd21a71fa172aa9ec428e15968e3fc031c5c61a6e10ed3b009d9c94c74f1',
  /* 2026-11-27: pipeline v2's tee decisions (angsobuild/mapping/tee-decisions.json) stand 77 tee
     marks where their card length falls on their deck or fairway, and hole 1's line starts at its
     new back deck; white stakes are taken out where good shots crossed them an odd number of times
     (the boar fence right of 6 and 16 lay across their play); decks, greens, bunkers and water are
     byte-identical. The
     migration follows the model through the canonical migrator.
     2026-12-15: four tee decks redrawn on the laser's level platforms, the practice green and its two
     bunkers drawn and bunkers 01-2 and 06-2 put on their sand (angsobuild/mapping/surface-redraws.json),
     and the traced hard ground applied by reconcile.mjs (geo_data/course-v2/angso/hard-ground); greens,
     fairways, water and the hole lines are unchanged.
     Later that night: the brooks and ditches traced off the laser and the DTM follow one smooth line
     (reconcile.mjs smoothTrace, the 9th's brook drawn as angular slabs in the first blind look); only
     those stream lines change. Then the campus model's paved ground (sites S01, S02, S06, S07) goes into
     the model as hardstanding, so the phone map paints it as Detaljerad 3D drapes it.
     The second round of 15 December: the car parks' west edges moved off the road verge, the range's mat
     strip and the open sheds' floors (B05, B06, B07, B12) as hardstanding, the 9th's path traced, the 4th's
     two ponds and a pond left of the 17th restored, and the farmland rings clipped to the lake re-traced
     without chords (laser-water.mjs, build-laser-water.mjs); greens, tees, bunkers and the hole lines are
     unchanged. */
  angso: '6d227aa0bb71b3141d7bd3e38366c51acc322866cfd69b4c32169f2bade1dd2d',
  norrfallsviken: 'b6b65607904c8727b8789c85235ebf1278d2185990f558f6fae5099da975d15f',
  /* 2026-09-05: re-migrated by migrate-without-proj.mjs (Krüger series vs the
     committed cs2cs migration: worst 1.4 mm over 3,564 coordinates) after the
     laser pass renamed the lakes, added the ditches and slid four wet tee
     marks ashore; the hole lines are unchanged and the routing chunk is the
     same content-addressed file */
  puttom: '414ce65010b919764223dee31d17eb809cdde79a0924b323fc2008b9bdd5fd5f',
  ribbingsfors: 'b2d9068b06a10b064d247b7e20dd16bded702b867ceb35672ad60415dea819e8',
  upsala: 'f9eea6dd02d04d2e74334c7a06e2fe3192118ba535d656564400682aa54e7ebb',
  'upsala-mellanbanan': 'fe252ba09bfc33b02a9dfd99f74d2fcadd488970a9143d133616563122af3649',
  /* 2026-12-15: the traced hard ground round the club applied into both models (reconcile through
     hard-ground-trace.mjs --apply; geo_data/course-v2/johannesberg/hard-ground), renewed by
     johannesbergbuild/mapping/pin-registries.mjs; the frame and every played surface are unchanged. */
  johannesberg: 'f16a4548f9436a3a4930f1cd46a83fbb933430abee8f70f877f4ece0a5ef9b8f',
  'johannesberg-9': '3be9e54e56a30c34b4adc506d848cf6377b709ae7a67ffac2ddfc2dc0e0c11d4',
  /* 2026-12-15: the club model's car park, entrance and range-apron sheets drawn by the course's own ground
     instead (geobuild/reconcile.mjs CAMPUS_GROUND, no ground plates), the range apron as the photo's light-grey gravel,
     and two laser ditches that ran through dry bunkers (the 4th's, the 17th's) taken out, the 4th's ditch traced along
     its own channel beside the green (geobuild/derive-dtm-features.mjs --ditches); the frame and every played surface
     are unchanged. */
  veckefjarden: 'beae938619febf623fc5088800b57699c51db44ff73e4474ab446c8f219b34f5',
  'veckefjarden-korthalsbanan': 'd0ea9618d60b407d0fed2a011840697bf990aafb1e4c6437e3006949e862eba7',
});

const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SOURCE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const round = value => Math.round(value * 1000) / 1000;

function object(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function safeId(value, label) {
  if (!ID.test(value || '')) throw new Error(`${label} must be kebab-case`);
  return value;
}

function safeSourceId(value, label) {
  if (!SOURCE_ID.test(value || '')) throw new Error(`${label} has unsafe characters`);
  return value;
}

function finiteBbox(value, label) {
  if (!Array.isArray(value) || value.length !== 4 || value.some(item => !Number.isFinite(item)) ||
      value[0] >= value[2] || value[1] >= value[3]) {
    throw new Error(`${label} must be a finite non-empty [minX,minY,maxX,maxY] bbox`);
  }
  return value;
}

function intersection(left, right) {
  const overlap = [
    Math.max(left[0], right[0]), Math.max(left[1], right[1]),
    Math.min(left[2], right[2]), Math.min(left[3], right[3]),
  ];
  return overlap[0] < overlap[2] && overlap[1] < overlap[3] ? overlap : null;
}

function addPair(points, value, label, { required = false } = {}) {
  if (value === undefined || value === null) {
    if (required) throw new Error(`${label} is required`);
    return;
  }
  if (!Array.isArray(value) || value.length !== 2 || value.some(item => !Number.isFinite(item))) {
    throw new Error(`${label} must be a finite EPSG:3006 coordinate pair`);
  }
  points.push(value);
}

function addNestedPairs(points, value, label, { required = false } = {}) {
  if (value === undefined || value === null) {
    if (required) throw new Error(`${label} is required`);
    return;
  }
  if (!Array.isArray(value)) throw new Error(`${label} must contain coordinate pairs`);
  if (value.length === 2 && value.every(Number.isFinite)) {
    addPair(points, value, label, { required: true });
    return;
  }
  if (!value.length && required) throw new Error(`${label} must not be empty`);
  value.forEach((item, index) => addNestedPairs(points, item, `${label}[${index}]`, { required: true }));
}

function holePlayingPoints(hole, label) {
  if (!object(hole) || !Number.isSafeInteger(hole.n) || hole.n < 1) {
    throw new Error(`${label} must have a positive integer hole number`);
  }
  const points = [];
  addNestedPairs(points, hole.line, `${label}.line`, { required: true });
  if (hole.line.length < 2) throw new Error(`${label}.line must contain at least two coordinates`);
  addPair(points, hole.pin, `${label}.pin`);
  addPair(points, hole.green?.c, `${label}.green.c`);
  addNestedPairs(points, hole.green?.ring, `${label}.green.ring`);
  addNestedPairs(points, hole.fairway?.rings, `${label}.fairway.rings`);
  for (const [index, pad] of (hole.tees?.pads || []).entries()) {
    addPair(points, pad?.c, `${label}.tees.pads[${index}].c`);
    addNestedPairs(points, pad?.ring, `${label}.tees.pads[${index}].ring`);
  }
  for (const [index, mark] of (hole.tees?.marks || []).entries()) {
    addPair(points, mark?.c, `${label}.tees.marks[${index}].c`);
  }
  for (const [index, bunker] of (hole.bunkers || []).entries()) {
    addPair(points, bunker?.c, `${label}.bunkers[${index}].c`);
    addNestedPairs(points, bunker?.ring, `${label}.bunkers[${index}].ring`);
  }
  if (points.length < 2) throw new Error(`${label} has insufficient playing geometry`);
  return points;
}

function expandedExtent(points, paddingMetres) {
  const extent = points.reduce((bbox, [x, y]) => [
    Math.min(bbox[0], x), Math.min(bbox[1], y),
    Math.max(bbox[2], x), Math.max(bbox[3], y),
  ], [Infinity, Infinity, -Infinity, -Infinity]);
  return Object.freeze([
    round(extent[0] - paddingMetres), round(extent[1] - paddingMetres),
    round(extent[2] + paddingMetres), round(extent[3] + paddingMetres),
  ]);
}

function windowId(spanMetres, minX, minY) {
  const axis = value => value < 0 ? `m${Math.abs(value)}` : String(value);
  return `w${spanMetres}-${axis(minX)}-${axis(minY)}`;
}

export function alignedControlWindows(bbox, {
  spanMetres = DEFAULT_CONTROL_SPAN_METRES,
} = {}) {
  finiteBbox(bbox, 'hole control extent');
  if (!Number.isSafeInteger(spanMetres) || spanMetres < 64 || spanMetres > 1024 ||
      (spanMetres & (spanMetres - 1)) !== 0) {
    throw new Error('control span must be a power-of-two integer from 64 to 1024 metres');
  }
  const firstX = Math.floor(bbox[0] / spanMetres) * spanMetres;
  const firstY = Math.floor(bbox[1] / spanMetres) * spanMetres;
  const lastX = Math.floor((bbox[2] - Number.EPSILON) / spanMetres) * spanMetres;
  const lastY = Math.floor((bbox[3] - Number.EPSILON) / spanMetres) * spanMetres;
  const windows = [];
  for (let y = firstY; y <= lastY; y += spanMetres) {
    for (let x = firstX; x <= lastX; x += spanMetres) {
      windows.push(Object.freeze({
        id: windowId(spanMetres, x, y),
        bboxEpsg3006: Object.freeze([x, y, x + spanMetres, y + spanMetres]),
        spanMetres,
        areaSquareMetres: spanMetres * spanMetres,
      }));
    }
  }
  if (!windows.length || windows.length > 64) {
    throw new Error(`hole control extent produced unsafe window count ${windows.length}`);
  }
  return Object.freeze(windows);
}

function laserControl(window, discovery) {
  if (!discovery) return Object.freeze({
    state: 'discovery-pending',
    catalogCoverageRatio: 0,
    candidates: Object.freeze([]),
    requiresLocalDensityCheck: true,
    eligibleForDerivedAssets: false,
  });
  if (discovery.laser?.collection !== 'dsm-skoglig-copc' || !Array.isArray(discovery.laser.items)) {
    throw new Error(`${discovery.groundId || '<unknown>'} discovery lacks dsm-skoglig-copc items`);
  }
  const overlaps = [];
  const candidates = [];
  for (const item of discovery.laser.items) {
    const projected = finiteBbox(item.projBbox || item.assets?.data?.projBbox,
      `laser item ${item.id || '<unknown>'} projBbox`);
    const overlap = intersection(window.bboxEpsg3006, projected);
    if (!overlap) continue;
    overlaps.push(overlap);
    const density = Number(item.pointDensityPerSquareMetre);
    candidates.push(Object.freeze({
      itemId: safeSourceId(item.id, 'laser item id'),
      capturedAt: item.capturedAt || item.captureEnd || null,
      overlapBboxEpsg3006: Object.freeze(overlap.map(round)),
      overlapRatio: rectangleUnionArea([overlap]) / window.areaSquareMetres,
      advertisedPointDensityPerSquareMetre: Number.isFinite(density) && density > 0 ? density : null,
      metadataReady: Number.isFinite(density) && density > 0,
    }));
  }
  candidates.sort((left, right) =>
    String(right.capturedAt || '').localeCompare(String(left.capturedAt || '')) ||
    left.itemId.localeCompare(right.itemId));
  const coverageRatio = Math.min(1, rectangleUnionArea(overlaps) / window.areaSquareMetres);
  let state = 'density-check-required';
  if (!candidates.length) state = 'no-catalog-coverage';
  else if (coverageRatio < 1 - 1e-9) state = 'partial-catalog-coverage';
  else if (candidates.some(candidate => !candidate.metadataReady)) state = 'metadata-incomplete';
  return Object.freeze({
    state,
    catalogCoverageRatio: coverageRatio,
    candidates: Object.freeze(candidates),
    requiresLocalDensityCheck: true,
    eligibleForDerivedAssets: false,
  });
}

function treeHeightControl(window) {
  return Object.freeze({
    state: 'authenticated-check-required',
    request: Object.freeze({
      bboxEpsg3006: window.bboxEpsg3006,
      horizontalCrs: 'EPSG:3006',
      width: window.spanMetres,
      height: window.spanMetres,
      resolutionMetres: 1,
      pixelType: 'S16',
      nodata: 0,
      interpolation: 'nearest',
    }),
    eligibleForDerivedAssets: false,
  });
}

export function courseHoleControlPlan({
  groundId,
  courseSlug,
  model,
  modelPath = null,
  modelSha256 = null,
  paddingMetres = DEFAULT_HOLE_PADDING_METRES,
  spanMetres = DEFAULT_CONTROL_SPAN_METRES,
}) {
  safeId(groundId, 'ground id');
  safeId(courseSlug, 'course slug');
  if (!EXPECTED_GROUNDS[groundId]?.includes(courseSlug)) {
    throw new Error(`${courseSlug} is not registered on physical ground ${groundId}`);
  }
  if (!object(model) || model.groundId !== groundId || model.target?.horizontalCrs !== 'EPSG:3006' ||
      model.target?.coordinateOrder?.join(',') !== 'easting,northing' ||
      !Array.isArray(model.geometry?.holes) || !model.geometry.holes.length) {
    throw new Error(`${courseSlug} requires a migrated EPSG:3006 hole model`);
  }
  if (!Number.isSafeInteger(paddingMetres) || paddingMetres < 16 || paddingMetres > 128) {
    throw new Error('hole padding must be an integer from 16 to 128 metres');
  }
  const seenHoles = new Set();
  const holes = model.geometry.holes.map((hole, index) => {
    const label = `${courseSlug}.holes[${index}]`;
    const points = holePlayingPoints(hole, label);
    if (seenHoles.has(hole.n)) throw new Error(`${courseSlug} has duplicate hole ${hole.n}`);
    seenHoles.add(hole.n);
    const bboxEpsg3006 = expandedExtent(points, paddingMetres);
    const windows = alignedControlWindows(bboxEpsg3006, { spanMetres });
    return Object.freeze({
      holeNumber: hole.n,
      geometryState: model.target.approvalStatus,
      bboxEpsg3006,
      controlWindowIds: Object.freeze(windows.map(window => window.id)),
      windows,
    });
  });
  return Object.freeze({
    courseSlug,
    groundId,
    model: Object.freeze({
      path: modelPath,
      sha256: modelSha256,
      approvalStatus: model.target.approvalStatus,
    }),
    holeCount: holes.length,
    holes: Object.freeze(holes),
  });
}

function countStates(windows, field) {
  const counts = {};
  for (const window of windows) {
    const state = window[field].state;
    counts[state] = (counts[state] || 0) + 1;
  }
  return Object.freeze(Object.fromEntries(Object.entries(counts).sort()));
}

export function groundHoleSourceControlPlan({ manifest, courseModels, discovery = null }) {
  if (!object(manifest) || !EXPECTED_GROUNDS[manifest.groundId] ||
      JSON.stringify(manifest.courseSlugs) !== JSON.stringify(EXPECTED_GROUNDS[manifest.groundId])) {
    throw new Error('ground manifest does not match the exact physical-ground/course inventory');
  }
  if (discovery && discovery.groundId !== manifest.groundId) {
    throw new Error(`discovery ground ${discovery.groundId} does not match ${manifest.groundId}`);
  }
  const courses = manifest.courseSlugs.map(courseSlug => {
    const entry = courseModels[courseSlug];
    if (!entry?.model) throw new Error(`missing EPSG:3006 model for ${courseSlug}`);
    return courseHoleControlPlan({
      groundId: manifest.groundId,
      courseSlug,
      model: entry.model,
      modelPath: entry.path,
      modelSha256: entry.sha256,
    });
  });
  const shared = new Map();
  for (const course of courses) {
    for (const hole of course.holes) {
      for (const window of hole.windows) {
        const current = shared.get(window.id) || { ...window, consumers: [] };
        current.consumers.push(Object.freeze({
          courseSlug: course.courseSlug,
          holeNumber: hole.holeNumber,
        }));
        shared.set(window.id, current);
      }
    }
  }
  const windows = [...shared.values()].sort((left, right) => left.id.localeCompare(right.id)).map(window =>
    Object.freeze({
      id: window.id,
      bboxEpsg3006: window.bboxEpsg3006,
      spanMetres: window.spanMetres,
      areaSquareMetres: window.areaSquareMetres,
      consumers: Object.freeze(window.consumers.sort((left, right) =>
        left.courseSlug.localeCompare(right.courseSlug) || left.holeNumber - right.holeNumber)),
      laser: laserControl(window, discovery),
      treeHeight: treeHeightControl(window),
      fallback: Object.freeze(['markhojdmodell-1m', 'tree-height-1m', 'orthophoto-review']),
    }));
  return Object.freeze({
    schemaVersion: HOLE_SOURCE_CONTROL_VERSION,
    phase: 'D2-per-hole-source-control-plan',
    groundId: manifest.groundId,
    courseSlugs: Object.freeze([...manifest.courseSlugs]),
    discoveryState: discovery ? 'checksummed-snapshot-available' : 'discovery-pending',
    courses: Object.freeze(courses.map(course => Object.freeze({
      ...course,
      holes: Object.freeze(course.holes.map(hole => Object.freeze({
        holeNumber: hole.holeNumber,
        geometryState: hole.geometryState,
        bboxEpsg3006: hole.bboxEpsg3006,
        controlWindowIds: hole.controlWindowIds,
      }))),
    }))),
    windows: Object.freeze(windows),
    summary: Object.freeze({
      courseCount: courses.length,
      holeCount: courses.reduce((total, course) => total + course.holeCount, 0),
      uniqueWindowCount: windows.length,
      requestedWindowReferences: courses.reduce((total, course) => total +
        course.holes.reduce((subtotal, hole) => subtotal + hole.controlWindowIds.length, 0), 0),
      laserStates: countStates(windows, 'laser'),
      treeHeightStates: countStates(windows, 'treeHeight'),
    }),
  });
}

export function allCourseHoleSourceControlPlan(grounds) {
  if (!Array.isArray(grounds) || grounds.length !== Object.keys(EXPECTED_GROUNDS).length) {
    throw new Error(`all-course control plan requires all ${Object.keys(EXPECTED_GROUNDS).length} physical grounds`);
  }
  const byId = new Map(grounds.map(ground => [ground.groundId, ground]));
  if (byId.size !== grounds.length || Object.keys(EXPECTED_GROUNDS).some(id => !byId.has(id))) {
    throw new Error('all-course control plan has a missing or duplicate physical ground');
  }
  const ordered = Object.keys(EXPECTED_GROUNDS).sort().map(id => byId.get(id));
  const courseSlugs = ordered.flatMap(ground => ground.courseSlugs);
  if (new Set(courseSlugs).size !== Object.values(EXPECTED_GROUNDS).flat().length) {
    throw new Error(`all-course control plan does not cover ${Object.values(EXPECTED_GROUNDS).flat().length} unique course slugs`);
  }
  return Object.freeze({
    schemaVersion: HOLE_SOURCE_CONTROL_VERSION,
    phase: 'D2-all-course-per-hole-source-control-plan',
    state: 'planning-and-quality-gates-only-production-disabled',
    grounds: Object.freeze(ordered),
    summary: Object.freeze({
      groundCount: ordered.length,
      courseCount: courseSlugs.length,
      pendingCourseSlugs: Object.freeze(ordered.flatMap(ground => ground.pendingCourseSlugs || [])),
      holeCount: ordered.reduce((total, ground) => total + ground.summary.holeCount, 0),
      uniqueGroundWindowCount: ordered.reduce((total, ground) => total + ground.summary.uniqueWindowCount, 0),
      requestedWindowReferences: ordered.reduce((total, ground) =>
        total + ground.summary.requestedWindowReferences, 0),
      groundsWithDiscovery: ordered.filter(ground =>
        ground.discoveryState === 'checksummed-snapshot-available').length,
      productionEnabled: false,
    }),
  });
}

export function treeHeightQualityAssessment(window, evidence) {
  if (!object(window?.treeHeight?.request)) throw new Error('tree-height control window is required');
  if (!object(evidence)) throw new Error('tree-height evidence must be an object');
  const expected = window.treeHeight.request;
  const reasons = [];
  const expectedTransform = [
    expected.bboxEpsg3006[0], expected.resolutionMetres, 0,
    expected.bboxEpsg3006[3], 0, -expected.resolutionMetres,
  ];
  const equalNumbers = (left, right) => Array.isArray(left) && left.length === right.length &&
    left.every((value, index) => Number.isFinite(value) && Math.abs(value - right[index]) <= 1e-6);
  if (evidence.width !== expected.width || evidence.height !== expected.height) {
    reasons.push('unexpected-raster-size');
  }
  if (evidence.horizontalCrs !== expected.horizontalCrs) reasons.push('unexpected-horizontal-crs');
  if (evidence.type !== expected.pixelType) reasons.push('unexpected-pixel-type');
  if (evidence.resolutionMetres !== expected.resolutionMetres) reasons.push('unexpected-resolution');
  if (evidence.nodata !== expected.nodata) reasons.push('unexpected-nodata');
  if (!equalNumbers(evidence.bboxEpsg3006, expected.bboxEpsg3006)) reasons.push('unexpected-bbox');
  if (!equalNumbers(evidence.geoTransform, expectedTransform)) reasons.push('unexpected-geotransform');
  const minimum = Number(evidence.minimumDecimetres);
  const maximum = Number(evidence.maximumDecimetres);
  if (!Number.isFinite(minimum) || !Number.isFinite(maximum) || minimum < 0 || maximum < minimum) {
    reasons.push('invalid-height-range');
  } else if (maximum > 800) {
    reasons.push('implausible-tree-height');
  }
  return Object.freeze({
    usable: reasons.length === 0,
    reasons: Object.freeze(reasons),
    minimumMetres: Number.isFinite(minimum) ? minimum / 10 : null,
    maximumMetres: Number.isFinite(maximum) ? maximum / 10 : null,
    note: 'Zero decimetres may mean open ground and is not treated as missing canopy by itself.',
  });
}

export function sourceControlDisposition({ laserAssessments = [], treeHeightAssessment = null } = {}) {
  if (!Array.isArray(laserAssessments)) throw new Error('laserAssessments must be an array');
  const laserUsable = laserAssessments.some(assessment => assessment?.usable === true);
  const treeHeightUsable = treeHeightAssessment?.usable === true;
  return Object.freeze({
    laserUsable,
    treeHeightUsable,
    state: laserUsable && treeHeightUsable
      ? 'laser-and-tree-height-eligible'
      : treeHeightUsable
        ? 'tree-height-with-dtm-ortho-fallback'
        : 'manual-review-required',
    eligibleForAutomaticObjectCandidates: laserUsable && treeHeightUsable,
  });
}
