import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadGroundConfig, ROOT, validateGroundConfig } from './config.mjs';
import { scoreWindows } from './benchmark.mjs';
import { uncertainInWindow, windowProblems } from './reference.mjs';
import { sha256File } from './receipts.mjs';
import { STAGES } from './stages.mjs';
import { checkWoodlandPolygon, insidePolygon } from './woodland.mjs';
import { addRegrowth, readUncertainGround, spentWoodlandPatches, UNCERTAIN_KIND } from './woods.mjs';
import { canopyCells, clearDisc, clearPolygon, closedCanopy, dropSmall, insideEdge, outlineTiles, photoCanopy, polygonArea, standingCanopy, woodsProblems } from './woods-rule.mjs';

const RULE = { canopyMetres: 3, windowHalfMetres: 8, cover: 0.75, measured: 0.9, standing: { ndviAbove: 0.12, shadowBelowOpenGround: 0.7, share: 0.66 },
  fringeMetres: 0, minimumAreaM2: 400, sliverM2: 25, tileMetres: 200, simplifyMetres: 1, keepClearMetres: 2 };
/* the first rule's fringe, fitted to the hand-drawn wood on hole 9 (7 December, before the owner's decision that evening) */
const FIRST_FRINGE = 15;

/* A 160 x 120 m ground at 0.5 m: one block of 15 m canopy from (20, 20) to (140, 100), counted from the north-west corner.
   On the photo its western part is crowns, lit and shadowed pixel by pixel; east of x = 80 it is bright bare ground. */
function ground() {
  const s = 0.5, width = 320, height = 240, values = new Float32Array(width * height);
  const grid = { minEasting: 1000, maxNorthing: 5120, width, height, sampleSpacingMetres: s };
  const data = new Uint8Array(width * height * 4);
  for (let r = 0; r < height; r++) for (let c = 0; c < width; c++) {
    const x = c * s, y = r * s, block = x >= 20 && x < 140 && y >= 20 && y < 100;
    values[r * width + c] = block ? 15 : 0;
    const lit = [50, 120, 40, 190], shade = [18, 24, 18, 18], grass = [70, 130, 60, 180], bare = [190, 180, 170, 175];
    const pixel = !block ? grass : x >= 80 ? bare : (Math.floor(x) + Math.floor(y)) % 2 ? lit : shade;
    data.set(pixel, (r * width + c) * 4);
  }
  return { grid, values, mosaic: { data, width, height, pixelMetres: s, minEasting: 1000, maxNorthing: 5120 } };
}
const OPEN = (70 + 130 + 60 + 180) / 4;
const count = mask => mask.reduce((n, v) => n + v, 0);

test('a ground states every setting of its woods rule, and Tjusta states one', () => {
  assert.deepEqual(woodsProblems(undefined), []);
  const woods = { rounds: [], rule: RULE, chosenBy: 'Ground a person named standing or logged and the wood drawn by hand, never a tree score.' };
  assert.deepEqual(woodsProblems(woods, ['r1']), []);
  assert.ok(woodsProblems({ ...woods, rounds: ['r9'] }, ['r1']).some(p => /woods\.rounds/.test(p)));
  assert.ok(woodsProblems({ ...woods, chosenBy: 'scores' }, ['r1']).some(p => /chosenBy/.test(p)));
  assert.ok(woodsProblems({ ...woods, tolerance: 1 }, ['r1']).some(p => /woods\.tolerance is not a known setting/.test(p)));
  const { fringeMetres, ...noFringe } = RULE;
  assert.ok(woodsProblems({ ...woods, rule: noFringe }, ['r1']).some(p => /fringeMetres must be stated/.test(p)));
  assert.ok(woodsProblems({ ...woods, rule: { ...RULE, standing: { ...RULE.standing, share: 1.2 } } }, ['r1']).some(p => /standing\.share/.test(p)));
  assert.ok(woodsProblems({ ...woods, rule: { ...RULE, tileMetres: 300 } }, ['r1']).some(p => /tileMetres/.test(p)));
  assert.ok(woodsProblems({ ...woods, handRead: '../elsewhere.json' }, ['r1']).some(p => /handRead/.test(p)));
  assert.deepEqual(woodsProblems({ ...woods, handRead: ['old.json', 'north/clearing.json'] }, ['r1']), []);
  for (const handRead of [[], ['old.json', '../elsewhere.json'], ['old.json', 'old.json']]) {
    assert.ok(woodsProblems({ ...woods, handRead }, ['r1']).some(p => /handRead/.test(p)));
  }
  const tjusta = loadGroundConfig(ROOT, 'tjusta');
  assert.deepEqual(tjusta.config.woods.rule, RULE);
  const bad = structuredClone(tjusta.config);
  bad.woods.rule.cover = 0.2;
  assert.ok(validateGroundConfig(bad, { groundId: 'tjusta' }).some(p => /woods\.rule\.cover/.test(p)));
});

test('the woods stage is asked for only by a round its ground names', () => {
  const woods = STAGES.find(s => s.name === 'woods');
  const tjusta = loadGroundConfig(ROOT, 'tjusta');
  assert.deepEqual(woods.produces(loadGroundConfig(ROOT, 'johannesberg')), []);
  // Whichever round the ground is on today: the rule's files are asked for when that round is named, and not otherwise.
  const rounds = list => ({ ...tjusta, config: { ...tjusta.config, woods: { ...tjusta.config.woods, rounds: list } } });
  const id = tjusta.round.id;
  assert.deepEqual(woods.produces(rounds(tjusta.config.woods.rounds.filter(round => round !== id))), []);
  assert.deepEqual(woods.produces(rounds([id])).map(f => path.basename(f)), [`woodland-review-${id}.json`, `uncertain-ground-${id}.json`]);
  assert.ok(STAGES.findIndex(s => s.name === 'woods') < STAGES.findIndex(s => s.name === 'reference'), 'the uncertain ground exists before the windows that pin it');
});

test('closed canopy that is crowns and shadow on the photo stands; bright bare ground under the laser canopy is uncertain', () => {
  const { grid, values, mosaic } = ground();
  const cells = canopyCells(grid, values, RULE.canopyMetres);
  assert.deepEqual([cells.W, cells.H, cells.samplesPerCell], [160, 120, 4]);
  const closed = closedCanopy(cells, RULE);
  const at = (mask, x, y) => mask[y * cells.W + x];
  assert.equal(at(closed, 60, 60), 1);
  assert.equal(at(closed, 21, 60), 0, 'a window half outside the canopy is not closed');
  assert.equal(at(closed, 5, 5), 0);
  const photo = photoCanopy(cells, mosaic, { ndviAbove: RULE.standing.ndviAbove, shadowBelow: RULE.standing.shadowBelowOpenGround * OPEN });
  const { standing, share } = standingCanopy(cells, closed, photo, RULE);
  assert.equal(at(standing, 50, 60), 1);
  assert.equal(at(standing, 110, 60), 0, 'bare ground under the laser canopy does not stand');
  assert.ok(share[60 * cells.W + 50] > 0.99 && share[60 * cells.W + 110] < 0.01);
  /* without the shadow, half of a standing wood's pixels are not canopy and nothing stands */
  const greenOnly = standingCanopy(cells, closed, photoCanopy(cells, mosaic, { ndviAbove: RULE.standing.ndviAbove, shadowBelow: 0 }), RULE);
  assert.equal(count(greenOnly.standing), 0);
  const wood = insideEdge(cells.W, cells.H, standing, FIRST_FRINGE);
  dropSmall(wood, cells.W, cells.H, RULE.minimumAreaM2);
  assert.equal(at(wood, 50, 60), 1);
  assert.equal(at(wood, 30, 60), 0, 'a fringe keeps its single trees');
  assert.equal(at(wood, 72, 60), 0, 'so does the edge toward the logged ground');
  assert.ok(count(wood) > 400);
  /* Tjusta's rule has no fringe: groups and edges are canopy too. The closed test
     itself lies inside the crowns' edge, so the outer row stays single trees. */
  const canopy = insideEdge(cells.W, cells.H, standing, RULE.fringeMetres);
  dropSmall(canopy, cells.W, cells.H, RULE.minimumAreaM2);
  assert.equal(at(canopy, 30, 60), 1);
  assert.equal(at(canopy, 72, 60), 1);
  assert.equal(at(canopy, 21, 60), 0, 'the outermost crowns are not closed canopy');
  assert.equal(count(canopy), count(standing));
  const uncertain = closed.map((c, i) => (c && !standing[i] ? 1 : 0));
  assert.equal(at(uncertain, 110, 60), 1);
  assert.equal(at(uncertain, 50, 60), 0);
  for (let i = 0; i < wood.length; i++) assert.ok(!(wood[i] && uncertain[i]), 'a wood is never uncertain ground');
});

test('outlines are valid polygons of the mask they leave, tile by tile, and neighbouring tiles meet on their border', () => {
  const cells = { W: 120, H: 80, E0: 2000, N0: 9080 };
  const mask = new Uint8Array(cells.W * cells.H);
  for (let y = 10; y < 70; y++) for (let x = 15; x < 105; x++) mask[y * cells.W + x] = 1;
  for (let y = 30; y < 40; y++) for (let x = 30; x < 40; x++) mask[y * cells.W + x] = 0;      // a glade
  mask[5 * cells.W + 110] = 1;                                                               // a sliver
  mask[9 * cells.W + 105] = 1;                                                               // touches the block only at a corner
  const { tiles, cleared } = outlineTiles(mask, cells, { tileMetres: 60, sliverM2: 4, simplifyMetres: 0 });
  assert.equal(cleared, 3, 'the sliver, and both cells of the corner contact');
  assert.equal(mask[10 * cells.W + 104], 0);
  const shapes = tiles.flatMap(t => t.shapes.map(shape => ({ ...shape, bbox: t.bbox })));
  assert.equal(tiles.length, 4);
  let area = 0;
  for (const { coordinates, cellIndexes, bbox } of shapes) {
    checkWoodlandPolygon(coordinates, bbox);
    assert.equal(polygonArea(coordinates), cellIndexes.length);
    for (const i of cellIndexes) assert.ok(insidePolygon(cells.E0 + (i % cells.W) + 0.5, cells.N0 - Math.floor(i / cells.W) - 0.5, coordinates));
    area += cellIndexes.length;
  }
  assert.equal(area, count(mask));
  assert.ok(shapes.some(s => s.coordinates.length === 2), 'the glade is a cutout');
  assert.ok(!insidePolygon(2035, 9080 - 35, shapes.find(s => s.coordinates.length === 2).coordinates));
  /* simplified: still valid, still inside its tile, and both sides of a border keep the same border vertices */
  const again = new Uint8Array(cells.W * cells.H);
  for (let y = 0; y < cells.H; y++) for (let x = 0; x < cells.W; x++) again[y * cells.W + x] = Math.hypot(x - 60, y - 40) < 34 ? 1 : 0;
  const round = outlineTiles(again, cells, { tileMetres: 60, sliverM2: 4, simplifyMetres: 1 });
  const border = bbox => round.tiles.find(t => t.bbox.join() === bbox.join()).shapes.flatMap(s => s.coordinates[0]).filter(p => p[0] === 2060).map(p => p[1]).sort((a, b) => a - b);
  const west = border([2000, 9020, 2060, 9080]), east = border([2060, 9020, 2120, 9080]);
  assert.ok(west.length >= 2);
  assert.deepEqual([...new Set(west)], [...new Set(east)]);
  for (const t of round.tiles) for (const s of t.shapes) {
    checkWoodlandPolygon(s.coordinates, t.bbox);
    assert.ok(Math.abs(polygonArea(s.coordinates) - s.cellIndexes.length) < 0.06 * s.cellIndexes.length);
    assert.ok(s.coordinates[0].length < 60, 'a quarter circle of 34 m needs few vertices at a 1 m tolerance');
  }
});

test('what is decided one by one is cut out of a wood', () => {
  const cells = { W: 40, H: 40, E0: 0, N0: 40 };
  const full = () => new Uint8Array(cells.W * cells.H).fill(1);
  const disc = full();
  assert.ok(clearDisc(disc, cells, 20, 20, 5) > 70);
  assert.equal(disc[(40 - 20) * cells.W + 20], 0);
  assert.equal(disc[(40 - 20) * cells.W + 27], 1);
  const poly = full(), ring = [[10, 10], [14, 10], [14, 14], [10, 14], [10, 10]];
  assert.equal(clearPolygon(poly, cells, [ring], 2, insidePolygon), 60, 'the opening and two metres round it (corners rounded)');
  assert.equal(poly[(40 - 12) * cells.W + 12], 0);
  assert.equal(poly[(40 - 12) * cells.W + 15], 0);
  assert.equal(poly[(40 - 12) * cells.W + 17], 1);
  const small = new Uint8Array(cells.W * cells.H);
  for (let i = 0; i < 9; i++) small[i] = 1;
  for (let y = 10; y < 20; y++) for (let x = 10; x < 20; x++) small[y * cells.W + x] = 1;
  assert.equal(dropSmall(small, cells.W, cells.H, 50), 9);
  assert.equal(count(small), 100);
});

test('dated regrowth adds only inspected cells inside the scope and preserves openings and earlier uncertainty', () => {
  const grid = { W: 5, H: 5, E0: 0, N0: 5 };
  const mask = new Uint8Array(25), scope = new Uint8Array(25).fill(1);
  mask[24] = 1;
  scope[0] = 0;
  const area = { bbox: [0, 0, 5, 5], treatment: 'unresolved', rings: [
    [[0,0],[4,0],[4,5],[0,5],[0,0]], [[1,1],[3,1],[3,3],[1,3],[1,1]],
  ] };
  addRegrowth(mask, grid, scope, [area]);
  assert.equal(count(mask), 16);
  assert.equal(mask[0], 0);
  assert.equal(mask[2 * 5 + 2], 0);
  assert.equal(mask[24], 1);
  assert.throws(() => addRegrowth(mask, grid, scope, [{ ...area, treatment: 'stand' }]), /must be unresolved/);
});

test('a round pins its uncertain ground: its marks are matchable and not scored, and a tree left over there is no extra', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'woods-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const ring = [[0, 0], [30, 0], [30, 30], [0, 30], [0, 0]], glade = [[10, 10], [14, 10], [14, 14], [10, 14], [10, 10]];
  const record = { schemaVersion: 1, kind: UNCERTAIN_KIND, groundId: 'tjusta', round: 'r3', rule: RULE, areaM2: 884,
    patches: [{ bbox: [0, 0, 200, 200], features: [{ id: 'uncertain-a', hole: 1, areaM2: 884, geometry: { type: 'Polygon', coordinates: [ring, glade] } }] }] };
  fs.writeFileSync(path.join(dir, 'uncertain-ground-r3.json'), JSON.stringify(record));
  const pin = { path: 'uncertain-ground-r3.json', sha256: sha256File(path.join(dir, 'uncertain-ground-r3.json')) };
  const { areas } = readUncertainGround(dir, 'tjusta', pin);
  assert.throws(() => readUncertainGround(dir, 'tjusta', { ...pin, sha256: 'a'.repeat(64) }), /changed after the windows pinned it/);
  assert.throws(() => readUncertainGround(dir, 'another', pin), /not this ground/);
  assert.throws(() => readUncertainGround(dir, 'tjusta', { path: pin.path }), /must pin the record/);
  const declared = extra => windowProblems({ matchingRule: { radiusMetres: 4, declaredBeforeScoring: true, pairing: 'most-pairs' }, minimumScoredHeightMetres: 3, windows: [{ id: 'p', role: 'unseen', bbox: [20, 0, 60, 40] }], ...extra }, { roles: ['unseen'] });
  assert.ok(declared({ uncertainGround: { path: pin.path } }).some(p => /uncertainGround must pin/.test(p)));
  assert.ok(!declared({ uncertainGround: pin }).some(p => /uncertainGround/.test(p)));
  const canopy = (woods, canopyPassFraction) => declared({ matchingRule: { radiusMetres: 4, declaredBeforeScoring: true, woods, canopyPassFraction } });
  assert.ok(!canopy('as-canopy', 0.9).some(p => /canopyPassFraction/.test(p)));
  for (const bad of [canopy('as-canopy', 0.89), canopy('as-forest', 0.9)]) assert.ok(bad.some(p => /canopyPassFraction/.test(p)));

  /* a plot whose west 10 m is uncertain ground */
  const bbox = [20, 0, 60, 40], inWindow = uncertainInWindow(areas, bbox);
  assert.equal(inWindow.squareMetres, 300);
  assert.equal(inWindow.onUncertain(25, 20), true);
  assert.equal(inWindow.onUncertain(35, 20), false);
  assert.equal(uncertainInWindow(areas, [100, 100, 140, 140]).here.length, 0);
  assert.equal(uncertainInWindow(areas, [0, 0, 20, 20]).onUncertain(12, 12), false, 'a glade in the uncertain ground is counted as usual');
  const crown = (id, easting, northing) => ({ id, window: 'p', easting, northing, heightMetres: 12, radius: 2, scored: !inWindow.onUncertain(easting, northing) });
  const reference = { windows: { matchingRule: { radiusMetres: 4, pairing: 'most-pairs' }, windows: [{ id: 'p', bbox, role: 'unseen' }] }, standCores: [],
    ambiguity: inWindow.here.map(a => ({ window: 'p', ring: a.rings[0], rings: a.rings })),
    crowns: [crown('survivor', 24, 20), crown('single', 45, 20)] };
  const tree = (id, easting, northing) => ({ id, kind: 'individual', easting, northing, radius: 2, height: 12 });
  const drawn = new Map([['p', [tree('on-survivor', 24, 21), tree('felled-since', 27, 8), tree('on-single', 45, 21), tree('extra', 52, 30)]]]);
  const score = scoreWindows(reference, drawn, ['p']);
  assert.deepEqual([score.tp, score.extra, score.missed], [1, 1, 0], 'only the single tree and the extra beside it are counted');
});

test('a round that judges dense forest as forest does not count a wood tree by tree inside a core the readers traced', () => {
  const bbox = [0, 0, 40, 40], core = [[0, 0], [20, 0], [20, 40], [0, 40], [0, 0]];
  const reference = woods => ({ windows: { matchingRule: { radiusMetres: 4, pairing: 'most-pairs', ...(woods ? { woods } : {}) }, windows: [{ id: 'p', bbox, role: 'unseen' }] }, ambiguity: [],
    standCores: [{ window: 'p', rings: [core] }],
    crowns: [{ id: 'leader', window: 'p', scored: true, easting: 10, northing: 10, heightMetres: 20, radius: 3 }, { id: 'single', window: 'p', scored: true, easting: 30, northing: 20, heightMetres: 9, radius: 2 }] });
  const draw = (id, kind, easting, northing) => ({ id, kind, easting, northing, radius: 2, height: 12 });
  const drawn = new Map([['p', [draw('w1', 'stand', 5, 30), draw('w2', 'stand', 12, 25), draw('w3', 'stand', 10, 11), draw('beyond', 'stand', 26, 34), draw('s', 'individual', 30, 21)]]]);
  const counts = (ref, options) => { const s = scoreWindows(ref, drawn, ['p'], options); return [s.tp, s.extra, s.missed]; };
  /* as recorded rounds count: every tree of the wood is weighed against a mark */
  assert.deepEqual(counts(reference()), [2, 3, 0]);
  /* judged as forest: the wood's trees in the core are not counted; the stand tree beyond the readers' edge still is */
  assert.deepEqual(counts(reference('as-forest')), [2, 1, 0]);
  /* and when single trees are counted, the leader the readers marked in the wood wants a tree of its own */
  assert.deepEqual(counts(reference('as-forest'), { individualsOnly: true }), [1, 1, 1]);
  assert.deepEqual(counts(reference(), { individualsOnly: true }), [1, 1, 1]);
  const declared = woods => windowProblems({ matchingRule: { radiusMetres: 4, declaredBeforeScoring: true, woods }, minimumScoredHeightMetres: 3, windows: [{ id: 'p', role: 'unseen', bbox }] }, { roles: ['unseen'] });
  assert.ok(declared('loosely').some(p => /matchingRule.woods/.test(p)));
  assert.ok(!declared('as-forest').some(p => /matchingRule.woods/.test(p)));
});

test('a round that judges groups and edges as canopy counts only the trees outside the canopy its readers traced', () => {
  const bbox = [0, 0, 40, 40], canopy = [[0, 0], [20, 0], [20, 40], [0, 40], [0, 0]];
  /* the freeze leaves a mark inside the canopy unscored under "as-canopy" (zone canopy) */
  const reference = (woods, leaderScored = true) => ({ windows: { matchingRule: { radiusMetres: 4, pairing: 'most-pairs', woods }, windows: [{ id: 'p', bbox, role: 'unseen' }] }, ambiguity: [],
    standCores: [{ window: 'p', rings: [canopy] }],
    crowns: [{ id: 'leader', window: 'p', scored: leaderScored, easting: 10, northing: 10, heightMetres: 20, radius: 3 }, { id: 'single', window: 'p', scored: true, easting: 30, northing: 20, heightMetres: 9, radius: 2 }] });
  const draw = (id, kind, easting, northing) => ({ id, kind, easting, northing, radius: 2, height: 12 });
  const drawn = new Map([['p', [draw('w1', 'stand', 5, 30), draw('w2', 'stand', 12, 25), draw('w3', 'stand', 10, 11),
    draw('edge-tree', 'individual', 15, 3), draw('beyond', 'stand', 26, 34), draw('s', 'individual', 30, 21)]]]);
  const counts = (ref, options) => { const s = scoreWindows(ref, drawn, ['p'], options); return [s.tp, s.extra, s.missed]; };
  /* judged as forest, a single tree inside the core still counts, and so does the leader the readers marked */
  assert.deepEqual(counts(reference('as-forest')), [2, 2, 0]);
  /* judged as canopy, nothing inside it is counted one by one; the stand tree beyond the readers' edge still is */
  assert.deepEqual(counts(reference('as-canopy', false)), [1, 1, 0]);
  assert.deepEqual(counts(reference('as-canopy', false), { individualsOnly: true }), [1, 1, 0]);
  const declared = woods => windowProblems({ matchingRule: { radiusMetres: 4, declaredBeforeScoring: true, woods }, minimumScoredHeightMetres: 3, windows: [{ id: 'p', role: 'unseen', bbox }] }, { roles: ['unseen'] });
  assert.ok(!declared('as-canopy').some(p => /matchingRule.woods/.test(p)));
});

test('a wood the declared rule drew is not spent ground; a patch a person read is, and so is a file that only claims the rule', () => {
  const hand = { bbox: [0, 0, 40, 40], features: [{ id: 'opening' }] }, byRule = { bbox: [200, 0, 400, 200], drawnBy: 'rule', features: [{ id: 'wood-1' }] };
  const drawnWith = { ...RULE, shadowBelowBrightness: 59.7 };
  const placement = { purpose: 'placement', round: 'r3', rule: drawnWith, patches: [hand, byRule] };
  const file = 'review/woodland-review-r3.json', sha256 = 'b'.repeat(64);
  const chain = { placement, file, sha256, round: 'r3', statedRule: RULE, receipt: { outputs: [{ path: file, sha256 }], result: { round: 'r3', rule: drawnWith } }, uncertainRecord: { round: 'r3', rule: drawnWith } };
  assert.deepEqual(spentWoodlandPatches(chain), [hand]);
  assert.deepEqual(spentWoodlandPatches({ placement: { ...placement, patches: [hand] }, file, sha256, round: 'r3' }), [hand], 'a hand-read file needs no chain');
  assert.throws(() => spentWoodlandPatches({ ...chain, receipt: null }), /woods stage's own output/);
  assert.throws(() => spentWoodlandPatches({ ...chain, sha256: 'c'.repeat(64) }), /woods stage's own output/);
  assert.throws(() => spentWoodlandPatches({ ...chain, round: 'r4' }), /woods stage's own output/);
  assert.throws(() => spentWoodlandPatches({ ...chain, uncertainRecord: null }), /pin the uncertain ground/);
  assert.throws(() => spentWoodlandPatches({ ...chain, uncertainRecord: { round: 'r3', rule: { ...drawnWith, fringeMetres: 10 } } }), /another rule than the one the windows pinned/);
  assert.throws(() => spentWoodlandPatches({ ...chain, statedRule: { ...RULE, fringeMetres: 10 } }), /another rule than trees\.json states/);
  assert.throws(() => spentWoodlandPatches({ ...chain, statedRule: undefined }), /another rule than trees\.json states/);
});
