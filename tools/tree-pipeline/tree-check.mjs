/* The tree check: one blind reading that says whether a ground's trees beside play are right.

   The standard release measure since 13 December 2026 (its pass marks are TREE_CHECK_GATE in gate.mjs). It grew
   from Tjusta's tree-by-tree check of 12 December: squares cannot measure single trees where trees stand in
   small touching groups, and every fresh round of squares cost an hour and spent its ground.

   Two questions, asked tree by tree on the ground's two dated photos:

     - do the drawn trees stand?   A seeded sample of the drawn laser crowns beside play.
     - are the standing trees drawn?   Every laser crown beside play that is not drawn and that no earlier
       review has decided: a census, not a sample.

   Both kinds are shuffled together on coded sheets. A reader is not told which is which, sees no game picture
   and no other reader. Two readers a batch; a sheet settles only when both give the same verdict and at least
   one holds it with medium or high confidence. Everything else counts on neither side, and is reported.

   `--sheets DIR` draws the sheets, `--readings a.json,b.json,...` joins them and writes the result
   (`tree-check.json` in the review folder), `--apply` enters what both readers found in hold-review.json (a
   drawn tree both find gone leaves the drawing, a held crown both find standing returns), and after the
   candidates are rebuilt `--confirm` ties the result to the table it releases. One reading, and one repeat when
   it fails; after that the numbers go to the owner.

   What it cannot see: a tree the laser never separated from a neighbour or that grew after the scan, two drawn
   trees on one real crown, a wrong position or height, trees placed from other sources than the detector, trees
   further than 90 m from play, and the woods drawn by rule (judged as canopy). */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { TREE_CHECK_GATE, evaluateTreeCheck } from './gate.mjs';
import { loadRaster } from './panels.mjs';
import { drawSheet, mulberry } from './top-loss-review.mjs';
import { crownBounds } from './tree-segment-review.mjs';

export const TREE_CHECK = Object.freeze({
  minimumHeightMetres: 3,   // lower laser crowns are bushes as often as trees
  sheetsPerBatch: 48,
  seed: 20261213,
  lookFromMetres: 15,       // a held crown this tall is not returned on a reading that speaks of a small tree
  neighbourMetres: 10,      // a tree this near a corrected one may change with it when the candidates are rebuilt
});
const DRAWN = new Set(['add', 'adjust', 'retain']), HELD = new Set(['hold', 'not-placed', 'remove']);
const SETTLES = new Set(['tree', 'absent', 'not-tree']);
const VERDICTS = new Set([...SETTLES, 'standing-dead', 'unclear']), CONFIDENCE = { high: 2, medium: 1, low: 0 };
/* the candidate stage's two photo holds; any other hold (a building, a played surface, a pole) has its own rule */
const PHOTO_HOLD = /photo checks disagree|low vegetation in the/;
const SMALL = /\b(small|sapling|bush|shrub|stump|young)\b/i;
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const keyOf = row => `${row.easting.toFixed(1)}_${row.northing.toFixed(1)}`;

/**
 * Who the check is about: laser crowns of 3 m and more beside play, outside the woods drawn by rule. `decided`
 * returns an earlier review's verdict for a crown that is not drawn, or null: a decided crown is not read again.
 */
export function treeCheckPopulation(candidates, { decided = () => null, minimumHeightMetres = TREE_CHECK.minimumHeightMetres } = {}) {
  const drawn = [], held = [], earlier = {}, unreadable = [];
  let otherDrawn = 0;
  for (const tree of candidates) {
    if (tree.play !== 'near' || !(DRAWN.has(tree.decision) || HELD.has(tree.decision))) continue;
    if (tree.source !== 'detector') { if (DRAWN.has(tree.decision)) otherDrawn++; continue; }
    if (!(tree.objectHeightMetres >= minimumHeightMetres)) continue;
    if (!Array.isArray(tree.outline) || !tree.outline.length || !Number.isInteger(tree.evidence?.laser?.segmentId)) { unreadable.push({ id: tree.id, decision: tree.decision }); continue; }
    if (DRAWN.has(tree.decision)) { drawn.push(tree); continue; }
    const verdict = decided(tree);
    if (verdict) earlier[verdict] = (earlier[verdict] ?? 0) + 1; else held.push(tree);
  }
  const byId = (a, b) => a.id.localeCompare(b.id);
  return { drawn: drawn.sort(byId), held: held.sort(byId), earlier, unreadable, otherDrawn };
}

/**
 * The sheets of one reading: the seeded sample of drawn crowns and every undecided held crown, shuffled, coded.
 * A repeat reads drawn crowns the first reading did not, and only where too few are left reads some again. Each
 * reading has its own code letter, so one reading's files cannot be joined with another's key.
 */
export function selectTreeCheckSheets({ drawn, held }, { seed = TREE_CHECK.seed, already = new Set(), perBatch = TREE_CHECK.sheetsPerBatch, reading = 1 } = {}) {
  const random = mulberry(seed);
  const shuffle = list => { const a = [...list].sort((x, y) => x.id.localeCompare(y.id)); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const unread = shuffle(drawn.filter(tree => !already.has(tree.id))), readBefore = shuffle(drawn.filter(tree => already.has(tree.id)));
  const sample = [...unread, ...readBefore].slice(0, TREE_CHECK_GATE.sampleDrawn);
  const picked = shuffle([...sample.map(tree => ({ tree, role: 'drawn' })), ...held.map(tree => ({ tree, role: 'held' }))].map(x => ({ ...x, id: x.tree.id })));
  const letter = 'SUVWXYZ'[(reading - 1) % 7];
  return picked.map(({ tree, role }, index) => {
    const at = tree.evidence?.bank?.from ?? tree;
    return { code: letter + String(index + 1).padStart(3, '0'), batch: 1 + Math.floor(index / perBatch), id: tree.id, role, decision: tree.decision, reasons: [].concat(tree.reasons ?? []),
      heightMetres: tree.objectHeightMetres, radiusMetres: tree.radiusMetres, easting: at.easting, northing: at.northing, segmentId: tree.evidence.laser.segmentId, bbox: crownBounds(tree.outline) };
  });
}

/**
 * Join the readers' files with the sheet key. A reading is { verdict: tree | absent | not-tree | standing-dead |
 * unclear, confidence: high | medium | low, note }. Each batch needs exactly two different readers.
 */
export function reconcileTreeCheck(sheets, readings) {
  const byBatch = {};
  for (const file of readings) (byBatch[file.batch] ??= []).push(file);
  return sheets.map(sheet => {
    const pair = byBatch[sheet.batch] ?? [];
    if (pair.length !== TREE_CHECK_GATE.readersPerSheet || pair[0].reader === pair[1].reader) throw Error(`Batch ${sheet.batch} needs exactly two different readers`);
    const readers = pair.map(file => file.readings?.[sheet.code]);
    for (const r of readers) if (!r || !VERDICTS.has(r.verdict) || !(r.confidence in CONFIDENCE)) throw Error(`Sheet ${sheet.code}: a reader left it out or gave no usable verdict and confidence`);
    const [a, b] = readers, agree = a.verdict === b.verdict;
    const firm = Math.max(CONFIDENCE[a.confidence], CONFIDENCE[b.confidence]) >= 1;
    return { ...sheet, readers, agree, outcome: agree && firm && SETTLES.has(a.verdict) ? a.verdict : 'unsettled' };
  });
}

/** The counts the gate reads (gate.mjs evaluateTreeCheck), with the breakdown a report needs. */
export function treeCheckCounts(rows, population) {
  const tally = role => {
    const list = rows.filter(row => row.role === role), n = outcome => list.filter(row => row.outcome === outcome).length;
    return { sheets: list.length, settled: list.length - n('unsettled'), stand: n('tree'), absent: n('absent'), notTree: n('not-tree') };
  };
  return { drawnPopulation: population.drawn, drawn: tally('drawn'), held: { ...tally('held'), earlierUnsettled: population.earlier?.unclear ?? 0 },
    sheets: rows.length, readersAgree: rows.filter(row => row.agree).length };
}

/**
 * What a joined reading supports, as hold-review entries keyed as the candidate stage looks them up. A drawn
 * crown both readers find gone (or no tree) leaves; a held crown both find standing returns when only a photo
 * check held it; a held crown both find gone is entered so it is not read again. A tall held crown where a
 * reader speaks of a small tree is left for a person: drawn, it would stand at its 2021 height.
 */
export function treeCheckDecisions(rows, { lookFromMetres = TREE_CHECK.lookFromMetres } = {}) {
  const tidy = text => String(text ?? '').replace(/\s+/g, ' ').trim().replace(/[.;,]+$/, '');
  const out = { decisions: {}, removed: [], returned: [], heldGone: [], leftToOwnRule: [], needsLook: [] };
  for (const row of rows) {
    if (row.outcome === 'unsettled' || (row.role === 'drawn' && row.outcome === 'tree')) continue;
    const drawn = row.role === 'drawn', [first, second] = row.readers;
    if (!drawn && row.outcome === 'tree') {
      if (!row.reasons.length || !row.reasons.every(reason => PHOTO_HOLD.test(reason))) { out.leftToOwnRule.push({ code: row.code, id: row.id, reasons: row.reasons }); continue; }
      if (row.heightMetres >= lookFromMetres && (SMALL.test(first.note ?? '') || SMALL.test(second.note ?? ''))) { out.needsLook.push({ code: row.code, id: row.id, heightMetres: row.heightMetres, notes: [first.note, second.note] }); continue; }
    }
    const [leafOff, presence] = row.photos;
    const verdict = row.outcome === 'tree' ? 'present' : row.outcome;
    const found = { present: `a living crown at this laser crown on ${presence.date}`, absent: `no living crown where this laser crown stood on ${presence.date}`, 'not-tree': 'no tree at either date where this laser object stood' }[verdict];
    const note = `Tree check sheet ${row.code}. Two independent readers of the dated source sheet, blind to the game, to whether the tree is drawn and to each other, found ${found}: ` +
      `${tidy(first.note)}. Second reader: ${tidy(second.note)}. Upper laser cells on vegetation ${leafOff.vegetated}/${leafOff.cells} on ${leafOff.date} and ${presence.vegetated}/${presence.cells} on ${presence.date} (${presence.registration.join(' and ')} alignment).`;
    out.decisions[keyOf(row)] = { kind: drawn ? 'spot' : 'no-vegetation', verdict, easting: row.easting, northing: row.northing, sourceTreeId: row.id,
      ...(drawn ? {} : { sourceDates: row.photos.map(photo => photo.date) }), bbox: row.bbox,
      photos: row.photos.map(({ date, pixelsSha256, fieldSha256 }) => ({ date, pixelsSha256, fieldSha256 })), patchSha256: row.patchSha256, note };
    (drawn ? out.removed : verdict === 'present' ? out.returned : out.heldGone).push(row.id);
  }
  return out;
}

/**
 * Whether a rebuilt table is the read one with the check's own corrections: its drawn crowns beside play must
 * be the read ones, less those removed, plus those returned. A crown within a few metres of a corrected one may
 * differ (the candidate stage decides neighbours together). Returns the crowns that differ for no such reason,
 * and every correction the rebuilt table did not take up.
 */
export function unexplainedChanges(readDrawn, corrections, nowDrawn, { neighbourMetres = TREE_CHECK.neighbourMetres } = {}) {
  const expected = new Map(readDrawn.map(row => [row.id, row]));
  for (const id of corrections.removed) expected.delete(id);
  const now = new Map(nowDrawn.map(row => [row.id, row]));
  const moved = [...corrections.changedAt];
  const near = row => moved.some(([e, n]) => Math.hypot(row.easting - e, row.northing - n) <= neighbourMetres);
  const returned = new Set(corrections.returned), removed = new Set(corrections.removed);
  const ignored = [...corrections.removed.filter(id => now.has(id)).map(id => ({ id, change: 'still drawn although both readers found it gone' })),
    ...corrections.returned.filter(id => !now.has(id)).map(id => ({ id, change: 'still not drawn although both readers found it standing' }))];
  return [...ignored, ...[...[...expected.values()].filter(row => !now.has(row.id)).map(row => ({ id: row.id, change: 'no longer drawn', row })),
    ...[...now.values()].filter(row => !expected.has(row.id) && !returned.has(row.id) && !removed.has(row.id)).map(row => ({ id: row.id, change: 'newly drawn', row }))]
    .filter(x => !near(x.row)).map(({ id, change }) => ({ id, change }))];
}

const place = tree => ({ id: tree.id, easting: tree.easting, northing: tree.northing });
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));

/** The readings drawn in this cache, oldest first. A folder without a key is no reading. */
function readings(dir) {
  return fs.existsSync(dir) ? fs.readdirSync(dir).filter(name => /^reading-\d+$/.test(name)).map(name => Number(name.slice(8))).sort((x, y) => x - y).map(index => {
    const folder = path.join(dir, 'reading-' + index), read = name => (fs.existsSync(path.join(folder, name)) ? readJson(path.join(folder, name)) : null);
    return { index, folder, key: read('key.json'), joined: read('joined.json') };
  }).filter(reading => reading.key) : [];
}

/** The ground's recorded tree check for this round with its verdict worked out again, or null. */
function recorded(ctx) {
  const file = ctx.reviewFile('tree-check.json');
  if (!fs.existsSync(file)) return null;
  const record = readJson(file);
  return record.kind === 'tree-check' && record.groundId === ctx.groundId && record.round === ctx.round.id ? { record, gate: evaluateTreeCheck(record.result) } : null;
}

async function populationOf(ctx, candidates, decidedBy) {
  if (decidedBy) return treeCheckPopulation(candidates, { decided: decidedBy });
  const { heldVerdict, reviewedVerdict } = await import('./candidates.mjs');
  const review = name => { const file = ctx.reviewFile(name); return fs.existsSync(file) ? readJson(file) : { decisions: {} }; };
  const hold = review('hold-review.json'), felling = review('felling-review.json'), pole = review('pole-review.json');
  const decided = tree => {
    const at = tree.evidence?.bank?.from ?? tree;
    return (heldVerdict(hold, at) ?? reviewedVerdict(felling, at.easting, at.northing) ?? reviewedVerdict(pole, at.easting, at.northing))?.verdict ?? null;
  };
  return treeCheckPopulation(candidates, { decided });
}

/**
 * Enter a joined reading's agreed verdicts in hold-review.json and note in the reading what was entered. An
 * earlier review's entry at the same crown is never overwritten: where it says otherwise than the two readers,
 * the crown is listed as a conflict for a person and nothing changes. Entering twice changes nothing.
 */
function enterVerdicts(ctx, reading) {
  const holdPath = ctx.reviewFile('hold-review.json');
  const review = fs.existsSync(holdPath) ? readJson(holdPath) : { schemaVersion: 1, kind: 'tree-hold-review', groundId: ctx.groundId, decisions: {} };
  const entered = [], conflicts = [];
  for (const [key, decision] of Object.entries(reading.joined.decisions)) {
    const earlier = review.decisions[key];
    if (!earlier) review.decisions[key] = decision;
    if (!earlier || (earlier.sourceTreeId === decision.sourceTreeId && earlier.note === decision.note)) entered.push(decision);
    else conflicts.push({ id: decision.sourceTreeId, readers: decision.verdict, earlierReview: earlier.verdict });
  }
  fs.writeFileSync(holdPath, JSON.stringify(review, null, 1) + '\n');
  const byId = new Map(reading.joined.rows.map(row => [row.id, row]));
  const ids = test => entered.filter(test).map(decision => decision.sourceTreeId);
  const removed = ids(d => d.kind === 'spot'), returned = ids(d => d.kind !== 'spot' && d.verdict === 'present'), heldGone = ids(d => d.kind !== 'spot' && d.verdict !== 'present');
  const applied = { at: new Date().toISOString(), removed, returned, heldGone, conflicts, changedAt: [...removed, ...returned].map(id => [byId.get(id).easting, byId.get(id).northing]) };
  fs.writeFileSync(path.join(reading.folder, 'joined.json'), JSON.stringify({ ...reading.joined, applied }, null, 1) + '\n');
  const recordPath = ctx.reviewFile('tree-check.json');
  if (fs.existsSync(recordPath)) {
    const record = readJson(recordPath);
    record.corrections = { ...record.corrections, entered: { removed: removed.length, returned: returned.length, heldGone: heldGone.length }, conflictsWithEarlierReview: conflicts.map(c => c.id) };
    fs.writeFileSync(recordPath, JSON.stringify(record, null, 1) + '\n');
  }
  return applied;
}

const share = value => (value === null || value === undefined ? 'no figure' : (100 * value).toFixed(1) + '%');
const resultLine = gate => (gate.measured ? `drawn trees that stand ${share(gate.measured.drawnThatStand)} (${share(gate.measured.drawnThatStandAtWorst)} with every unsettled sheet counted against the drawing); ` +
  `standing trees that are drawn ${share(gate.measured.standingThatAreDrawn)} (${share(gate.measured.standingThatAreDrawnAtWorst)} with every unsettled held crown counted as standing)` : gate.reasons.join('; '));
const enteredLine = applied => `${applied.removed.length + applied.returned.length + applied.heldGone.length} verdicts entered in hold-review.json` +
  (applied.conflicts.length ? `; ${applied.conflicts.length} crowns carry an earlier review that says otherwise and are left for a person (${applied.conflicts.slice(0, 4).map(c => c.id).join(', ')}${applied.conflicts.length > 4 ? ', ...' : ''})` : '');

/** The stage: see the head of this file. `decided` replaces the review files' verdicts (tests). */
export async function prepareTreeCheck(ctx, candidates, options = {}, { decided } = {}) {
  const dir = path.join(ctx.paths.cacheDir, 'tree-check', ctx.round.id);
  const recordPath = ctx.reviewFile('tree-check.json');
  const csvPath = ctx.reviewFile('candidates.csv');
  const csv = () => ({ path: ctx.rel(csvPath), sha256: sha256(fs.readFileSync(csvPath)) });
  const all = readings(dir), last = all.at(-1) ?? null;
  const population = await populationOf(ctx, candidates, decided);
  const counts = { drawn: population.drawn.length, held: population.held.length, earlier: population.earlier, unreadable: population.unreadable.length, otherDrawn: population.otherDrawn };
  const rebuildAndConfirm = 'Rebuild the candidates, then run --only tree-check --confirm.';

  if (options.readings) {
    if (last?.joined) throw Error(`Reading ${last.key.attempt} is already joined.${last.joined.applied ? '' : ' Enter its verdicts with --only tree-check --apply.'} A further reading starts with --sheets NEW_DIR.`);
    if (!last) throw Error('No sheets wait for readings: draw them first with --sheets NEW_DIR');
    const files = options.readings.split(',').map(file => ({ file, text: fs.readFileSync(file, 'utf8') }));
    const rows = reconcileTreeCheck(last.key.sheets, files.map(f => JSON.parse(f.text)));
    const result = treeCheckCounts(rows, last.key.population), gate = evaluateTreeCheck(result), found = treeCheckDecisions(rows);
    const readingSha256 = Object.fromEntries(files.map(f => [path.basename(f.file), sha256(f.text)]));
    last.joined = { groundId: ctx.groundId, round: ctx.round.id, attempt: last.key.attempt, joinedAt: new Date().toISOString(), readingSha256, result, gate,
      found: { removed: found.removed, returned: found.returned, heldGone: found.heldGone, leftToOwnRule: found.leftToOwnRule, needsLook: found.needsLook }, decisions: found.decisions, rows };
    fs.writeFileSync(path.join(last.folder, 'joined.json'), JSON.stringify(last.joined, null, 1) + '\n');
    const nothingToEnter = !Object.keys(found.decisions).length;
    const record = { schemaVersion: 1, kind: 'tree-check', groundId: ctx.groundId, round: ctx.round.id, attempt: last.key.attempt, checkedOn: new Date().toISOString().slice(0, 10),
      gate: { id: TREE_CHECK_GATE.id, drawnThatStand: TREE_CHECK_GATE.drawnThatStand, standingThatAreDrawn: TREE_CHECK_GATE.standingThatAreDrawn, status: gate.status, reasons: gate.reasons, measured: gate.measured },
      sources: last.key.sources, population: last.key.population, sample: { seed: last.key.seed, sheets: rows.length, batches: new Set(rows.map(row => row.batch)).size, keySha256: sha256(fs.readFileSync(path.join(last.folder, 'key.json'))) },
      readings: readingSha256, result,
      corrections: { found: { removed: found.removed.length, returned: found.returned.length, heldGone: found.heldGone.length }, leftToOwnRule: found.leftToOwnRule.map(x => x.id), needsLook: found.needsLook.map(x => x.id) },
      table: { read: last.key.table, released: nothingToEnter && csv().sha256 === last.key.table.sha256 ? csv() : null } };
    fs.writeFileSync(recordPath, JSON.stringify(record, null, 1) + '\n');
    const applied = options.apply && !nothingToEnter ? enterVerdicts(ctx, last) : null;
    const enter = applied ? `${enteredLine(applied)}. ` : nothingToEnter ? '' : 'Enter what both readers found with --only tree-check --apply. ';
    const next = gate.status === 'PASS' ? (record.table.released ? 'Nothing to enter: the result stands for the candidates as they are.' : enter + rebuildAndConfirm)
      : last.key.attempt < TREE_CHECK_GATE.attempts ? `It did not pass. ${enter}Rebuild the candidates and read once more with --sheets NEW_DIR: one repeat.`
        : `It did not pass on the repeat. ${enter}No further reading: take these numbers to the owner.`;
    return { status: gate.status === 'PASS' ? 'done' : 'stop', message: `TREE CHECK ${gate.status} (reading ${last.key.attempt} of ${TREE_CHECK_GATE.attempts}): ${resultLine(gate)}. ` +
      `${rows.length} sheets, the readers agree on ${result.readersAgree}. Both readers find ${found.removed.length} drawn trees gone and ${found.returned.length} held crowns standing` +
      `${found.leftToOwnRule.length ? `; ${found.leftToOwnRule.length} standing crowns are held by another rule and stay with it` : ''}${found.needsLook.length ? `; ${found.needsLook.length} tall held crowns need a person's look (a reader saw a small tree)` : ''}. ` +
      `Record: ${ctx.rel(recordPath)}. ${next}` };
  }

  if (options.apply) {
    if (!last?.joined) throw Error('No joined reading to enter: join the readings first with --readings a.json,b.json,...');
    const applied = enterVerdicts(ctx, last);
    return { status: 'done', message: `${enteredLine(applied)}. ${rebuildAndConfirm}` };
  }

  if (options.confirm) {
    if (!last?.joined) throw Error('No joined reading to confirm: join the readings first with --readings');
    if (Object.keys(last.joined.decisions).length && !last.joined.applied) return { status: 'stop', message: 'The reading\'s agreed verdicts are not entered yet: run --only tree-check --apply, rebuild the candidates, then --confirm.' };
    const corrections = last.joined.applied ?? { removed: [], returned: [], changedAt: [] };
    const changes = unexplainedChanges(last.key.drawn, corrections, population.drawn.map(place));
    if (changes.length) return { status: 'stop', message: `The candidates differ from the read table by more than the check's own corrections: ${changes.length} crowns beside play (${changes.slice(0, 6).map(c => c.id + ' ' + c.change).join(', ')}${changes.length > 6 ? ', ...' : ''}). The result is not tied to this table; a changed ground needs its own reading.` };
    const record = readJson(recordPath);
    record.table.released = csv();
    fs.writeFileSync(recordPath, JSON.stringify(record, null, 1) + '\n');
    return { status: 'done', message: `The tree check of ${record.checkedOn} (${evaluateTreeCheck(record.result).status}) is tied to ${record.table.released.path} as rebuilt: the read table with its own corrections. Record: ${ctx.rel(recordPath)}.` };
  }

  const stored = recorded(ctx);
  const state = last && !last.joined ? `Reading ${last.key.attempt}'s sheets wait for their readings (--readings a.json,b.json,...).`
    : last?.joined ? `Last reading: ${evaluateTreeCheck(last.joined.result).status} (${resultLine(evaluateTreeCheck(last.joined.result))}).`
      : stored ? `Recorded reading ${stored.record.attempt} of ${stored.record.checkedOn}: ${stored.gate.status} (${resultLine(stored.gate)}).` : 'No reading yet.';
  let message = `${counts.drawn} drawn laser crowns stand beside play and ${counts.held} not-drawn ones are undecided (${Object.entries(counts.earlier).map(([k, v]) => `${v} ${k}`).join(', ') || 'none'} decided by earlier reviews; ` +
    `${counts.unreadable} without a saved laser segment and ${counts.otherDrawn} drawn from other sources are outside the check). ${state}`;
  if (!options.sheets) return { status: 'done', message: message + ` A reading is ${Math.min(TREE_CHECK_GATE.sampleDrawn, counts.drawn) + counts.held} sheets: --only tree-check --sheets NEW_DIR.` };

  const redraw = Boolean(last && !last.joined);
  if (redraw && !options.force) throw Error(`Reading ${last.key.attempt}'s sheets are already drawn and not yet joined. Join them with --readings, or draw them again with --force.`);
  /* One reading and one repeat. The record in the review folder counts them, so another checkout or an emptied
     cache cannot start over; the cache only says which drawn trees the first reading read. */
  const before = redraw ? all.at(-2) ?? null : last;
  const known = stored ? { attempt: stored.record.attempt ?? 1, failed: stored.gate.status === 'FAIL', gate: stored.gate }
    : before?.joined ? { attempt: before.key.attempt ?? 1, failed: evaluateTreeCheck(before.joined.result).status === 'FAIL', gate: evaluateTreeCheck(before.joined.result) } : null;
  const attempt = known?.failed ? known.attempt + 1 : 1;
  if (attempt > TREE_CHECK_GATE.attempts) return { status: 'stop', message: `The tree check was read ${TREE_CHECK_GATE.attempts} times on this round and did not pass (${resultLine(known.gate)}). No further reading: take the numbers to the owner.` };
  const out = path.resolve(options.sheets);
  if (fs.existsSync(out) && fs.readdirSync(out).length) throw Error('The sheet folder must be new or empty, so nothing but sheets reaches a reader: ' + out);
  const index = redraw ? last.index : (last?.index ?? 0) + 1;
  const seed = options.seed ? Number(options.seed) : TREE_CHECK.seed + index - 1;
  const already = new Set(attempt > 1 && before?.joined ? before.key.sheets.filter(sheet => sheet.role === 'drawn').map(sheet => sheet.id) : []);
  const sheets = selectTreeCheckSheets(population, { seed, already, reading: index });
  const byId = new Map(candidates.map(tree => [tree.id, tree]));
  const raster = loadRaster(ctx, 'residual-chm-050'), labels = loadRaster(ctx, 'detector-labels-050');
  for (const sheet of sheets) {
    const folder = path.join(out, 'batch-' + sheet.batch);
    fs.mkdirSync(folder, { recursive: true });
    const { png, rows, patchSha256 } = drawSheet(ctx, raster, labels, byId.get(sheet.id), sheet, { size: true });
    fs.writeFileSync(path.join(folder, sheet.code + '.png'), png);
    Object.assign(sheet, { photos: rows, patchSha256, sheetSha256: sha256(png) });
  }
  const folder = path.join(dir, 'reading-' + index);
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, 'key.json'), JSON.stringify({ groundId: ctx.groundId, round: ctx.round.id, attempt, made: new Date().toISOString(), seed,
    sources: { laser: ctx.config.laser.capturedOn, leafOff: ctx.leafOff.date, presence: ctx.presence.date }, table: csv(), population: counts, drawn: population.drawn.map(place), sheets }, null, 1) + '\n');
  const batches = new Set(sheets.map(sheet => sheet.batch)).size;
  message += ` Reading ${attempt} of ${TREE_CHECK_GATE.attempts}: ${sheets.length} coded sheets (${sheets.filter(x => x.role === 'drawn').length} drawn, ${sheets.filter(x => x.role === 'held').length} not drawn) in ${batches} batches under ${out}. ` +
    `Give each batch folder to two tree-reader agents that see nothing else; the key stays in ${ctx.rel(path.join(folder, 'key.json'))}.`;
  return { status: 'done', message };
}

/**
 * The recorded tree check as a release measure, or null when there is none: it admits only when its own counts
 * pass (never a stored status), it was read on this ground and round, and it is tied to the candidate table as
 * it stands in the review folder.
 */
export function treeCheckAdmission(ctx) {
  const file = ctx.reviewFile('tree-check.json'), csvPath = ctx.reviewFile('candidates.csv');
  if (!fs.existsSync(file)) return null;
  const record = readJson(file);
  const gate = evaluateTreeCheck(record.result);
  const released = record.table?.released?.sha256 ?? null;
  const bound = Boolean(released) && fs.existsSync(csvPath) && sha256(fs.readFileSync(csvPath)) === released;
  const mine = record.kind === 'tree-check' && record.groundId === ctx.groundId && record.round === ctx.round.id;
  return { record: ctx.rel(file), checkedOn: record.checkedOn, attempt: record.attempt, gate, bound, allowed: mine && bound && gate.status === 'PASS',
    why: !mine ? 'it was read on another ground or round' : gate.status !== 'PASS' ? gate.reasons.join('; ') : !bound ? 'it is not tied to the candidates as they stand (rebuild, then --only tree-check --confirm)' : null };
}
