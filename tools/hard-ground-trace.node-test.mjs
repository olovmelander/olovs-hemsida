import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { applyHardGround, facilityFootprints, hardGroundDecisionsOf, hardGroundDecisionsPath, hardGroundLooked, hardGroundPath, hardGroundProblems, PROV, sheetsToLookAt, unapplied } from './hard-ground-trace.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GROUNDS = path.join(ROOT, 'geo_data/course-v2');

/* a builder's ground: two car parks, a road and a path, and a mapped yard of its own */
const builder = () => ({
  scenery: { mappedFeatures: [{ id: 'yard', kind: 'hardstanding', material: 'gravel', rings: [[[50, 50], [60, 50], [60, 60]]] }] },
  infra: {
    parking: [{ id: 'lawn-lot', ring: [[0, 0], [10, 0], [10, 10], [0, 10]] }, { id: 'far-lot', ring: [[90, 90], [99, 90], [99, 99]] }],
    roads: [{ id: 'r1', kind: 'service', line: [[0, 0], [40, 0]], surface: 'asphalt' }],
    paths: [{ id: 'p1', kind: 'footway', line: [[0, 5], [20, 5]] }],
  },
});
const layout = (shift = 0) => ({
  areas: [{ id: 'g-hard-001', material: 'gravel', rings: [[[shift, 0], [30, 0], [30, 20], [0, 20]]] }],
  parking: [{ id: 'hotel-car-park', ring: [[2, 2], [12, 2], [12, 9]], surface: 'gravel' }],
  replacedParking: ['parking:lawn-lot'],
  ways: [{ key: 'roads:r1', line: [[0, 1 + shift], [40, 1]], surface: 'gravel' }, { key: 'paths:p1', line: null, surface: 'gravel' }],
});

test('the trace is drawn as hardstanding, car parks and ways, and the builder keeps what it does not replace', () => {
  const model = builder();
  const out = applyHardGround(model, layout(), 'stamp-1');
  assert.deepEqual(out.infra.parking.map(lot => lot.id), ['far-lot', 'hotel-car-park'], 'the replaced car park goes, the other stays');
  assert.equal(out.infra.parking[1].prov, PROV);
  assert.deepEqual(out.scenery.mappedFeatures.map(f => f.id), ['yard', 'g-hard-001'], "the builder's own yard is kept");
  assert.deepEqual(out.infra.roads[0].line, [[0, 1], [40, 1]], 'a moved way takes its line');
  assert.equal(out.infra.roads[0].surface, 'gravel', 'and its read surface');
  assert.deepEqual(out.infra.paths[0].line, [[0, 5], [20, 5]], 'a way only resurfaced keeps its line');
  assert.equal(out.infra.paths[0].surface, 'gravel');
  assert.equal(out.hardGroundTrace.id, 'stamp-1');
  assert.deepEqual(model, builder(), 'the builder model passed in is not changed');
});

test('taken back, a model is its builder\'s again; applied again, or after a new trace, it starts from there', () => {
  const model = builder();
  const once = applyHardGround(model, layout(), 'stamp-1');
  assert.deepEqual(unapplied(once), model, 'every car park at its place, every line and surface as it was, no traced feature');
  assert.deepEqual(applyHardGround(once, layout(), 'stamp-1'), once, 'applying twice is applying once');
  assert.deepEqual(applyHardGround(once, layout(1), 'stamp-2'), applyHardGround(model, layout(1), 'stamp-2'), 'a new trace replaces the old one');
  const bare = builder(); delete bare.scenery.mappedFeatures;
  assert.deepEqual(unapplied(applyHardGround(bare, layout(), 's')), bare, 'a model that had no mapped features has none again');
});

test('a record is applied only once both looks have seen every sheet as it is', () => {
  const sheets = [{ id: 't0_0', signature: 'a'.repeat(64) }, { id: 't128_0', signature: 'b'.repeat(64) }];
  const seen = Object.fromEntries(sheets.map(s => [s.id, s.signature]));
  assert.equal(hardGroundLooked({ sheets }), false, 'no look');
  assert.equal(hardGroundLooked({ sheets, look: { sheets: seen } }), false, 'no blind look');
  assert.equal(hardGroundLooked({ sheets, look: { sheets: seen }, second: { seen: { ...seen, t128_0: 'c'.repeat(64) } } }), false, 'a sheet the blind look saw otherwise');
  assert.equal(hardGroundLooked({ sheets, look: { sheets: seen }, second: { seen } }), true);
  assert.deepEqual(sheetsToLookAt({ sheets: [...sheets, { id: 't256_0', signature: 'd'.repeat(64) }] }, { sheets: seen }), ['t256_0'], 'a new sheet asks for a look; the others do not');
});

const traced = fs.readdirSync(GROUNDS).filter(g => fs.existsSync(path.join(ROOT, hardGroundPath(g))));

test("every ground's traced hard ground is looked at, its doubts answered, carried by its models and drawn by every pack", () => {
  assert.deepEqual(traced.flatMap(ground => hardGroundProblems(ground)), [], 'every ground at once');
});

test("every ground's hard-ground decisions say what they decide and why, and its record was traced with them", () => {
  for (const ground of fs.readdirSync(GROUNDS).filter(g => fs.existsSync(path.join(ROOT, hardGroundDecisionsPath(g))))) {
    const decisions = hardGroundDecisionsOf(ground);
    const ids = ['zone', 'notHard', 'warmHard', 'parking'].flatMap(kind => (decisions[kind] ?? []).map(d => `${kind}:${d.id}`));
    assert.equal(new Set(ids).size, ids.length, `${ground}: a decision id twice`);
    const file = path.join(ROOT, hardGroundPath(ground));
    if (!fs.existsSync(file)) continue;
    const record = JSON.parse(fs.readFileSync(file, 'utf8'));
    for (const kind of ['zone', 'notHard', 'warmHard', 'parking']) {
      assert.deepEqual(record.decisions?.[kind] ?? [], (decisions[kind] ?? []).map(d => d.id), `${ground}: the record was traced with other ${kind} decisions; trace again`);
    }
  }
});

test("a facility site (a car park's hardstanding, a terrace) is the club's ground, never a roof; only what the campus paves is mapped already, and its car parks are the facility's", () => {
  const facilities = id => JSON.parse(fs.readFileSync(path.join(ROOT, 'apps/golf/public/models', id, 'facilities-v1.json'), 'utf8'));
  for (const id of ['angso', 'johannesberg']) {
    const record = facilities(id);
    const footprints = facilityFootprints(id, { origin: record.coordinateFrame.originWgs84 });
    const sites = record.facilities.filter(f => f.kind === 'site' && f.footprintLocal?.length >= 3).length;
    assert.equal(footprints.filter(f => !f.building).length, sites, `${id}: its sites are ground`);
    assert.equal(footprints.length, record.facilities.filter(f => f.footprintLocal?.length >= 3).length, `${id}: every facility reaches the zone`);
  }
  const angso = facilityFootprints('angso', { origin: facilities('angso').coordinateFrame.originWgs84 });
  assert.ok(angso.some(f => !f.building), "Ängsö's car parks are sites");
  /* a site's frame is not its paving: only the rings the campus paves are hard ground mapped already */
  assert.ok(angso.filter(f => !f.building).every(f => f.paved.length > 0), 'every site paves its own ground');
  assert.ok(angso.filter(f => f.building).every(f => f.paved.length === 0), 'a building paves none');
  /* the car parks the campus stands in for, which it checks at load: the trace must never replace them */
  const standsFor = facilities('angso').facilities.flatMap(f => f.sourceParkingIndices ?? []);
  assert.ok(standsFor.length > 0);
  assert.deepEqual(angso.flatMap(f => f.parking).sort(), [...standsFor].sort());
});

test("a facility record in the ground's grid is the club's too: Bro Hof's castle stands where its footprint says", () => {
  const record = JSON.parse(fs.readFileSync(path.join(ROOT, 'apps/golf/public/models/bro-hof/facilities-v1.json'), 'utf8'));
  assert.equal(record.coordinateFrame.kind, 'epsg3006-local-rh2000');
  /* the pack's frame as Bro Hof's is: metres east and south of the ground's own origin */
  const [E0, N0] = [649094.5, 6598568.5];
  const frames = { fromEN: (e, n) => [e - E0, N0 - n] };
  const footprints = facilityFootprints('bro-hof', { origin: { lat: 0, lon: 0 } }, frames);
  assert.equal(footprints.length, record.facilities.filter(f => f.footprintLocal?.length >= 3).length, 'every facility reaches the zone');
  const castle = record.facilities.findIndex(f => f.id === 'castle');
  const [x, z] = record.facilities[castle].footprintLocal[0];
  assert.deepEqual(footprints[castle].ring[0], [record.coordinateFrame.originEasting + x - E0, N0 - (record.coordinateFrame.originNorthing - z)]);
  assert.ok(footprints[castle].building, 'the castle is a building');
  const courtyard = record.facilities.findIndex(f => f.id === 'courtyard');
  assert.ok(!footprints[courtyard].building, 'its courtyard is ground, as the map reads it');
  assert.deepEqual(facilityFootprints('bro-hof', { origin: { lat: 0, lon: 0 } }), [], 'without the frames the grid record is not read');
});

test("a mapped car park is the club's only near the club: a village's in the window is not", async () => {
  const { clubZone, CLUB_PARKING_REACH } = await import('./hard-ground-trace.mjs');
  const square = (x, y, s = 10) => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];
  const club = { ring: square(0, 0), grow: 'club' };
  const near = { ring: square(30, 0), grow: 'parking' }, far = { ring: square(CLUB_PARKING_REACH + 50, 0), grow: 'parking' };
  assert.deepEqual(clubZone([club, near, far]), [club, near]);
  assert.deepEqual(clubZone([near, far]), [near, far], 'a ground with no club of its own keeps every car park, as before');
  assert.deepEqual(clubZone([{ ring: square(400, 0), grow: 'decided' }, far]), [{ ring: square(400, 0), grow: 'decided' }, far], 'a decided zone is the club too');
});
