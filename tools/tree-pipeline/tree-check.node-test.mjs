import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { TREE_CHECK_GATE, evaluateTreeCheck, publicationVerdict } from './gate.mjs';
import { reconcileTreeCheck, selectTreeCheckSheets, treeCheckAdmission, treeCheckCounts, treeCheckDecisions, treeCheckPopulation, unexplainedChanges } from './tree-check.mjs';

const WIDE = 'June 2025 photo checks disagree (wide-only) (roof, vehicle, heap or felled tree?)';
const tree = (n, decision, extra = {}) => ({ id: 'tree-x-' + String(n).padStart(5, '0'), decision, source: 'detector', play: 'near', objectHeightMetres: 12, radiusMetres: 2.5,
  easting: 668000.04 + 20 * n, northing: 6611000.06, outline: [[0, 0], [1, 0], [1, 1]], evidence: { laser: { segmentId: n } }, reasons: decision === 'hold' ? [WIDE] : [], ...extra });
const photo = (date, vegetated) => ({ date, pixelsSha256: 'px' + date, fieldSha256: 'f' + date, cells: 20, vegetated, registration: ['measured'] });
const said = (verdict, confidence = 'medium', note = 'note.') => ({ verdict, confidence, note });

test('tree check: the pass marks are 90% on both questions, read from the counts and nothing else', () => {
  /* Tjusta, 12 December 2026: 62 of 65 settled drawn sheets stand, 36 of 178 held crowns stand, 2,118 drawn */
  const tjusta = evaluateTreeCheck({ drawn: { sheets: 80, settled: 65, stand: 62 }, held: { sheets: 178, settled: 149, stand: 36 }, drawnPopulation: 2118 });
  assert.equal(tjusta.status, 'PASS');
  assert.deepEqual([tjusta.measured.drawnThatStand, tjusta.measured.standingThatAreDrawn, tjusta.measured.drawnThatStandAtWorst, tjusta.measured.standingThatAreDrawnAtWorst], [0.954, 0.982, 0.775, 0.969]);
  assert.deepEqual([TREE_CHECK_GATE.drawnThatStand, TREE_CHECK_GATE.standingThatAreDrawn, TREE_CHECK_GATE.sampleDrawn, TREE_CHECK_GATE.attempts], [0.9, 0.9, 80, 2]);

  const gone = evaluateTreeCheck({ drawn: { sheets: 80, settled: 70, stand: 62 }, held: { sheets: 10, settled: 10, stand: 0 }, drawnPopulation: 900 });
  assert.equal(gone.status, 'FAIL');
  assert.match(gone.reasons.join(' '), /drawn trees that stand: 0\.886 is below 0\.9/);
  const missed = evaluateTreeCheck({ drawn: { sheets: 80, settled: 80, stand: 80 }, held: { sheets: 200, settled: 200, stand: 120 }, drawnPopulation: 900 });
  assert.equal(missed.status, 'FAIL');
  assert.match(missed.reasons.join(' '), /standing trees that are drawn: 0\.882 is below 0\.9/);
  assert.match(evaluateTreeCheck({ drawn: { sheets: 80, settled: 20, stand: 20 }, held: { sheets: 0, settled: 0, stand: 0 }, drawnPopulation: 900 }).reasons.join(' '), /settled only 20 drawn trees; at least 30/);
  assert.match(evaluateTreeCheck({ drawn: { sheets: 40, settled: 40, stand: 40 }, held: { sheets: 0, settled: 0, stand: 0 }, drawnPopulation: 900 }).reasons.join(' '), /only 40 drawn trees were read; 80 are needed/);
  assert.equal(evaluateTreeCheck({ drawn: { sheets: 12, settled: 10, stand: 10 }, held: { sheets: 3, settled: 3, stand: 0 }, drawnPopulation: 12 }).status, 'PASS', 'a small ground reads every drawn tree');
  assert.equal(evaluateTreeCheck({ status: 'PASS', drawn: { sheets: 80 } }).status, 'FAIL', 'a stored status is never read');
  assert.equal(evaluateTreeCheck(null).status, 'FAIL');
  /* an unsettled held crown, now or in an earlier review, counts as standing in the cautious figure only */
  const cautious = evaluateTreeCheck({ drawn: { sheets: 80, settled: 80, stand: 80 }, held: { sheets: 20, settled: 10, stand: 0, earlierUnsettled: 10 }, drawnPopulation: 180 });
  assert.deepEqual([cautious.status, cautious.measured.standingThatAreDrawn, cautious.measured.standingThatAreDrawnAtWorst], ['PASS', 1, 0.9]);
});

test('tree check: who is read, and a sample that says nothing about which sheet is which', () => {
  const candidates = [
    ...Array.from({ length: 120 }, (_, i) => tree(i, 'add')),
    ...Array.from({ length: 30 }, (_, i) => tree(200 + i, 'hold')),
    tree(300, 'hold'), tree(301, 'hold'),                                   // decided by an earlier review
    tree(400, 'stand'), tree(401, 'merge'),                                 // a wood drawn by rule is judged as canopy
    tree(402, 'add', { play: 'woodland' }), tree(403, 'add', { objectHeightMetres: 2.4 }),
    tree(404, 'add', { source: 'sparse-laser-recovery' }), tree(405, 'add', { evidence: {} }),
  ];
  const decided = t => ({ 'tree-x-00300': 'absent', 'tree-x-00301': 'unclear' })[t.id] ?? null;
  const population = treeCheckPopulation(candidates, { decided });
  assert.deepEqual([population.drawn.length, population.held.length, population.earlier, population.unreadable.map(t => t.id), population.otherDrawn], [120, 30, { absent: 1, unclear: 1 }, ['tree-x-00405'], 1]);

  const sheets = selectTreeCheckSheets(population, { seed: 7 });
  assert.deepEqual([sheets.length, sheets.filter(s => s.role === 'drawn').length, sheets.filter(s => s.role === 'held').length], [110, 80, 30], 'eighty drawn by seed, and every undecided held crown');
  assert.deepEqual(selectTreeCheckSheets(population, { seed: 7 }).map(s => s.id), sheets.map(s => s.id), 'the same seed draws the same sheets');
  assert.notDeepEqual(selectTreeCheckSheets(population, { seed: 8 }).map(s => s.id), sheets.map(s => s.id));
  assert.equal(new Set(sheets.map(s => s.code)).size, sheets.length);
  assert.deepEqual([...new Set(sheets.map(s => s.batch))], [1, 2, 3], 'forty-eight sheets a batch');
  const firstHalf = sheets.slice(0, 55).filter(s => s.role === 'held').length;
  assert.ok(firstHalf > 5 && firstHalf < 25, 'held and drawn sheets are shuffled together');
  /* a repeat reads drawn trees the first reading did not */
  const again = selectTreeCheckSheets(population, { seed: 8, already: new Set(sheets.filter(s => s.role === 'drawn').map(s => s.id)) });
  const read = new Set(sheets.filter(s => s.role === 'drawn').map(s => s.id));
  assert.deepEqual([again.filter(s => s.role === 'drawn').length, again.filter(s => s.role === 'drawn' && read.has(s.id)).length], [40, 0]);
});

test('tree check: only what both readers find counts, and only that is entered', () => {
  const population = treeCheckPopulation([...Array.from({ length: 6 }, (_, i) => tree(i, 'add')), ...Array.from({ length: 6 }, (_, i) => tree(100 + i, 'hold')),
    tree(106, 'hold', { reasons: ['position on a mapped building'] }), tree(107, 'hold', { objectHeightMetres: 19 })]);
  const sheets = selectTreeCheckSheets(population, { seed: 3 }).map(s => ({ ...s, patchSha256: 'patch', photos: [photo('2021-04-18', 20), photo('2025-06-14', 3)] }));
  const of = id => sheets.find(s => s.id === 'tree-x-' + String(id).padStart(5, '0'));
  const first = { [of(0).code]: said('tree', 'high'), [of(1).code]: said('absent', 'high', 'Bare soil at the mark.'), [of(2).code]: said('not-tree'), [of(3).code]: said('absent', 'low'),
    [of(4).code]: said('standing-dead', 'high'), [of(5).code]: said('tree', 'high'),
    [of(100).code]: said('tree', 'high', 'Round leafy crown.'), [of(101).code]: said('absent'), [of(102).code]: said('not-tree', 'high'), [of(103).code]: said('unclear', 'low'), [of(104).code]: said('tree'), [of(105).code]: said('tree', 'low'),
    [of(106).code]: said('tree', 'high'), [of(107).code]: said('tree', 'high', 'A small tree of a few metres at the ring.') };
  const second = { ...first, [of(1).code]: said('absent', 'low', 'Logs.'), [of(5).code]: said('absent', 'high'), [of(104).code]: said('absent') };
  const file = (reader, calls) => ({ batch: 1, reader, readings: calls });
  const rows = reconcileTreeCheck(sheets, [file('one', first), file('two', second)]);
  const outcome = id => rows.find(r => r.id === of(id).id).outcome;
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(outcome), ['tree', 'absent', 'not-tree', 'unsettled', 'unsettled', 'unsettled'], 'two low confidences, dead wood and a split settle nothing');
  assert.deepEqual([100, 101, 102, 103, 104, 105, 106, 107].map(outcome), ['tree', 'absent', 'not-tree', 'unsettled', 'unsettled', 'unsettled', 'tree', 'tree']);
  assert.throws(() => reconcileTreeCheck(sheets, [file('one', first), file('one', second)]), /two different readers/);
  assert.throws(() => reconcileTreeCheck(sheets, [file('one', first)]), /two different readers/);
  assert.throws(() => reconcileTreeCheck(sheets, [file('one', first), file('two', { ...second, [of(0).code]: said('perhaps') })]), /no usable verdict/);

  const counts = treeCheckCounts(rows, { drawn: 600, earlier: { unclear: 2 } });
  assert.deepEqual(counts.drawn, { sheets: 6, settled: 3, stand: 1, absent: 1, notTree: 1 });
  assert.deepEqual(counts.held, { sheets: 8, settled: 5, stand: 3, absent: 1, notTree: 1, earlierUnsettled: 2 });
  assert.deepEqual([counts.drawnPopulation, counts.sheets, counts.readersAgree], [600, 14, 12]);

  const found = treeCheckDecisions(rows);
  assert.deepEqual([found.removed, found.returned, found.heldGone].map(ids => ids.map(id => Number(id.slice(-3))).sort((a, b) => a - b)), [[1, 2], [100], [101, 102]]);
  assert.deepEqual(found.leftToOwnRule.map(x => x.id), [of(106).id], 'a crown on a building keeps its own rule');
  assert.deepEqual(found.needsLook.map(x => x.id), [of(107).id], 'a tall crown where a reader saw a small tree is left for a person');
  assert.equal(Object.keys(found.decisions).length, 5);
  const removal = found.decisions[`${of(1).easting.toFixed(1)}_${of(1).northing.toFixed(1)}`], back = found.decisions[`${of(100).easting.toFixed(1)}_${of(100).northing.toFixed(1)}`];
  assert.deepEqual([removal.kind, removal.verdict, removal.sourceTreeId, removal.patchSha256], ['spot', 'absent', of(1).id, 'patch']);
  assert.match(removal.note, /^Tree check sheet S\d+\. .*Bare soil at the mark\. Second reader: Logs\. Upper laser cells on vegetation 20\/20 on 2021-04-18 and 3\/20 on 2025-06-14/);
  assert.deepEqual([back.kind, back.verdict, back.sourceDates], ['no-vegetation', 'present', ['2021-04-18', '2025-06-14']]);
  assert.deepEqual(back.photos, [{ date: '2021-04-18', pixelsSha256: 'px2021-04-18', fieldSha256: 'f2021-04-18' }, { date: '2025-06-14', pixelsSha256: 'px2025-06-14', fieldSha256: 'f2025-06-14' }]);
});

test('tree check: a result is tied to the read table with its own corrections, and to nothing else', () => {
  const at = n => ({ id: 'tree-x-' + n, easting: 668000 + 20 * n, northing: 6611000 });
  const read = [1, 2, 3, 4, 5].map(at);
  const corrections = { removed: ['tree-x-2'], returned: ['tree-x-9'], changedAt: [[668040, 6611000], [668180, 6611000]] };
  assert.deepEqual(unexplainedChanges(read, corrections, [1, 3, 4, 5, 9].map(at)), []);
  assert.deepEqual(unexplainedChanges(read, corrections, [1, 2, 3, 4, 5, 9].map(at)), [], 'the removed crown still drawn is the candidate stage keeping it for a reason of its own beside the correction');
  assert.deepEqual(unexplainedChanges(read, corrections, [...[1, 3, 4, 5, 9].map(at), { id: 'tree-x-new', easting: 668046, northing: 6611003 }]), [], 'a neighbour of a corrected crown may change with it');
  assert.deepEqual(unexplainedChanges(read, corrections, [...[1, 3, 5, 9].map(at), at(30)]), [{ id: 'tree-x-4', change: 'no longer drawn' }, { id: 'tree-x-30', change: 'newly drawn' }]);
});

test('tree check: it releases only its own ground, round and candidate table, and never over the owner', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tree-check-'));
  try {
    const csv = path.join(dir, 'candidates.csv'), file = path.join(dir, 'tree-check.json');
    fs.writeFileSync(csv, 'id,decision\n');
    const sha = createHash('sha256').update(fs.readFileSync(csv)).digest('hex');
    const ctx = { groundId: 'x', round: { id: 'r1' }, reviewFile: name => path.join(dir, name), rel: f => path.basename(f) };
    assert.equal(treeCheckAdmission(ctx), null);
    const pass = { drawn: { sheets: 80, settled: 70, stand: 68 }, held: { sheets: 40, settled: 40, stand: 5 }, drawnPopulation: 900 };
    const write = (over = {}) => fs.writeFileSync(file, JSON.stringify({ kind: 'tree-check', groundId: 'x', round: 'r1', attempt: 1, checkedOn: '2026-12-13', result: pass, table: { released: { path: 'candidates.csv', sha256: sha } }, ...over }));
    write();
    assert.deepEqual([treeCheckAdmission(ctx).allowed, treeCheckAdmission(ctx).gate.measured.drawnThatStand], [true, 0.971]);
    write({ table: { released: null } });
    assert.deepEqual([treeCheckAdmission(ctx).allowed, treeCheckAdmission(ctx).why], [false, 'it is not tied to the candidates as they stand (rebuild, then --only tree-check --confirm)']);
    write({ round: 'r0' });
    assert.equal(treeCheckAdmission(ctx).allowed, false);
    write({ gate: { status: 'PASS' }, result: { ...pass, drawn: { sheets: 80, settled: 70, stand: 50 } } });
    assert.equal(treeCheckAdmission(ctx).allowed, false, 'the counts decide, never a stored status');
    write();
    fs.writeFileSync(csv, 'id,decision\ntree-x-1,add\n');
    assert.equal(treeCheckAdmission(ctx).allowed, false, 'a changed candidate table is not released by an older reading');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  /* the held-out gate's own verdict is unchanged by any of this */
  const failed = { gate: 'held-out-precision-recall', status: 'FAIL', reasons: ['recall 0.7 is below 0.9'] };
  assert.equal(publicationVerdict(failed, null, null).allowed, false);
});
