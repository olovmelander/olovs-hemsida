import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { checkGroundQuality } from '../check-course-quality.mjs';
import { distanceToCells } from '../../packages/course-v2/vegetation/canopy-fields.mjs';
import { insidePolygon, readWoodlandAreas } from './woodland.mjs';

const round = (n) => Math.round(n * 100) / 100;
const p95 = (values) => (values.length ? values.toSorted((a, b) => a - b)[Math.ceil(values.length * 0.95) - 1] : null);

// A narrow timber stack can contain only one or two of the stand metric's 1 m
// cells. Sample the traced opening on a fixed world grid, including its holes.
function openingCover(area, draws) {
  const pitch = 0.25, ring = area.rings[0];
  const bounds = ring.reduce(([w, s, e, n], [x, y]) =>
    [Math.min(w, x), Math.min(s, y), Math.max(e, x), Math.max(n, y)], [Infinity, Infinity, -Infinity, -Infinity]);
  const [west, south, east, north] = bounds;
  const nearby = draws.filter(p => p.easting + p.radius >= west && p.easting - p.radius <= east &&
    p.northing + p.radius >= south && p.northing - p.radius <= north);
  const owners = new Set();
  let cells = 0, covered = 0;
  for (let y = Math.floor(south / pitch); y < Math.ceil(north / pitch); y++) {
    const n = (y + 0.5) * pitch;
    const row = nearby.filter(p => Math.abs(p.northing - n) <= p.radius);
    for (let x = Math.floor(west / pitch); x < Math.ceil(east / pitch); x++) {
      const e = (x + 0.5) * pitch;
      if (!insidePolygon(e, n, area.rings)) continue;
      cells++;
      let under = false;
      for (const p of row) {
        if ((e - p.easting) ** 2 + (n - p.northing) ** 2 > p.radius ** 2) continue;
        under = true;
        owners.add(p.id);
      }
      if (under) covered++;
    }
  }
  return { sampleSpacingMetres: pitch, sampledAreaM2: cells * pitch ** 2,
    projectedCoverPercent: cells ? round(100 * covered / cells) : null,
    ...(area.visibleFromAbove && cells && cells === covered ? { fullOverhangIds: [...owners].sort() } : {}) };
}

/* the gaps of a raster mask that do not reach its border, each as its cells (4-connected) */
function enclosedGaps(mask, width, height, excluded) {
  const seen = new Uint8Array(width * height), gaps = [];
  for (let start = 0; start < mask.length; start++) {
    if (mask[start] || seen[start] || excluded?.[start]) continue;
    const stack = [start], cells = [];
    let open = false;
    seen[start] = 1;
    while (stack.length) {
      const i = stack.pop(), x = i % width, y = (i - x) / width;
      cells.push(i);
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) open = true;
      for (const j of [x > 0 ? i - 1 : -1, x + 1 < width ? i + 1 : -1, y > 0 ? i - width : -1, y + 1 < height ? i + width : -1]) {
        if (j < 0) continue;
        if (excluded?.[j]) open = true;
        else if (!mask[j] && !seen[j]) { seen[j] = 1; stack.push(j); }
      }
    }
    if (!open) gaps.push(cells);
  }
  return gaps;
}

// Keep the surrounding crown topology when sampling a smaller practice window.
// A hole cut by that window may close a few metres beyond it. Only edges in
// the sampling window vote, and their nearest counterpart may lie outside it.
export function canopyEdgeDistances(reference, canopy, width, height, { inset = 0, minimumGladeM2 = 0, edgeMetres = CANOPY_LIMITS.edgeMetres, excluded, inspectEdges } = {}) {
  if (excluded && excluded.length !== width * height) throw Error('Canopy exclusion mask dimensions differ from the survey');
  const source = Uint8Array.from(reference);
  if (minimumGladeM2) {
    for (const gap of enclosedGaps(source, width, height, excluded)) {
      if (gap.length < minimumGladeM2) for (const i of gap) source[i] = 1;
    }
  }
  const drawn = Uint8Array.from(canopy);
  for (const gap of enclosedGaps(canopy, width, height, excluded)) {
    for (const i of gap) if (source[i]) drawn[i] = 1;
  }
  const edge = mask => mask.map((v, i) => {
    if (!v || excluded?.[i]) return 0;
    const x = i % width, y = Math.floor(i / width);
    const open = j => !mask[j] && !excluded?.[j];
    return Number((x > 0 && open(i - 1)) || (x + 1 < width && open(i + 1)) ||
      (y > 0 && open(i - width)) || (y + 1 < height && open(i + width)));
  });
  const expectedEdge = edge(source), drawnEdge = edge(drawn);
  const field = mask => mask.some(Boolean) ? distanceToCells(width, height, i => mask[i]) : null;
  const toSource = field(expectedEdge), toPlayer = field(drawnEdge);
  const sourceDistances = [], playerDistances = [];
  let insideCells = 0, outsideCells = 0, maxOutward = 0;
  for (let y = inset; y < height - inset; y++) for (let x = inset; x < width - inset; x++) {
    const i = y * width + x;
    if (excluded?.[i]) continue;
    if (expectedEdge[i] && toPlayer) sourceDistances.push(toPlayer[i]);
    if (!toSource) continue;
    // Outside a reference canopy, its nearest occupied cell lies on its edge.
    // Measure the full drawn footprint even where the crop cuts a crown.
    if (canopy[i] && !source[i]) maxOutward = Math.max(maxOutward, toSource[i]);
    if (!drawnEdge[i]) continue;
    playerDistances.push(toSource[i]);
    if (toSource[i] > edgeMetres) {
      if (source[i]) insideCells++;
      else outsideCells++;
    }
  }
  // A development inspection must see the same filled gaps and excluded cells
  // that contributed to the distances. Keep it out of the frozen score.
  inspectEdges?.({ source, drawn, expectedEdge, drawnEdge, toSource, toPlayer, width, height, inset, edgeMetres });
  return {
    sourceToPlayerP95Metres: sourceDistances.length ? round(p95(sourceDistances)) : null,
    playerToSourceP95Metres: playerDistances.length ? round(p95(playerDistances)) : null,
    playerEdgeBeyondLimit: playerDistances.length ? { limitMetres: edgeMetres, insideCells, outsideCells } : null,
    maximumOutwardMetres: toSource ? round(maxOutward) : null,
  };
}

// Rasterize the union of the crowns actually submitted by this player in
// one-metre cells. This measures plan-view crown discs, not pixel opacity.
export function measureWoodland(area, draws, limits = CANOPY_LIMITS, inspectEdges) {
  const shape = area.rings;
  const [west, south, east, north] = area.bbox;
  const width = Math.ceil(east - west),
    height = Math.ceil(north - south);
  if (width > 256 || height > 256) throw Error(area.id + ': split the source plot into patches up to 256 m');
  const inside = draws.filter((p) => insidePolygon(p.easting, p.northing, shape));
  const result = {
    individuals: inside.filter((p) => p.kind === 'individual').length,
    representatives: inside.filter((p) => p.kind === 'stand').length
  };
  const differences = inside.filter((p) => p.detailedExclusion);
  if (differences.length)
    result.detailedExclusions = differences.map((p) => ({ id: p.id, reason: p.detailedExclusion }));
  const h = area.independentHeight;
  if (h && !(Number.isFinite(h.p95Metres) && h.p95Metres > 0 && h.date && h.source))
    throw Error(area.id + ': invalid independent height reference');
  if (area.treatment === 'open') return { ...result, ...openingCover(area, draws), obstructingIds: inside.map(p => p.id) };
  const reference = new Uint8Array(width * height),
    canopy = new Uint8Array(width * height),
    blocks = new Map(),
    over = new Set();
  let cells = 0,
    covered = 0,
    extra = 0,
    missed = 0;
  const at = (i) => [west + (i % width) + 0.5, north - Math.floor(i / width) - 0.5];
  const sampled = (i) => { const [e, n] = at(i); return e < east && n >= south; };
  for (let i = 0; i < width * height; i++) {
    if (!sampled(i)) continue;
    const [e, n] = at(i);
    reference[i] = Number(insidePolygon(e, n, shape));
    if (reference[i]) for (const p of draws) if ((p.easting - e) ** 2 + (p.northing - n) ** 2 <= p.radius ** 2) over.add(p);
  }
  // The outline's drawing is the crowns that reach it. A crown clear of the outline is a tree of its own, counted one
  // by one; read into the canopy it made a free-standing tree in the reading's tile the canopy's edge (Tjusta, 7
  // December 2026).
  const own = [...over];
  for (let i = 0; i < width * height; i++) {
    if (!sampled(i)) continue;
    const [e, n] = at(i);
    canopy[i] = Number(own.some((p) => (p.easting - e) ** 2 + (p.northing - n) ** 2 <= p.radius ** 2));
    if (reference[i]) { cells++; covered += canopy[i]; }
    if (canopy[i] && !reference[i]) extra++;
    if (reference[i] && !canopy[i]) missed++;
    const key = Math.floor((i % width) / 20) + ',' + Math.floor(Math.floor(i / width) / 20);
    const block = blocks.get(key) ?? { n: 0, difference: 0 };
    block.n++;
    block.difference += canopy[i] - reference[i];
    blocks.set(key, block);
  }
  result.sampledAreaM2 = cells;
  result.projectedCoverPercent = cells ? round((100 * covered) / cells) : null;
  // The drawn height is the p95 of the trees whose crowns cover the outline, each once. Read off the trunks standing
  // inside, a group smaller than one crown had no height; read metre by metre, a crown's top counted over its whole
  // disc and the big woods read 2-4 m tall (Tjusta, 7 December 2026).
  if (h) {
    const observed = p95([...over].map((p) => p.height));
    result.height = { source: h.source, date: h.date, expected: h.p95Metres, observed: observed === null ? null : round(observed) };
  }
  if (area.treatment === 'stand' && area.completeCanopyOutline === true) {
    // Only a fully surveyed window establishes where forest is absent outside
    // the polygon. Neither the edge of the survey window nor a partial core
    // is an observed forest boundary.
    result.outline = {
      excessM2: extra,
      missedM2: missed,
      signedCoverBiasPoints: round(100 * (extra - missed) / [...blocks.values()].reduce((sum, b) => sum + b.n, 0)),
      meanAbsoluteCoverErrorPoints: round(
        [...blocks.values()].reduce((s, b) => s + Math.abs((100 * b.difference) / b.n), 0) / blocks.size
      ),
      ...canopyEdgeDistances(reference, canopy, width, height, {
        edgeMetres: limits.edgeMetres,
        inspectEdges: inspectEdges && (grid => inspectEdges(grid, own, at))
      })
    };
  }
  return result;
}

// Reuse the exact same limits when checking an alternative photo alignment.
export function woodlandFailures(area, m, limits = CANOPY_LIMITS) {
  const failures = [];
  if (m.obstructingIds?.length) failures.push(m.obstructingIds.length + ' trunks in a verified opening');
  if (m.fullOverhangIds?.length)
    failures.push(
      'Crown discs cover the entire photographed opening. Check the neighbouring crowns in a matched overhead view.'
    );
  if (m.outline) {
    if (m.outline.meanAbsoluteCoverErrorPoints > limits.coverErrorPoints) failures.push('cover error exceeds ' + limits.coverErrorPoints + ' percentage points');
    if ([m.outline.sourceToPlayerP95Metres, m.outline.playerToSourceP95Metres].some((n) => n === null || n > limits.edgeMetres))
      failures.push('edge missing or over ' + limits.edgeMetres + ' m from source');
  }
  if (
    m.height &&
    (m.height.observed === null ||
      Math.abs(m.height.expected - m.height.observed) > Math.max(limits.heightMetres, limits.heightFraction * m.height.expected))
  )
    failures.push('height outside the recorded tolerance');
  if (area.treatment !== 'unresolved' && !m.sampledAreaM2) failures.push('no reference cells at ' + (m.sampleSpacingMetres ?? 1) + ' m resolution');
  return failures;
}

export function woodlandProof(root, groundId, reviewFile, publicRoot, inspectOutline) {
  const bytes = fs.readFileSync(reviewFile),
    review = JSON.parse(bytes),
    areas = readWoodlandAreas(review, groundId);
  const limits = review.purpose === 'qualification' ? woodlandLimits(review) : CANOPY_LIMITS;
  const treePlots = areas.map(({ id, bbox }) => ({ id, bbox, includeCrowns: true }));
  const { summary } = checkGroundQuality({ groundId, repoRoot: root, publicRoot, treePlots });
  const index = JSON.parse(fs.readFileSync(path.join(publicRoot, 'courses/v2-index.json')));
  const findings = [],
    landmarks = {};
  if (!summary.courses.length) throw Error('Missing woodland player samples');
  let ground;
  for (const course of summary.courses) {
    const ref = index.courses.find((c) => c.slug === course.slug).manifest;
    const manifest = JSON.parse(fs.readFileSync(path.join(publicRoot, ref.url)));
    if (ground && ground !== manifest.groundManifest.sha256) throw Error('Routings reference different ground manifests');
    ground = manifest.groundManifest.sha256;
    const proof = course.drawProof.trees;
    landmarks[course.slug] = Object.fromEntries(
      Object.entries(proof.landmarks ?? {}).map(([m, rows]) => [
        m,
        { checked: rows.length, failed: rows.filter((r) => !r.ok).map((r) => r.id) }
      ])
    );
    for (const area of areas)
      for (const [mode, draws] of Object.entries(proof.plots[area.id])) {
        let inspection;
        const m = measureWoodland(area, draws, limits, inspectOutline && ((grid, crowns, at) => {
          inspection = inspectOutline({ area, draws, grid, crowns, at });
        })),
          failures = woodlandFailures(area, m, limits);
        findings.push({
          hole: area.hole,
          feature: area.id,
          date: area.date,
          treatment: area.treatment,
          course: course.slug,
          mode,
          measured: m,
          failures,
          ...(inspection && { inspection }),
          ...(failures.length
            ? {
                next: 'Inspect the reviewed footprint, then the compiled stand cell and player placement at this hole.'
              }
            : {})
        });
      }
  }
  return {
    groundId,
    ground,
    reviewSha256: createHash('sha256').update(bytes).digest('hex'),
    purpose: review.purpose === 'qualification' ? 'frozen woodland qualification' : 'development woodland diagnostics',
    landmarks,
    findings
  };
}

/* The limits canopy is judged within, fixed with the owner's decision of 7 December 2026 before any fresh plot was
   marked for it, and the development checks' own: cover within 10 percentage points of the readers' outline, both
   edges within the 4 m a single tree is matched within, and the height within 2 m or 15%, the tolerance set for drawn treetops
   against the independent canopy height. A round that
   judges groups and edges as canopy may tighten them, never widen them (qualificationCanopy). */
export const CANOPY_LIMITS = Object.freeze({ coverErrorPoints: 10, edgeMetres: 4, heightMetres: 2, heightFraction: 0.15 });

export function woodlandLimits(review) {
  const limits = review.limits;
  for (const key of ['coverErrorPoints', 'edgeMetres', 'heightMetres', 'heightFraction']) {
    if (!Number.isFinite(limits?.[key]) || limits[key] < 0) throw Error('missing or invalid woodland limit: ' + key);
  }
  if (limits.coverErrorPoints > 100 || limits.heightFraction > 1 || !limits.rationale?.trim())
    throw Error('woodland limits need a source-registration and reader-agreement rationale');
  return limits;
}
