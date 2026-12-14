import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { compilePack } from '../packages/course-pack/compile-pack.mjs';
import { inflateStream, readPack } from '../packages/course-pack/lib.mjs';
import { applyTracedRock, loadTracedRock, rockRecordLooked, TRACED_ROCK_DIR, tracedRockFor, tracedRockPath } from '../packages/course-pack/traced-rock.mjs';
import { rockDecisionsOf, rockDecisionsPath, rockRecordProblems, sheetsToLookAt } from './rock-trace.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const vectorsOf = pack => JSON.parse(inflateStream(readPack(pack).sv).toString('utf8'));

function tjusta() {
  const card = JSON.parse(fs.readFileSync(path.join(ROOT, 'course-workflows/tjusta/ground.json')));
  const { slug, build } = card.routings[0];
  return { slug, model: JSON.parse(fs.readFileSync(path.join(ROOT, build, 'course-model.json'))),
    heightfields: JSON.parse(fs.readFileSync(path.join(ROOT, build, 'heightfields.json'))) };
}

const record = {
  layouts: ['g'],
  sheets: [{ id: 't0_0', signature: 'a'.repeat(64) }, { id: 't128_0', signature: 'b'.repeat(64) }],
  byLayout: { g: { areas: [{ ring: [[0, 0], [8, 0], [8, 6], [0, 6]] }, { ring: [[20, 0], [30, 0], [30, 9], [20, 9]], innerRings: [[[24, 3], [26, 3], [26, 5]]] }],
    stones: [[2, 3, 1.4, 0.9, 0.5, 0.3], [25, 7, 1, 0.8, 0.45, 1.2]] } },
};

test('a pack its ground has traced no rock for is compiled byte for byte as before', () => {
  const { slug, model, heightfields } = tjusta();
  const before = compilePack({ model, heightfields, slug });
  const traced = compilePack({ model, heightfields, slug, tracedRock: null });
  assert.ok(before.equals(traced));
  const vectors = vectorsOf(traced);
  assert.equal(vectors.rock, undefined);
  assert.deepEqual(vectors.veg, model.vegetation);
});

test("a traced layout draws its areas as its rock and carries its stones last, every other key as it was", () => {
  const { slug, model, heightfields } = tjusta();
  const traced = tracedRockFor(record, 'g');
  const plain = vectorsOf(compilePack({ model, heightfields, slug }));
  const vectors = vectorsOf(compilePack({ model, heightfields, slug, tracedRock: traced }));
  assert.deepEqual(Object.keys(vectors), [...Object.keys(plain), 'rock'], 'rock is the last key');
  assert.deepEqual(vectors.rock, { stones: record.byLayout.g.stones });
  assert.deepEqual(vectors.veg.rock, [record.byLayout.g.areas[0].ring, record.byLayout.g.areas[1]], 'a ring, or a ring with its holes');
  for (const kind of Object.keys(plain.veg).filter(k => k !== 'rock')) assert.deepEqual(vectors.veg[kind], plain.veg[kind], kind);
  for (const key of Object.keys(plain).filter(k => k !== 'veg')) assert.deepEqual(vectors[key], plain[key], key);
  assert.equal(applyTracedRock(model.vegetation, null), model.vegetation);
});

test('a record is drawn only once both looks have seen every sheet as it is', t => {
  assert.equal(rockRecordLooked(record), false, 'no look');
  const seen = Object.fromEntries(record.sheets.map(s => [s.id, s.signature]));
  assert.equal(rockRecordLooked({ ...record, look: { sheets: seen } }), false, 'no blind look');
  assert.equal(rockRecordLooked({ ...record, look: { sheets: seen }, second: { seen: { ...seen, t128_0: 'c'.repeat(64) } } }), false, 'a sheet the blind look saw otherwise');
  const looked = { ...record, look: { sheets: seen }, second: { seen } };
  assert.equal(rockRecordLooked(looked), true);
  assert.deepEqual(sheetsToLookAt({ sheets: [...record.sheets, { id: 't256_0', signature: 'd'.repeat(64) }] }, looked.look), ['t256_0'], 'a new sheet asks for a look; the others do not');

  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'banvy-rock-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const file = path.join(root, tracedRockPath('g'));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(record));
  assert.equal(loadTracedRock(root, 'g'), null, 'an unlooked record keeps the builder rock');
  fs.writeFileSync(file, JSON.stringify(looked));
  assert.deepEqual(loadTracedRock(root, 'g'), tracedRockFor(record, 'g'));
  assert.equal(loadTracedRock(root, 'other'), null, 'a layout the record does not name');
});

test("every ground's traced rock is looked at, its doubts answered, and stood by every layout's pack", () => {
  const dir = path.join(ROOT, TRACED_ROCK_DIR);
  const grounds = fs.readdirSync(dir).filter(g => fs.existsSync(path.join(ROOT, tracedRockPath(g))));
  assert.deepEqual(grounds.flatMap(ground => rockRecordProblems(ground)), [], 'every ground at once');
});

test("every ground's rock decisions say what they rule out and why, and its record traced with them", () => {
  const dir = path.join(ROOT, TRACED_ROCK_DIR);
  for (const ground of fs.readdirSync(dir).filter(g => fs.existsSync(path.join(ROOT, rockDecisionsPath(g))))) {
    const decisions = rockDecisionsOf(ground);
    const ids = (decisions.notRock ?? []).map(d => d.id);
    assert.equal(new Set(ids).size, ids.length, `${ground}: a decision id twice`);
    const file = path.join(ROOT, tracedRockPath(ground));
    if (fs.existsSync(file)) assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')).notRock ?? [], ids, `${ground}: the record was traced with other decisions; trace again`);
  }
});
