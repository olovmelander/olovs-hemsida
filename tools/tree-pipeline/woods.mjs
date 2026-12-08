/* Stage `woods` (optional: `woods` in trees.json): the ground's closed woods and its uncertain ground, drawn by
   rule from the laser canopy model and the newest leaf-on photo (woods-rule.mjs; owner decision, 7 December 2026).

   It writes two records beside the round's other evidence:

   woodland-review<suffix>.json   the woodland review `candidates` reads (purpose `placement`): every wood as a
                                  `stand` polygon, in patches of one tile each marked drawnBy: "rule", beside the
                                  openings and unresolved strips a person read earlier (woods.handRead). A tree
                                  inside a wood is drawn as part of the wood; the fringe, the landmarks, surveyed
                                  and confirmed single trees and the hand-read areas stay outside it.
   uncertain-ground<suffix>.json  closed canopy since logged, and regrowth verified against dated sources.
                                  A round pins these polygons as a scoring mask. Placement uses the woodland review.

   The windows pin the automatic rule and any dated regrowth review before marking begins. A manual regrowth
   inspection spends its entire patch for future fresh sampling (packages/course-workflow/tree-admission.mjs). */
import fs from 'node:fs';
import path from 'node:path';
import { openGroundBrightness } from './crown-evidence.mjs';
import { groupPhotos } from './crown-group-panels.mjs';
import { nearPlay, playGeometry } from './geometry.mjs';
import { readLandmarkSurvey } from './landmarks.mjs';
import { laserParts } from './laser-parts.mjs';
import { loadMosaic, loadRaster } from './panels.mjs';
import { publishedGround, publishedPopulation } from './published-population.mjs';
import { sha256File, writeReceipt } from './receipts.mjs';
import { retainedSurvey } from './retained-survey.mjs';
import { isDeepStrictEqual } from 'node:util';
import { insidePolygon, readWoodlandAreas, woodlandLaserPin } from './woodland.mjs';
import { canopyCells, clearDisc, clearPolygon, closedCanopy, dropSmall, insideEdge, outlineTiles, photoCanopy, standingCanopy } from './woods-rule.mjs';

export const woodlandReviewPath = ctx => ctx.reviewFile(ctx.sampleFile('woodland-review'));
export const uncertainGroundPath = ctx => ctx.reviewFile(ctx.sampleFile('uncertain-ground'));
export const UNCERTAIN_KIND = 'tree-uncertain-ground';

/** The rule's fields over a ground: 1 m cells, the closed canopy, the photo's share and what stands. */
export function woodsFields(ctx, rule = ctx.config.woods.rule) {
  const chm = loadRaster(ctx, 'chm-pitfree-050');
  const cells = canopyCells(chm.grid, chm.values, rule.canopyMetres);
  const closed = closedCanopy(cells, rule);
  const mosaic = loadMosaic(ctx, ctx.presence.key);
  const shadowBelow = rule.standing.shadowBelowOpenGround ? rule.standing.shadowBelowOpenGround * openGroundBrightness(mosaic, chm) : 0;
  const photo = photoCanopy(cells, mosaic, { ndviAbove: rule.standing.ndviAbove, shadowBelow });
  const { standing, share } = standingCanopy(cells, closed, photo, rule);
  /* only inside the area this pipeline publishes: outside it the ground keeps its published trees */
  const [west, south, east, north] = ctx.config.publication.scope;
  const inScope = new Uint8Array(cells.W * cells.H);
  for (let y = 0; y < cells.H; y++) for (let x = 0; x < cells.W; x++) {
    const e = cells.E0 + x + 0.5, n = cells.N0 - y - 0.5;
    inScope[y * cells.W + x] = e >= west && e < east && n >= south && n < north ? 1 : 0;
  }
  return { chm, cells, closed, photo, share, standing, inScope, shadowBelowBrightness: Math.round(shadowBelow * 100) / 100 };
}

const count = mask => { let n = 0; for (let i = 0; i < mask.length; i++) n += mask[i]; return n; };

/** Union dated, unresolved areas into the scoring mask, respecting holes and the publication scope. */
export function addRegrowth(uncertain, { W, H, E0, N0 }, inScope, areas) {
  for (const area of areas) {
    if (area.treatment !== 'unresolved') throw Error(area.id + ': ground added to the scoring mask must be unresolved');
    const [west, south, east, north] = area.bbox;
    for (let y = Math.max(0, Math.floor(N0 - north)); y < Math.min(H, Math.ceil(N0 - south)); y++) {
      for (let x = Math.max(0, Math.floor(west - E0)); x < Math.min(W, Math.ceil(east - E0)); x++) {
        if (inScope[y * W + x] && insidePolygon(E0 + x + 0.5, N0 - y - 0.5, area.rings)) uncertain[y * W + x] = 1;
      }
    }
  }
}

/** Both records for the context's round, and what they cover. Reads the cache; writes nothing. */
export function buildWoods(ctx, { pins = true } = {}) {
  const woods = ctx.config.woods;
  if (!woods) throw Error(`${ctx.groundId}: trees.json states no woods rule`);
  const rule = woods.rule, timings = {};
  let mark = performance.now();
  const lap = label => { const now = performance.now(); timings[label] = Math.round((now - mark) / 10) / 100; mark = now; };
  const fields = woodsFields(ctx, rule);
  const { chm, cells, closed, standing, inScope } = fields, { W, H, E0, N0 } = cells;
  lap('fields');

  const scoped = new Uint8Array(W * H);
  for (let i = 0; i < scoped.length; i++) scoped[i] = standing[i] && inScope[i];
  const wood = insideEdge(W, H, scoped, rule.fringeMetres);
  dropSmall(wood, W, H, rule.minimumAreaM2);
  lap('inside the fringe');

  /* keep clear of what is already decided one by one: landmarks, surveyed trees, single trees a person confirmed, hand-read areas */
  const kept = { landmarks: 0, surveyed: 0, confirmedSingles: 0, handReadAreas: 0 }, inputs = [];
  const survey = readLandmarkSurvey(ctx.root, ctx.groundId);
  if (survey) {
    inputs.push(path.resolve(ctx.root, survey.file));
    for (const c of survey.controls) kept.landmarks += clearDisc(wood, cells, c.easting, c.northing, survey.radiusMetres + rule.keepClearMetres) ? 1 : 0;
    const { minEasting, minNorthing, maxEasting, maxNorthing } = ctx.innerWindow;
    const population = publishedPopulation(ctx, { bbox: [minEasting, minNorthing, maxEasting, maxNorthing], groundManifestUrl: ctx.config.published.baselineGroundManifest });
    for (const { record } of retainedSurvey(ctx, population.records).entries)
      kept.surveyed += clearDisc(wood, cells, record.easting, record.northing, record.radiusMetres + rule.keepClearMetres) ? 1 : 0;
  }
  const holdPath = ctx.reviewFile('hold-review.json');
  if (fs.existsSync(holdPath)) {
    inputs.push(holdPath);
    for (const d of Object.values(JSON.parse(fs.readFileSync(holdPath, 'utf8')).decisions ?? {}))
      if (d.verdict === 'present' && Number.isFinite(d.easting) && Number.isFinite(d.northing)) kept.confirmedSingles += clearDisc(wood, cells, d.easting, d.northing, 4 + rule.keepClearMetres) ? 1 : 0;
  }
  const handPatches = [], loggedAreas = [], loggingReviews = [];
  for (const file of [woods.handRead ?? []].flat()) {
    const handPath = path.resolve(ctx.root, file);
    inputs.push(handPath);
    const hand = JSON.parse(fs.readFileSync(handPath, 'utf8'));
    if (hand.purpose === 'logged-since-laser') {
      loggedAreas.push(...readWoodlandAreas(hand, ctx.groundId, bbox => ({
        photos: groupPhotos(ctx, bbox).map(p => p.pin), laserSha256: woodlandLaserPin(chm, bbox),
      })));
      loggingReviews.push({ path: file, sha256: sha256File(handPath) });
    } else readWoodlandAreas(hand, ctx.groundId);
    /* the rule draws the woods; what only a person can read (an opening, a strip nobody could resolve) stays */
    handPatches.push(...hand.patches.map(p => ({ ...p, features: p.features.filter(f => f.treatment !== 'stand') })).filter(p => p.features.length));
  }
  for (const p of handPatches) for (const f of p.features) kept.handReadAreas += clearPolygon(wood, cells, f.geometry.coordinates, rule.keepClearMetres, insidePolygon) ? 1 : 0;
  dropSmall(wood, W, H, rule.minimumAreaM2);
  lap('kept clear');

  const uncertain = new Uint8Array(W * H);
  for (let i = 0; i < uncertain.length; i++) uncertain[i] = closed[i] && !standing[i] && inScope[i];
  dropSmall(uncertain, W, H, rule.minimumAreaM2);
  addRegrowth(uncertain, cells, inScope, loggedAreas);
  let regrowth;
  if (woods.regrowthReview) {
    const file = path.resolve(ctx.root, woods.regrowthReview);
    const record = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (record.purpose !== 'regrowth') throw Error('expected a dated regrowth review');
    const areas = readWoodlandAreas(record, ctx.groundId, bbox => ({
      photos: groupPhotos(ctx, bbox).map(p => p.pin), laserSha256: woodlandLaserPin(chm, bbox),
    }));
    addRegrowth(uncertain, cells, inScope, areas);
    inputs.push(file);
    regrowth = { path: woods.regrowthReview, sha256: sha256File(file), inspectedBounds: record.patches.map(p => p.bbox) };
  }

  const geo = playGeometry(ctx);
  const holes = geo.groundCourses.flatMap(c => (c.geometry.holes || []).filter(h => Array.isArray(h.line) && h.line.length >= 2).map(h => ({ n: h.n, line: h.line })));
  const holeOf = (e, n) => {
    let best = null;
    for (const h of holes) for (let i = 1; i < h.line.length; i++) {
      const [ax, ay] = h.line[i - 1], [bx, by] = h.line[i], dx = bx - ax, dy = by - ay;
      const t = Math.max(0, Math.min(1, ((e - ax) * dx + (n - ay) * dy) / (dx * dx + dy * dy || 1))), d = Math.hypot(ax + dx * t - e, ay + dy * t - n);
      if (!best || d < best.d) best = { n: h.n, d };
    }
    return best?.n ?? 1;
  };
  const laserDate = laserParts(ctx.config.laser).map(part => part.capturedOn).sort().at(-1), photoDate = ctx.presence.date;
  const tileId = (prefix, bbox, k) => `${prefix}-e${String(Math.round(bbox[0])).slice(-4)}-n${String(Math.round(bbox[1])).slice(-4)}-${String(k + 1).padStart(2, '0')}`;
  const centre = indexes => { let e = 0, n = 0; for (const i of indexes) { e += E0 + (i % W) + 0.5; n += N0 - Math.floor(i / W) - 0.5; } return [e / indexes.length, n / indexes.length]; };
  const photoWords = rule.standing.shadowBelowOpenGround ? 'lit crowns and their shadow' : 'green';

  const woodOutlines = outlineTiles(wood, cells, rule);
  const rulePatches = woodOutlines.tiles.map(({ bbox, shapes }) => ({
    bbox, drawnBy: 'rule',
    features: shapes.map(({ coordinates, cellIndexes }, k) => {
      const heights = [];
      let laser = 0;
      for (const i of cellIndexes) { laser += cells.can[i] / cells.samplesPerCell; if (cells.top[i] >= rule.canopyMetres) heights.push(cells.top[i]); }
      heights.sort((a, b) => a - b);
      return {
        id: tileId('wood', bbox, k), hole: holeOf(...centre(cellIndexes)), treatment: 'stand',
        note: rule.fringeMetres > 0
          ? `Closed canopy on the ${laserDate} laser, more than ${rule.fringeMetres} m inside its edge, and ${photoWords} on the ${photoDate} photo. Drawn by rule. The fringe, the landmarks, single trees a person confirmed and the hand-read areas are outside it.`
          : `Closed canopy on the ${laserDate} laser and ${photoWords} on the ${photoDate} photo: a wood, a group or an edge. Drawn by rule. A tree whose top lies outside it, the landmarks, single trees a person confirmed and the hand-read areas stay single trees.`,
        ...(heights.length ? { independentHeight: { p95Metres: Math.round(heights[Math.ceil(0.95 * heights.length) - 1] * 100) / 100, date: laserDate, source: 'laser canopy model inside the outline' } } : {}),
        laserCoverPercent: Math.round(10000 * laser / cellIndexes.length) / 100, areaM2: cellIndexes.length,
        geometry: { type: 'Polygon', coordinates },
      };
    }),
  }));
  const uncertainOutlines = outlineTiles(uncertain, cells, rule);
  const uncertainPatches = uncertainOutlines.tiles.map(({ bbox, shapes }) => ({
    bbox, features: shapes.map(({ coordinates, cellIndexes }, k) => ({ id: tileId('uncertain', bbox, k), hole: holeOf(...centre(cellIndexes)), areaM2: cellIndexes.length, geometry: { type: 'Polygon', coordinates } })),
  }));
  lap('outlines');

  /* the dated source pins every review patch carries; candidates recomputes and compares them */
  if (pins) for (const p of rulePatches) { p.laserSha256 = woodlandLaserPin(chm, p.bbox); p.photos = groupPhotos(ctx, p.bbox).map(x => x.pin); }
  lap('source pins');

  const ruleRecord = { ...rule, shadowBelowBrightness: fields.shadowBelowBrightness };
  const sources = { laser: { capturedOn: laserDate, canopyModelSha256: chm.sidecar.sha256 }, photo: { campaign: ctx.presence.key, date: photoDate } };
  const review = {
    schemaVersion: 1, groundId: ctx.groundId, purpose: 'placement', round: ctx.round.id,
    use: `Closed woods drawn by rule from the ${laserDate} laser and the ${photoDate} photo${handPatches.length ? ', beside the openings and unresolved strips a person read earlier' : ''}. A tree inside a wood is drawn as part of the wood. Patches marked drawnBy "rule" were read by nobody.`,
    rule: ruleRecord, sources,
    patches: [...handPatches, ...rulePatches.map(({ bbox, drawnBy, photos, laserSha256, features }) => ({ bbox, drawnBy, photos, laserSha256, features }))],
  };
  if (pins && review.patches.length) readWoodlandAreas(review, ctx.groundId);
  const uncertainRecord = {
    schemaVersion: 1, kind: UNCERTAIN_KIND, groundId: ctx.groundId, round: ctx.round.id,
    reason: `Closed canopy on the ${laserDate} laser that is not standing on the ${photoDate} photo: logged or thinned since the scan. No free source says which of its trees survive. They are drawn as before and not counted one by one until a newer laser scan.` +
      (regrowth ? ' Also includes the dated review of young forest that grew after the laser survey.' : '') +
      (loggingReviews.length ? ' Individually unresolved trees on reviewed felling strips are held and their ground is marked uncertain.' : ''),
    ...(loggingReviews.length ? { loggingReviews } : {}),
    rule: ruleRecord, sources, ...(regrowth ? { regrowth } : {}), areaM2: count(uncertain), patches: uncertainPatches,
  };
  const besidePlay = mask => {
    let n = 0;
    for (let i = 0; i < mask.length; i++) if (mask[i] && nearPlay(E0 + (i % W) + 0.5, N0 - Math.floor(i / W) - 0.5, geo.holeLines, geo.practiceRings, ctx.config.playZone.nearMetres)) n++;
    return n;
  };
  const polygons = patches => patches.reduce((n, p) => n + p.features.length, 0);
  const vertices = patches => patches.reduce((n, p) => n + p.features.reduce((m, f) => m + f.geometry.coordinates.reduce((k, r) => k + r.length - 1, 0), 0), 0);
  let canopyM2 = 0;
  for (let i = 0; i < cells.can.length; i++) canopyM2 += cells.can[i] / cells.samplesPerCell;
  const summary = {
    areasM2: { canopy: Math.round(canopyM2), closed: count(closed), closedAndStanding: count(scoped), wood: count(wood), woodBesidePlay: besidePlay(wood), uncertain: count(uncertain), uncertainBesidePlay: besidePlay(uncertain) },
    woods: { patches: rulePatches.length, polygons: polygons(rulePatches), vertices: vertices(rulePatches), cellsClearedForValidOutlines: woodOutlines.cleared },
    uncertain: { patches: uncertainPatches.length, polygons: polygons(uncertainPatches), vertices: vertices(uncertainPatches), cellsClearedForValidOutlines: uncertainOutlines.cleared },
    handReadPatches: handPatches.length, keptClear: kept,
  };
  lap('summary');
  return { review, uncertainRecord, summary, timings, inputs, masks: { wood, uncertain, closed, standing: scoped, share: fields.share }, cells };
}

/** The pinned uncertain-ground record a round's windows declare: { path, sha256 } -> its polygons. Refuses changed bytes. */
export function readUncertainGround(root, groundId, pin) {
  if (!pin?.path || !/^[a-f0-9]{64}$/.test(pin.sha256 || '')) throw Error('uncertainGround must pin the record: { path, sha256 }');
  const file = path.resolve(root, pin.path);
  const inside = path.relative(root, file);
  if (inside.startsWith('..') || path.isAbsolute(inside) || !fs.existsSync(file)) throw Error(`uncertain ground record missing: ${pin.path}`);
  if (sha256File(file) !== pin.sha256) throw Error(`uncertain ground record changed after the windows pinned it: ${pin.path}`);
  const record = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (record.schemaVersion !== 1 || record.kind !== UNCERTAIN_KIND || record.groundId !== groundId || !Array.isArray(record.patches) || !record.rule)
    throw Error(`${pin.path} is not this ground's uncertain ground record`);
  const areas = record.patches.flatMap(p => p.features.map(f => ({ id: f.id, bbox: p.bbox, rings: f.geometry.coordinates })));
  return { record, areas };
}

/**
 * The patches of a placement woodland review that are spent ground for a later held-out sample: every patch a
 * person read. A patch the woods rule drew was read by nobody. It is left out only when the file is the woods
 * stage's own output for the round, drawn by the rule trees.json states, and that rule is the one the round's
 * windows pinned, through the uncertain ground record, before anything was marked. A file that claims rule-drawn
 * patches without that chain is refused.
 */
export function spentWoodlandPatches({ placement, file, sha256, round, statedRule, receipt, uncertainRecord }) {
  const byRule = placement.patches.filter(patch => patch.drawnBy === 'rule');
  if (!byRule.length) return placement.patches;
  const output = receipt?.outputs?.find(o => o.path === file);
  if (!output || output.sha256 !== sha256 || receipt.result?.round !== round || placement.round !== round)
    throw Error("rule-drawn woods must be the woods stage's own output for this round");
  if (!uncertainRecord) throw Error("rule-drawn woods need the round's windows to pin the uncertain ground, so the rule is fixed before anything is marked");
  const { shadowBelowBrightness, ...drawnWith } = placement.rule ?? {};
  if (uncertainRecord.round !== round || !isDeepStrictEqual(uncertainRecord.rule, placement.rule) || !isDeepStrictEqual(receipt.result.rule, placement.rule))
    throw Error('the woods were drawn by another rule than the one the windows pinned');
  if (!statedRule || !isDeepStrictEqual(drawnWith, statedRule)) throw Error('the woods were drawn by another rule than trees.json states');
  return placement.patches.filter(patch => patch.drawnBy !== 'rule');
}

export async function run(ctx, options) {
  if (!ctx.config.woods) return { status: 'done', message: `${ctx.groundId} states no woods rule (woods in trees.json): nothing to draw` };
  if (options['population-root']) {
    /* the surveyed trees of a staged ground, as candidates reads them */
    const publicDir = path.resolve(ctx.root, options['population-root']);
    ctx = { ...ctx, paths: { ...ctx.paths, publicDir } };
    ctx = { ...ctx, config: { ...ctx.config, published: { ...ctx.config.published, baselineGroundManifest: publishedGround(ctx).groundManifestUrl } } };
  }
  const built = buildWoods(ctx);
  const reviewPath = woodlandReviewPath(ctx), uncertainPath = uncertainGroundPath(ctx);
  fs.mkdirSync(path.dirname(reviewPath), { recursive: true });
  fs.writeFileSync(reviewPath, JSON.stringify(built.review, null, 1) + '\n');
  fs.writeFileSync(uncertainPath, JSON.stringify(built.uncertainRecord, null, 1) + '\n');
  if (options.masks) {
    /* for pictures and zone scores of a development run: raw 1 m masks, north row first */
    const dir = path.resolve(ctx.root, options.masks);
    fs.mkdirSync(dir, { recursive: true });
    for (const name of ['wood', 'uncertain', 'closed', 'standing']) fs.writeFileSync(path.join(dir, `woods-${name}.bin`), built.masks[name]);
    fs.writeFileSync(path.join(dir, 'woods-grid.json'), JSON.stringify({ W: built.cells.W, H: built.cells.H, E0: built.cells.E0, N0: built.cells.N0 }));
  }
  writeReceipt(ctx, 'woods', {
    inputs: [path.join(ctx.paths.rasters, 'chm-pitfree-050.bin'), path.join(ctx.paths.ortho, 'ledger.json'), ctx.reviewFile('relief-displacement.json'), ...built.inputs],
    outputs: [reviewPath, uncertainPath], perRound: true,
    result: { round: ctx.round.id, rule: built.review.rule, ...built.summary, timingsSeconds: built.timings },
  });
  const a = built.summary.areasM2, ha = m2 => (m2 / 1e4).toFixed(1);
  return { status: 'done', message: `woods by rule: ${built.summary.woods.polygons} woods, ${ha(a.wood)} ha (${ha(a.woodBesidePlay)} ha beside play) -> ${ctx.rel(reviewPath)}
uncertain ground (logging or verified regrowth since the laser): ${built.summary.uncertain.polygons} areas, ${ha(a.uncertain)} ha (${ha(a.uncertainBesidePlay)} ha beside play) -> ${ctx.rel(uncertainPath)}
kept clear: ${JSON.stringify(built.summary.keptClear)}; ${Object.entries(built.timings).map(([k, v]) => `${k} ${v} s`).join(', ')}
Next: pin the uncertain ground in the round's reference windows before anything is marked ("uncertainGround": { "path", "sha256" }), then --stage candidates.` };
}
