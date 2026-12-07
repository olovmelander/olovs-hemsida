import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { applyTracedWater, ringKey, TRACED_WATER_DIR, tracedWaterFor, tracedWaterPath } from '../packages/course-pack/traced-water.mjs';
import { piecesOfOneWater, readRecord, requireWholeWaterTrace, sheetsOwed, tileSignature, waterRecordProblems } from './water-trace.mjs';
import { ringSignature } from '../packages/course-geo/mapping/ring-review.mjs';
import { discoveryProblems, retainSurveyAnswers, updateSurveyAnswers } from './water-survey.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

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
