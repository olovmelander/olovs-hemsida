/* Ängsö's felling, pole and hold reviews (review-2026-12-14, round r1), written from the verdicts read on the
   compact chips (scripts/screen-chips.mjs: 30 felling-screened crowns on 2 sheets, 149 pole-like crowns beside
   play on 7 sheets, 888 in the woodland on 37 sheets) and from one hold decided by reason.

   Who: agent-led visual review (Claude, the tree-placement subagent, 15 December 2026), on the owner's standing
   order of 13 December 2026 ("always do whats recommended"). Not a field check, not the club, not the owner.

   The hold decided by reason. Ängsö's only leaf-on photo newer than the laser (21C036, 20 March 2021) is the
   11 May 2023 flight, when the oaks, ashes and alders that make most of the ground's crowns are still leafless:
   the median calibration reference crown has a vegetated share of 0.02 in it. The candidate stage holds every
   detector crown whose May 2023 disc has a vegetated share under holds' 0.15 ("roof, vehicle, heap or felled?"),
   which here is most of the ground's broadleaves. On the reference windows, a crown held for that reason alone,
   3 m or taller, whose presence score (vegetation, near-infrared texture and shade, scaled to the calibration
   reference crowns) is at or above the reference floor is a standing tree nearly always; this script measures
   the rate on the frozen reference and writes it with the decisions. Those crowns are entered `present`, labelled
   "by reason", not looked at one by one. Crowns under the floor, structure suspects, crowns on buildings, played
   surfaces or other mapped features, and crowns with any other hold stay held for the tree check's readers.

   Pole-like crowns read as trees that are also held for low May 2023 vegetation are entered `present` too: the
   same chips showed them standing.

   node geo_data/course-v2/angso/vegetation/review-2026-12-14/scripts/write-reviews.mjs
   (reads the candidate stage's cache: run it after `--stage candidates`, then rerun the candidates) */
import fs from 'node:fs';
import path from 'node:path';
import { loadGroundConfig, ROOT } from '../../../../../../tools/tree-pipeline/config.mjs';

const ctx = loadGroundConfig(ROOT, 'angso', {});
const chips = path.join(ctx.paths.reviewPanels, 'chips');
const index = name => JSON.parse(fs.readFileSync(path.join(chips, `${name}-index.json`), 'utf8'));
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));
/* one decision a line: the hold review carries some twelve thousand */
const write = (name, data) => {
  const { decisions, ...head } = data;
  const top = JSON.stringify({ ...head, decisions: {} }, null, 1).replace(/,\n "decisions": \{\}\n\}$/, '');
  const lines = Object.entries(decisions).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`);
  fs.writeFileSync(ctx.reviewFile(name), `${top},\n "decisions": {\n${lines.join(',\n')}\n }\n}\n`);
};
const reviewedAt = new Date().toISOString();
const REVIEWER = 'agent-led visual review (Claude, tree-placement subagent, 2026-12-15) of compact chips (May 2023 natural colour and April 2021 colour infrared at native 0.16 m, 16 m a chip, the laser crown circle at its base and a cross at its top displaced by the block relief); not a field check, not the club, not the owner';
const ORDER = 'owner standing order, 13 December 2026: "You shuld ask no questions, just work with whats recommended until you feel happy with johannesberg and Ängsö." and "always do whats recommended"';
const tally = decisions => Object.values(decisions).reduce((a, d) => { const k = d.kind ? `${d.kind}:${d.verdict}` : d.verdict; a[k] = (a[k] ?? 0) + 1; return a; }, {});
const expand = groups => { const out = new Map(); for (const [note, ns] of groups) for (const n of ns) out.set(n, note); return out; };

/* ---- felling screen: 30 crowns ---- */
const FELLING = {
  present: [[1, 2, 4, 5, 10, 12, 13, 14, 15, 17, 18, 20, 21], 'a crown stands in May 2023 (leafless broadleaf: branches and its own shade)'],
  structure: new Map([
    [3, 'a 2 m single return on a green: the flagstick'],
    ...[22, 23, 24, 25, 26].map(n => [n, 'a single laser return over a field or a cleared lot: no crown in either photo']),
    [28, 'dark objects in the open (vehicles or bales): no crown in either photo'],
  ]),
  absent: [[6, 7, 8, 9, 27], 'a grove by holes 5 and 6 (about E 606075-606083, N 6605022-6605047) cleared between April 2021 and May 2023: crowns and shadows in April 2021, bare ground and stumps in May 2023 (the owner confirms the list)'],
  unclear: [[11, 16, 19, 29, 30], 'the chips do not tell whether the crown still stands'],
};
const fellingVerdict = n => {
  for (const v of ['present', 'absent', 'unclear']) if (FELLING[v][0].includes(n)) return [v, FELLING[v][1]];
  if (FELLING.structure.has(n)) return ['structure', FELLING.structure.get(n)];
  throw Error(`felling chip ${n} has no verdict`);
};
const felling = { schemaVersion: 1, kind: 'felling-and-structure-review', groundId: 'angso', round: ctx.round.id, reviewedAt, reviewer: REVIEWER, standingOrder: ORDER,
  screen: 'outside closed stands: own shadow in the leaf-off photo (April 2021), none in the presence photo (May 2023), and a presence score below the reference floor',
  verdicts: { absent: 'stood when the leaf-off photo was flown and is gone: not placed (the owner confirms the list)', structure: 'the CHM object is not a tree (flagstick, vehicle, bale, single return): not placed', present: 'kept', unclear: 'held' },
  counts: {}, decisions: {} };
for (const chip of index('felling-all')) {
  const [verdict, note] = fellingVerdict(chip.n);
  felling.decisions[chip.key] = { index: chip.n, verdict, note, easting: chip.easting, northing: chip.northing, heightMetres: chip.heightMetres, play: chip.play };
}
if (Object.keys(felling.decisions).length !== 30) throw Error('expected 30 felling chips');
felling.counts = tally(felling.decisions);

/* ---- pole-like crowns: 149 beside play, 888 in the woodland ---- */
const UNCLEAR = 'the chips do not tell a narrow tree from a pole, a snag or a stem felled since the scan';
const POLES = {
  near: {
    notTree: new Map([[28, 'a utility pole: crossarm shadow, no crown'], [29, 'a lamp post by the road (white lamp head)'], [32, 'a lamp post by the road (white lamp head)'], [52, 'a post or a vehicle by the road, no crown']]),
    unclear: expand([[UNCLEAR, [4, 8, 9, 40, 50, 55, 88, 90, 93, 94, 95, 98, 100, 101, 118, 125, 128, 130]]]),
  },
  woodland: {
    notTree: expand([
      ['on a clear-felled lot with log piles: no standing crown', [67]],
      ['under a power line: the wire', [110, 116, 606, 607]],
      ['a single return over a meadow under a line: the wire', [604]],
      ['on a row of white objects by a building', [140]],
      ['on a jetty over water', [399]],
      ['a lamp post by the road', [413, 421, 478, 479, 505]],
      ['a roof edge or chimney of a house', [494, 563]],
      ['a pole on a lawn by a house (thin shadow, no crown)', [560, 561]],
      ['a flagpole on a lawn (the photo draws the pole leaning away from its foot)', [753]],
      ['a single return over a field: no crown', [575, 576, 577]],
      ['a return 44 m or more over open water', [726, 867]],
    ]),
    unclear: expand([
      ['cleared ground or a clearing with logs or brash in May 2023: felled since the scan, or a seed tree?', [389, 393, 398, 405, 407, 410, 415, 430, 431, 503, 520, 522, 570, 571, 574, 581, 589, 595, 642, 664, 806]],
      ['in a reed bed: a willow or nothing?', [626, 627, 628, 630, 634, 672, 679, 680, 681, 682, 692, 875]],
      ['by a house or a bright object: a tree or a pole?', [185, 660, 724, 745, 828]],
      ['by a power line or a fence: a tree, the wire or a pylon?', [210, 500, 567, 608, 611]],
      ['in the open with no crown seen', [408, 502, 580, 632, 700, 713, 814]],
      ['by boulders in a clearing', [365, 366]],
      ['trunks lying in May 2023: felled since the scan?', [184]],
      ['a standing dead tree', [352]],
      [UNCLEAR, [4, 17, 54, 61, 120, 133, 141, 142, 143, 171, 268, 299, 340, 344, 624]],
    ]),
  },
};
const poles = { schemaVersion: 1, kind: 'pole-review', groundId: 'angso', round: ctx.round.id, reviewedAt, reviewer: REVIEWER, standingOrder: ORDER,
  screen: 'holds.poleLike (radius under 1 m, 5 m or taller): 1,037 crowns, 149 beside play and 888 in the woodland',
  verdicts: { tree: 'placed (where no other hold holds it)', 'not-tree': 'removed / not placed', unclear: 'held' },
  counts: {}, decisions: {} };
const poleTrees = [];
for (const play of ['near', 'woodland']) {
  const { notTree, unclear } = POLES[play];
  for (const chip of index(`poles-${play}`)) {
    const verdict = notTree.has(chip.n) ? 'not-tree' : unclear.has(chip.n) ? 'unclear' : 'tree';
    const note = verdict === 'not-tree' ? notTree.get(chip.n) : verdict === 'unclear' ? unclear.get(chip.n) : 'a narrow tree standing in May 2023';
    poles.decisions[chip.key] = { index: chip.n, sheet: `poles-${play}-${String(chip.sheet).padStart(2, '0')}`, verdict, note, easting: chip.easting, northing: chip.northing, heightMetres: chip.heightMetres, radiusMetres: chip.radiusMetres, play };
    if (verdict === 'tree') poleTrees.push(chip.key);
  }
}
if (Object.keys(poles.decisions).length !== 1037) throw Error('expected 1,037 pole-like chips');
poles.counts = tally(poles.decisions);
poles.countsByPlay = Object.fromEntries(['near', 'woodland'].map(p => [p, tally(Object.fromEntries(Object.entries(poles.decisions).filter(([, d]) => d.play === p)))]));

/* ---- holds: pole-like trees held for low vegetation (looked at) and the rule by reason ---- */
const full = readJson(path.join(ctx.paths.candidates, 'candidates-full.json'));
const summary = readJson(ctx.reviewFile('candidates-summary.json'));
const floor = summary.presence.referenceFloor;
const LOW = /^low vegetation in the May 2023 crown disc \(roof, vehicle, heap or felled\?\): unreviewed$/;
const POLE = /^pole-like crown \(/;
const keyOf = (e, n) => `${e.toFixed(1)}_${n.toFixed(1)}`;
const at = row => row.evidence?.bank?.from ?? row;
/* the candidate stage's holding surfaces; a stream's band, farmland, rough or a power corridor hold no tree */
const HOLDING = new Set(['building', 'water', 'road', 'path', 'railway', 'green', 'tee', 'bunker', 'fairway', 'practice']);
/* a rebuilt table places what an earlier run released, so an entry once written is kept (a second run after a
   candidates rebuild adds what the rule now reaches and loses nothing) */
const previous = fs.existsSync(ctx.reviewFile('hold-review.json')) ? readJson(ctx.reviewFile('hold-review.json')).decisions : {};
const prior = row => { const p = at(row); return previous[keyOf(p.easting, p.northing)]?.by ?? null; };
const byReason = row => prior(row) === 'reason' || row.source === 'detector' && row.decision === 'hold' && row.reasons.length === 1 && LOW.test(row.reasons[0])
  && row.objectHeightMetres >= 3 && !row.evidence.structureSuspect && !HOLDING.has(row.evidence.surface) && !row.evidence.fellingScreen
  && (row.evidence.may2023?.presence ?? -1) >= floor;
const poleTreeSet = new Set(poleTrees);
const lookedAt = row => prior(row) === 'chips' || row.source === 'detector' && row.decision === 'hold' && row.reasons.length === 2 && row.reasons.some(r => POLE.test(r)) && row.reasons.some(r => LOW.test(r))
  && poleTreeSet.has(keyOf(row.easting, row.northing)) && !row.evidence.structureSuspect && !HOLDING.has(row.evidence.surface);

/* the rate on the frozen reference: every released crown inside a window (ambiguity boxes left out), paired one to
   one within 4 m with the window's reference crowns (scored, uncertain ground, margin or under 3 m) */
const R = p => ctx.reviewFile(p);
const reference = readJson(R('reference.geojson')).features.map(f => f.properties).filter(p => p.id && p.window);
const windows = readJson(R('reference-windows.json')).windows;
const annotations = readJson(R('reference-annotations.json')).windows;
const rate = {};
for (const win of windows) {
  const [x0, y0, x1, y1] = win.bbox;
  const boxes = (annotations.find(a => a.window === win.id)?.ambiguous ?? []).map(a => [x0 + a.box[0], y0 + a.box[1], x0 + a.box[2], y0 + a.box[3]]);
  const inside = t => t.easting >= x0 && t.easting < x1 && t.northing >= y0 && t.northing < y1 && !boxes.some(b => t.easting >= b[0] && t.easting < b[2] && t.northing >= b[1] && t.northing < b[3]);
  const detections = full.filter(t => t.source === 'detector' && t.decision !== 'merge' && inside(t));
  const crowns = reference.filter(r => r.window === win.id);
  const pairs = [];
  for (const t of detections) for (const r of crowns) { const d = Math.hypot(t.easting - r.easting, t.northing - r.northing); if (d <= 4) pairs.push([d, t, r]); }
  pairs.sort((a, b) => a[0] - b[0]);
  const usedT = new Set(), usedR = new Set(), match = new Map();
  for (const [, t, r] of pairs) if (!usedT.has(t) && !usedR.has(r)) { usedT.add(t); usedR.add(r); match.set(t, r); }
  for (const t of detections.filter(byReason)) {
    const r = match.get(t);
    const cls = !r ? 'no reference crown within 4 m' : r.zone === 'window' && r.scored ? 'a scored reference tree' : r.zone === 'margin' ? 'a reference tree in the margin' : r.zone === 'window' ? 'a reference tree under 3 m' : `a reference tree on ${r.zone} ground`;
    const role = win.role === 'calibration' ? 'calibration' : 'heldOut';
    rate[role] ??= { released: 0, standing: 0, byMatch: {} };
    rate[role].released++;
    if (r) rate[role].standing++;
    rate[role].byMatch[cls] = (rate[role].byMatch[cls] ?? 0) + 1;
  }
}

const hold = { schemaVersion: 1, kind: 'tree-hold-review', groundId: 'angso', round: ctx.round.id, reviewedAt,
  reviewer: REVIEWER + '; only the entries marked by "chips" were looked at: those marked by "reason" were decided by the rule in byReason, not one by one', standingOrder: ORDER,
  screen: 'hold-screen.json of the candidates (round r1, typed): crowns with low vegetation in the May 2023 crown disc (the candidate stage\'s no-vegetation hold); crowns on buildings are left to the tree check',
  verdicts: { present: 'a crown stands (placed)', absent: 'stood when the laser was flown, gone in the photo: not placed (the owner confirms the list)', 'not-tree': 'not placed', unclear: 'held' },
  byReason: {
    rule: `held by the candidate stage only for low vegetation in the May 2023 crown disc, a detector crown 3 m or taller, not a structure suspect, on no holding surface (a building, water, a road, path or railway, a played surface), outside the felling screen, with a presence score at or above the calibration reference floor (${floor})`,
    why: 'the 11 May 2023 photo, the only leaf-on photo newer than the March 2021 laser, shows the oaks, ashes and alders leafless: the median calibration reference crown has a vegetated share of 0.02 in it, so the no-vegetation hold catches most standing broadleaves',
    evidence: { calibration: rate.calibration ?? null, heldOutReportedOnly: rate.heldOut ?? null, note: 'measured on the frozen reference (reference.geojson) by this script, paired one to one within 4 m; the held-out windows are reported, never used to set the rule' },
    label: 'decided by reason (agent-led rule, Claude, 2026-12-15), not looked at one by one; the tree check samples the drawn trees beside play, these among them',
    standingOrder: ORDER,
  },
  counts: {}, decisions: {} };
let released = 0, looked = 0;
for (const row of full) {
  const isReason = byReason(row), isLooked = !isReason && lookedAt(row);
  if (!isReason && !isLooked) continue;
  const p = at(row);
  hold.decisions[keyOf(p.easting, p.northing)] = { kind: 'no-vegetation', verdict: 'present', by: isReason ? 'reason' : 'chips',
    ...(isReason ? {} : { note: 'looked at on the pole-like chips: a narrow tree standing in May 2023' }),
    easting: p.easting, northing: p.northing, heightMetres: row.objectHeightMetres, play: row.play };
  if (isReason) released++; else looked++;
}
const lost = Object.keys(previous).filter(k => !hold.decisions[k]);
if (lost.length) throw Error(`${lost.length} earlier hold-review entries no longer match a crown (first ${lost[0]})`);
hold.counts = tally(hold.decisions);
hold.countsBy = Object.values(hold.decisions).reduce((a, d) => { const k = `${d.by}:${d.play}`; a[k] = (a[k] ?? 0) + 1; return a; }, {});

write('felling-review.json', felling);
write('pole-review.json', poles);
write('hold-review.json', hold);
console.log(JSON.stringify({ felling: felling.counts, poles: poles.countsByPlay, hold: hold.countsBy, presenceFloor: floor, rate }, null, 1));
