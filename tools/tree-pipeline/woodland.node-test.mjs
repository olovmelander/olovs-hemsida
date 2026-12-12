import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { digest } from '../../packages/course-workflow/io.mjs';
import { qualificationCanopy, qualificationSource, verifyWoodlandFindings } from './woodland-qualification.mjs';
import { readWoodlandAreas, reviewedCanopyLabels, woodlandLaserPin } from './woodland.mjs';
import { suggestWoodland } from './woodland-panels.mjs';
import { CANOPY_LIMITS, canopyEdgeDistances, measureWoodland } from './woodland-proof.mjs';
import { alignmentChecks, alignmentSummary, canopyDevelopment, explainEdges, groupOutlines, inspectGapReturns } from './canopy-development.mjs';
import { scoreWindows } from './benchmark.mjs';
import { reviewPlayingLines } from './playing-lines.mjs';
import { checkFieldNotes, fieldCard, fieldPlan } from './field-review.mjs';
import { archiveCrop, checkArchiveItem } from './archive-panels.mjs';
import { Canvas } from './panels.mjs';
import {
  OPEN_GROUND,
  CONFLICTING_CANOPY,
  UNRESOLVED_CANOPY,
  VERIFIED_STAND,
  SURVEYED_OR_SPARSE
} from '../../packages/course-v2/vegetation/reviewed-canopy.mjs';
import { tileStandField } from '../../packages/course-v2/vegetation/stand-fields.mjs';
import {
  encodeStandField,
  decodeStandField,
  inspectStandFieldPayload,
  STAND_FLAG_REVIEWED
} from '../../packages/course-v2/stand-field.mjs';
import { planV2Vegetation } from '../../apps/golf/src/engine/v2-vegetation.mjs';
import { compileStandChunks } from '../../packages/course-v2/vegetation/compile-vegetation.mjs';
import { readChunk } from '../../packages/course-v2/chunk-node.mjs';
import { publishedPopulation } from './published-population.mjs';

// Field reviews are separate from numerical benchmark and release inputs.
function fieldFixture() {
  const view = (spanMetres, file) => ({ spanMetres, file, sha256: digest('image') });
  const site = { id: 'a', course: 'test', hole: 7, centreEN: [669300, 6610500], title: 'North bank',
    note: 'Include the road in a wide view.', captureDate: '2025-06-14', views: [view(160, 'wide.png'), view(40, 'near.png')] };
  const input = { groundId: 'test', groundSha256: digest('build'), courseName: 'Test', sites: [site] };
  const observation = { id: 'a', course: 'test', hole: 7, date: '2026-03-11', observer: 'Tester',
    visibility: 'clear', visibleBases: 0, directionA: 'Path', directionB: 'Bridge', comment: '', photos: [] };
  const notes = { kind: 'tree-field-notes', schemaVersion: 1, groundId: 'test', groundSha256: input.groundSha256,
    planSha256: fieldPlan(input).planSha256, sites: [observation] };
  return { input, site, notes, observation };
}

test('field notes distinguish a zero count from hidden bases and never qualify a site', () => {
  const { input, notes, observation: row } = fieldFixture();
  const check = () => checkFieldNotes(input, notes);
  assert.equal(check().advisory, true);
  assert.equal(check().sites[0].visibleBases, 0);
  assert.equal(check().sites[0].status, 'review');
  row.directionB = ' PATH ';
  assert.equal(check().sites[0].status, 'incomplete');
  row.visibility = 'partial';
  assert.equal(check().sites[0].status, 'obscured');
  row.visibility = 'hidden';
  assert.throws(check, /hidden base count/);
  row.visibleBases = null;
  assert.equal(check().sites[0].status, 'obscured');
  row.visibility = '';
  assert.equal(check().sites[0].status, 'pending');
  row.date = '2026-02-29';
  assert.throws(check, /Invalid observation/);
});

test('field returns cannot silently move across sites, plans or ground versions', () => {
  const { input, notes, site, observation } = fieldFixture();
  assert.throws(() => fieldPlan({ ...input, sites: [site, site] }), /duplicate/);
  assert.throws(() => checkFieldNotes(input, { ...notes, groundSha256: digest('rebuilt') }), /another plan/);
  assert.throws(() => checkFieldNotes(input, { ...notes, sites: [] }), /Missing/);
  assert.throws(() => checkFieldNotes(input, { ...notes, sites: [{ ...observation, hole: 8 }] }), /mismatched/);
  site.centreEN[0]++;
  assert.throws(() => checkFieldNotes(input, notes), /another plan/);
});

test('field card embeds the pinned locators safely and checks original photos separately', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'field-review-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const { input, site, notes, observation } = fieldFixture();
  const image = new Canvas(16, 10).png();
  for (const view of site.views) {
    fs.writeFileSync(path.join(root, view.file), image);
    view.sha256 = digest(image);
  }
  site.note = '</script><img src="network">';
  const html = fieldCard(input, root);
  assert.ok(html.includes('data:image/png;base64,'));
  assert.ok(!html.includes(site.note));
  notes.planSha256 = fieldPlan(input).planSha256;
  observation.photos = [{ name: 'wide.png', bytes: image.length, sha256: digest(image) }];
  assert.equal(checkFieldNotes(input, notes).photosChecked, 0);
  assert.equal(checkFieldNotes(input, notes, root).photosChecked, 1);
  observation.photos.push(observation.photos[0]);
  assert.throws(() => checkFieldNotes(input, notes), /repeated photo/);
  observation.photos.pop();
  fs.writeFileSync(path.join(root, 'wide.png'), 'changed');
  assert.throws(() => fieldCard(input, root), /locator/);
  assert.throws(() => checkFieldNotes(input, notes, root), /Photo changed/);
  observation.photos[0].name = '../wide.png';
  assert.throws(() => checkFieldNotes(input, notes, root), /Invalid or repeated/);
});

test('visual archive crops retain the native values across tile boundaries and reject clipped or wrong-band panels', () => {
  const layout = { width: 4, height: 2, originEasting: 10, originNorthing: 20, pixelMetres: 0.5,
    tileWidth: 2, tileLength: 2, tilesAcross: 2, tilesDown: 1, samplesPerPixel: 3 };
  const tiles = new Map([[0, Buffer.from([1,2,3, 4,5,6, 7,8,9, 10,11,12])],
    [1, Buffer.from([13,14,15, 16,17,18, 19,20,21, 22,23,24])]]);
  const box = [10.5, 19, 11.5, 20];
  const { rgb } = archiveCrop(layout, tiles, box, 0.25);
  assert.deepEqual([...rgb.subarray(0, 12)], [4,5,6, 4,5,6, 13,14,15, 13,14,15]);
  assert.deepEqual([...rgb.subarray(-12)], [10,11,12, 10,11,12, 19,20,21, 19,20,21]);
  assert.throws(() => archiveCrop(layout, tiles, [9, 19, 11, 20], 0.25), /outside/);
  assert.throws(() => archiveCrop({ ...layout, samplesPerPixel: 4 }, tiles, box, 0.25));
});

test('archive metadata binds acquisition, resolution, extent and the visual product to the tile', () => {
  const layout = { width: 4, height: 2, originEasting: 10, originNorthing: 20, pixelMetres: 0.5,
    tileWidth: 2, tileLength: 2, tilesAcross: 2, tilesDown: 1, pixelScale: [0.5, 0.5, 0],
    tiepoint: [0, 0, 0, 10, 20, 0], tileOffsets: [0, 12], tileByteCounts: [12, 12] };
  const item = { properties: { spektraltyp: 'cir', datetime: '2017-05-28T07:25:25Z', upplosning: 0.5,
    'proj:code': 'EPSG:3006', 'proj:bbox': [10, 19, 12, 20] }, assets: { data: { 'proj:shape': [2, 4] } } };
  checkArchiveItem(item, layout);
  assert.throws(() => checkArchiveItem(item, { ...layout, originEasting: 11 }));
  assert.throws(() => checkArchiveItem(item, { ...layout, pixelMetres: 0.25 }), /resolution/);
  item.properties.spektraltyp = 'rgbi';
  assert.throws(() => checkArchiveItem(item, layout), /product/);
});

const rect = (w, s, e, n) => [
  [w, s],
  [e, s],
  [e, n],
  [w, n],
  [w, s]
];
const bbox = [0, 0, 8, 2],
  ring = rect(...bbox);
const grid = { width: 8, height: 2, sampleSpacingMetres: 1, originEasting: 0, originNorthing: 2 };
const area = (treatment, rings = [ring]) => ({
  id: 'example',
  hole: 1,
  note: 'Dated source observation',
  bbox,
  treatment,
  rings,
  geometry: { type: 'Polygon', coordinates: rings }
});

test('edge diagnosis locates tied crowns on the measured rim and leaves the score intact', () => {
  const plot = { ...area('stand', [rect(2, 1, 15, 4)]), bbox: [0, 0, 17, 5], completeCanopyOutline: true };
  const draws = [3.5, 1.5].map((northing, i) => ({ id: 'ab'[i], easting: 3.5, northing, radius: 0.6, height: 7 }));
  let detail;
  const measured = measureWoodland(plot, draws, CANOPY_LIMITS, (grid, crowns, at) => {
    detail = explainEdges({ grid, crowns, at });
  });
  assert.deepEqual(measured, measureWoodland(plot, draws));
  assert.deepEqual(detail.sourceToPlayer[0], { en: [14.5, 2.5], kind: 'gap', metres: 11.05, crownIds: ['a', 'b'] });
  assert.deepEqual(detail.playerToSource, []);
  assert.ok(detail.sourceToPlayer.every(p => p.metres > CANOPY_LIMITS.edgeMetres));
});

test('outward overhangs are attributed to the contributing crown, ignoring detached trees', () => {
  const plot = { ...area('stand', [rect(8, 8, 11, 11)]), bbox: [0, 0, 20, 20], completeCanopyOutline: true };
  const draws = [
    { id: 'outer', easting: 9.5, northing: 9.5, radius: 7, height: 12 },
    { id: 'detached', easting: 16.5, northing: 9.5, radius: 1, height: 5 }
  ];
  let detail;
  const m = measureWoodland(plot, draws, CANOPY_LIMITS, (grid, crowns, at) => {
    detail = explainEdges({ grid, crowns, at });
  });
  assert.equal(detail.playerToSource.length, m.outline.playerEdgeBeyondLimit.outsideCells);
  for (const direction of [detail.sourceToPlayer, detail.playerToSource]) {
    assert.ok(direction.length);
    assert.ok(direction.every(p => p.kind === 'overhang' && p.crownIds.join() === 'outer'));
  }
});

test('absent edges cannot generate fictitious nearest crowns and the inset still applies', () => {
  const line = [0, 1, 1, 1, 1, 1, 1, 1, 0];
  const empty = line.map(() => 0);
  let detail;
  const inspectEdges = grid => { detail = explainEdges({ grid, crowns: [], at: i => [i % 9, Math.floor(i / 9)] }); };
  canopyEdgeDistances(line, empty, 9, 1, { inspectEdges });
  assert.equal(detail.missingPlayerEdge, true);
  assert.equal(detail.missingSourceEdge, false);
  assert.deepEqual(detail.sourceToPlayer, []);
  canopyEdgeDistances(empty, line, 9, 1, { inspectEdges });
  assert.equal(detail.missingSourceEdge, true);
  const target = Array(81).fill(0), drawn = target.slice();
  target[36] = 1;
  target[37] = 1;
  drawn[43] = 1;
  canopyEdgeDistances(target, drawn, 9, 9, { inset: 1, inspectEdges });
  assert.deepEqual(detail.sourceToPlayer.map(p => p.en), [[1, 4]]);
});

test('laser review counts exposed returns once per view and rejects changed cache bytes', () => {
  const points = [
    [6, 1, 3.25], [6.25, 1, 1.5], [5, 1, 7], [5.5, 1, 8], [6, 3, 10], [1, 1, 5], [6, 1, NaN]
  ];
  const bytes = Buffer.alloc(points.length * 18);
  points.forEach((p, i) => p.forEach((v, j) => bytes.writeFloatLE(v, 18 * i + j * 4)));
  const meta = { count: points.length, recordBytes: 18, originEasting: 0, originNorthing: 2, sha256: digest(bytes) };
  const plot = area('stand', [ring, rect(5.4, 0.9, 5.6, 1.1)]);
  const draws = [{ easting: 5, northing: 1, radius: 0.4 }];
  const gap = { kind: 'gap', en: [6.5, 1.5] };
  const inspection = { limitMetres: 4, sourceToPlayer: [gap, gap, { kind: 'overhang', en: [1, 1] }] };
  const other = structuredClone(inspection);
  const inputs = [{ area: plot, draws, inspection }, { area: plot, draws: [], inspection: other }];
  inspectGapReturns({ meta, bytes }, inputs);
  assert.deepEqual(inspection.uncoveredLaser, {
    withinMetres: 4, positiveReturns: 2, returnsAtLeast3mENH: [[6, 1, 3.25]], highest: { en: [6, 1], heightMetres: 3.25 }
  });
  assert.equal(other.uncoveredLaser.highest.heightMetres, 7);
  assert.equal(other.uncoveredLaser.returnsAtLeast3mENH.length, 2);
  bytes[0]++;
  assert.throws(() => inspectGapReturns({ meta, bytes }, inputs), /changed laser/);
});

test('photo sensitivity moves only the outline and records a clipped alternative as unavailable', () => {
  const plot = { ...area('stand', [rect(2, 1, 3, 2)]), bbox: [0, 0, 6, 4], completeCanopyOutline: true };
  const draws = [{ easting: 3.5, northing: 1.5, radius: 0.6, height: 5 }];
  const reading = { planeMetres: 5, displacementPerMetre: [1, 0], sensitivityMetres: [4, 7] };
  const original = structuredClone([plot, draws]);
  const [moved, clipped] = alignmentChecks(plot, draws, reading);
  assert.equal(moved.projectedCoverPercent, 100);
  assert.deepEqual(moved.failures, []);
  const [uncovered] = alignmentChecks(plot, [], reading);
  assert.ok(uncovered.failures.some(f => f.includes('edge missing')));
  assert.equal(measureWoodland(plot, draws).projectedCoverPercent, 0);
  assert.match(clipped.unavailable, /boundary/);
  assert.deepEqual(alignmentChecks(plot, draws), []);
  assert.throws(() => alignmentChecks(plot, draws, { sensitivityMetres: [5] }), /alignment/);
  assert.deepEqual([plot, draws], original);
});

test('only nominal passes with complete checks in all views can count as stable', () => {
  const ok = { heightMetres: 4, failures: [] };
  const view = alignments => ({ inspection: { alignments } });
  const group = (id, low, pass = true) => ({ id, pass,
    views: { map: view([ok]), detailed: view([ok]), detailedLow: view(low) } });
  assert.deepEqual(alignmentSummary([
    group('a', [ok]), group('b', [{ ...ok, failures: ['edge'] }]),
    group('c', [{ heightMetres: 4, unavailable: 'clipped' }]), group('d', []),
    group('e', [{ ...ok, heightMetres: 6 }]), group('f', [ok], false)
  ]), { stable: ['a'], sensitive: ['b'], incomplete: ['c', 'd', 'e'], failedNominal: ['f'] });
});

test('a joint development result requires all player modes for each routing separately', () => {
  const findings = ['long', 'short'].flatMap(course => ['map', 'detailed', 'detailedLow'].map(mode => ({
    course, feature: 'group', mode, measured: { outline: {}, height: {}, sampledAreaM2: 10 },
    failures: course === 'short' && mode === 'detailedLow' ? ['edge'] : []
  })));
  const read = course => groupOutlines({ findings }, course, ['group'])[0].pass;
  assert.equal(read('long'), true);
  assert.equal(read('short'), false);
  findings.push(findings[0]);
  assert.throws(() => read('long'), /duplicate/);
  findings.pop();
  findings.pop();
  assert.throws(() => read('short'), /Missing/);
  delete findings[0].measured.height;
  assert.throws(() => read('long'), /height/);
});

test('a development set rejects changed pins, repeated groups and qualification files before loading a course', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'development-set-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const file = path.join(root, 'set.json');
  const data = JSON.stringify({ purpose: 'development' });
  fs.writeFileSync(path.join(root, 'reading.json'), data);
  const entry = { source: 'reading.json', sha256: digest(data), features: ['one', 'one'] };
  const set = { schemaVersion: 1, groundId: 'site', purpose: 'development', outlines: [entry] };
  function run(override = {}, options) {
    fs.writeFileSync(file, JSON.stringify({ ...set, ...override }));
    return canopyDevelopment(root, 'site', file, root, options);
  }
  assert.throws(() => run({ purpose: 'qualification' }), /development set/);
  assert.throws(() => run({}, { requireIndependentReading: true }), /independent canopy/);
  assert.throws(() => run({ independentReading: { ...entry, sha256: 'changed' } }), /source changed/);
  assert.throws(() => run(), /Duplicate development outline/);
  fs.appendFileSync(path.join(root, 'reading.json'), ' ');
  assert.throws(() => run(), /source changed/);
});

test('a reviewed low crown claims only unassigned canopy beside its taller neighbour', () => {
  const grid = { width: 5, height: 1, originEasting: 0, originNorthing: 1, sampleSpacingMetres: 1 };
  const sparse = [{ easting: 2, northing: 0.5, radiusMetres: 3, claim: SURVEYED_OR_SPARSE, unclaimedOnly: true }];
  const decisions = new Map([[0, 0], [1, OPEN_GROUND], [2, CONFLICTING_CANOPY]]);
  const result = reviewedCanopyLabels({ grid, labels: [0, 1, 2, 3, -1], decisions, sparse, surveyed: [], areas: [] });
  assert.deepEqual([...result], [0, OPEN_GROUND, CONFLICTING_CANOPY, UNRESOLVED_CANOPY, SURVEYED_OR_SPARSE]);
});

test('held segments stay unresolved except inside verified forest; cutouts, openings and surveyed crowns survive', () => {
  const labels = Int32Array.from([0, 1, 1, 1, 2, -1, -1, 3, 0, 1, 1, 1, 2, -1, -1, 3]);
  const rings = [rect(0, 0, 5, 2), rect(1.05, 0.05, 1.95, 1.95)];
  const out = reviewedCanopyLabels({
    labels,
    grid,
    decisions: new Map([
      [0, 0],
      [1, UNRESOLVED_CANOPY],
      [2, OPEN_GROUND]
    ]),
    surveyed: [{ bounds: [2, 0, 3, 2], contains: (e, n) => e >= 2 && e < 3 && n > 0 }],
    sparse: [{ easting: 6.5, northing: 0.5, radiusMetres: 0.4, claim: SURVEYED_OR_SPARSE }],
    areas: [area('stand', rings), area('open', [rect(5, 0, 6, 2)])]
  });
  assert.deepEqual(
    [...out.slice(8)],
    [
      0,
      UNRESOLVED_CANOPY,
      SURVEYED_OR_SPARSE,
      VERIFIED_STAND,
      OPEN_GROUND,
      OPEN_GROUND,
      SURVEYED_OR_SPARSE,
      UNRESOLVED_CANOPY
    ]
  );
  assert.equal(labels[3], 1);
  const conflict = reviewedCanopyLabels({labels, grid, decisions:new Map([[1,CONFLICTING_CANOPY]]),
    surveyed:[], sparse:[], areas:[area('stand')]});
  assert.equal(conflict[3],CONFLICTING_CANOPY);
  assert.throws(
    () =>
      reviewedCanopyLabels({
        labels,
        grid,
        decisions: new Map(),
        sparse: [],
        surveyed: [],
        areas: [area('stand'), area('open')]
      }),
    /overlapping/
  );
});

test('both dates and heights must reproduce before a woodland treatment is applied', () => {
  const raster = { grid: { ...grid, minEasting: 0, maxNorthing: 2 }, values: new Float32Array(16).fill(10) };
  const pin = () => ({
    photos: ['2021-04-30', '2025-06-08'].map((date) => ({
      date,
      pixelsSha256: '2'.repeat(64),
      fieldSha256: '3'.repeat(64)
    })),
    laserSha256: woodlandLaserPin(raster, bbox)
  });
  const review = { schemaVersion: 1, groundId: 'example', patches: [{ bbox, ...pin(), features: [area('stand')] }] };
  assert.equal(readWoodlandAreas(review, 'example', pin).length, 1);
  raster.values[0] = 6;
  assert.throws(() => readWoodlandAreas(review, 'example', pin), /changed/);
});

test('a representative cannot satisfy an individual; only verified core interiors exempt representative extras', () => {
  const bbox = [0, 0, 12, 12],
    rings = [rect(...bbox), rect(7, 7, 10, 10)];
  const ref = {
    windows: { windows: [{ id: 'p', bbox }] },
    crowns: [{ id: 'leader', window: 'p', scored: true, easting: 4, northing: 4, heightMetres: 8, radius: 2 }],
    ambiguity: [],
    standCores: [{ window: 'p', rings }]
  };
  const draw = (kind, x, y) => ({ id: kind + x, kind, easting: x, northing: y, radius: 2, height: 8 });
  const rows = new Map([['p', [draw('stand', 4, 4), draw('stand', 8, 8), draw('individual', 11, 11)]]]);
  const result = scoreWindows(ref, rows, ['p'], { individualsOnly: true });
  assert.deepEqual([result.tp, result.missed, result.extra], [0, 1, 2]);
  const { assignments, ...plain } = scoreWindows(ref, rows, ['p'], { individualsOnly: true, explain: true });
  assert.deepEqual(plain, result);
  assert.deepEqual(assignments[0].missed, ['leader']);
  assert.deepEqual(assignments[0].extra.map(p => p.id).sort(), ['individual11', 'stand8']);
  assert.equal(scoreWindows(ref, rows, ['p']).tp, 1);
  assert.equal(measureWoodland(area('open', [rect(7, 7, 10, 10)]), rows.get('p')).obstructingIds.length, 1);
});

test('explanations keep the actual most-pairs assignment including small unscored neighbours', () => {
  const ref = {
    windows: { windows: [{ id: 'bank', bbox: [0, 0, 20, 20] }], matchingRule: { pairing: 'most-pairs' } },
    crowns: [true, false].map((scored, i) => ({ id: 'r' + i, window: 'bank', scored,
      easting: 3 + i * 7, northing: 6, radius: 1, heightMetres: 5 })),
    ambiguity: []
  };
  const draws = [3, 10, 11].map(easting => ({ id: 't' + easting, easting, northing: 6,
    radius: 1, height: 5, kind: 'individual' }));
  const score = scoreWindows(ref, new Map([['bank', draws]]), ['bank'], { individualsOnly: true, explain: true });
  const [detail] = score.assignments;
  assert.deepEqual([score.tp, score.extra, score.missed], [1, 1, 0]);
  assert.deepEqual(detail.matched.map(p => [p.reference, p.draw, p.counted]).sort(),
    [['r0', 't3', true], ['r1', 't10', false]]);
  assert.deepEqual(detail.extra.map(p => p.id), ['t11']);
});

test('line review follows bends, handles repeated vertices and includes crowns reaching across the band', () => {
  const holes = [{ number: 7, line: [[0, 0, 4], [0, 0, 4], [120, 0], [120, 100]] },
    { number: 12, line: [[800, 900], [810, 920]] }];
  const edge = { id: 'edge', kind: 'individual', easting: 122, northing: 85, radius: 2, height: 6 };
  const outer = { ...edge, id: 'outer', kind: 'stand', easting: 152 };
  const [a, b] = reviewPlayingLines(holes, { map: [edge, outer], detailed: [edge, outer],
    detailedLow: [{ ...edge, height: 6.0001 }] });
  assert.deepEqual(a.cameras.tee.aim, [110, 0]);
  assert.equal(a.cameras.tee.eyeHeight, 1.7);
  assert.deepEqual(a.crossings.map(p => p.id), ['edge']);
  assert.equal(a.nearest.clearanceMetres, 0);
  assert.deepEqual(a.differences.map(p => p.id), ['outer']);
  assert.equal(a.differences[0].views.map.clearanceMetres, 30);
  assert.equal(b.number, 12);
  assert.equal(b.nearest, null);
});

test('line review checks both directions, including changes to the same crown, and rejects incomplete inputs', () => {
  const route = [{ number: 5, line: [[0, 0], [10, 0]] }];
  const p = { id: 'one', kind: 'individual', easting: 5, northing: 3, radius: 1, height: 6 };
  const draws = { map: [p], detailed: [{ ...p, radius: 4 }], detailedLow: [p, { ...p, id: 'two' }] };
  const [h] = reviewPlayingLines(route, draws);
  assert.deepEqual(h.differences.map(d => d.id), ['one', 'two']);
  assert.equal(h.nearest.mode, 'detailed');
  assert.equal(h.crossings[0].views.detailed.clearanceMetres, -1);
  assert.throws(() => reviewPlayingLines(route, { ...draws, map: [p, p] }), /duplicate/);
  assert.throws(() => reviewPlayingLines(route, { ...draws, detailedLow: undefined }), /Missing draw/);
  assert.throws(() => reviewPlayingLines([...route, ...route], draws), /repeated/);
  assert.throws(() => reviewPlayingLines([{ number: 1, line: [[1, 1], [1, 1]] }], draws), /Degenerate/);
});

test('only closed historical interiors are suggested; unmeasured neighbours disqualify an interior', () => {
  const grid = { width: 6, height: 6, sampleSpacingMetres: 1, minEasting: 0, maxNorthing: 6 },
    values = new Float32Array(36).fill(8),
    labels = new Int32Array(36);
  assert.equal(suggestWoodland({ grid, values }, labels, 2).length, 1);
  values[0] = NaN;
  assert.equal(suggestWoodland({ grid, values }, labels, 2).length, 0);
});

test('a reviewed stand retains its cover across adjacent tiles and low detail; v1 fields retain their original encoding', () => {
  const size = 32,
    raster = {
      width: size,
      height: size,
      originEasting: 0,
      originNorthing: size,
      sampleSpacingMetres: 1,
      values: new Float32Array(size * size).fill(14)
    };
  const labels = new Int32Array(size * size).fill(VERIFIED_STAND),
    voids = new Uint8Array(labels.length);
  const tile = (w, e) => {
    const f = tileStandField({ raster, voids, extentLabels: labels, bbox: [w, 0, e, size], cellMetres: 4 });
    const { payload, standField } = encodeStandField(f);
    assert.equal(standField.standRegistryVersion, 2);
    inspectStandFieldPayload(payload, { standField });
    assert.throws(
      () => inspectStandFieldPayload(payload, { standField: { ...standField, standRegistryVersion: 1 } }),
      /reserved/
    );
    return {
      id: String(w),
      bounds: { minEasting: w, maxNorthing: size },
      stands: decodeStandField(payload, standField)
    };
  };
  const run = (tiles, lowQuality) =>
    planV2Vegetation({ tiles }, { mapper: { toWorld: (e, n) => [e, n] }, groundHeightAt: () => 0, lowQuality })
      .instances.map((i) => [i.x, i.z, i.radius])
      .sort(([a], [b]) => a - b);
  const single = run([tile(0, 32)], false);
  assert.ok(single.length > 0);
  assert.deepEqual(run([tile(0, 16), tile(16, 32)], true), single);
  labels.fill(-1);
  const legacy = encodeStandField(tileStandField({ raster, voids, extentLabels: labels, bbox: [0, 0, 32, 32] }));
  assert.equal(legacy.standField.standRegistryVersion, 1);
  assert.ok(decodeStandField(legacy.payload, legacy.standField).flags.every((f) => !(f & STAND_FLAG_REVIEWED)));
});

test('a narrow opening can be partly visible even when its only one-metre sample lies under a crown', () => {
  const opening = {...area('open', [rect(0.1, 0.25, 0.9, 0.75)]), visibleFromAbove: true};
  const tree = {id: 'edge', kind: 'individual', easting: 0.5, northing: 0.5, radius: 0.2};
  const result = measureWoodland(opening, [tree]);
  assert.equal(result.sampleSpacingMetres, 0.25);
  assert.equal(result.projectedCoverPercent, 50);
  assert.equal(result.sampledAreaM2, 0.5);
  assert.equal(result.fullOverhangIds, undefined);
  assert.deepEqual(result.obstructingIds, ['edge']);
  const all = measureWoodland({...opening, bbox: [-0.3, -0.1, 3.1, 4]}, [{...tree, radius: 2}]);
  assert.deepEqual(all.fullOverhangIds, ['edge']);
  assert.equal(all.sampledAreaM2, result.sampledAreaM2);
});

test('the offline population replays the reviewed chunk in survey coordinates and clips its requested bounds', t => {
  const publicDir = fs.mkdtempSync(path.join(os.tmpdir(), 'published-stands-'));
  t.after(() => fs.rmSync(publicDir, { recursive: true, force: true }));
  const save = (url, bytes) => {
    const file = path.join(publicDir, url);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, bytes);
    return { url, sha256: digest(bytes) };
  };
  const bounds = { minEasting: 100, maxEasting: 116, minNorthing: 200, maxNorthing: 216, minHeightRH2000: 0, maxHeightRH2000: 20 };
  const tile = { id: 'l0/0/0', lod: 0, bounds };
  const raster = { width: 16, height: 16, sampleSpacingMetres: 1, originEasting: 100, originNorthing: 216, values: new Float32Array(256).fill(15) };
  const [chunk] = compileStandChunks({ groundId: 'example', tiles: [tile],
    reviewedPlanting: { samplesPerCell: 16, allometry: { interceptMetres: 1, slope: 0.1, minimumRadius: 1, maximumRadius: 4 } },
    campaignFields: [{ extent: [100, 200, 116, 216], raster, voids: new Uint8Array(256), extentLabels: new Int32Array(256).fill(VERIFIED_STAND) }] }).chunks;
  save(chunk.reference.url, chunk.bytes);
  const groundManifest = save('ground.json', JSON.stringify({ tiles: [{ ...tile, layers: { stands: chunk.reference } }] }));
  const manifest = save('course.json', JSON.stringify({ groundManifest }));
  save('courses/v2-index.json', JSON.stringify({ courses: [{ groundId: 'example', manifest }] }));
  const { header, payload } = readChunk(chunk.bytes);
  const { instances } = planV2Vegetation({ tiles: [{ bounds, stands: decodeStandField(payload, header.standField) }] },
    { mapper: { toWorld: (e, n) => [e - 100, 216 - n] }, groundHeightAt: () => 0 });
  const expected = instances.filter(tree => tree.x < 8).map(tree => [tree.x + 100, 216 - tree.z, tree.height, tree.radius]);
  assert.ok(expected.length && expected.length < instances.length);
  const result = publishedPopulation({ groundId: 'example', paths: { publicDir } }, { bbox: [100, 200, 108, 216] });
  assert.deepEqual(result.standTrees.map(tree => [tree.easting, tree.northing, tree.objectHeightMetres, tree.radiusMetres]), expected);
});

test('an independently traced glade contributes to both canopy error and edge distance', () => {
  const a = {
    ...area('stand', [rect(0, 0, 20, 20), rect(6, 6, 14, 14)]),
    bbox: [0, 0, 20, 20],
    completeCanopyOutline: true
  };
  const m = measureWoodland(a, [{ id: 's', kind: 'stand', easting: 10, northing: 10, radius: 20, height: 12 }]);
  assert.equal(m.outline.excessM2, 64);
  assert.equal(m.outline.signedCoverBiasPoints, 16);
  assert.equal(m.outline.meanAbsoluteCoverErrorPoints, 16);
  assert.equal(m.outline.sourceToPlayerP95Metres, null);
});

test('a canopy\'s edge is its outline: gaps between its crowns are its cover\'s, and a crown clear of it is a tree of its own', () => {
  const wood = { ...area('stand', [rect(0, 0, 30, 24)]), bbox: [-4, -4, 46, 28], completeCanopyOutline: true };
  /* crowns 3 m round on a 5 by 6 m lattice: they overlap along each row and leave a gap between every four */
  const crowns = [2.5, 7.5, 12.5, 17.5, 22.5, 27.5].flatMap((e, i) => [3, 9, 15, 21].map((n, j) => ({ id: `c${i}${j}`, kind: 'stand', easting: e, northing: n, radius: 3, height: 15 })));
  const m = measureWoodland(wood, crowns);
  assert.ok(m.outline.meanAbsoluteCoverErrorPoints > 0, 'the gaps are missing cover');
  /* read as edges, the inner gaps stood up to 9 m from the traced line */
  assert.ok(m.outline.playerToSourceP95Metres <= 1, `drawn edge ${m.outline.playerToSourceP95Metres} m from the outline`);
  assert.ok(m.outline.sourceToPlayerP95Metres <= 1);
  /* a free-standing tree in the same tile, its crown clear of the outline, is counted one by one, not as this edge */
  const withSingle = measureWoodland(wood, [...crowns, { id: 'single', kind: 'individual', easting: 40, northing: 12, radius: 3, height: 9 }]);
  assert.deepEqual(withSingle.outline, m.outline);
  assert.deepEqual(withSingle.height, m.height);
  assert.equal(withSingle.projectedCoverPercent, m.projectedCoverPercent);
  /* a crown that reaches over the outline is still its edge */
  const over = measureWoodland(wood, [...crowns, { id: 'leaning', kind: 'individual', easting: 34, northing: 12, radius: 6, height: 9 }]);
  assert.ok(over.outline.excessM2 > m.outline.excessM2);
  assert.ok(over.outline.playerToSourceP95Metres > m.outline.playerToSourceP95Metres);
});

test('canopy is as tall as the trees whose crowns cover it, each counted once, not only the trunks inside', () => {
  const group = { ...area('stand', [rect(0, 0, 4, 2)]), independentHeight: { p95Metres: 11, date: '2021-04-16', source: 'laser canopy model inside the outline' } };
  /* a group smaller than one crown: its tree stands beside it, and still makes its height */
  const beside = measureWoodland(group, [{ id: 'oak', kind: 'stand', easting: 6, northing: 1, radius: 6, height: 11.5 }]);
  assert.equal(beside.individuals + beside.representatives, 0);
  assert.equal(beside.height.observed, 11.5);
  /* the p95 of the trees over it, whatever share each covers; a metre no crown covers counts for cover, not height */
  const two = measureWoodland(group, [{ id: 'tall', kind: 'stand', easting: 0.5, northing: 1, radius: 1.2, height: 14 },
    { id: 'low', kind: 'stand', easting: 2, northing: 1, radius: 1.2, height: 8 }]);
  assert.equal(two.projectedCoverPercent, 75);
  assert.equal(two.height.observed, 14);
  /* a crown beside the outline that covers none of it adds nothing */
  assert.equal(measureWoodland(group, [{ id: 'low', kind: 'stand', easting: 2, northing: 1, radius: 1.2, height: 8 },
    { id: 'away', kind: 'stand', easting: 7, northing: 1, radius: 1.5, height: 25 }]).height.observed, 8);
  assert.equal(measureWoodland(group, []).height.observed, null);
});

test('a round that judges canopy as canopy takes every stand outline of its qualification, each with its edge, its height and limits no wider than the fixed ones', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'woodland-canopy-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const height = { p95Metres: 14, date: '2021-04-16', source: 'laser canopy model inside the outline' };
  const stand = extra => ({ ...area('stand', [rect(0, 0, 4, 2)]), completeCanopyOutline: true, independentHeight: height, ...extra });
  const file = (feature, limits = { ...CANOPY_LIMITS, rationale: 'Fixed before the fresh plots were marked' }) => {
    const name = path.join(root, 'qualification.json');
    fs.writeFileSync(name, JSON.stringify({ schemaVersion: 1, groundId: 'example', purpose: 'qualification', limits, patches: [{ bbox, laserSha256: '1'.repeat(64),
      photos: ['2021-04-30', '2025-06-08'].map(date => ({ date, pixelsSha256: '2'.repeat(64), fieldSha256: '3'.repeat(64) })),
      features: [feature, { ...area('open', [rect(5, 0, 8, 2)]), id: 'gap' }] }] }));
    return name;
  };
  assert.deepEqual(qualificationCanopy(file(stand()), 'example').map(a => a.id), ['example']);
  assert.equal(qualificationCanopy(file(stand(), { ...CANOPY_LIMITS, edgeMetres: 3, rationale: 'Tighter' }), 'example').length, 1);
  assert.throws(() => qualificationCanopy(file(stand(), { ...CANOPY_LIMITS, coverErrorPoints: 15, rationale: 'Looser' }), 'example'), /coverErrorPoints 10/);
  assert.throws(() => qualificationCanopy(file(stand({ completeCanopyOutline: false })), 'example'), /whole edge/);
  assert.throws(() => qualificationCanopy(file(stand({ independentHeight: undefined })), 'example'), /laser's height/);
});

test('a joint canopy pass counts distinct outlines, checks every view and preserves the opening controls', () => {
  const canopy = Array.from({ length: 10 }, (_, k) => ({ id: 'wood-' + k }));
  const proof = { landmarks: { example: {} }, findings: canopy.flatMap(({ id }) =>
    ['map', 'detailed', 'detailedLow'].map(mode => ({ course: 'example', feature: id, mode, treatment: 'stand',
      measured: { sampledAreaM2: 100, height: {}, outline: {} }, failures: [] }))) };
  proof.findings[0].failures.push('edge');
  proof.findings[1].failures.push('height');
  verifyWoodlandFindings(proof, canopy, 0.9);
  assert.throws(() => verifyWoodlandFindings(proof, canopy), /9\/10/);
  proof.findings[5].failures.push('cover');
  assert.throws(() => verifyWoodlandFindings(proof, canopy, 0.9), /8\/10/);
  // an owner exception that restates 8 of 10 releases a ground with 8 passing, never fewer, and only for this set of outlines
  verifyWoodlandFindings(proof, canopy, 0.9, { passed: 8, of: 10 });
  assert.throws(() => verifyWoodlandFindings(proof, canopy, 0.9, { passed: 9, of: 10 }), /8\/10/);
  proof.findings[9].failures.push('cover');
  assert.throws(() => verifyWoodlandFindings(proof, canopy, 0.9, { passed: 8, of: 10 }), /7\/10 canopy outlines.*the 8 the owner exception accepted/);
  proof.findings[9].failures = [];
  assert.throws(() => verifyWoodlandFindings(proof, canopy, 0.9, { passed: 8, of: 12 }), /restates 8\/12 canopy outlines; this round judges 10/);
  assert.throws(() => verifyWoodlandFindings(proof, canopy, 0.9, { passed: 11, of: 10 }), /restates/);
  proof.findings.push({ course: 'example', mode: 'map', feature: 'gap', treatment: 'open', failures: ['obstructed'] });
  assert.throws(() => verifyWoodlandFindings(proof, canopy, 0.9, { passed: 8, of: 10 }), /obstructed/);
  proof.findings.pop();
  proof.findings[5].failures = [];
  proof.findings.push({ course: 'example', mode: 'map', feature: 'gap', treatment: 'open', failures: ['obstructed'] });
  assert.throws(() => verifyWoodlandFindings(proof, canopy, 0.9), /obstructed/);
  proof.findings.pop();
  proof.findings.pop();
  assert.throws(() => verifyWoodlandFindings(proof, canopy, 0.9), /incomplete/);
});

test('qualification pins two independent readings, the reconciled survey, its limits and its unseen geography', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'woodland-reference-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const save = (name, data) => {
    const bytes = JSON.stringify(data);
    fs.writeFileSync(path.join(root, name), bytes);
    return {path: name, sha256: digest(bytes)};
  };
  const scene = {schemaVersion: 1, groundId: 'example', patches: [{bbox, laserSha256: '1'.repeat(64),
    photos: ['2021-04-30','2025-06-08'].map(date => ({date, pixelsSha256: '2'.repeat(64), fieldSha256: '3'.repeat(64)})),
    features: [{...area('stand', [rect(0,0,4,2)]), completeCanopyOutline: true}, {...area('open', [rect(5,0,8,2)]), id: 'gap'}]}]};
  const observation = reader => ({...scene, purpose: 'source-reading', reader});
  const readings = ['A','B'].map(reader => save(reader + '.json', observation(reader)));
  const record = {...scene, purpose: 'qualification', readings, reconciliation: 'Readers agree on the gap.',
    limits: {coverErrorPoints: 8, edgeMetres: 3, heightMetres: 2, heightFraction: 0.1, rationale: 'Registered source agreement'}};
  const verify = (data, windows = [{bbox}]) => qualificationSource(root, 'example', save('qualified.json', data), windows);
  assert.equal(verify(record), path.join(root, 'qualified.json'));
  assert.throws(() => verify({...record, readings: [readings[0], readings[0]]}), /distinct/);
  assert.throws(() => verify(record, [{bbox: [10,10,20,20]}]), /outside/);
  assert.throws(() => verify({...record, limits: {}}), /limit/);
  fs.appendFileSync(path.join(root, 'B.json'), ' ');
  assert.throws(() => verify(record), /changed/);
});

test('cropped woods use the surrounding crowns to distinguish an interior gap from a lane open to play', () => {
  const size = 17, inset = 4;
  const source = Uint8Array.from({ length: size * size }, (_, i) => Number(i % size < 11));
  const woods = source.slice();
  for (let y = 2; y <= 5; y++) woods.fill(0, y * size + 4, y * size + 7);
  const edges = drawn => canopyEdgeDistances(source, drawn, size, size, { inset });
  assert.deepEqual(edges(woods), { sourceToPlayerP95Metres: 0, playerToSourceP95Metres: 0,
    playerEdgeBeyondLimit: { limitMetres: 4, insideCells: 0, outsideCells: 0 }, maximumOutwardMetres: 0 });
  for (let y = 7; y <= 9; y++) woods.fill(0, y * size + 4, y * size + 11);
  assert.ok(edges(woods).playerToSourceP95Metres > 4);
  const interior = new Uint8Array(size * size).fill(1);
  assert.deepEqual(canopyEdgeDistances(interior, interior, size, size, { inset }), {
    sourceToPlayerP95Metres: null, playerToSourceP95Metres: null, playerEdgeBeyondLimit: null, maximumOutwardMetres: null,
  });
});

test('uncertain cells cannot supply a canopy edge, settle an enclosed gap or count as overhang', () => {
  const size = 25;
  const raster = f => Uint8Array.from({ length: size * size }, (_, i) => Number(f(i % size, Math.floor(i / size))));
  const forest = raster(x => x < 15);
  const excluded = raster((x, y) => (y >= 7 && y < 17 && x >= 5 && x <= 8) || x >= 20);
  const measure = (source, drawn) => canopyEdgeDistances(source, drawn, size, size, { excluded, minimumGladeM2: 50 });
  const marked = (cells, value) => cells.map((v, i) => excluded[i] ? value : v);
  const baseline = measure(forest, forest);
  assert.equal(baseline.playerToSourceP95Metres, 0);
  assert.deepEqual(measure(marked(forest, 0), marked(forest, 1)), baseline);
  assert.deepEqual(measure(marked(forest, 1), marked(forest, 0)), baseline);
  const full = raster(() => true);
  assert.equal(measure(marked(full, 0), full).sourceToPlayerP95Metres, null);
  const indented = forest.slice();
  for (let y = 8; y < 16; y++) indented[y * size + 4] = 0;
  assert.ok(measure(forest, indented).playerEdgeBeyondLimit.insideCells > 0);
});

test('equal edge errors on opposite sides call for different woodland reviews', () => {
  const size = 24;
  const strip = end => Uint8Array.from({ length: size * size }, (_, i) => Number(i % size < end));
  const measure = (end, edgeMetres) => canopyEdgeDistances(strip(12), strip(end), size, size, { inset: 1, edgeMetres });
  const inward = measure(6, 4), outward = measure(18, 4);
  assert.equal(inward.playerToSourceP95Metres, 6);
  assert.equal(outward.playerToSourceP95Metres, 6);
  assert.deepEqual(inward.playerEdgeBeyondLimit, { limitMetres: 4, insideCells: 22, outsideCells: 0 });
  assert.deepEqual(outward.playerEdgeBeyondLimit, { limitMetres: 4, insideCells: 0, outsideCells: 22 });
  assert.equal(inward.maximumOutwardMetres, 0);
  assert.equal(outward.maximumOutwardMetres, 6);
  assert.equal(measure(15, 2).playerEdgeBeyondLimit.outsideCells, 22);
  assert.equal(measure(15, 3).playerEdgeBeyondLimit.outsideCells, 0);
});
