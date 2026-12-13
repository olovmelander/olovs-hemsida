/* Drawn trees beside play whose own crown top no longer shows in the newest photo (Tjusta, 12 December 2026).

   The laser places a tree and the newest leaf-on photo has to keep it. The candidate stage asks the photo over a
   wide disc, and in a wood thinned since the scan a surviving neighbour's foliage answers for a tree that was
   felled. The top two metres of the tree's own laser crown, projected into the photo by the local relief
   displacement (readUpperCrown), is a sharper question, and so is a shadow the tree cast in the leaf-off photo
   and no longer casts. A tree too small for either still shows as a wide disc with neither foliage nor shadow.

   Neither measurement decides a tree: where the photo's alignment is interpolated, three Tjusta trees that
   matched their reference marks read 0-5%. They only choose which trees two people look at. `--sheets` writes
   one neutral, coded sheet a tree, mixed with controls the screen did not choose, for two readers who see
   neither the game, the screen's values nor each other. `--readings` joins what they wrote: a drawn tree leaves
   the drawing only when both call it absent, a held tree returns only when both call it present, and every
   split or doubt changes nothing. A tree that still stands dead or leafless is its own verdict
   (`standing-dead`) and stays drawn: a ball still hits it. */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { photoEvidenceKey, shadowEvidenceKey } from './crown-evidence.mjs';
import { groupPatch } from './crown-groups.mjs';
import { groupPhotos } from './crown-group-panels.mjs';
import { lineDistance, playGeometry } from './geometry.mjs';
import { Canvas, loadRaster, mosaicAt, renderLayer, toPixel } from './panels.mjs';
import { crownBounds, readUpperCrown } from './tree-segment-review.mjs';

export const TOP_LOSS = Object.freeze({
  reachMetres: 30,        // a crown edge this near a hole line is beside play
  minimumCells: 4,        // fewer upper cells than this cannot carry a share
  lostBelow: 0.25,        // share of the top still on presence-photo vegetation under which the top is called lost
  liveFrom: 0.9,          // and from which it is called live
  shadowCast: 0.7,        // the tree's own shadow in the leaf-off photo ...
  shadowGone: 0.1,        // ... and what is left of it in the presence photo
  wideBelow: 0.3,         // little vegetation in the wide presence disc ...
  shadowBelow: 0.3,       // ... together with little shadow there (a small tree has too few upper cells to say)
  sheetsPerBatch: 42,
  seed: 20261212,
});
const PLACED = new Set(['add', 'adjust', 'retain']);
const CHOSEN = ['drawn-top-lost', 'drawn-shadow-lost', 'drawn-wide-lost'];
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const short = id => id.slice(-6);

/** The stratum a measured tree is shown in, or null when it is neither chosen nor a possible control. */
export function topLossStratum(row, limits = TOP_LOSS) {
  const share = row.presence.cells >= limits.minimumCells ? row.presence.vegetated / row.presence.cells : null;
  const shadowLost = (row.shadowLeafOff ?? 0) >= limits.shadowCast && (row.shadowPresence ?? 1) <= limits.shadowGone;
  if (row.decision === 'hold') {
    if (share === null) return null;
    return share >= 0.75 ? 'held-top-live' : share < 0.1 ? 'held-top-lost' : null;
  }
  if (share !== null && share < limits.lostBelow) return 'drawn-top-lost';
  if (shadowLost) return 'drawn-shadow-lost';
  if ((row.wideShare ?? 1) < limits.wideBelow && (row.shadowPresence ?? 1) < limits.shadowBelow) return 'drawn-wide-lost';
  if (share === null) return null;
  return share >= limits.liveFrom ? 'drawn-top-live' : 'drawn-top-partial';
}

export function mulberry(seed) {
  let s = seed | 0;
  return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

/**
 * Which trees get a sheet, in a seeded random order with neutral codes: every tree the screen chose and every
 * held tree with a live top, with controls the screen did not choose (live tops, partial tops, held lost tops)
 * so a reader cannot tell a chosen tree from the order or the mix.
 */
export function selectTopLossSheets(rows, { seed = TOP_LOSS.seed, limits = TOP_LOSS } = {}) {
  const random = mulberry(seed);
  const shuffle = list => { const a = [...list].sort((x, y) => x.id.localeCompare(y.id)); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const by = {};
  for (const row of rows) { const stratum = topLossStratum(row, limits); if (stratum) (by[stratum] ??= []).push({ ...row, stratum }); }
  const chosen = CHOSEN.flatMap(stratum => by[stratum] ?? []);
  const controls = Math.max(10, Math.ceil(chosen.length / 3));
  const picked = shuffle([
    ...chosen,
    ...(by['held-top-live'] ?? []),
    ...shuffle(by['drawn-top-live'] ?? []).slice(0, controls),
    ...shuffle(by['drawn-top-partial'] ?? []).slice(0, Math.ceil(controls / 2)),
    ...shuffle(by['held-top-lost'] ?? []).slice(0, Math.ceil(controls / 3)),
  ]);
  const batches = Math.max(1, Math.ceil(picked.length / limits.sheetsPerBatch));
  return picked.map((row, index) => ({ ...row, code: 'T' + String(index + 1).padStart(3, '0'), batch: String.fromCharCode(65 + index % batches) }));
}

const RANK = { high: 2, medium: 1, low: 0 };

/**
 * Join two readers' files with the sheet key. Each reading is { verdict: present | absent | standing-dead |
 * unclear, confidence: high | medium | low, note }. A sheet resolves only when both readers give the same
 * verdict, it is not `unclear`, and at least one of them holds it with medium or high confidence.
 */
export function reconcileTopLoss(sheets, readings) {
  const byBatch = {};
  for (const file of readings) (byBatch[file.batch] ??= []).push(file);
  const rows = sheets.map(sheet => {
    const pair = byBatch[sheet.batch] ?? [];
    if (pair.length !== 2 || pair[0].reader === pair[1].reader) throw Error('Batch ' + sheet.batch + ' needs exactly two different readers');
    const [a, b] = pair.map(file => file.readings[sheet.code]);
    if (!a || !b) throw Error('A reader left out sheet ' + sheet.code);
    const firm = Math.max(RANK[a.confidence] ?? 0, RANK[b.confidence] ?? 0) >= 1;
    const outcome = a.verdict === b.verdict && a.verdict !== 'unclear' && firm ? a.verdict : 'unresolved';
    return { ...sheet, readers: [a, b], outcome };
  });
  const table = {};
  for (const row of rows) {
    const t = table[row.stratum] ??= { sheets: 0, absent: 0, present: 0, 'standing-dead': 0, unresolved: 0, readersAgree: 0 };
    t.sheets++; t[row.outcome] = (t[row.outcome] ?? 0) + 1; if (row.readers[0].verdict === row.readers[1].verdict) t.readersAgree++;
  }
  return { rows, table };
}

/** The hold-review entries a reconciled reading supports, keyed as the candidate stage looks them up. */
export function topLossDecisions(rows) {
  const tidy = text => String(text ?? '').replace(/\s+/g, ' ').trim().replace(/[.;,]+$/, '');
  const decisions = {};
  for (const row of rows) {
    const drawn = row.decision !== 'hold';
    if (!(drawn ? row.outcome === 'absent' : row.outcome === 'present')) continue;
    const [leafOff, presence] = row.photos;
    const note = `Hole ${row.hole}. Two independent readers of the dated source sheets, blind to the game and to each other, found ` +
      (drawn ? 'no living crown where this laser crown stood' : 'a living crown at this laser crown') + ` on ${presence.date}: ` +
      `${tidy(row.readers[0].note)}. Second reader: ${tidy(row.readers[1].note)}. Upper laser cells on vegetation ` +
      `${leafOff.vegetated}/${leafOff.cells} on ${leafOff.date} and ${presence.vegetated}/${presence.cells} on ${presence.date} (${presence.registration.join(' and ')} alignment).`;
    decisions[`${row.easting.toFixed(1)}_${row.northing.toFixed(1)}`] = {
      kind: drawn ? 'spot' : 'no-vegetation', verdict: drawn ? 'absent' : 'present', easting: row.easting, northing: row.northing,
      sourceTreeId: row.id, ...(drawn ? {} : { sourceDates: row.photos.map(p => p.date) }), bbox: row.bbox,
      photos: row.photos.map(({ date, pixelsSha256, fieldSha256 }) => ({ date, pixelsSha256, fieldSha256 })), patchSha256: row.patchSha256, note,
    };
  }
  return decisions;
}

/** Measure every detector tree, drawn or held, whose crown reaches the playing corridor. */
export function measureTopLoss(ctx, candidates, { reachMetres = TOP_LOSS.reachMetres } = {}) {
  const holes = playGeometry(ctx).groundCourses.flatMap(c => (c.geometry.holes || []).filter(h => Array.isArray(h.line) && h.line.length >= 2).map(h => ({ number: h.n ?? h.number ?? h.hole, line: h.line })));
  const raster = loadRaster(ctx, 'residual-chm-050'), labels = loadRaster(ctx, 'detector-labels-050');
  const shadowLeafOff = shadowEvidenceKey(ctx.leafOff, ctx.presence), shadowPresence = shadowEvidenceKey(ctx.presence, ctx.leafOff);
  const wide = photoEvidenceKey(ctx.presence);
  const rows = [], unmeasured = [];
  for (const tree of candidates) {
    if (tree.source !== 'detector' || !(PLACED.has(tree.decision) || tree.decision === 'hold')) continue;
    const [hole, distance] = holes.map(h => [h.number, lineDistance(tree.easting, tree.northing, h.line)]).sort((a, b) => a[1] - b[1])[0];
    const edge = distance - (tree.radiusMetres ?? 0);
    if (edge > reachMetres) continue;
    const segmentId = tree.evidence?.laser?.segmentId;
    const at = tree.evidence?.bank?.from ?? tree;
    const base = { id: tree.id, decision: tree.decision, hole, edgeMetres: +edge.toFixed(2), heightMetres: tree.objectHeightMetres, radiusMetres: tree.radiusMetres, easting: at.easting, northing: at.northing };
    if (!Number.isInteger(segmentId) || !tree.outline?.length) { unmeasured.push({ ...base, why: 'no saved laser segment' }); continue; }
    try {
      const bbox = crownBounds(tree.outline), patch = groupPatch(raster, labels.values, bbox), photos = groupPhotos(ctx, bbox);
      const [leafOff, presence] = photos.map(photo => { const r = readUpperCrown(patch, segmentId, photo); return { ...photo.pin, cells: r.locations.length, vegetated: r.vegetated, registration: r.registration }; });
      rows.push({ ...base, bbox, patchSha256: patch.digest, segmentId, leafOff, presence, photos: [leafOff, presence],
        wideShare: tree.evidence?.[wide]?.vegetatedShare ?? null, shadowLeafOff: tree.evidence?.[shadowLeafOff] ?? null, shadowPresence: tree.evidence?.[shadowPresence] ?? null });
    } catch (error) { unmeasured.push({ ...base, why: error.message }); }
  }
  rows.sort((a, b) => a.edgeMetres - b.edgeMetres || a.id.localeCompare(b.id));
  return { rows, unmeasured };
}

// One brightness range for red, green and blue (colours keep their balance) and one for infrared, from the view
// itself: shaded forest is otherwise too dark to read.
function stretchFor(mosaic, view) {
  const px = new Float64Array(4), rgb = [], nir = [];
  for (let n = view[1]; n < view[3]; n += 0.32) for (let e = view[0]; e < view[2]; e += 0.32) { mosaicAt(mosaic, e, n, px); if (!Number.isNaN(px[0])) { rgb.push(px[0], px[1], px[2]); nir.push(px[3]); } }
  if (!rgb.length) return undefined;
  rgb.sort((a, b) => a - b); nir.sort((a, b) => a - b);
  const q = (a, f) => a[Math.min(a.length - 1, Math.floor(a.length * f))];
  const lo = q(rgb, 0.01), hi = Math.max(lo + 40, q(rgb, 0.995)), nlo = q(nir, 0.01), nhi = Math.max(nlo + 40, q(nir, 0.995));
  return { lo: [lo, lo, lo, nlo], hi: [hi, hi, hi, nhi] };
}

/**
 * One tree's sheet: the leaf-off row and the presence row, each as the photo, the photo with a ring where the
 * crown top projects, and infrared with the upper laser cells; then the laser's height and a wide presence view.
 * Where a photo cannot be aligned at the crown (or the segment is cut by the patch edge) that row is centred on
 * the laser position and its header says so. `size` writes the laser height and crown radius in the header.
 * Returns the PNG and what each photo row showed.
 */
export function drawSheet(ctx, raster, labels, tree, sheet, { size: showSize = false } = {}) {
  const half = 15, mpp = 1 / 12, size = Math.round(2 * half / mpp), gap = 6, head = 18;
  const patch = groupPatch(raster, labels.values, sheet.bbox), photos = groupPhotos(ctx, sheet.bbox);
  const canvas = new Canvas(4 * size + 3 * gap, 2 * (size + head) + gap, [20, 20, 20]);
  const ring = Math.max(1.5, tree.radiusMetres ?? 1.5) / mpp;
  const rows = photos.map((photo, row) => {
    let reading;
    try { reading = readUpperCrown(patch, sheet.segmentId, photo); } catch (error) { reading = { locations: [], vegetated: null, registration: ['none: ' + error.message] }; }
    const has = reading.locations.length > 0;
    const cx = has ? reading.locations.reduce((a, p) => a + p[0], 0) / reading.locations.length : tree.easting, cy = has ? reading.locations.reduce((a, p) => a + p[1], 0) / reading.locations.length : tree.northing;
    const view = [cx - half, cy - half, cx + half, cy + half], stretch = stretchFor(photo.mosaic, view), y0 = row * (size + head + gap);
    ['rgb', 'rgb', 'cir'].forEach((kind, col) => {
      const panel = renderLayer({ kind, mosaic: photo.mosaic, bbox: view, metresPerPixel: mpp, stretch });
      if (col === 1) panel.circle(size / 2, size / 2, ring, [255, 255, 255]);
      if (col === 2) for (const p of reading.locations) panel.dot(...toPixel(view, mpp, ...p), 1, [255, 215, 30]);
      canvas.text(col * (size + gap) + 3, y0 + 3, [sheet.code, photo.pin.date, ['PHOTO', has ? 'PHOTO + RING' : 'RING AT LASER POSITION', has ? 'INFRARED + TOP' : 'INFRARED (TOP NOT ALIGNED)'][col]].join('  '), [255, 255, 255], 2);
      canvas.blit(panel, col * (size + gap), y0 + head);
    });
    const x0 = 3 * (size + gap);
    if (row === 0) {
      const panel = renderLayer({ kind: 'hill', raster, bbox: [tree.easting - half, tree.northing - half, tree.easting + half, tree.northing + half], metresPerPixel: mpp });
      panel.circle(size / 2, size / 2, ring, [255, 255, 255]);
      const laser = ctx.config.laser.capturedOn.slice(0, 7);
      canvas.text(x0 + 3, y0 + 3, sheet.code + (showSize ? `  LASER ${laser}  H ${tree.objectHeightMetres.toFixed(1)} M  R ${(tree.radiusMetres ?? 1.5).toFixed(1)} M` : '  LASER HEIGHT ' + laser), [255, 255, 255], 2); canvas.blit(panel, x0, y0 + head);
    } else {
      const wide = [cx - 2 * half, cy - 2 * half, cx + 2 * half, cy + 2 * half];
      const panel = renderLayer({ kind: 'rgb', mosaic: photo.mosaic, bbox: wide, metresPerPixel: 2 * mpp, stretch: stretchFor(photo.mosaic, wide) });
      panel.circle(size / 2, size / 2, ring / 2, [255, 255, 255]);
      canvas.text(x0 + 3, y0 + 3, sheet.code + '  ' + photo.pin.date + '  WIDE 60 M', [255, 255, 255], 2); canvas.blit(panel, x0, y0 + head);
    }
    return { ...photo.pin, cells: reading.locations.length, vegetated: reading.vegetated, registration: reading.registration };
  });
  return { png: canvas.png(), rows, patchSha256: patch.digest };
}

export function prepareTopLossReview(ctx, candidates, options = {}) {
  const dir = path.join(ctx.paths.cacheDir, 'top-loss', ctx.round.id);
  fs.mkdirSync(dir, { recursive: true });
  const keyPath = path.join(dir, 'key.json');
  if (options.readings) {
    if (!fs.existsSync(keyPath)) throw Error('No sheet key: write the sheets first with --sheets DIR');
    const key = JSON.parse(fs.readFileSync(keyPath, 'utf8'));
    const files = options.readings.split(',').map(file => ({ file, text: fs.readFileSync(file, 'utf8') }));
    const { rows, table } = reconcileTopLoss(key.sheets, files.map(f => JSON.parse(f.text)));
    const decisions = topLossDecisions(rows);
    const out = path.join(dir, 'reconciled.json');
    fs.writeFileSync(out, JSON.stringify({ groundId: ctx.groundId, round: ctx.round.id, readingSha256: Object.fromEntries(files.map(f => [path.basename(f.file), sha256(f.text)])), table, rows, decisions }, null, 1) + '\n');
    let merged = 0;
    if (options.apply) {
      const holdPath = ctx.reviewFile('hold-review.json');
      const review = fs.existsSync(holdPath) ? JSON.parse(fs.readFileSync(holdPath, 'utf8')) : { schemaVersion: 1, kind: 'tree-hold-review', groundId: ctx.groundId, decisions: {} };
      for (const [k, decision] of Object.entries(decisions)) if (!review.decisions[k]) { review.decisions[k] = decision; merged++; }
      fs.writeFileSync(holdPath, JSON.stringify(review, null, 1) + '\n');
    }
    const count = verdict => Object.values(decisions).filter(d => d.verdict === verdict).length;
    return { status: 'done', message: `${rows.length} sheets joined: ${count('absent')} drawn trees both readers call absent, ${count('present')} held trees both call present, ` +
      `${rows.filter(r => r.outcome === 'unresolved').length} unresolved and unchanged. By stratum, with the decisions, in ${ctx.rel(out)}.` +
      (options.apply ? ` ${merged} new decisions written to ${ctx.rel(ctx.reviewFile('hold-review.json'))}; rebuild candidates.` : ' Add --apply to enter them in hold-review.json.') };
  }
  const { rows, unmeasured } = measureTopLoss(ctx, candidates, { reachMetres: options.reach ? Number(options.reach) : TOP_LOSS.reachMetres });
  const counts = {};
  for (const row of rows) { const s = topLossStratum(row) ?? 'too-few-cells'; counts[s] = (counts[s] ?? 0) + 1; }
  const queue = path.join(dir, 'queue.json');
  fs.writeFileSync(queue, JSON.stringify({ groundId: ctx.groundId, round: ctx.round.id, laser: ctx.config.laser.capturedOn, leafOff: ctx.leafOff.date, presence: ctx.presence.date, limits: TOP_LOSS, counts, unmeasured,
    rows: rows.map(row => ({ ...row, stratum: topLossStratum(row) })) }, null, 1) + '\n');
  const chosen = CHOSEN.reduce((sum, stratum) => sum + (counts[stratum] ?? 0), 0);
  let message = `${rows.length} detector trees beside play measured (${unmeasured.length} could not be). ${chosen} drawn trees lost their top or their shadow by ${ctx.presence.date}; ` +
    `${counts['held-top-live'] ?? 0} held trees still show a live top. Nearest play first in ${ctx.rel(queue)}.`;
  if (options.sheets) {
    const out = path.resolve(options.sheets);
    if (fs.existsSync(out) && fs.readdirSync(out).length) throw Error('The sheet folder must be new or empty, so nothing but sheets reaches a reader: ' + out);
    const byId = new Map(candidates.map(tree => [tree.id, tree]));
    const raster = loadRaster(ctx, 'residual-chm-050'), labels = loadRaster(ctx, 'detector-labels-050');
    const sheets = selectTopLossSheets(rows, { seed: options.seed ? Number(options.seed) : TOP_LOSS.seed });
    for (const sheet of sheets) {
      const folder = path.join(out, 'batch-' + sheet.batch);
      fs.mkdirSync(folder, { recursive: true });
      const { png } = drawSheet(ctx, raster, labels, byId.get(sheet.id), sheet);
      fs.writeFileSync(path.join(folder, sheet.code + '.png'), png);
      sheet.sheetSha256 = sha256(png);
    }
    fs.writeFileSync(keyPath, JSON.stringify({ groundId: ctx.groundId, round: ctx.round.id, made: new Date().toISOString(), sheets }, null, 1) + '\n');
    message += ` ${sheets.length} coded sheets in ${new Set(sheets.map(s => s.batch)).size} batches under ${out}; give each batch to two readers who see nothing else. The key stays in ${ctx.rel(keyPath)}.`;
  }
  return { status: 'done', message };
}
