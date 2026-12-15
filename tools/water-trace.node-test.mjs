import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { inflateRawSync } from 'node:zlib';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { applyTracedWater, ringKey, TRACED_WATER_DIR, tracedWaterFor, tracedWaterPath } from '../packages/course-pack/traced-water.mjs';
import { checkBlindWaterSheets, groundBodies, piecesOfOneWater, readRecord, requireWholeWaterTrace, sheetsOwed, tileSignature, verdictsByBody, waterRecordProblems } from './water-trace.mjs';
import { ringSignature, secondLook } from '../packages/course-geo/mapping/ring-review.mjs';
import { discoveryProblems, retainSurveyAnswers, updateSurveyAnswers } from './water-survey.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('a newly compiled routing supplies the dry land, streams and play bounds before its pack is promoted', t => {
  const buildRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'banvy-water-build-'));
  t.after(() => fs.rmSync(buildRoot, { recursive: true, force: true }));
  for (const groundId of ['tjusta', 'bro-hof']) {
    const card = JSON.parse(fs.readFileSync(path.join(ROOT, 'course-workflows', groundId, 'ground.json')));
    const control = groundBodies(groundId);
    assert.ok(control.bodies.some(b => b.near), groundId);
    const expected = new Map();
    for (const [index, { slug, build }] of card.routings.entries()) {
      const model = JSON.parse(fs.readFileSync(path.join(ROOT, build, 'course-model.json')));
      const x = 170.125 + 20 * index, line = [[x, 165.375], [x + 4.5, 165.375]];
      const ring = [...line, [x + 4.5, 169.625]];
      model.holes[0].fairway.rings.push(ring);
      model.streams.push({ line, w: 4.5 + index });
      for (const h of model.holes) h.line = [[90000, 90000], [90100, 90000]];
      const dir = path.join(buildRoot, build);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'course-model.json'), JSON.stringify(model));
      fs.copyFileSync(path.join(ROOT, build, 'heightfields.json'), path.join(dir, 'heightfields.json'));
      expected.set(slug, { line, ring, half: (4.5 + index) / 2 });
    }
    const candidate = groundBodies(groundId, null, buildRoot);
    assert.equal(candidate.dry.areas.length, control.dry.areas.length + expected.size);
    assert.equal(candidate.streams.length, control.streams.length + expected.size);
    assert.equal(candidate.bodies.filter(b => b.near).length, 0, 'use the candidate approach bounds');
    for (const [slug, { line, ring, half }] of expected) {
      const en = r => r.map(p => candidate.frames.toEN(...p).map(v => Math.round(v * 100) / 100));
      assert.ok(candidate.dry.areas.some(r => JSON.stringify(r) === JSON.stringify(en(ring))), slug);
      assert.ok(candidate.streams.some(s => s.half === half && JSON.stringify(s.line) === JSON.stringify(en(line))), slug);
      assert.deepEqual(candidate.vectorsBySlug.get(slug).holes[0].fairway.rings.at(-1), ring, 'runtime shore check uses its own routing');
    }
    assert.deepEqual(candidate.bodies.map(b => b.seed), control.bodies.map(b => b.seed), 'unchanged water seeds');
  }
});

test('water discovery keeps missing evidence, changing geometry and unresolved signals actionable', () => {
  const record = readRecord('tjusta'), id = 'a'.repeat(64), candidate = {
    route: 'tjusta-h09', easting: 669049.5, northing: 6611013.5, areaM2: 43, status: 'needs-source-review',
  };
  const survey = { schemaVersion: 1, inputsSha256: id, corridorM2: 200, measuredM2: 200, years: [2021, 2025], components: [candidate] };
  assert.match(discoveryProblems('tjusta', record, null, null)[0], /no near-play survey/);
  assert.match(discoveryProblems('tjusta', record, survey, 'different')[0], /stale/);
  assert.match(discoveryProblems('tjusta', record, { ...survey, measuredM2: 50 }, id)[0], /insufficient/);
  assert.match(discoveryProblems('tjusta', record, survey, id)[0], /E669049.5 N6611013.5/);
  const answer = { ...candidate, inputsSha256: id, interpretation: 'shadow', reason: 'Two photos identify the shadow and its tree.' };
  const dated = [...new Map(record.photos.map(p => [p.capturedAt?.slice(0, 10), p])).values()].slice(0, 2);
  candidate.flights = dated.map(p => ({ year: p.year, sourceIds: [p.id], centreProbability: .85 }));
  const withPhotos = { ...answer, photos: dated.map(p => p.sha256) };
  assert.throws(() => updateSurveyAnswers(record, survey, [{ ...answer, photos: [dated[0].sha256, dated[0].sha256] }]), /distinct dates/);
  assert.throws(() => updateSurveyAnswers(record, survey, [{ ...withPhotos, easting: -1 }]), /unresolved component/);
  assert.throws(() => updateSurveyAnswers(record, survey, [{ ...withPhotos, inputsSha256: 'old' }]), /current measurement/);
  assert.throws(() => updateSurveyAnswers(record, survey, [withPhotos, withPhotos]), /Duplicate/);
  assert.throws(() => updateSurveyAnswers(record, survey, [{ ...withPhotos, photos: [dated[0].sha256, 'outside-window'] }]), /covering this component/);
  const noData = { ...survey, components: [{ ...candidate, flights: [candidate.flights[0], { ...candidate.flights[1], centreProbability: null }] }] };
  assert.throws(() => updateSurveyAnswers(record, noData, [withPhotos]), /covering this component/);
  const approved = updateSurveyAnswers(record, survey, [withPhotos]);
  assert.deepEqual(discoveryProblems('tjusta', record, approved, id), []);
  assert.deepEqual(retainSurveyAnswers(survey, approved), approved, 'a repeated measurement retains its independent source interpretation');
  const newer = retainSurveyAnswers({ ...survey, inputsSha256: 'new' }, approved);
  assert.equal(newer.answers[0].inputsSha256, id, 'a changed boundary preserves the historical answer under its own input identity');
  assert.match(discoveryProblems('tjusta', record, newer, 'new')[0], /inspect the dated photos/);
  const limit = updateSurveyAnswers(record, approved, [{ ...withPhotos, interpretation: 'seasonal-limit' }]);
  assert.match(discoveryProblems('tjusta', record, limit, id)[0], /remains unresolved/);
  assert.deepEqual(discoveryProblems('bro-hof', readRecord('bro-hof'), { ...survey, components: [] }, id), []);
});

test('recording a targeted result cannot replace the other Tjusta or Bro Hof water bodies and looks', () => {
  for (const groundId of ['tjusta', 'bro-hof']) {
    const accepted = readRecord(groundId), bodies = [...accepted.bodies, ...accepted.untraced];
    const job = { groundId, bodies, trace: null };
    assert.doesNotThrow(() => requireWholeWaterTrace(groundId, job, accepted, bodies));
    const single = accepted.bodies.at(-1), subset = { ...accepted, bodies: [single], untraced: [] };
    assert.throws(() => requireWholeWaterTrace(groundId, { ...job, trace: [single.id] }, subset, bodies), /targeted trace.*without --body/);
    assert.throws(() => requireWholeWaterTrace(groundId, job, subset, bodies), /proposal.*missing/);
    assert.throws(() => requireWholeWaterTrace(groundId, { ...job, bodies: [single] }, subset, bodies), /job.*missing/);
    assert.throws(() => requireWholeWaterTrace(groundId, null, subset, bodies), /missing or mismatched water trace job/);
  }
});

test('a traced body is drawn with its trace, every other body as its builder made it', () => {
  const pond = { ring: [[0, 0], [10, 0], [10, 10], [0, 10]], level: 3, isLake: true, area: 100, innerRings: [[[4, 4], [5, 4], [5, 5]]] };
  const lake = { ring: [[50, 0], [90, 0], [90, 40]], level: 1, isLake: true, area: 800 };
  const ditch = { stream: true, ring: [[0, 0], [1, 0], [1, 1]] };
  const record = { layouts: ['a'], bodies: [
    { id: 'g-w01', status: 'traced', layouts: { a: { seedKey: ringKey(pond.ring), ring: [[-1, 0], [11, 0], [11, 11], [-1, 11]], area: 144 } } },
    { id: 'g-w02', status: 'traced', layouts: { b: { seedKey: ringKey(lake.ring), ring: [[0, 0], [1, 0], [1, 1]], area: 1 } } },
  ] };
  const [p, l, d] = applyTracedWater([pond, lake, ditch], tracedWaterFor(record, 'a'));
  assert.deepEqual(p.ring, [[-1, 0], [11, 0], [11, 11], [-1, 11]]);
  assert.equal(p.area, 144);
  assert.equal(p.innerRings, undefined, 'the trace says which islands there are');
  assert.equal(p.level, 3, 'the level is the runtime\'s, read off the ground');
  assert.equal(l, lake, 'a body traced for another layout is left alone');
  assert.equal(d, ditch);
  assert.equal(applyTracedWater([pond], null)[0], pond);
});

test('a piece of a lake traced whole as another body is drawn no more', () => {
  const north = { ring: [[0, 0], [10, 0], [10, 5], [0, 5]], level: 2, isLake: true, area: 50 };
  const south = { ring: [[0, 5], [10, 5], [10, 10], [0, 10]], level: 2, isLake: true, area: 50 };
  const record = { layouts: ['a'], bodies: [
    { id: 'g-w01', status: 'traced', layouts: { a: { seedKey: ringKey(north.ring), ring: [[0, 0], [10, 0], [10, 10], [0, 10]], area: 100 } } },
  ], untraced: [{ id: 'g-w02', status: 'merged', into: 'g-w01', layouts: { a: { seedKey: ringKey(south.ring) } } }] };
  const drawn = applyTracedWater([north, south], tracedWaterFor(record, 'a'));
  assert.equal(drawn.length, 1);
  assert.equal(drawn[0].area, 100);
});

test('a body traced in pieces (cut by a bridge) is drawn as each piece, at its own level', () => {
  const lake = { ring: [[0, 0], [30, 0], [30, 10], [0, 10]], level: 4, isLake: true, area: 300 };
  const record = { layouts: ['a'], bodies: [
    { id: 'g-w01', status: 'traced', layouts: { a: { seedKey: ringKey(lake.ring), ring: [[0, 0], [14, 0], [14, 10], [0, 10]], area: 140,
      parts: [{ ring: [[16, 0], [30, 0], [30, 10], [16, 10]], innerRings: [[[20, 4], [22, 4], [22, 6]]], area: 138 }] } } },
  ] };
  const drawn = applyTracedWater([lake], tracedWaterFor(record, 'a'));
  assert.equal(drawn.length, 2);
  assert.deepEqual(drawn.map(w => [w.area, w.level, w.isLake]), [[140, 4, true], [138, 4, true]]);
  assert.equal(drawn[0].innerRings, undefined);
  assert.equal(drawn[1].innerRings.length, 1, 'a piece keeps its own islands');
});

test("a large body's look is held tile by tile: a stretch redrawn in one tile asks for that tile alone", () => {
  // a lake 2 km across, its shore looked at in two 200 m tiles; a reed bed of 80 m² cut from one of them
  const lake = { id: 'g-w01', ring: [[0, 0], [2000, 0], [2000, 2000], [0, 2000]] };
  const tiles = { 'g-w01~01': [-50, 900, 150, 1100], 'g-w01~02': [1850, 900, 2050, 1100] };
  const look = { seen: { 'g-w01': ringSignature({ geometry: { type: 'Polygon', coordinates: [lake.ring] } }) },
    tiles: Object.fromEntries(Object.entries(tiles).map(([tile, window]) => [tile, { window, seen: tileSignature(lake, window) }])) };
  const reed = { ...lake, ring: [[0, 0], [2000, 0], [2000, 2000], [0, 2000], [0, 1010], [8, 1010], [8, 1000], [0, 1000]] };
  assert.deepEqual(sheetsOwed(look, lake), [], 'as it was looked at');
  assert.deepEqual(sheetsOwed(look, reed), ['g-w01~01'], 'held whole, 80 m² of 4 km² asked for no look');
  assert.deepEqual(sheetsOwed(look, reed, tiles), ['g-w01~01']);
  const far = { ...lake, ring: [[0, 0], [2000, 0], [2000, 2000], [1000, 2000], [1000, 1990], [990, 1990], [990, 2000], [0, 2000]] };
  assert.deepEqual(sheetsOwed(look, far, tiles), [], "a stretch no tile shows is the whole sheet's, under its share");
  assert.deepEqual(sheetsOwed(look, lake, { ...tiles, 'g-w01~03': [900, -50, 1100, 150] }), ['g-w01~03'], 'a new tile is looked at');
  assert.equal(tileSignature(lake, [3000, 0, 3200, 200]), null, 'a tile off the body holds none of it');
  const before = { seen: look.seen };
  assert.deepEqual(sheetsOwed(before, lake, tiles), [], 'a look from before tiles were held saw every tile of the ring it saw');
  assert.deepEqual(sheetsOwed(before, reed, tiles), ['g-w01~01', 'g-w01~02'], '...and none of a ring it did not see');
});

test("a blind look's doubt on a shore tile is the body's, never dropped", () => {
  const ids = new Set(['angso-w15', 'angso-w07']);
  const said = verdictsByBody({ reviewer: 'r', sheets: ['angso-w15.png', 'angso-w15~01.png', 'angso-w15~02.png'],
    doubts: { 'angso-w15~02': 'a straight line through reeds', 'other-w01': 'a ring of another build' },
    cannotTell: { 'angso-w15~01': 'under trees', 'angso-w15': 'the overview', 'angso-w07': 'shade' } }, ids);
  assert.deepEqual(said.doubts, { 'angso-w15': 'On ~02: a straight line through reeds', 'other-w01': 'a ring of another build' });
  assert.deepEqual(said.cannotTell, { 'angso-w15': 'the overview | On ~01: under trees', 'angso-w07': 'shade' });
  assert.deepEqual(said.sheets, ['angso-w15.png', 'angso-w15~01.png', 'angso-w15~02.png'], 'the sheets stay as looked at');
  assert.deepEqual(secondLook(said, ids).doubts, { 'angso-w15': { reason: 'On ~02: a straight line through reeds', resolution: null, fault: null } });
});

test('a blind second look must include the required body and shore tiles on the current pictures', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'banvy-water-photos-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const files = ['tjusta-w15.png', 'bro-hof-w02~03.png'];
  for (const name of files) fs.writeFileSync(path.join(dir, name), 'sheet');
  assert.throws(() => checkBlindWaterSheets(files, { sheets: files.slice(0, 1) }, dir), /still unseen.*~03/);
  assert.throws(() => checkBlindWaterSheets(files, { sheets: [] }, dir), /must name/);
  assert.throws(() => checkBlindWaterSheets(files, { sheets: files, sheetSha256: {} }, dir), /changed since the look/);
  assert.doesNotThrow(() => checkBlindWaterSheets(files, { sheets: files }, dir));
});

test('a material local move on Tjusta W15 invalidates its old look, while a subpixel repeat keeps it', () => {
  const fixture = JSON.parse(fs.readFileSync(path.join(ROOT, 'geo_data/course-v2/tjusta/water/review-2026-12-06/w15-local-control.json')));
  const deltas = JSON.parse(inflateRawSync(Buffer.from(fixture.originalDeflatedDeltaCentimetres, 'base64')));
  const ring = [];
  let x = 0, y = 0;
  for (let i = 0; i < deltas.length; i += 2) {
    x += deltas[i]; y += deltas[i + 1]; ring.push([x / 100, y / 100]);
  }
  const changed = [...ring];
  for (const [at, removed, added] of [...fixture.candidateReplacements].reverse()) changed.splice(at, removed, ...added);
  assert.equal(ring.length, fixture.originalVertices);
  assert.equal(changed.length, fixture.candidateVertices);
  const old = { id: fixture.body, ring, islands: [] };
  const proposal = { ...old, ring: changed };
  const originalSig = ringSignature({ id: old.id, geometry: { type: 'Polygon', coordinates: [[...ring, ring[0]]] } });
  const look = { seen: { [old.id]: originalSig } };
  assert.deepEqual(sheetsOwed(look, proposal), [], 'the eight-number change alone misses the measured 1.76 m shift');
  assert.deepEqual(sheetsOwed(look, proposal, null, old), [old.id]);
  assert.deepEqual(sheetsOwed(look, old, null, old), []);
  const jitter = { ...old, ring: ring.map(([e, n]) => [e + .04, n - .02]) };
  assert.deepEqual(sheetsOwed(look, jitter, null, old), []);
  const bro = JSON.parse(fs.readFileSync(path.join(ROOT, tracedWaterPath('bro-hof'))));
  const held = bro.bodies.find(b => b.status === 'traced' && !b.parts?.length && b.ring.length < 500);
  assert.ok(held);
  assert.deepEqual(sheetsOwed(bro.look, held, null, held), [], 'unchanged Stadium/Castle ground control');
});

test("pieces of one water are seeds in another's trace at one height, never a neighbour", () => {
  const lake = [[0, 0], [20, 0], [20, 20], [0, 20]];
  const bodies = [
    { id: 'a', area: 200, seed: [[1, 1], [19, 1], [19, 9], [1, 9]] },
    { id: 'b', area: 150, seed: [[1, 11], [19, 11], [19, 19], [1, 19]] },
    { id: 'c', area: 100, seed: [[2, 2], [8, 2], [8, 8], [2, 8]] },
  ];
  const traces = new Map([
    ['a', { status: 'traced', waterMetres: 5.00, ring: lake }],
    ['b', { status: 'traced', waterMetres: 5.02, ring: lake }],
    ['c', { status: 'traced', waterMetres: 5.40, ring: lake }],
  ]);
  assert.deepEqual([...piecesOfOneWater(bodies, traces)], [['a', ['b']]], 'a pond 40 cm higher is a neighbour, not a piece');
});

test('every ground\'s traced water is looked at, its doubts answered, and drawn by every layout', () => {
  const grounds = fs.existsSync(path.join(ROOT, TRACED_WATER_DIR)) ? fs.readdirSync(path.join(ROOT, TRACED_WATER_DIR)) : [];
  for (const ground of grounds.filter(g => fs.existsSync(path.join(ROOT, tracedWaterPath(g))))) {
    assert.deepEqual(waterRecordProblems(ground), [], ground);
  }
});
