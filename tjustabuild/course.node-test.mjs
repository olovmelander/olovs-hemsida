/* Tjusta's one routing: the committed model against the committed reviewed layers.
   The 1 m terrain is a private cache, so nothing here recompiles; `compile-grid-course.mjs` does. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { distToLine, pointInPoly, polyArea, polyLen } from '../geobuild/lib.mjs';
import { verifyScorecard } from '../packages/course-geo/intake/verify-scorecard.mjs';
import { fileURLToPath } from 'node:url';
import { makeLocalProjector } from '../packages/course-geo/mapping/compile-grid-course.mjs';
import { groundRangeMowingSurveys, ringOverlapArea, surveyedRangeBedErrors } from '../packages/course-geo/mapping/range-bed.mjs';

const read = rel => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const TEES = ['gul', 'rod'];
const model = read('./course-model.json');
const card = read('./reference/club-scorecard.json');
const packCard = read('./card.json');
const surfaces = read('./mapping/playing-surfaces.geojson');
const report = read('./mapping/trace-report.json');
const notes = read('./guide-notes.json');
const plates = read('./mapping/guide-plates.json');
const routes = read('./mapping/routes.geojson');
const inWater = p => model.water.some(w => pointInPoly(p[0], p[1], w.ring));
const centre = ring => ring.reduce((a, p) => [a[0] + p[0] / ring.length, a[1] + p[1] / ring.length], [0, 0]);

test('the three two-date campus hard surfaces contain the observed approaches and keep the rock, buildings and stockpiles out', () => {
  const relative = 'geo_data/course-v2/tjusta/acquisition/campus-hardstanding.json';
  const survey = read('../' + relative);
  const surfaces = model.scenery.mappedFeatures.filter(feature => feature.sourceId === relative);
  assert.deepEqual(surfaces.map(feature => feature.id).sort(), Object.keys(survey.areasSquareMetres).sort());
  const local = makeLocalProjector(read('./mapping/course-input.json').frame);
  for (const feature of surfaces) {
    assert.equal(feature.kind, 'hardstanding');
    assert.equal(feature.material, 'unverified');
    const area = Math.abs(polyArea(feature.rings[0])) - feature.rings.slice(1).reduce((sum, ring) => sum + Math.abs(polyArea(ring)), 0);
    assert.ok(Math.abs(area - survey.areasSquareMetres[feature.id]) < 0.05, feature.id);
  }
  for (const { name, point, expected } of survey.controls) {
    const [x,z] = local(point);
    const matches = surfaces.filter(feature => pointInPoly(x, z, feature.rings[0])
      && !feature.rings.slice(1).some(ring => pointInPoly(x, z, ring)));
    assert.deepEqual(matches.map(feature => feature.id), expected ? [expected] : [], name);
  }
});

test('the photographed field drain behind the fourth green stays vegetated while its pond and the twelfth ditch stay open', () => {
  const source = 'w49482082-5';
  const previous = read('../geo_data/course-v2/tjusta/water/review-2026-12-06/drains.json').ways.find(way => way.id === source);
  assert.deepEqual(previous.publishedL0WithNativeFallbackProbe, { id: source, samples: 72, wet: 66 });
  const reaches = model.streams.filter(stream => stream.id === source || stream.sourceWayId === source);
  assert.deepEqual(reaches.map(stream => stream.waterSurfaceStatus),
    ['no-distinct-open-water', 'vegetated-channel', 'no-distinct-open-water']);
  assert.ok(reaches.every(stream => stream.contextOnly));
  const pairs = reaches[1].reviewedBanks;
  assert.equal(pairs.length, 62);
  const bed = [...pairs.map(pair => pair[0]), ...pairs.toReversed().map(pair => pair[1])];
  assert.ok(model.vegetation.wetland.some(ring => JSON.stringify(ring) === JSON.stringify(bed)));
  const local = ([east, north]) => [east - 669130.5, 6611250.5 - north];
  // Four bright pixels in the recorded approach projected to the independent native terrain.
  for (const point of [[669524.25,6611501.97], [669527.44,6611535.34], [669530.10,6611563.84], [669531.95,6611585.83]]) {
    const [x,z] = local(point);
    assert.ok(pointInPoly(x,z,bed));
    assert.equal(inWater([x,z]), false);
  }
  for (const side of [[669531.92,6611554], [669526.46,6611558.04]]) assert.equal(pointInPoly(...local(side),bed), false);
  assert.ok(inWater(local([669505.41,6611402.94])), 'the separately visible pond remains open');
  const open = model.streams.find(stream => stream.id === 'wet-reach-12-13');
  assert.equal(open.observation.type, 'observed-open-water');
  assert.ok(open.reviewedBanks.length > 300 && !open.contextOnly);
});

test('the fifteenth crossing preserves the two photographed drain ends and the grass between them', () => {
  const local = makeLocalProjector(read('./mapping/course-input.json').frame);
  const onLine = (point, stream) => distToLine(...local(point), stream.line) < stream.w / 2;
  const open = model.streams.filter(stream => !stream.contextOnly);
  // Independent spring image readings, held back from the transect fit. These
  // identify sides of the physical bed. Its water beneath summer cover is unresolved.
  for (const [id, floor, bank] of [
    ['fifteenth-west-bank', [669292,6610792.5], [669293.5,6610797]],
    ['fifteenth-east-bank', [669345,6610808.8], [669342,6610810.5]],
  ]) {
    const stream = model.streams.find(stream => stream.id === id);
    assert.ok(stream?.contextOnly && stream.waterSurfaceStatus === 'vegetated-channel', id);
    const pairs = stream.reviewedBanks;
    const bed = [...pairs.map(pair => pair[0]), ...pairs.toReversed().map(pair => pair[1])];
    assert.ok(model.vegetation.wetland.some(ring => JSON.stringify(ring) === JSON.stringify(bed)), id);
    assert.equal(pointInPoly(...local(floor), bed), true, id + ' photographed bed');
    assert.equal(pointInPoly(...local(bank), bed), false, id + ' exposed bank');
  }
  for (const [id, point] of [
    ['fifteenth-west-grassed-tip', [669300.036,6610796.378]],
    ['fifteenth-east-grassed-lip', [669342,6610809.22]],
    ['dry-crossing-15', [669321.316,6610805.027]],
  ]) {
    const context = model.streams.find(stream => stream.id === id);
    assert.ok(context?.contextOnly && onLine(point, context), id + ' retains drainage alignment');
    assert.equal(open.some(stream => onLine(point, stream)), false, id + ' has no open-water stroke');
    assert.equal(inWater(local(point)), false);
  }
  assert.ok(open.some(stream => onLine([669384.37,6610817.05], stream)), 'seventh-hole bridge channel stays open');
});

test('the card is the guide publishers\' par-72 card, cell by cell, in the model and in the pack card', () => {
  assert.equal(verifyScorecard(card, { requireRated: true }).valid, true);
  assert.equal(model.holes.length, 18);
  model.holes.forEach((hole, i) => {
    const row = card.holes[i];
    assert.deepEqual([hole.n, hole.par, hole.idx], [row.number, row.par, row.index]);
    assert.deepEqual(hole.t, TEES.map(id => row.lengths[id]));
    assert.deepEqual(packCard.holes[i].t, hole.t);
  });
  assert.equal(model.holes.reduce((s, h) => s + h.par, 0), 72);
  assert.deepEqual(card.tees.map(t => t.total), [5878, 4959]);
  const archive = read('./reference/club-archive-2026-12-06.json');
  const competition = read('./reference/club-scorecard-git-2026.json');
  assert.equal(competition.handicapQualifying, true);
  assert.equal(competition.courseId, archive.officialCompetitionCard.courseId);
  assert.ok(competition.holes.every(h => TEES.every(tee => Number.isInteger(h.lengths[tee]))));
  assert.deepEqual(verifyScorecard(card, { secondaryCards: [competition] }).errors, []);
  const played = archive.datedRound;
  assert.deepEqual(played.par, model.holes.map(h => h.par));
  assert.deepEqual(played.strokeIndex, read('./reference/club-scorecard-hole19.json').holes.map(h => h.index));
  assert.deepEqual(card.holes.filter((h, i) => h.index !== played.strokeIndex[i]).map(h => h.number),
    archive.comparison.guideVsRoundDisagreementHoles);
  assert.equal(archive.comparison.guideVsRoundDisagreementHoles.length, 12);
});

test('every colour stands on a named platform, at the card\'s own distance, and the route starts there', () => {
  const rows = new Map(report.rows.filter(r => r.kind === 'route').map(r => [r.hole, r]));
  for (const hole of model.holes) {
    assert.equal(hole.tees.markerLayout, 'separate-reviewed-colours', `hole ${hole.n}`);
    for (const [i, mark] of hole.tees.marks.entries()) {
      const pad = hole.tees.pads.find(p => p.id === mark.sourcePadId);
      assert.ok(pad && pointInPoly(mark.c[0], mark.c[1], pad.ring), `hole ${hole.n} ${TEES[i]} stands inside its platform`);
      // Measured, never warped: the worst is 18 Röd, whose deck stands 12.7 m short of the card (the walkthrough says why).
      assert.ok(Math.abs(rows.get(hole.n).cardResidual[TEES[i]]) < 14, `hole ${hole.n} ${TEES[i]}: ${rows.get(hole.n).cardResidual[TEES[i]]} m off the card`);
    }
    assert.ok(Math.hypot(hole.line[0][0] - hole.tees.marks[0].c[0], hole.line[0][1] - hole.tees.marks[0].c[1]) < 0.05, `hole ${hole.n} starts on the back mark`);
    const end = hole.line.at(-1);
    assert.ok(pointInPoly(end[0], end[1], hole.green.ring), `hole ${hole.n} ends on its green`);
    assert.ok(Math.abs(polyLen(hole.line) - hole.lineLen) < 0.2);
  }
  const all = report.rows.filter(r => r.kind === 'route').flatMap(r => Object.values(r.cardResidual).map(Math.abs)).sort((a, b) => a - b);
  assert.ok(all[all.length >> 1] < 1, `median card residual ${all[all.length >> 1]} m`);
});

test('greens, tees and bunkers are dry, sane in size and clear of each other', () => {
  for (const hole of model.holes) {
    const area = Math.abs(polyArea(hole.green.ring));
    // The 3rd and 13th greens are small: 15 m by 16 and 19 m by 15 on the 2023 and 2021 photos (213 and 227 m2). The first
    // trace drew every green out to its collar's outer edge, and none came under 288.
    if (hole.n === 3) assert.ok(area > 190 && area < 235, `hole 3 collar entered the measured 213 m² putting surface (${area.toFixed(1)} m²)`);
    assert.ok(area > 180 && area < 900, `hole ${hole.n} green ${area.toFixed(0)} m2`);
    for (const p of hole.green.ring) assert.equal(inWater(p), false, `hole ${hole.n} green reaches water`);
    assert.ok(pointInPoly(hole.pin[0], hole.pin[1], hole.green.ring));
    for (const pad of hole.tees.pads) {
      const a = Math.abs(polyArea(pad.ring));
      // 4 Röd and 12 Gul are small decks (about 4 x 4.5 m), which deck-ground.mjs measures as too small to call level.
      assert.ok(a > 15 && a < 620, `${pad.id} ${a.toFixed(0)} m2`);
      assert.equal(inWater(centre(pad.ring)), false, `${pad.id} stands in water`);
    }
    for (const b of hole.bunkers) {
      assert.equal(inWater(centre(b.ring)), false, `${b.sourceFeatureId} lies in water`);
      const bitten = b.ring.filter(p => pointInPoly(p[0], p[1], hole.green.ring)).length;
      assert.ok(bitten <= 0.12 * b.ring.length, `${b.sourceFeatureId} bites the green`);
    }
  }
});

test('the outlines were measured on the photo', () => {
  const greens = report.rows.filter(r => r.kind === 'green');
  assert.equal(greens.length, 18);
  for (const g of greens) {
    assert.equal(g.kept, undefined, `hole ${g.hole} green fell back to its start`);
    // The 10th green's front has no rim on any photo year (the mown tongue runs on as the approach) and its east side
    // lies under the wood's shadow on all four: drawn by hand (decisions.json says from what), d' 1.87, and a stated
    // fault of the ground. The 6th and 8th, ovals on striped surfaces, measure 2.35 and 2.83; the rest are over 3.
    assert.ok(g.dPrime > (g.hole === 10 ? 1.5 : 2.1), `hole ${g.hole} green d' ${g.dPrime}`);
  }
  assert.ok(report.classifierAccuracy.green > 0.98 && report.classifierAccuracy.fairway > 0.92);
  for (const f of surfaces.features) for (const ring of f.geometry.coordinates) {
    assert.deepEqual(ring[0], ring.at(-1), `${f.id} ring is closed`);
    const vertices = ring.slice(0, -1).map(p => p.join());
    assert.equal(new Set(vertices).size, vertices.length, `${f.id} touches itself`);
    for (const [e, n] of ring) assert.ok(e > 668500 && e < 669760 && n > 6610400 && n < 6612100, `${f.id} leaves the course`);
  }
});

test('every hole runs from the tee to the green the guide plate shows', () => {
  // golfisverige.com's plates, registered on the 2025 photo (register-guide-plates.py). The plates of the two short
  // par 3s (3 and 12) find no fit and are read by eye; every other plate's flag lies on its hole's green.
  const byHole = new Map(plates.plates.map(p => [p.hole, p]));
  for (const hole of model.holes) {
    const plate = byHole.get(hole.n);
    if (!plate.accepted) { assert.ok([3, 12].includes(hole.n), `hole ${hole.n}: its plate found no fit`); continue; }
    const green = surfaces.features.find(f => f.properties.kind === 'green' && f.properties.hole === hole.n).geometry.coordinates[0];
    const route = routes.features.find(f => f.properties.hole === hole.n).geometry.coordinates;
    const d = Math.min(...green.map(p => Math.hypot(p[0] - plate.flag[0], p[1] - plate.flag[1])));
    assert.ok(pointInPoly(plate.flag[0], plate.flag[1], green) || d < 6, `hole ${hole.n}: the plate's flag is ${d.toFixed(1)} m off its green`);
    assert.ok(Math.hypot(route[0][0] - plate.tee[0], route[0][1] - plate.tee[1]) < 14, `hole ${hole.n}: the yellow tee is far from the plate's`);
  }
});

test('the club overviews identify the tee and green for all 18 corridors, including both short par 3s', () => {
  const maps = read('./reference/club-archive-2026-12-06.json').officialOverview.filter(m => m.registration);
  assert.deepEqual(maps.map(m => m.id).sort(), [2398, 684]);
  const lines = [...routes.features].sort((a, b) => a.properties.hole - b.properties.hole);
  for (const { id, registration } of maps) {
    const { pixelToSweref: matrix, withheldGreens, controls } = registration;
    assert.deepEqual(controls.map(c => c[0]), lines.map(l => l.properties.hole));
    const heldoutDistances = [];
    for (const [hole, tx, ty, gx, gy] of controls) {
      for (const [x, y, endpoint] of [[gx, gy, -1], [tx, ty, 0]]) {
        const [e, n] = matrix[2].map((origin, i) => origin + x * matrix[0][i] + y * matrix[1][i]);
        const distances = lines.map(l => {
          const point = l.geometry.coordinates.at(endpoint);
          return Math.hypot(e - point[0], n - point[1]);
        });
        const nearest = distances.indexOf(Math.min(...distances)) + 1;
        if (endpoint === 0 && registration.ambiguousTeeGlyphs.includes(hole)) {
          assert.ok(registration.ambiguousTeeGlyphs.includes(nearest), `map ${id}, shared tee ${hole}`);
        } else {
          assert.equal(nearest, hole, `club map ${id}, hole ${hole} ${endpoint === 0 ? 'tee' : 'green'}`);
        }
        if (endpoint === -1 && withheldGreens.includes(hole)) heldoutDistances.push(distances[hole - 1]);
      }
    }
    assert.equal(heldoutDistances.length, 5);
    const rms = Math.hypot(...heldoutDistances) / Math.sqrt(heldoutDistances.length);
    assert.ok(Math.abs(rms - registration.withheldGreenRmsMetres) < 0.1, `map ${id} held-out green RMS ${rms}`);
  }
});

test('each hole keeps its reviewed fairway pieces and signed retirements along its own line', () => {
  // The first trace learned "fairway" from six OSM outlines of 2012 and drew fragments (1,873 m2 on the 505 m 7th);
  // the next shared the mown ground out by connected piece and gave the 1st ten hectares and four holes none. Until
  // 6 December the fairways took in the semi-rough round them (the 7th 17,400 m2, now 10,900; the short 13th's
  // striped fairway is 4,300).
  const area = ring => Math.abs(polyArea(ring));
  const decisions = read('./mapping/decisions.json').retiredFairways;
  const retired = new Map(surfaces.provenance.retiredFairways.map(({ featureId, ...record }) => [featureId, record]));
  const keptByHole = [[1], [1], [], [2], [2,3], [], [2,3], [1], [2], [1], [1,2], [1], [1], [1,2], [1], [1], [], [1]];
  const retiredByHole = { 3: [1,2], 6: [1], 15: [2], 17: [1,2,3] };
  for (const hole of model.holes) {
    const id = piece => `tjusta-fairway-${String(hole.n).padStart(2, '0')}-${piece}`;
    const own = surfaces.features.filter(f => f.properties.kind === 'fairway' && f.properties.hole === hole.n);
    assert.deepEqual(own.map(f => f.id).sort(), keptByHole[hole.n - 1].map(id), `hole ${hole.n}: reviewed playing turf`);
    for (const piece of retiredByHole[hole.n] ?? []) {
      const row = decisions[id(piece)];
      assert.ok(row?.reviewer && row.reason && row.sources?.length && /^[0-9a-f]{64}$/.test(row.seedSha256), id(piece));
      const emitted = retired.get(id(piece));
      assert.ok(emitted, `${id(piece)}: missing source decision in the emitted layer`);
      for (const [field, value] of Object.entries(row)) assert.deepEqual(emitted[field], value, `${id(piece)}: ${field}`);
    }
    const total = own.reduce((sum, f) => sum + area(f.geometry.coordinates[0]), 0);
    // H4 and H9 each retain one smaller playing polygon after their distinct non-playing features were retired.
    if (hole.n === 4 || hole.n === 9) assert.ok(total > 2500 && total < 3900, `hole ${hole.n}: ${total.toFixed(0)} m2`);
    else if (hole.par >= 4) assert.ok(total > 4000 && total < 14000, `hole ${hole.n} (par ${hole.par}): ${total.toFixed(0)} m2 of fairway`);
    const line = routes.features.find(f => f.properties.hole === hole.n).geometry.coordinates;
    for (const f of own) for (const [e, n] of f.geometry.coordinates[0]) {
      const d = Math.min(...line.slice(1).map((b, i) => {
        const a = line[i], dx = b[0] - a[0], dy = b[1] - a[1], u = Math.max(0, Math.min(1, ((e - a[0]) * dx + (n - a[1]) * dy) / (dx * dx + dy * dy)));
        return Math.hypot(e - a[0] - u * dx, n - a[1] - u * dy);
      }));
      // The three-flight perimeter of H5-2 reaches 65.11 m from the bend; the compiled edge reaches 65.14 m.
      const reach = f.id === 'tjusta-fairway-05-2' ? 66 : 62;
      assert.ok(d < reach, `${f.id} reaches ${d.toFixed(1)} m from its hole's line`);
    }
  }
});

test('every hole carries its own note and tagline', () => {
  model.holes.forEach((hole, i) => {
    assert.equal(hole.note, notes.holes[i].note);
    assert.equal(hole.name, notes.holes[i].name);
  });
  assert.equal(new Set(model.holes.map(h => h.note)).size, 18);
  assert.equal(new Set(model.holes.map(h => h.name)).size, 18);
});

test('the living ground retains its mapped bridge and wayfinding inventories', () => {
  assert.equal(model.infra.bridgePlacement, 'mapped-only');
  assert.equal(model.infra.wayfindingPlacement, 'mapped-only');
  for (const key of ['objectPlacement', 'vegetationPlacement', 'terrainPlacement']) assert.equal(key in model.infra, false, key);
  assert.equal(model.evidence.terrainModifiedForPlayingSurfaces, false);
});

test('the practice ground is the range, its tee line, two practice greens, the chipping apron and the short-game area', () => {
  assert.equal(model.scenery.range.length, 1);
  // the putting green, the chipping green and the short-game area's three target circles
  assert.equal(model.scenery.practiceGreens.length, 5);
  const targetFlags = model.scenery.mappedFeatures.filter(f => f.practiceFlag);
  const measuredFlags = read('./facilities/inventory.json').equipment.practiceFlags;
  assert.deepEqual(targetFlags.map(f => f.id), ['chipping-target-1', 'chipping-target-2', 'chipping-target-3']);
  for (const { id, targetId, centre } of measuredFlags) {
    const flag = targetFlags.find(f => f.id === targetId).practiceFlag;
    assert.equal(flag.id, id);
    assert.deepEqual(flag.c, [+(centre[0]-669130.5).toFixed(2), +(6611250.5-centre[1]).toFixed(2)]);
  }
  const fieldMarkers = model.scenery.mappedFeatures.filter(f => f.kind === 'range_target_surface');
  assert.deepEqual(fieldMarkers.map(f => f.id), ['field-marker-1', 'field-marker-3', 'field-marker-4']);
  assert.ok(fieldMarkers.every(f => f.material === 'dark-marker'));
  assert.equal(model.scenery.mappedFeatures.filter(f => f.kind === 'practice_green').length, 5);
  // All fifteen outdoor mats are individually visible in the June 2025 orthophoto.
  const bays = model.scenery.rangeFacilities.bays;
  assert.equal(bays.length, 15);
  assert.equal(model.scenery.rangeFacilities.placement, 'mat-centres');
  assert.equal(model.scenery.rangeFacilities.dividers, false);
  const sourceWater = read('./mapping/water.geojson').features;
  assert.deepEqual(model.water.map(w => w.sourceFeatureId).sort(), sourceWater.map(f => f.id).sort());
  const ninthPond = model.water.find(w => w.sourceFeatureId === 'ortho-pond-tjusta-09-west');
  assert.ok(ninthPond?.isLake);
  assert.equal(ninthPond.level, 37.62);
});

test('the range car park retains its photographed edge and each June vehicle once', () => {
  const survey = read('../geo_data/course-v2/tjusta/acquisition/range-parking-2025.json');
  const local = makeLocalProjector(read('./mapping/course-input.json').frame);
  const lot = model.infra.parking.find(p => p.id === survey.lotId);
  assert.deepEqual(lot.ring, survey.boundary.map(local));
  assert.equal(lot.captured, '2025-06-14');
  assert.deepEqual(lot.observedCars, survey.vehicles.map(({id,centre,axisBearingDegrees,roof}) =>
    ({id,c:local(centre),axisBearingDegrees,roof})));
  assert.equal(new Set(lot.observedCars.map(car => car.id)).size, 24);
  assert.ok(lot.observedCars.every(car => pointInPoly(...car.c, lot.ring)));
  assert.equal(model.infra.parking.filter(p => p.observedCars).length, 1);
});

test('the published range edge retains the dry verge and leaves the surveyed vegetated bed exposed', () => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const [survey] = groundRangeMowingSurveys(root, 'tjusta', ['tjustabuild']);
  const local = makeLocalProjector(read('./mapping/course-input.json').frame);
  const field = model.scenery.range[0];
  const channel = model.streams.find(s => s.id === survey.fieldOverlapControl.streamId);
  assert.equal(channel.reviewedBanks.length, 143);
  assert.deepEqual(surveyedRangeBedErrors(model, [survey]), []);
  for (const { outsideMowing, insideMowing } of survey.controlStations) {
    assert.equal(pointInPoly(...local(outsideMowing), field), false);
    assert.equal(pointInPoly(...local(insideMowing), field), true);
  }
  const join = local(survey.retainedNorthJoin);
  const stop = field.findIndex(([x, z]) => Math.hypot(x - join[0], z - join[1]) < .02);
  assert.ok(stop > 0);
  const old = [...field.slice(0, stop + 1), local(survey.originalNorthwestCorner)];
  const broken = { ...model, scenery: { ...model.scenery, range: [old] } };
  assert.match(surveyedRangeBedErrors(broken, [survey]).join(' '), /range-boundary-channel: range field 1 paints 308\.0[0-9] m/);
  assert.match(surveyedRangeBedErrors(broken).join(' '), /308\.0[0-9] m/);
  const mown = { ...survey, fieldOverlapControl: { ...survey.fieldOverlapControl, disposition: 'observed-mown',
    captured: '2025-06-14', source: 'labelled mown-drain fixture', observation: 'Mowing continues across this test reach.' } };
  assert.deepEqual(surveyedRangeBedErrors(broken, [mown]), []);
  assert.match(surveyedRangeBedErrors(broken, [{ ...mown, fieldOverlapControl: { ...mown.fieldOverlapControl, source: '' } }])[0], /dated source/);
  // Sharing a bank is legal. A narrow band crossing between measured sections has real area.
  const square = [[0,0],[4,0],[4,4],[0,4]];
  assert.equal(ringOverlapArea(square, [[4,0],[5,0],[5,4],[4,4]]), 0);
  assert.ok(Math.abs(ringOverlapArea(square, [[1,-1],[1.1,-1],[1.1,5],[1,5]]) - .4) < 1e-8);
  assert.deepEqual(groundRangeMowingSurveys(root, 'bro-hof', ['brohofbuild','brohofcastlebuild']), []);
  for (const ground of ['brohofbuild','brohofcastlebuild']) {
    const bro = read('../' + ground + '/course-model.json');
    assert.equal(bro.scenery.range[0].length, 26);
    assert.ok(bro.vegetation.wetland.length);
    assert.equal(ringOverlapArea(bro.scenery.range[0], bro.vegetation.wetland[0]), 0);
  }
});

test('the normal compiler stops before replacing the previous model when a range covers the surveyed bed', t => {
  const root = fileURLToPath(new URL('../', import.meta.url)), mapping = path.join(root, 'tjustabuild/mapping');
  const dir = mkdtempSync(path.join(tmpdir(), 'banvy-range-compile-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const config = read('./mapping/course-input.json');
  for (const key of ['card','guideNotes','routes','surfaces','siblingSurfaces','water','infrastructure','context','parkingSurvey','reviewedStreams','farBuildings']) {
    if (config[key]) config[key] = path.resolve(mapping, config[key]);
  }
  writeFileSync(path.join(dir, 'terrain.f32'), Buffer.alloc(1025 ** 2 * 4));
  Object.assign(config, { facilities: 'facilities.geojson', outDir: 'result', hf0SpanMetres: 32, vistaTerrain: null,
    fineTerrain: { path: 'terrain.f32', side: 1025, spacing: 4, x0: -2048, z0: -2048 } });
  const put = (file, value) => writeFileSync(path.join(dir, file), JSON.stringify(value));
  const run = () => spawnSync(process.execPath, [path.join(root, 'packages/course-geo/mapping/compile-grid-course.mjs'),
    '--config', path.join(dir,'course-input.json')], { encoding: 'utf8' });
  const output = () => ['course-model.json','card.json','heightfields.json'].map(file => readFileSync(path.join(dir,'result',file)));
  const facilities = read('./mapping/facilities.geojson'), decisions = read('./mapping/layer-decisions.json');
  put('course-input.json',config); put('facilities.geojson',facilities); put('layer-decisions.json',decisions);
  const good = run();
  assert.equal(good.status, 0, good.stderr);
  const prior = output();
  const parking = JSON.parse(readFileSync(config.parkingSurvey, 'utf8'));
  const outsideLot = structuredClone(parking);
  outsideLot.vehicles[0].centre = [669120,6611200];
  put('parking.json', outsideLot);
  put('course-input.json', {...config, parkingSurvey:'parking.json'});
  const rejected = run();
  assert.equal(rejected.status, 1);
  assert.match(rejected.stderr, /Invalid surveyed vehicle parking-20250614-01/);
  assert.deepEqual(output(), prior);
  put('course-input.json', config);
  const field = facilities.features.find(f => f.id === 'driving-range');
  const decision = decisions.facilities.find(f => f.id === field.id);
  const survey = read('../' + decision.mowingEdgeSurvey);
  const ring = field.geometry.coordinates[0];
  const join = ring.findIndex(p => p[0] === survey.retainedNorthJoin[0] && p[1] === survey.retainedNorthJoin[1]);
  assert.ok(join > 0);
  field.geometry.coordinates = [[...ring.slice(0, join+1), survey.originalNorthwestCorner,ring[0]]];
  put('facilities.geojson',facilities);
  for (const withDeclaration of [true,false]) {
    if (!withDeclaration) { delete decision.mowingEdgeSurvey; put('layer-decisions.json',decisions); }
    const blocked = run();
    assert.equal(blocked.status, 1);
    assert.match(blocked.stderr, /range-boundary-channel: range field 1 paints 308\.0[0-9] m/);
    if (withDeclaration) assert.match(blocked.stderr, /range-field-west-edge\.json/);
    assert.deepEqual(output(), prior);
  }
});
