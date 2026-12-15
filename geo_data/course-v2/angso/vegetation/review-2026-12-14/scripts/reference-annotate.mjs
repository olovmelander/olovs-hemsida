/* Writes Ängsö's reference-annotations (review-2026-12-14, round r1) from the drafts of
   tools/tree-pipeline/photo/reference-draft.mjs and the interpreter's decisions below. Agent-led
   interpretation (Claude, 2026-12-15), not a survey. The windows that could not be interpreted were moved to
   `dropped` in reference-windows.json (with their reasons) before this file was written, and replaced by the
   draw's reserves in its order. Run from the repository root after the drafts exist in the cache:
   node geo_data/course-v2/angso/vegetation/review-2026-12-14/scripts/reference-annotate.mjs
   Bro Hof's scripts/reference-annotate.mjs (review-2026-11-24) is the template. */
import fs from 'node:fs';
import path from 'node:path';

const DIR = 'geo_data/course-v2/angso/vegetation/review-2026-12-14';
const P = 'angsobuild/cache/trees-2026-12-14/reference-panels';
const MASS = 'a joined leafless broadleaf mass whose crowns neither the laser nor the photos separate';
const BAND = 'the closed leafless broadleaf canopy at the wood\'s edge: tops joined in the laser, crowns separate in neither photo';
const THICKET = 'low scrub (3-5 m) whose crowns neither the laser nor the photos separate: a bush or a young tree, not decidable';
const SECOND = 'a second top 3.5-5 m from a taller one in one leafless broadleaf crown: one tree or two, not decidable';
const ROOF = 'a holiday cottage roof or a garden shrub at roof height (2-3.5 m) in both photos, not a tree';

/* per window: keep = draft crowns kept as drafted; crowns = drafts joined into one crown (at = its centre, metres from
   the window's SW corner); extra = a crown the photos show with no draft of its own (placed by `at`); amb = ambiguity
   boxes; ambLabels = a 3 m box round a draft; reject = drafts that are not trees; type = { label: [type, reason] }.
   default 'keep' keeps every inside draft not named and not inside an ambiguity box. */
const SPEC = {
  /* calibration */
  'C03-h13-edge': { default: 'keep',
    ambLabels: { D14: 'a 16 m top between D9 and D18 inside their leafless crowns: crown or bough, not decidable', D16: 'a 9 m top under the canopy of D15 and D20: understorey or bough, not decidable' } },
  'C04-h1-edge': { default: 'keep',
    crowns: [
      { at: [32.5, 19.5], labels: ['D26', 'D28', 'D30'], type: 'broadleaf', note: 'one round leafless crown in the April photo' },
      { at: [15.2, 29.8], labels: ['D21', 'D22', 'D23'], type: 'broadleaf', note: 'one leafless crown in the April photo; the April share at D21 and D23 reads the lawn under it' },
    ],
    reject: { D29: 'a small building roof (red in natural colour), 2.5 m' },
    ambLabels: { D12: THICKET, D15: THICKET, D17: THICKET, D16: 'a 4.4 m top in the open: a shrub or a young tree, not decidable' },
    type: { D14: ['conifer', 'a small conifer, red in the April colour infrared'], D18: ['conifer', 'a small conifer, red in the April colour infrared'] } },
  'C05-h4-edge': { default: 'keep',
    keep: ['D3', 'D7', 'D23'],
    amb: [[[14, 4, 40, 38], MASS]] },
  'C06-h15-group': { default: 'keep',
    amb: [[[19, 8, 40, 30], 'low leafless thicket along the stream (3-9 m) whose crowns neither the laser nor the photos separate']],
    type: { D19: ['conifer', 'red in the April colour infrared'] } },
  'C08-h1-group': { default: 'keep',
    crowns: [
      { at: [36, 26.5], labels: ['D2', 'D3', 'D4'], type: 'broadleaf', note: 'one leafless crown in the April photo' },
      { at: [30, 12.5], labels: ['D6', 'D7', 'D8', 'D9'], type: 'broadleaf', note: 'one leafless crown in the April photo' },
    ] },
  'C09-h16-isolated': { default: 'keep',
    type: { D12: ['conifer', 'red in the April colour infrared'], D13: ['conifer', 'red in the April colour infrared'] } },
  'C10-h1-isolated': { default: 'keep',
    keep: ['D24', 'D29'],
    reject: { D5: ROOF, D6: ROOF, D7: ROOF, D8: ROOF, D9: ROOF, D10: ROOF, D11: ROOF, D12: ROOF, D13: ROOF, D14: ROOF, D16: ROOF, D18: ROOF, D20: ROOF, D21: ROOF, D30: 'a caravan roof (2.5 m), not a tree' },
    ambLabels: { D28: 'a 13.9 m shoulder 4.5 m west of the 18 m top D29: a second tree or a bough, not decidable' },
    type: { D29: ['unknown', 'the April photo shows the crown over its own shadow; type not decided'] } },
  'C11-h1-isolated': { default: 'keep',
    keep: ['D16', 'D18'],
    amb: [[[-1, 30, 41, 41], THICKET], [[27, 12, 41, 23], THICKET]],
    ambLabels: { D14: THICKET, D17: THICKET, D19: THICKET, D20: THICKET },
    type: { D16: ['conifer', 'red in the April colour infrared'], D18: ['conifer', 'red in the April colour infrared'] } },
  'C12-h13-wood-closed': { default: 'keep',
    type: { D28: ['broadleaf', 'a leafless crown among the spruces in the April photo'] } },
  'C13-h16-wood-edge': { default: 'keep',
    keep: ['D16', 'D17', 'D20', 'D21'],
    amb: [[[-1, 21, 16, 38], MASS]],
    type: { D16: ['conifer', 'red in the April colour infrared'] } },
  'C14-h2-closed': { default: 'keep',
    ambLabels: { D6: 'a 7.5 m top 3.4 m from the 12.8 m top D7 on one lobe: one tree or two, not decidable', D17: SECOND, D18: SECOND, D22: SECOND } },
  'C15-h15-closed': { default: 'keep',
    ambLabels: { D8: SECOND, D10: SECOND, D18: SECOND, D20: SECOND, D24: SECOND, D25: SECOND } },
  'C16-h1-group': { default: 'keep',
    extra: [{ at: [34, 35], type: 'conifer', stratum: 'edge', note: 'a small conifer red in the colour infrared of both photos (drawn at about E 36, N 34 on them, the block\'s relief displacement taken off), standing beside the leafless crown of the 14 m top D7 with no laser top of its own' }],
    ambLabels: { D13: SECOND, D36: 'a 3.9 m top 3.6 m from D34 under its crown: a bush or a bough, not decidable' } },
  /* evaluation */
  'H01-h6-closed': { default: 'keep' },
  'H03-h8-closed': { default: 'keep',
    crowns: [{ at: [22.5, 9.5], labels: ['D4', 'D5'], type: 'broadleaf', note: 'one leafless crown in the April photo' }],
    type: { D7: ['conifer', 'a spruce, red in the April colour infrared'], D8: ['conifer', 'a spruce, red in the April colour infrared'], D9: ['conifer', 'a spruce, red in the April colour infrared'] } },
  'H04-h18-edge': { default: 'keep',
    crowns: [
      { at: [11, 28.5], labels: ['D24', 'D25'], type: 'unknown', note: 'one crown on one laser lobe' },
      { at: [18.8, 15.5], labels: ['D39', 'D40'], type: 'conifer', note: 'one conifer crown, red in the April colour infrared' },
      { at: [27.3, 9.3], labels: ['D46', 'D48'], type: 'unknown', note: 'one crown on one laser lobe' },
      { at: [30.3, 21.3], labels: ['D30', 'D33'], type: 'broadleaf', note: 'one leafless crown in the April photo' },
      { at: [26.5, 36.5], labels: ['D16', 'D19'], type: 'broadleaf', note: 'one leafless crown in the April photo' },
    ],
    ambLabels: { D31: 'a 7.9 m top at the edge of the leafless mass: crown or bough, not decidable', D21: 'a 5.8 m top under the canopy: understorey, not decidable', D51: 'a 5.2 m top in the open: a shrub or a young tree, not decidable' },
    type: { D47: ['conifer', 'red in the April colour infrared'], D18: ['conifer', 'red in the April colour infrared'], D28: ['conifer', 'red in the April colour infrared'] } },
  'H05-h8-edge': { default: 'keep',
    crowns: [{ at: [25.5, 38.3], labels: ['D7', 'D9'], type: 'broadleaf', note: 'one leafless crown in the April photo' }],
    type: { D8: ['conifer', 'red in the April colour infrared'], D11: ['conifer', 'red in the April colour infrared'], D14: ['conifer', 'red in the April colour infrared'] } },
  'H06-h11-edge': { default: 'keep',
    crowns: [{ at: [3.8, 7.8], labels: ['D40', 'D41'], type: 'unknown', note: 'one crown at the corner of the leafless mass over the green\'s apron; the April share reads the grass under it' }],
    ambLabels: { D10: SECOND, D20: SECOND, D36: SECOND, D38: SECOND },
    type: { D16: ['conifer', 'red in the April colour infrared'] } },
  'H07-h11-edge': { default: 'keep',
    amb: [[[-1, 24, 41, 41], BAND]],
    ambLabels: { D30: SECOND, D32: SECOND, D34: SECOND, D37: SECOND, D46: SECOND, D41: SECOND, D49: SECOND, D53: SECOND } },
  'H08-h18-group': { default: 'keep',
    ambLabels: { D11: 'a 24.6 m top 4 m from the 25.1 m top D13 in one large leafless crown: one tree or two, not decidable', D12: SECOND, D14: SECOND, D17: SECOND, D5: SECOND },
    type: { D4: ['conifer', 'red in the April colour infrared'] } },
  'H09-h11-group': { default: 'keep',
    ambLabels: { D7: 'a top 3.6 m from D6 in one leafless row: one tree or two, not decidable', D8: 'a 12.8 m top 4 m from D6 under the row\'s crowns: one tree or two, not decidable' } },
  'H10-h5-group': { default: 'keep',
    type: {
      D4: ['unknown', 'mostly beyond the window; type not decided'],
      D5: ['unknown', 'the leafless crowns the photos show along the stream lie 8-10 m from this laser blob; the April share at the top reads the meadow, so the type is not decided'],
      D6: ['unknown', 'as D5'] } },
  'H11-h6-isolated': { default: 'keep',
    ambLabels: { D3: 'a 4.3 m top 3.5 m from D2 in one clump: one bush or two, not decidable', D9: 'a 3.4 m top 4 m from D8 in one clump: one bush or two, not decidable' } },
  'H12-h17-isolated': { default: 'keep',
    ambLabels: { D14: 'a 7.2 m top 3.6 m from D12 among thin leafless trees: one tree or two, not decidable', D18: 'a 14.8 m top 3.5 m from D17 on one laser lobe: one tree or two, not decidable' },
    type: { D7: ['unknown', 'a small crown beside a red patch in the April colour infrared; type not decided'], D8: ['conifer', 'a spruce, red in the April colour infrared'] } },
  'H13-h11-wood-closed': { default: 'keep',
    ambLabels: { D4: 'an 11.5 m top at the stand\'s edge in its own shadow on the photos: crown or bough, not decidable', D9: 'a top 2.6 m from D12 and 3.2 m from D8 on one lobe in the stand\'s shadow: one tree or two, not decidable' } },
  'H14-h11-wood-edge': { default: 'keep',
    ambLabels: { D25: SECOND, D19: 'a 7 m top between the leafless crown of D20 and the conifer D22: crown or bough, not decidable' } },
  'H15-h10-closed': { default: 'keep',
    ambLabels: { D5: SECOND, D7: SECOND, D10: SECOND, D11: SECOND, D14: SECOND } },
};

const windows = JSON.parse(fs.readFileSync(path.join(DIR, 'reference-windows.json'), 'utf8'));
for (const d of windows.dropped) if (SPEC[d.id]) throw new Error(`${d.id} is dropped and must not be annotated`);
const inBox = (x, y, boxes) => boxes.some(b => x >= b[0] && x < b[2] && y >= b[1] && y < b[3]);
const out = {
  schemaVersion: 1,
  reviewId: 'review-2026-12-14',
  round: 'r1',
  interpreter: 'agent-led interpretation (Claude, 2026-12-15) of the 0.5 m pit-free CHM (laser 21C036, 2021-03-20, leaf-off, 1.87 first returns per square metre) and the Lantmäteriet orthophotos of 2021-04-14 (leaf-off) and 2023-05-11 (presence) at their native resolution, in natural colour and colour infrared, each photo moved onto the canopy where its relief displacement could be measured; not a survey, not the club, not human approval.',
  protocol: [
    'Every window was drafted by the written grouping rule of Johannesberg\'s round 3 (tools/tree-pipeline/photo/reference-draft.mjs: a numbered apex of an over-segmenting filter within 2 m of a taller kept one, or less than 0.6 m above the dip toward a taller kept one within 3 m, is part of that crown; 3.5 m for a crown leafless in April), then each window was looked at on one sheet of six panels (CHM with the candidate numbers, the CHM heights, May 2023 natural colour and colour infrared, April 2021 natural colour and colour infrared; scripts/draft-sheets.mjs) before any detector under test ran.',
    'The windows, the matching rule (one to one within 4 m, most pairs), the 3 m scoring height and the uncertain ground of the woods rule were declared in reference-windows.json before any crown was marked. Crowns on the uncertain ground are matchable and never scored (the pipeline marks them at freeze).',
    'Ängsö is a broadleaf ground in a leaf-off scan: about two thirds of the tops are leafless in April and the presence photo is of 11 May, when the oaks and ashes are only coming into leaf. A leafless broadleaf crown is seen in the April photo as a web of branches over its own shadow; neighbouring crowns of that kind cannot be told apart in either photo. Where the laser shows two tops 3.5-5 m apart in one leafless crown, the taller is kept and the other is an ambiguity box (one tree or two, not decidable); where a whole mass or the canopy band at a wood\'s edge has no separable crowns, it is one ambiguity box, scored for no one.',
    'Conifers: drafted tops on one laser lobe that the colour infrared shows as one red crown are joined; touching spruces in the two closed conifer windows (C12, H13) match separate laser lobes and are kept as drafted: the photos show spruce tops at about that spacing but cannot confirm each one, as on the earlier grounds.',
    'Roofs, caravans and garden shrubs at roof height that the pit-free CHM keeps as canopy are rejected (C10, a holiday cottage village; C04, a small building).',
    'Type: from the April 2021 photo (a web of bare branches, or a crown red in the colour infrared) and the May 2023 photo. The draft\'s April share is read at the crown\'s displaced top and often reads the lawn or meadow under a leafless crown; such crowns are typed from what the photos show, or left unknown.',
    'Stratum: the census rule (share of CHM of at least 3 m in a 16 m square round the top) of the tallest drafted top of each crown.',
    'Windows whose crowns no source separates were dropped on their panels before any annotation was written or any detector scored, with the reason (reference-windows.json, dropped), and replaced by the draw\'s reserves in its order: closed leafless broadleaf groves and young thickets, which this sample therefore measures only where the laser\'s dips separate their crowns. The tree check (two blind readers on drawn trees beside play) is the release measure and reads them.',
  ],
  windows: [],
};
const totals = { calibration: { inside: 0, boxes: 0 }, evaluation: { inside: 0, boxes: 0 } };
for (const window of windows.windows) {
  const spec = SPEC[window.id];
  if (!spec) throw new Error(`no interpretation for ${window.id}`);
  const draft = JSON.parse(fs.readFileSync(path.join(P, `${window.id}.draft.json`), 'utf8'));
  const by = new Map(draft.crowns.map(c => [c.label, c]));
  const named = new Set();
  const get = label => { const c = by.get(label); if (!c) throw new Error(`${window.id}: no draft crown ${label}`); if (named.has(label)) throw new Error(`${window.id}: ${label} named twice`); named.add(label); return c; };
  const crowns = [], rejected = {}, ambiguous = [];
  for (const [box, reason] of spec.amb || []) ambiguous.push({ box, reason });
  for (const [label, reason] of Object.entries(spec.reject || {})) for (const n of get(label).from) rejected[String(n)] = `${reason} (draft ${label})`;
  for (const [label, reason] of Object.entries(spec.ambLabels || {})) { const [x, y] = get(label).at; ambiguous.push({ box: [x - 1.5, y - 1.5, x + 1.5, y + 1.5], reason: `${reason} (draft ${label})` }); }
  const typeOf = (label, c) => spec.type?.[label]?.[0] ?? c.type;
  const typeNote = label => (spec.type?.[label] ? `; ${spec.type[label][1]}` : '');
  for (const c of spec.crowns || []) {
    const drafts = c.labels.map(get), top = drafts.reduce((a, b) => (b.height > a.height ? b : a));
    crowns.push({ from: [...new Set(drafts.flatMap(d => d.from))].sort((a, b) => a - b), at: c.at, type: c.type, stratum: top.stratum, note: `drafts ${c.labels.join(', ')} as one crown${c.note ? `; ${c.note}` : ''}` });
  }
  for (const c of spec.extra || []) crowns.push({ at: c.at, type: c.type, stratum: c.stratum, note: `placed by hand: ${c.note}` });
  for (const label of spec.keep || []) { const c = get(label); crowns.push({ from: c.from, type: typeOf(label, c), stratum: c.stratum, note: `draft ${label} (April 2021 share ${c.aprilShare})${typeNote(label)}` }); }
  for (const c of draft.crowns) {
    if (named.has(c.label)) continue;
    const note = `draft ${c.label} (April 2021 share ${c.aprilShare})`;
    if (!c.inside) { crowns.push({ from: c.from, type: typeOf(c.label, c), stratum: c.stratum, note: `${note}, margin` }); continue; }
    if (inBox(c.at[0], c.at[1], (spec.amb || []).map(([b]) => b))) continue;
    if (spec.default === 'keep') crowns.push({ from: c.from, type: typeOf(c.label, c), stratum: c.stratum, note: `${note}${typeNote(c.label)}` });
    else ambiguous.push({ box: [c.at[0] - 1.5, c.at[1] - 1.5, c.at[0] + 1.5, c.at[1] + 1.5], reason: `a drafted top (${c.height} m) neither photo decides (draft ${c.label})` });
  }
  for (const label of Object.keys(spec.type || {})) if (!by.has(label)) throw new Error(`${window.id}: type for missing draft ${label}`);
  /* a kept crown must not sit in a box by accident: every kept inside draft is checked against the boxes */
  for (const c of crowns) {
    if (/margin$/.test(c.note) || c.at) continue;
    const label = /draft (D\d+)/.exec(c.note)?.[1];
    const d = by.get(label);
    if (d && inBox(d.at[0], d.at[1], ambiguous.map(a => a.box))) throw new Error(`${window.id}: kept ${label} lies in an ambiguity box`);
  }
  out.windows.push({ window: window.id, crowns, rejected, ambiguous });
  const inside = crowns.filter(c => !/margin$/.test(c.note)).length;
  totals[window.role].inside += inside; totals[window.role].boxes += ambiguous.length;
  console.log(window.id.padEnd(20), window.role.padEnd(11), String(inside).padStart(3), 'inside crowns', String(ambiguous.length).padStart(3), 'ambiguity boxes', Object.keys(rejected).length, 'rejected candidates');
}
console.log(JSON.stringify(totals));
fs.writeFileSync(path.join(DIR, 'reference-annotations.json'), JSON.stringify(out, null, 1) + '\n');
