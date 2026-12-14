#!/usr/bin/env node
/* The record of a look at every traced ring, kept ring by ring, and the rule that says which rings need a
   written verdict.

   node packages/course-geo/mapping/ring-review.mjs --build <build dir>            which rings need a look, and the command that draws them
   node packages/course-geo/mapping/ring-review.mjs --build <build dir> --record --looked <attendance.json> [--accept id="why" ...]
   node packages/course-geo/mapping/ring-review.mjs --build <build dir> --second <verdicts.json>      a second reviewer's doubts
   node packages/course-geo/mapping/ring-review.mjs --build <build dir> --resolve id="why the ring stands"   answer one of them
   node packages/course-geo/mapping/ring-review.mjs --build <build dir> --fault id="what is wrong, and what will put it right"

   The tracer scores each tee and green by how clearly the photo shows its edge (dPrime). At Bro Hof that score
   sat in trace-report.json while thirteen wrong tee decks went unseen: a score nobody reads is not a gate. So:
   - every ring is looked at on the sheets render-ring-sheets.py draws, and the look is recorded here;
   - a ring under the line (dPrime below 2.2, or kept as it started because the photo gave no edge) needs a
     verdict in words: why it is right although the photo does not show it. A ring a reviewer drew and kept
     as drawn is its own verdict, in decisions.json.
   The score finds the doubtful rings; it did not find them all (four wrong decks scored above the line), which is
   why the whole sheet is looked at and not only its head.

   A LOOK HOLDS FOR A RING UNTIL THAT RING CHANGES. The record keeps, for each ring, where it lay and how large
   it was when it was looked at (ringSignature). A new trace then asks for a look at the rings that are new or
   moved, and at no others. Until 27 November 2026 the record held one hash of the whole outline file, so moving
   one green by 0.9 m voided the look at all 104 of Tjusta's rings, and the second look with every answer given
   to it: the sheets were drawn 14 times there and the blind look taken 7 times. A look that
   has to be repeated whole is recorded without being taken. A look is also of a ring ON A PHOTO: the record
   names the photo the outlines were traced on, and outlines traced again on another are looked at whole.

   A SECOND LOOK. The first look is taken by whoever traced, who sees what they meant to draw. A second reviewer
   who has seen neither the decisions nor the scores looks at the blind sheets (render-ring-sheets.py --blind) and
   names the rings they doubt, each with a reason: { reviewer, reviewedOn, sheets, doubts: { <ring id>: <reason> } }.
   Recorded here, each doubt stays open, and fails the review, until it is answered in one of three ways: the ring
   was redrawn (it then moves, the open doubt on the old line goes, and the ring is listed as not yet seen by the
   second reviewer); a reason says why it stands (--resolve); or the reviewer is right and the ring cannot be put
   right yet, and it is kept as a FAULT with what will put it right (--fault). A fault is not hidden: the ground's
   walkthrough prints every one. An answered doubt stays answered while its ring stays where it was, also when a
   later second look raises it again. What the reviewer could not judge (shade, crowns) is kept beside the doubts.
   Both looks require the manifest of the pictures presented by render-ring-sheets.py. The reviewer returns
   its manifestSha256, reviewer, reviewedOn, sheets and the number of panels looked at on each sheet.
   At import the file checks each sheet's bytes. Only the receipts, with photo hashes and panel scales,
   follow the ground into CI. An earlier review without these receipts remains history. */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { deflateRawSync, inflateRawSync } from 'node:zlib';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
export const RING_SCORE_LINE = 2.2;
/* How far a ring may differ from what was looked at before it needs a new look: its centre or a side of its box
   by 0.3 m (two pixels of the photo), its area or the length of its edge by half a metre, squared for the area,
   or by half a percent. A trace again can shift a ring by a centimetre; a look cannot see that. */
export const LOOK_HOLDS = { movedMetres: 0.3, sizeMetres: 0.5, sizeShare: 0.005 };
const read = file => fs.readFileSync(path.join(ROOT, file));
const json = file => JSON.parse(read(file).toString('utf8'));
const round = value => Math.round(value * 100) / 100;

export const reviewPath = build => `${build}/mapping/ring-review.json`;
/** The record as it is written: a ring's eight numbers on one line, so that a ring that moved is one changed line. */
export function recordText(review) {
  const oneLine = (_, numbers) => `[${numbers.replace(/\n\s+/g, ' ')}]`;
  return `${JSON.stringify(review, null, 1).replace(/\[\n\s+(-?[\d.]+(?:,\n\s+-?[\d.]+)*)\n\s+\]/g, oneLine)}\n`;
}
/** A build's trace report; an older ground's exported outlines (export-model-surfaces.mjs) have none, and so no scores. */
export function traceOf(build) {
  if (fs.existsSync(path.join(ROOT, `${build}/mapping/trace-report.json`))) return json(`${build}/mapping/trace-report.json`);
  const surfaces = json(`${build}/mapping/playing-surfaces.geojson`);
  if (surfaces.status !== 'exported-from-model') throw new Error(`${build}: no trace report, and its outlines are not an export of its model`);
  return { slug: surfaces.slug, rows: [] };
}

/** What a look remembers of one ring: [centre E, centre N, area, edge length, west, south, east, north], in metres. */
export function ringSignature(feature) {
  const g = feature.geometry;
  if (g.type === 'Point') { const [x, y] = g.coordinates; return [x, y, 0, 0, x, y, x, y].map(round); }
  if (g.type !== 'Polygon' && g.type !== 'MultiPolygon') throw new Error(`${feature.id}: a ${g.type} is not a ring`);
  const polygons = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
  // reckoned from the first vertex: the coordinates are six and seven digits, their products would lose the metres
  const [ox, oy] = polygons[0][0][0];
  let area = 0, mx = 0, my = 0, edge = 0, west = Infinity, south = Infinity, east = -Infinity, north = -Infinity;
  for (const rings of polygons) for (const [k, ring] of rings.entries()) {
    let twice = 0, sx = 0, sy = 0;
    for (let i = 0; i < ring.length; i++) {
      const x0 = ring[i][0] - ox, y0 = ring[i][1] - oy, x1 = ring[(i + 1) % ring.length][0] - ox, y1 = ring[(i + 1) % ring.length][1] - oy;
      const cross = x0 * y1 - x1 * y0;
      twice += cross; sx += (x0 + x1) * cross; sy += (y0 + y1) * cross; edge += Math.hypot(x1 - x0, y1 - y0);
      if (k === 0) { west = Math.min(west, ring[i][0]); east = Math.max(east, ring[i][0]); south = Math.min(south, ring[i][1]); north = Math.max(north, ring[i][1]); }
    }
    if (!twice) continue;
    const share = (k === 0 ? 1 : -1) * Math.abs(twice / 2); // a hole takes its area away
    area += share; mx += share * sx / (3 * twice); my += share * sy / (3 * twice);
  }
  if (!(area > 0)) throw new Error(`${feature.id}: a ring without area`);
  return [ox + mx / area, oy + my / area, area, edge, west, south, east, north].map(round);
}

/** Whether a ring is still the ring that was looked at. */
export function lookHolds(seen, now) {
  if (!Array.isArray(seen) || seen.length !== 8) return false;
  const size = i => Math.abs(seen[i] - now[i]) <= Math.max(LOOK_HOLDS.sizeMetres, LOOK_HOLDS.sizeShare * seen[i]);
  return [0, 1, 4, 5, 6, 7].every(i => Math.abs(seen[i] - now[i]) <= LOOK_HOLDS.movedMetres) && size(2) && size(3);
}

/** The photo the outlines were traced on, as a look remembers it; an older ground's exported outlines name none. */
export function photoOf(surfaces) {
  const rasters = surfaces.provenance?.imagerySha256;
  return rasters ? createHash('sha256').update(JSON.stringify(Object.entries(rasters).sort())).digest('hex').slice(0, 16) : null;
}

/** The rings of these outlines that a recorded look has not seen as they are now: new ones, and ones that moved.
 * A look is of a ring on a photo, so outlines traced again on another photo are looked at whole. */
export function ringsToLookAt(surfaces, review) {
  const seen = review && (review.photo ?? null) === photoOf(surfaces) ? review.seen ?? {} : {};
  return surfaces.features.filter(f => !lookHolds(seen[f.id], ringSignature(f))).map(f => f.id);
}

/** The tees and greens whose edge the photo did not bear out, by ring id. */
export function ringsUnderTheLine(trace, prefix) {
  return trace.rows.filter(row => (row.kind === 'tee' || row.kind === 'green') && row.kept !== 'as-drawn' && (row.kept || row.dPrime < RING_SCORE_LINE))
    .map(row => ({ id: row.id ?? `${prefix}-${row.kind}-${String(row.hole).padStart(2, '0')}`, kind: row.kind, hole: row.hole, dPrime: row.dPrime, kept: row.kept ?? null }));
}

const prefixOf = surfaces => surfaces.features.find(f => f.properties.kind === 'green').id.replace(/-green-\d+$/, '');

export function ringCounts(surfaces) {
  const counts = {};
  for (const f of surfaces.features) counts[f.properties.kind] = (counts[f.properties.kind] ?? 0) + 1;
  return counts;
}

const listed = ids => `${ids.slice(0, 8).join(', ')}${ids.length > 8 ? `, and ${ids.length - 8} more` : ''}`;

const HASH = /^[a-f0-9]{64}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const sentence = value => typeof value === 'string' && value.trim().length >= 20;
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const assertThat = (ok, why) => { if (!ok) throw new Error(why); };
const byId = surfaces => new Map(surfaces.features.map(f => [f.id, f]));
const panelsOf = batch => batch.sheets.flatMap(sheet => sheet.panels);

// An area, a perimeter and a centre can all stay put while a notch moves. The compressed reference is the
// public ring geometry on which this panel was drawn. Equal shapes compare as strings; only a changed ring
// needs a geometric tolerance check. Compression is lossless and no aerial pixels enter the record.
const encoded = new WeakMap();
export function shapeAtLook(feature) {
  if (!encoded.has(feature)) encoded.set(feature, deflateRawSync(Buffer.from(JSON.stringify(feature.geometry.coordinates))).toString('base64'));
  return encoded.get(feature);
}

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function boundary(points) {
  const lengths = [0];
  for (let i = 1; i < points.length; i++) lengths.push(lengths[i - 1] + dist(points[i], points[i - 1]));
  const total = lengths.at(-1);
  return { points, fractions: lengths.map(value => value / total) };
}

function position({ points, fractions }, fraction) {
  const t = (fraction % 1 + 1) % 1;
  let lo = 0, hi = fractions.length - 1;
  while (hi > lo + 1) {
    const mid = (lo + hi) >> 1;
    if (fractions[mid] <= t) lo = mid; else hi = mid;
  }
  const span = fractions[hi] - fractions[lo], k = span > 0 ? (t - fractions[lo]) / span : 0;
  return points[lo].map((x, i) => x + k * (points[hi][i] - x));
}

/** Match a closed boundary by distance along its length, allowing either winding or a new starting vertex.
 * Between corresponding vertices each position is linear, so checking every vertex of BOTH curves bounds
 * the displacement of the segments between them as well. Ambiguous correspondences ask for a new look. */
export function boundaryHolds(before, after) {
  const limit = LOOK_HOLDS.movedMetres;
  if (before.length === after.length && before.every((p, i) => dist(p, after[i]) <= limit)) return true;
  const a = boundary(before), b = boundary(after), start = before[0];
  for (let i = 1; i < after.length; i++) {
    const [x, y] = after[i - 1], dx = after[i][0] - x, dy = after[i][1] - y, square = dx * dx + dy * dy;
    if (!square) continue;
    const k = Math.max(0, Math.min(1, ((start[0] - x) * dx + (start[1] - y) * dy) / square));
    if (dist(start, [x + k * dx, y + k * dy]) > limit) continue;
    const phase = b.fractions[i - 1] + k * (b.fractions[i] - b.fractions[i - 1]);
    for (const sign of [1, -1]) {
      if (before.every((p, j) => dist(p, position(b, phase + sign * a.fractions[j])) <= limit)
        && after.every((p, j) => dist(p, position(a, sign * (b.fractions[j] - phase))) <= limit)) return true;
    }
  }
  return false;
}

function shapeHolds(panel, feature) {
  if (!panel || panel.kind !== feature.properties.kind || panel.geometryType !== feature.geometry.type
    || !lookHolds(panel.seen, ringSignature(feature))) return false;
  if (panel.shape === shapeAtLook(feature)) return true;
  const before = decodeShape(panel.shape);
  if (!before) return false;
  const after = feature.geometry.coordinates;
  if (feature.geometry.type === 'Point') return dist(before, after) <= LOOK_HOLDS.movedMetres;
  // Compare exteriors with exteriors and inner rings with inner rings. A topology change is always a new look.
  const polygons = shape => feature.geometry.type === 'Polygon' ? [shape] : shape;
  const old = polygons(before), now = polygons(after);
  return old.length === now.length && old.every((poly, i) => poly.length === now[i].length
    && poly.every((ring, j) => boundaryHolds(ring, now[i][j])));
}

export function decodeShape(encodedShape) {
  try {
    return JSON.parse(inflateRawSync(Buffer.from(encodedShape, 'base64'), { maxOutputLength: 16 * 1024 * 1024 }));
  } catch {
    return null;
  }
}

/** The published record keeps only image identities. Neither the cache path nor the photo pixels leave the machine. */
/** The registered acquisition pins let a clean checkout verify either photo year, including on an exported
 * ground whose outlines carry no raster provenance. An undated input is identified explicitly by bytes. */
export function reviewPhotoSources(config, acquisitions) {
  if (!config?.imagery) return null;
  const sources = {};
  for (const record of acquisitions) for (const w of record.windows ?? []) {
    if (!w.rasterFile || !HASH.test(w.sha256)) continue;
    const days = [...new Set((w.sources ?? []).map(s => s.capturedAt?.slice(0, 10)).filter(Boolean))];
    sources[w.rasterFile] = { sha256: w.sha256, days };
  }
  const names = rasters => rasters.map(f => path.win32.basename(f));
  const groups = [config.imagery, ...(config.fairways?.flights ?? [])];
  for (const [captured, rasters] of Object.entries(config.compare ?? {})) {
    if (DAY.test(captured) && Array.isArray(rasters)) groups.push({ captured, rasters });
  }
  const dates = Object.fromEntries(groups.filter(g => g.captured && Array.isArray(g.rasters))
    .map(g => [JSON.stringify(names(g.rasters).sort()), g.captured]));
  return { primary: names(config.imagery.rasters), dates, sources };
}

function buildSurfaces(build, bytes = read(build + '/mapping/playing-surfaces.geojson')) {
  const configFile = sheetConfigOf(build);
  const config = configFile ? json(configFile) : null;
  const directory = config?.groundId ? path.join(ROOT, 'geo_data/course-v2', config.groundId, 'acquisition') : null;
  const records = directory && fs.existsSync(directory) ? fs.readdirSync(directory).filter(name => /^orthophoto-.*\.json$/.test(name))
    .map(name => JSON.parse(fs.readFileSync(path.join(directory, name), 'utf8'))) : [];
  return { ...JSON.parse(bytes), reviewPhotoSources: reviewPhotoSources(config, records) };
}

function photoEvidence(photos, surfaces) {
  assertThat(Array.isArray(photos) && photos.length, 'the sheets need their source photos');
  const rules = surfaces.reviewPhotoSources;
  const result = photos.map((photo, index) => {
    assertThat(Array.isArray(photo?.files) && photo.files.length, 'a photo has no source files');
    const files = photo.files.map(({ file, sha256 }) => {
      assertThat(typeof file === 'string' && file.length && HASH.test(sha256), 'invalid photo filename or checksum');
      return { file: path.win32.basename(file), sha256 };
    });
    assertThat(new Set(files.map(f => f.file)).size === files.length, 'duplicate photo filename');
    const names = files.map(f => f.file);
    if (rules) {
      if (index === 0) assertThat(JSON.stringify(names) === JSON.stringify(rules.primary), 'the presented primary photo files/order differ from the trace configuration');
      for (const f of files) {
        const source = rules.sources[f.file];
        if (source) assertThat(source.sha256 === f.sha256, f.file + ': photo differs from its acquisition');
      }
      const days = [...new Set(names.flatMap(name => rules.sources[name]?.days ?? []))];
      const expected = rules.dates[JSON.stringify([...names].sort())] ?? (days.length === 1 ? days[0] : null);
      if (expected) assertThat(photo.captured === expected, 'expected photo date ' + expected + ' for ' + names.join(', '));
    }
    assertThat(photo.captured == null || DAY.test(photo.captured), 'invalid photo capture date');
    return { captured: photo.captured ?? null, ...(photo.captured ? {} : { dateStatus: 'unknown; identified by file checksum' }), files };
  });
  const primary = surfaces.provenance?.imagerySha256;
  if (primary) {
    const presented = new Map(result[0].files.map(file => [file.file, file.sha256]));
    assertThat(Object.keys(primary).length === presented.size && Object.entries(primary).every(([file, sha]) => presented.get(path.win32.basename(file)) === sha),
      'the primary photo differs from the one the outlines were traced on');
  }
  return result;
}

function checkPanel(panel, feature) {
  assertThat(typeof panel?.id === 'string' && panel.id.length && ['Point', 'Polygon', 'MultiPolygon'].includes(panel.geometryType), 'invalid sheet panel identity or geometry');
  if (feature) {
    assertThat(feature.geometry.type === panel.geometryType, panel.id + ': panel geometry differs from the outline');
    assertThat(panel.geometryType !== 'Point' || ['tee-mark', 'tee'].includes(feature.properties.kind), panel.id + ': unexpected point feature');
  }
  assertThat(Number.isFinite(panel.metresPerPixel) && panel.metresPerPixel > 0, panel.id + ': missing or invalid viewport scale');
  const { bounds, pixels, metresPerPixel } = panel;
  assertThat(Array.isArray(bounds) && bounds.length === 4 && bounds.every(Number.isFinite)
    && Array.isArray(pixels) && pixels.length === 2 && pixels.every(n => Number.isSafeInteger(n) && n > 0)
    && [0, 1].every(i => Math.abs(bounds[i + 2] - bounds[i] - pixels[i] * metresPerPixel) < 0.001), panel.id + ': invalid viewport dimensions');
}

function checkBatch(batch, surfaces, blind) {
  assertThat(batch?.blind === blind && HASH.test(batch.manifestSha256), 'wrong look or missing sheet manifest identity');
  assertThat(typeof batch.reviewer === 'string' && batch.reviewer.trim().length >= 12 && DAY.test(batch.reviewedOn), 'each look needs its reviewer and date');
  photoEvidence(batch.photos, surfaces);
  assertThat(Array.isArray(batch.sheets) && batch.sheets.length, 'the look contains no sheets');
  const features = byId(surfaces);
  for (const sheet of batch.sheets) {
    assertThat(typeof sheet.file === 'string' && path.win32.basename(sheet.file) === sheet.file && /\.jpg$/i.test(sheet.file) && HASH.test(sheet.sha256),
      'invalid sheet filename or checksum');
    assertThat(Array.isArray(sheet.panels) && sheet.panels.length, sheet.file + ': no presented panels');
    for (const panel of sheet.panels) checkPanel(panel, features.get(panel.id));
  }
}

/** Read the renderer's manifest and the pictures beside it before giving a look any credit. A render may span
 * several routings. Import just this routing's panels after validating the attendance for the entire manifest. */
export function readSheetLook(manifestFile, attendance, { surfaces, slug, surfaceSha256, blind }) {
  const bytes = fs.readFileSync(manifestFile), manifest = JSON.parse(bytes);
  const manifestSha256 = sha256(bytes);
  assertThat(manifest.schemaVersion === 1 && manifest.blind === blind, 'use the current manifest for the correct first or blind look');
  assertThat(attendance?.manifestSha256 === manifestSha256, 'the reviewer did not identify this exact sheet manifest');
  assertThat(manifest.surfaces?.[slug] === surfaceSha256 && HASH.test(surfaceSha256), slug + ': the outlines have changed since these sheets were drawn');
  const photos = photoEvidence(manifest.photos, surfaces);
  const batch = { manifestSha256, blind, reviewer: attendance.reviewer, reviewedOn: attendance.reviewedOn, photos, sheets: manifest.sheets };
  checkBatch(batch, surfaces, blind);
  const names = new Set(manifest.sheets.map(s => s.file));
  assertThat(names.size === manifest.sheets.length, 'duplicate sheet filename');
  assertThat(Array.isArray(attendance.sheets) && attendance.sheets.length === names.size && new Set(attendance.sheets).size === names.size
    && attendance.sheets.every(name => names.has(name)), 'reviewed sheets differ from the manifest');
  assertThat(attendance.looked && Object.keys(attendance.looked).length === names.size, 'missing or unexpected sheet attendance');
  const features = byId(surfaces), seen = new Set(), sheets = [];
  for (const sheet of manifest.sheets) {
    assertThat(attendance.looked[sheet.file] === sheet.panels.length, sheet.file + ': reviewed panel count differs from the rendered sheet');
    assertThat(sha256(fs.readFileSync(path.join(path.dirname(manifestFile), sheet.file))) === sheet.sha256, sheet.file + ': rendered sheet bytes changed');
    for (const panel of sheet.panels) {
      assertThat(!seen.has(panel.id), 'duplicate presented panel ' + panel.id);
      seen.add(panel.id);
    }
    const panels = sheet.panels.filter(p => features.has(p.id)).map(p => {
      const signature = ringSignature(features.get(p.id));
      const [west, south, east, north] = signature.slice(4);
      assertThat(west >= p.bounds[0] - 0.01 && south >= p.bounds[1] - 0.01 && east <= p.bounds[2] + 0.01 && north <= p.bounds[3] + 0.01, p.id + ': the viewport clips this feature');
      const feature = features.get(p.id);
      return { id: p.id, kind: feature.properties.kind, geometryType: p.geometryType, metresPerPixel: p.metresPerPixel, pixels: p.pixels, bounds: p.bounds,
        seen: signature, shape: shapeAtLook(feature) };
    });
    if (panels.length) sheets.push({ file: sheet.file, sha256: sheet.sha256, panels });
  }
  for (const id of [...Object.keys(attendance.doubts ?? {}), ...Object.keys(attendance.cannotTell ?? {})]) {
    assertThat(seen.has(id), 'reviewer named ' + id + ' outside the presented sheets');
  }
  assertThat(sheets.length, slug + ': none of the presented panels belongs to this routing');
  return { ...batch, sheets };
}

function evidenceById(batches) {
  const map = new Map();
  for (const batch of batches ?? []) for (const panel of panelsOf(batch)) map.set(panel.id, { batch, panel });
  return map;
}

function currentLooks(surfaces, review, blind) {
  const ids = surfaces.features.map(f => f.id);
  if (review?.schemaVersion !== 3 || review.photo !== photoOf(surfaces)) return ids;
  const evidence = evidenceById(blind ? review.second?.evidence : review.evidence);
  const invalid = new Set();
  for (const batch of (blind ? review.second?.evidence : review.evidence) ?? []) {
    try { photoEvidence(batch.photos, surfaces); }
    catch { for (const p of panelsOf(batch)) invalid.add(p.id); }
  }
  return surfaces.features.filter(f => invalid.has(f.id) || !shapeHolds(evidence.get(f.id)?.panel, f)).map(f => f.id);
}

/** Keep the original sheet identity and scale of each still-current panel, including those from other sittings. */
function keepEvidence(batches, keep) {
  return (batches ?? []).flatMap(batch => {
    const sheets = batch.sheets.flatMap(sheet => {
      const panels = sheet.panels.filter(panel => keep.has(panel.id));
      return panels.length ? [{ ...sheet, panels }] : [];
    });
    return sheets.length ? [{ ...batch, sheets }] : [];
  });
}

function updateEvidence(before, look, surfaces, stale) {
  const superseded = new Set([...stale, ...panelsOf(look).map(p => p.id)]);
  const keep = new Set(surfaces.features.map(f => f.id).filter(id => !superseded.has(id)));
  return [...keepEvidence(before, keep), look];
}

function evidenceErrors(build, batches, surfaces, blind) {
  const ids = byId(surfaces), seen = new Set();
  try {
    assertThat(Array.isArray(batches), 'no sheet evidence recorded');
    for (const batch of batches) {
      checkBatch(batch, surfaces, blind);
      for (const panel of panelsOf(batch)) {
        assertThat(ids.has(panel.id) && !seen.has(panel.id), 'unexpected or duplicate presented panel ' + panel.id);
        assertThat(Array.isArray(panel.seen) && panel.seen.length === 8 && panel.seen.every(Number.isFinite), panel.id + ': missing reviewed geometry');
        seen.add(panel.id);
      }
    }
    return [];
  } catch (error) {
    return [build + ': ' + (blind ? 'blind' : 'first') + ' look: ' + error.message];
  }
}

/** The same outline and low-score checks apply to the historical record and to a current first look. */
export function outlineRecordProblems(build, review, surfaces, trace) {
  const errors = [];
  if (![2, 3].includes(review.schemaVersion) || review.slug !== trace.slug) errors.push(build + ': ring review version or course mismatch');
  if (!DAY.test(review.reviewedOn ?? '') || typeof review.reviewer !== 'string' || review.reviewer.length < 12) errors.push(build + ': the ring review needs a date and who looked');
  const moved = ringsToLookAt(surfaces, review);
  if (review.photo !== photoOf(surfaces)) errors.push(build + ': the primary photo has changed since the first look');
  else if (moved.length) errors.push(build + ': moved or missing first looks: ' + listed(moved));
  const ids = byId(surfaces);
  for (const id of review.redrawn ?? []) if (!ids.has(id)) errors.push(build + ': unknown redrawn ring ' + id);
  const low = ringsUnderTheLine(trace, prefixOf(surfaces));
  for (const ring of low) if (!sentence(review.accepted?.[ring.id])) errors.push(build + ': ' + ring.id + ' is under the line and has no verdict');
  for (const id of Object.keys(review.accepted ?? {})) if (!low.some(r => r.id === id)) errors.push(build + ': unexpected low-score verdict for ' + id);
  errors.push(...secondLookErrors(build, review, ids));
  return errors;
}

/** Stage 3 requires exact first and blind presentation evidence even for a course originally built before this gate. */
export function reviewProblems(build, review, surfaces, trace) {
  const errors = outlineRecordProblems(build, review, surfaces, trace);
  if (review.schemaVersion !== 3) return [...errors, build + ': historical record without sheet evidence; both first and blind looks are owed'];
  const firstProblems = evidenceErrors(build, review.evidence, surfaces, false);
  const blindProblems = evidenceErrors(build, review.second?.evidence, surfaces, true);
  errors.push(...firstProblems, ...blindProblems);
  if (!firstProblems.length) {
    const owed = currentLooks(surfaces, review, false);
    if (owed.length) errors.push(build + ': first look still owes ' + listed(owed));
  }
  if (!blindProblems.length) {
    const owed = currentLooks(surfaces, review, true);
    if (owed.length) errors.push(build + ': blind look still owes ' + listed(owed));
    if (review.second.unseen?.length) errors.push(build + ': unseen by the blind reviewer: ' + listed(review.second.unseen));
    if (!firstProblems.length) {
      const first = evidenceById(review.evidence);
      for (const [id, { batch }] of evidenceById(review.second.evidence)) {
        if (first.get(id)?.batch.reviewer === batch.reviewer) errors.push(build + ': ' + id + ' needs an independent blind reviewer');
      }
    }
  }
  const ids = byId(surfaces);
  errors.push(...secondLookErrors(build + ' first look', { second: review }, ids));
  for (const [role, record] of [['first', review], ['blind', review.second]]) {
    for (const [id, reason] of Object.entries(record?.cannotTell ?? {})) {
      const disposition = record.cannotTellAnswers?.[id];
      if (!ids.has(id) || typeof reason !== 'string' || reason.length < 10 || !disposition
        || ![disposition.resolution, disposition.fault].some(sentence) || (disposition.resolution && disposition.fault)) {
        errors.push(build + ': ' + role + ' cannot tell on ' + id + ' needs its own evidence-based resolution or stated source limitation');
      }
    }
  }
  return errors;
}

/** Why a build's ring review does not hold, as a list (empty when it holds). */
export function reviewErrors(build) {
  if (!fs.existsSync(path.join(ROOT, reviewPath(build)))) return [`${build}: no ring review; draw the sheets, look at them and record it`];
  return reviewProblems(build, json(reviewPath(build)), buildSurfaces(build), traceOf(build));
}

/** Why a recorded second look does not hold: one of its doubts is unanswered. */
export function secondLookErrors(build, review, ids) {
  const second = review.second, errors = [];
  if (!second) return errors;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(second.reviewedOn ?? '') || typeof second.reviewer !== 'string' || second.reviewer.length < 12) errors.push(`${build}: the second look needs a date and who looked`);
  for (const [id, doubt] of Object.entries(second.doubts ?? {})) {
    if (!ids.has(id)) errors.push(`${build}: the second look doubts ${id}, which is not in the outlines`);
    else if (![doubt.resolution, doubt.fault].some(said => typeof said === 'string' && said.length >= 20)) errors.push(`${build}: the second look doubts ${id} (${doubt.reason}); redraw it, or answer it with --resolve or --fault`);
    else if (doubt.resolution && doubt.fault) errors.push(`${build}: ${id} both stands and is a fault; it is one or the other`);
  }
  return errors;
}

const answered = doubt => Boolean(doubt && (doubt.resolution || doubt.fault));

/** A second reviewer's verdicts as the record keeps them. Every new doubt is open until it is answered; a doubt
 * that was answered stays answered while its ring is the ring the answer was given for (`unseen` names the others). */
export function secondLook(verdicts, ids, previous = null) {
  const moved = new Set(previous?.unseen ?? []), doubts = {};
  for (const [id, doubt] of Object.entries(previous?.doubts ?? {})) if (ids.has(id) && answered(doubt)) doubts[id] = doubt;
  for (const [id, reason] of Object.entries(verdicts.doubts ?? {})) {
    if (!ids.has(id)) continue; // a ring of another build on the same sheets
    if (typeof reason !== 'string' || reason.length < 10) throw new Error(`the doubt on ${id} needs a reason`);
    // an answer was given for the line that was doubted: on a ring that has moved since, the doubt is a new one
    if (!doubts[id] || moved.has(id)) doubts[id] = { reason, resolution: null, fault: null };
  }
  const kept = Object.entries(previous?.cannotTell ?? {}).filter(([id]) => ids.has(id) && !moved.has(id));
  const cannotTell = Object.fromEntries([...kept, ...Object.entries(verdicts.cannotTell ?? {}).filter(([id]) => ids.has(id))]);
  // nothing is left unseen: the reviewer is given the sheets this tool names, which hold every ring they had not seen
  return { reviewer: verdicts.reviewer, reviewedOn: verdicts.reviewedOn, sheets: verdicts.sheets ?? null, looked: verdicts.looked ?? null, unseen: [], doubts, cannotTell };
}

/** A sheet-by-sheet second look (the rock's and the hard ground's) is shown the sheets that changed, not every sheet:
 * what was said of the others stands, their open doubts and the answers to what could not be told there included.
 * secondLook keeps only answered doubts, since a ring look is shown every ring it has not seen. */
export function keepUnnamedSheets(second, previous, named) {
  if (!previous) return second;
  const doubts = { ...second.doubts };
  for (const [id, doubt] of Object.entries(previous.doubts ?? {})) if (!named.has(id) && !(id in doubts)) doubts[id] = doubt;
  const answers = Object.fromEntries(Object.entries(previous.cannotTellAnswers ?? {}).filter(([id]) => !named.has(id) && second.cannotTell?.[id]));
  return { ...second, doubts, ...(Object.keys(answers).length ? { cannotTellAnswers: answers } : {}) };
}

/** A second look after the first look was taken again: the rings that moved are ones the second reviewer has not
 * seen, an open doubt on one of them went with the line it doubted, and what was said of a ring that is gone goes. */
export function carrySecondLook(second, moved, ids) {
  if (!second) return null;
  const gone = new Set(moved);
  const keep = entries => Object.fromEntries(Object.entries(entries ?? {}).filter(([id, value]) => ids.has(id) && !(gone.has(id) && !answered(value))));
  return { ...second, unseen: [...new Set([...(second.unseen ?? []), ...moved])].filter(id => ids.has(id)).sort(),
    doubts: keep(second.doubts), cannotTell: Object.fromEntries(Object.entries(second.cannotTell ?? {}).filter(([id]) => ids.has(id) && !gone.has(id))) };
}

/** Record the first look only for IDs actually presented. Incremental imports retain the other current panels. */
export function recordLook(previous, surfaces, trace, { look, attendance = {}, redrawn = null, accept = {} }) {
  checkBatch(look, surfaces, false);
  const ids = new Set(surfaces.features.map(f => f.id));
  const moved = previous?.schemaVersion === 3 ? currentLooks(surfaces, previous, false) : ringsToLookAt(surfaces, previous);
  const stale = currentLooks(surfaces, previous, false);
  const evidence = updateEvidence(previous?.evidence, look, surfaces, stale);
  const panels = evidenceById(evidence);
  const seen = Object.fromEntries([...panels].map(([id, { panel }]) => [id, panel.seen]).sort(([a], [b]) => a.localeCompare(b)));
  const low = new Set(ringsUnderTheLine(trace, prefixOf(surfaces)).map(r => r.id));
  const accepted = Object.fromEntries(Object.entries(previous?.accepted ?? {}).filter(([id]) => !moved.includes(id) && low.has(id)));
  for (const [id, reason] of Object.entries(accept)) {
    assertThat(low.has(id) && panels.has(id) && sentence(reason), 'invalid low-score disposition for ' + id);
    accepted[id] = reason;
  }
  const second = carrySecondLook(previous?.second, moved, ids);
  if (second) {
    const blindOwed = new Set(currentLooks(surfaces, previous, true));
    second.evidence = keepEvidence(second.evidence, new Set([...ids].filter(id => !blindOwed.has(id))));
    second.unseen = [...blindOwed].sort();
    second.cannotTellAnswers = Object.fromEntries(Object.entries(second.cannotTellAnswers ?? {}).filter(([id]) => id in second.cannotTell && !moved.includes(id)));
  }
  const findings = currentFindings(previous, attendance, new Set(panelsOf(look).map(p => p.id)), moved, ids);
  return { schemaVersion: 3, slug: trace.slug, reviewedOn: look.reviewedOn, reviewer: look.reviewer, photo: photoOf(surfaces), seen, evidence, ...findings,
    redrawn: (redrawn ?? previous?.redrawn ?? []).filter(id => ids.has(id)), accepted, ...(second ? { second } : {}) };
}

/** A blind verdict can answer only for sheets that the first look saw and the independent reviewer opened.
 * Re-reviewing one panel cannot discard a doubt on another one. Water uses its own body/tile coverage workflow. */
export function recordBlindLook(review, surfaces, look, verdicts) {
  assertThat(review?.schemaVersion === 3, 'record the evidence for the first look before the blind look');
  checkBatch(look, surfaces, true);
  const firstOwed = new Set(currentLooks(surfaces, review, false)), first = evidenceById(review.evidence);
  const presented = new Set(panelsOf(look).map(p => p.id));
  for (const id of presented) {
    assertThat(!firstOwed.has(id) && first.has(id), 'first look is owed on ' + id);
    assertThat(first.get(id).batch.reviewer !== look.reviewer, id + ' needs an independent blind reviewer');
  }
  const previous = review.second;
  const stale = currentLooks(surfaces, review, true);
  const evidence = updateEvidence(previous?.evidence, look, surfaces, stale);
  const covered = evidenceById(evidence);
  const unseen = surfaces.features.map(f => f.id).filter(id => !covered.has(id)).sort();
  const findings = currentFindings(previous, verdicts, presented, stale, new Set(surfaces.features.map(f => f.id)));
  return { ...review, second: { reviewer: look.reviewer, reviewedOn: look.reviewedOn, unseen, ...findings, evidence } };
}

function currentFindings(previous, verdicts, presented, stale, ids) {
  const kept = entries => Object.fromEntries(Object.entries(entries ?? {}).filter(([id]) => ids.has(id) && !stale.includes(id)));
  const doubts = kept(previous?.doubts), cannotTell = kept(previous?.cannotTell), cannotTellAnswers = kept(previous?.cannotTellAnswers);
  // A missing historical receipt is not a correction. Only a new reason or an explicit disposition changes
  // a known fault, including one the reviewer did not repeat this sitting.
  for (const [id, item] of Object.entries(previous?.doubts ?? {})) {
    if (ids.has(id) && item.fault) doubts[id] = item;
  }
  for (const [id, reason] of Object.entries(verdicts.doubts ?? {})) {
    if (!presented.has(id)) continue; // a shared manifest can contain the other routing
    assertThat(typeof reason === 'string' && reason.trim().length >= 10, id + ': a doubt needs its reason');
    if (doubts[id]?.reason !== reason || stale.includes(id)) doubts[id] = { reason, resolution: null, fault: null };
  }
  for (const [id, reason] of Object.entries(verdicts.cannotTell ?? {})) {
    if (!presented.has(id)) continue;
    assertThat(typeof reason === 'string' && reason.trim().length >= 10, id + ': cannot tell needs its reason');
    if (cannotTell[id] !== reason || stale.includes(id)) delete cannotTellAnswers[id];
    cannotTell[id] = reason;
  }
  return { doubts, cannotTell, cannotTellAnswers };
}

export function answerFinding(review, id, resolution, text, cannotTell = false, first = false) {
  const second = first ? review : review?.second;
  assertThat(review?.schemaVersion === 3 && second && sentence(text), 'a recorded look and an evidence-based answer of 20+ characters are required');
  assertThat(['resolution', 'fault'].includes(resolution), 'unrecognised disposition');
  if (cannotTell || (!second.doubts?.[id] && second.cannotTell?.[id])) {
    assertThat(Object.hasOwn(second.cannotTell ?? {}, id), 'the second look has no cannot-tell on ' + id);
    second.cannotTellAnswers ??= {};
    second.cannotTellAnswers[id] = { resolution: null, fault: null, [resolution]: text };
  } else {
    assertThat(Object.hasOwn(second.doubts ?? {}, id), 'the second look has no doubt on ' + id);
    Object.assign(second.doubts[id], { resolution: null, fault: null, [resolution]: text });
  }
}

/** A recorded second look in numbers: its doubts that stand answered, and those kept as faults, by ring id. */
export function secondLookSummary(second) {
  if (!second) return null;
  const doubts = Object.entries(second.doubts ?? {});
  return { reviewer: second.reviewer, reviewedOn: second.reviewedOn, doubts: doubts.length, stand: doubts.filter(([, d]) => d.resolution).map(([id]) => id),
    faults: doubts.filter(([, d]) => d.fault).map(([id, d]) => ({ id, fault: d.fault })), open: doubts.filter(([, d]) => !d.resolution && !d.fault).map(([id]) => id),
    cannotTell: Object.keys(second.cannotTell ?? {}).length, unseen: second.unseen ?? [] };
}

/** What a build's looks still owe: the rings the first look has not seen as they are, and those the second has not. */
export function looksOwed(build) {
  const surfaces = buildSurfaces(build);
  const review = fs.existsSync(path.join(ROOT, reviewPath(build))) ? json(reviewPath(build)) : null;
  return { ids: surfaces.features.map(f => f.id), first: currentLooks(surfaces, review, false), second: currentLooks(surfaces, review, true) };
}

/** The trace configuration that draws a build's sheets: its own, or its ground's (two routings share one). */
export function sheetConfigOf(build) {
  const own = `${build}/mapping/trace-config.json`;
  if (fs.existsSync(path.join(ROOT, own))) return own;
  for (const dir of fs.readdirSync(ROOT, { withFileTypes: true })) {
    const file = `${dir.name}/mapping/trace-config.json`;
    if (dir.isDirectory() && fs.existsSync(path.join(ROOT, file)) && json(file).courses?.some(course => course.outDir === `${build}/mapping`)) return file;
  }
  return null;
}

/** The older grounds' builds whose published outlines are exported for the looks (export-model-surfaces.mjs). */
export function exportedBuilds() {
  return [...new Set(json('apps/golf/public/courses/index.json').courses.map(c => c.build))].filter(build => {
    const file = path.join(ROOT, `${build}/mapping/playing-surfaces.geojson`);
    return fs.existsSync(file) && !fs.existsSync(path.join(ROOT, `${build}/mapping/trace-report.json`)) && JSON.parse(fs.readFileSync(file, 'utf8')).status === 'exported-from-model';
  });
}

/** The builds traced with the shared tracer, from the published catalogue. */
export function tracedBuilds() {
  return json('apps/golf/public/courses/index.json').courses.map(c => c.build).filter(build => fs.existsSync(path.join(ROOT, `${build}/mapping/trace-report.json`)));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2), flag = name => { const i = argv.indexOf(`--${name}`); return i < 0 ? null : argv[i + 1]; };
  const build = flag('build');
  if (!build) throw new Error('usage: ring-review.mjs --build <build> [--record --looked <attendance.json> | --second <verdicts.json>] [--manifest <manifest.json>]');
  const surfaceFile = path.join(ROOT, build, 'mapping/playing-surfaces.geojson');
  const bytes = fs.readFileSync(surfaceFile), surfaces = buildSurfaces(build, bytes), trace = traceOf(build);
  const reviewFile = path.join(ROOT, reviewPath(build));
  const stored = () => fs.existsSync(reviewFile) ? JSON.parse(fs.readFileSync(reviewFile, 'utf8')) : null;
  const pairs = name => Object.fromEntries(argv.flatMap((arg, i) => { if (arg !== '--' + name) return []; const [id, ...said] = argv[i + 1].split('='); return [[id, said.join('=')]]; }));
  const configFile = sheetConfigOf(build);
  const importLook = (name, blind) => {
    const file = flag(name);
    assertThat(file, '--' + name + ' needs the reviewer attendance JSON');
    const attendance = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (flag('reviewer')) assertThat(attendance.reviewer === flag('reviewer'), 'reviewer does not match the attendance');
    const firstBuild = configFile ? path.dirname(path.dirname(configFile)) : build;
    const manifestFile = flag('manifest') || path.join(ROOT, firstBuild, 'cache', blind ? 'ring-sheets-blind' : 'ring-sheets', 'manifest.json');
    const look = readSheetLook(manifestFile, attendance, { surfaces, slug: trace.slug, surfaceSha256: sha256(bytes), blind });
    return { look, attendance };
  };
  const answers = ['resolve', 'fault'].flatMap(name => ['', '-first'].flatMap(role => ['', '-cannot'].map(kind =>
    [name + role + kind, name === 'resolve' ? 'resolution' : 'fault', Boolean(kind), Boolean(role)])));
  const firstLook = argv.includes('--record'), blindLook = !!flag('second');
  assertThat(!(firstLook && blindLook), 'record the first and blind sittings separately');
  if (firstLook || blindLook || answers.some(([flagName]) => flag(flagName))) {
    const lockFile = reviewFile + '.lock';
    const lock = fs.openSync(lockFile, 'wx');
    const temporary = reviewFile + '.' + process.pid + '.tmp';
    try {
      let review = stored();
      if (firstLook) {
        const { look, attendance } = importLook('looked', false);
        review = recordLook(review, surfaces, trace, { look, attendance, redrawn: flag('redrawn')?.split(',').filter(Boolean), accept: pairs('accept') });
      }
      if (blindLook) {
        const { look, attendance } = importLook('second', true);
        review = recordBlindLook(review, surfaces, look, attendance);
      }
      for (const [name, field, cannotTell, first] of answers) {
        for (const [id, said] of Object.entries(pairs(name))) answerFinding(review, id, field, said, cannotTell, first);
      }
      fs.writeFileSync(temporary, recordText(review), { flag: 'wx' });
      fs.renameSync(temporary, reviewFile);
    } finally {
      fs.rmSync(temporary, { force: true });
      fs.closeSync(lock);
      fs.unlinkSync(lockFile);
    }
  }
  const errors = reviewErrors(build), owed = looksOwed(build), second = stored()?.second ?? null;
  const config = sheetConfigOf(build) ?? '<trace-config.json>';
  const draw = (only, blind) => (only.length ? `python packages/course-geo/mapping/render-ring-sheets.py --config ${config}${blind ? ' --blind' : ''}${only.length < owed.ids.length ? ` --only ${only.join(',')}` : ''}` : null);
  console.log(JSON.stringify({ build, rings: ringCounts(surfaces), underTheLine: ringsUnderTheLine(trace, prefixOf(surfaces)),
    toLookAt: owed.first, draw: draw(owed.first, false),
    secondLook: secondLookSummary(second) ?? 'none recorded', ...(owed.second?.length ? { drawBlind: draw(owed.second, true) } : {}), errors }, null, 1));
  process.exitCode = errors.length ? 1 : 0;
}
