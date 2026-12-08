import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { REVIEWED_PLACED_DECISIONS } from '../../packages/course-v2/vegetation/compile-vegetation.mjs';
import { checkGroundQuality } from '../check-course-quality.mjs';
import { groupPatch, groupTops, mergeCandidates, sha256 } from './crown-groups.mjs';
import { groupPhotos } from './crown-group-panels.mjs';
import { lineDistance, playGeometry } from './geometry.mjs';
import { Canvas, loadRaster, renderLayer, toPixel } from './panels.mjs';
import { photoBrightness, photoValley } from './relief.mjs';
import { crownBounds, readUpperCrown } from './tree-segment-review.mjs';

const tileSize = 96;
const siteRadius = 18;
const unavailableReasons = new Set([
  'Missing local photo registration',
  'Missing photo coverage over the laser crown',
  'invalid group bounds',
  'A complete detector segment is required for a tree spot check'
]);
const boxAt = (e, n, r) => [e - r, n - r, e + r, n + r];
const tileOf = (t) => [Math.floor(t.easting / tileSize), Math.floor(t.northing / tileSize)].join(',');
const distance = (a, b) => Math.hypot(a.easting - b.easting, a.northing - b.northing);

// A leaf-off deciduous crown or a single poorly sampled cell is weak evidence of change.
export function lostCrown(old, recent) {
  const count = recent.locations.length;
  return count >= 8 && old.vegetated >= 0.65 * count && recent.vegetated <= 0.15 * count;
}

export function reviewSites(flags) {
  const ordered = [...flags].sort((a, b) => a.distanceToPlay - b.distanceToPlay || a.id.localeCompare(b.id));
  const sites = [];
  for (const flag of ordered) {
    const site = sites.find((other) => other.course === flag.course && distance(other, flag) <= siteRadius);
    if (site) site.flags.push(flag);
    else
      sites.push({
        easting: flag.easting,
        northing: flag.northing,
        course: flag.course,
        hole: flag.hole,
        distanceToPlay: flag.distanceToPlay,
        flags: [flag]
      });
  }
  return sites.sort((a, b) => {
    // Group independent indications in the same camera view, then prefer the nearest hole.
    const priority = (site) => {
      const strongest = Math.max(...site.flags.map((f) => f.priority));
      const count = Math.min(3, new Set(site.flags.flatMap((f) => f.treeIds)).size);
      return (strongest * (1 + count / 4)) / (1 + site.distanceToPlay / 30);
    };
    return priority(b) - priority(a) || a.flags[0].id.localeCompare(b.flags[0].id);
  });
}

function scan(ctx, candidates, raster, labels, drawn) {
  const { grid } = raster,
    step = grid.sampleSpacingMetres;
  const bounds = [
    grid.minEasting,
    grid.maxNorthing - step * grid.height,
    grid.minEasting + step * grid.width,
    grid.maxNorthing
  ];
  const tiles = new Map(),
    owners = new Map(),
    unavailable = [],
    flags = [];
  const { groundCourses } = playGeometry(ctx);
  const routes = groundCourses.flatMap((c) =>
    c.geometry.holes
      .filter((h) => h.line?.length > 1)
      .map((h) => ({ course: c.slug ?? c.courseId, hole: h.n ?? h.number ?? h.hole, line: h.line }))
  );
  const addFlag = (reason, trees) => {
    const ids = trees.map((t) => t.id).sort(),
      e = trees.reduce((v, t) => v + t.easting, 0) / trees.length;
    const n = trees.reduce((v, t) => v + t.northing, 0) / trees.length;
    const nearest = routes
      .filter((r) =>
        trees.every((tree) => drawn.get(tree.id).some((p) => p.course === r.course && distance(tree, p) < 0.2))
      )
      .map((r) => ({ course: r.course, hole: r.hole, distanceToPlay: lineDistance(e, n, r.line) }))
      .sort((a, b) => a.distanceToPlay - b.distanceToPlay)[0];
    if (!nearest) return;
    const cover = Math.max(...trees.map((t) => t.evidence?.closedness ?? 1));
    const priority = trees.length === 1 ? 2 : 1 - 0.75 * cover;
    flags.push({ id: ids.join('+'), reason, treeIds: ids, priority, easting: e, northing: n, ...nearest });
  };
  const eligible = candidates.filter((t) => t.play === 'near' && REVIEWED_PLACED_DECISIONS.includes(t.decision));
  let inPlayers = 0;
  for (const tree of eligible) {
    if (!drawn.has(tree.id) || !drawn.get(tree.id).some((p) => distance(p, tree) < 0.2)) continue;
    inPlayers++;
    if (!Number.isInteger(tree.evidence?.laser?.segmentId) || !tree.outline?.length) {
      unavailable.push({ id: tree.id, reason: 'no segmented laser crown' });
      continue;
    }
    const key = tileOf(tree);
    if (!tiles.has(key)) tiles.set(key, []);
    tiles.get(key).push(tree);
    owners.set(tree.evidence.laser.segmentId, tree);
  }
  for (const [key, trees] of tiles) {
    const [west, south] = key.split(',').map((i) => Number(i) * tileSize);
    const bbox = [west, south, west + tileSize, south + tileSize];
    const photos = groupPhotos(ctx, bbox);
    const padded = bbox.map((v, i) => (i < 2 ? Math.max(bounds[i], v - 24) : Math.min(bounds[i], v + 24)));
    const local = groupPatch(raster, labels, padded);
    const tops = groupTops(local).filter((p) => owners.has(p.owner));
    for (const tree of trees) {
      const id = tree.evidence.laser.segmentId;
      try {
        const patch = groupPatch(raster, labels, crownBounds(tree.outline));
        const [old, recent] = photos.map((p) => readUpperCrown(patch, id, p));
        if (lostCrown(old, recent)) addFlag('old crown over possible open ground', [tree]);
      } catch (error) {
        if (!unavailableReasons.has(error.message)) throw error;
        unavailable.push({ id: tree.id, reason: error.message });
      }
    }
    for (const pair of mergeCandidates(local, tops)) {
      const a = owners.get(pair.owner),
        b = owners.get(pair.neighbour);
      if (tileOf(a.id < b.id ? a : b) !== key) continue;
      const valleys = photos.map(({ field, mosaic }) => {
        let valid = true;
        const brightness = (e, n) => {
          const x = Math.floor((e - mosaic.minEasting) / mosaic.pixelMetres),
            y = Math.floor((mosaic.maxNorthing - n) / mosaic.pixelMetres);
          if (x < 0 || y < 0 || x >= mosaic.width || y >= mosaic.height || !mosaic.valid[y * mosaic.width + x])
            valid = false;
          return photoBrightness(mosaic, e, n);
        };
        const valley = photoValley(field, brightness, pair.first, pair.second, 1);
        return valid ? valley : null;
      });
      if (valleys.every((v) => Number.isFinite(v) && v <= 0.08))
        addFlag('two laser tops on a shared crown shoulder', [a, b]);
    }
  }
  return { eligible: eligible.length, inPlayers, unavailable, sites: reviewSites(flags) };
}

function siteEvidence(ctx, site, methods, raster, labels) {
  const bbox = boxAt(site.easting, site.northing, siteRadius + 8);
  const source = groupPhotos(ctx, bbox);
  const draws = {};
  for (const [name, trees] of Object.entries(methods)) {
    const local = trees.filter(
      (t) => t.easting >= bbox[0] && t.northing >= bbox[1] && t.easting < bbox[2] && t.northing < bbox[3]
    );
    draws[name] = local.map(({ id, easting, northing, height, radius }) => [id, easting, northing, height, radius]);
  }
  const box = [
    Math.max(bbox[0], raster.grid.minEasting),
    Math.max(bbox[1], raster.grid.maxNorthing - raster.grid.height * raster.grid.sampleSpacingMetres),
    Math.min(bbox[2], raster.grid.minEasting + raster.grid.width * raster.grid.sampleSpacingMetres),
    Math.min(bbox[3], raster.grid.maxNorthing)
  ];
  const inputs = {
    bbox,
    photos: source.map((p) => ({ ...p.pin, coverageSha256: sha256(p.mosaic.valid) })),
    laser: groupPatch(raster, labels, box).digest,
    draws,
    flags: site.flags.map(({ id, reason, course, hole, distanceToPlay }) => ({
      id,
      reason,
      course,
      hole,
      distanceToPlay
    }))
  };
  const signature = sha256(JSON.stringify(inputs));
  return { signature, source, inputs };
}

function renderSite(site, source, { bbox, draws }, raster, labels, candidates) {
  const mpp = 0.16;
  const ids = new Set(site.flags.flatMap((f) => f.treeIds));
  const layers = source.map((p) => [
    p.pin.date + ' RGB',
    renderLayer({ kind: 'rgb', mosaic: p.mosaic, bbox, metresPerPixel: mpp })
  ]);
  const recent = source[1];
  const marked = renderLayer({ kind: 'cir', mosaic: recent.mosaic, bbox, metresPerPixel: mpp });
  for (const id of ids) {
    const tree = candidates.get(id);
    try {
      const patch = groupPatch(raster, labels, crownBounds(tree.outline));
      for (const p of readUpperCrown(patch, tree.evidence.laser.segmentId, recent).locations)
        marked.dot(...toPixel(bbox, mpp, ...p), 1, [255, 215, 35]);
    } catch (error) {
      // Some possible pairs have a valid saddle but no complete registered upper footprint.
      if (!unavailableReasons.has(error.message)) throw error;
    }
  }
  layers.push([recent.pin.date + ' infrared / crown tops', marked]);
  for (const [name, local] of Object.entries(draws)) {
    const canvas = renderLayer({ kind: 'hill', raster, bbox, metresPerPixel: mpp });
    for (const [id, easting, northing, , radius] of local) {
      const [x, y] = toPixel(bbox, mpp, easting, northing),
        colour = ids.has(id) ? [255, 215, 35] : [135, 200, 224];
      canvas.circle(x, y, radius / mpp, colour);
      if (ids.has(id)) canvas.cross(x, y, 3, colour);
    }
    layers.push([name + ' placements', canvas]);
  }
  const { width, height } = layers[0][1],
    sheet = new Canvas(width * layers.length, height + 16);
  layers.forEach(([label, canvas], i) => {
    sheet.text(i * width + 2, 2, label, [255, 255, 255], 1);
    sheet.blit(canvas, i * width, 16);
  });
  return sheet;
}

export async function prepareNearTreeReview(ctx, publicRoot, { base } = {}) {
  const start = performance.now();
  const raster = loadRaster(ctx, 'residual-chm-050'),
    segment = loadRaster(ctx, 'detector-labels-050');
  if (!isDeepStrictEqual(raster.grid, segment.grid)) throw Error('Candidate laser and segment grids differ');
  const { grid } = raster,
    size = grid.sampleSpacingMetres;
  const bbox = [
    grid.minEasting,
    grid.maxNorthing - grid.height * size,
    grid.minEasting + grid.width * size,
    grid.maxNorthing
  ];
  const { summary } = checkGroundQuality({
    groundId: ctx.groundId,
    repoRoot: ctx.root,
    publicRoot,
    treePlots: [{ id: 'review', bbox }]
  });
  if (!summary?.courses?.length) throw Error('No playable ground at ' + publicRoot);
  const methods = {},
    drawn = new Map();
  for (const course of summary.courses) {
    const plots = course.drawProof?.trees?.plots?.review;
    for (const mode of ['map', 'detailed']) {
      if (!Array.isArray(plots?.[mode])) throw Error('Missing ' + mode + ' placements for ' + course.slug);
      methods[course.slug + ' ' + mode] = plots[mode];
      for (const tree of plots[mode])
        if (tree.kind === 'individual') {
          if (!drawn.has(tree.id)) drawn.set(tree.id, []);
          drawn.get(tree.id).push({ easting: tree.easting, northing: tree.northing, course: course.slug });
        }
    }
  }
  const trees = JSON.parse(fs.readFileSync(path.join(ctx.paths.candidates, 'candidates-full.json')));
  const result = scan(ctx, trees, raster, segment.values, drawn);
  if (!result.inPlayers && result.eligible)
    throw Error('No near-play candidate IDs and positions match this player build. Supply its compiled --public-root.');
  const reviewsFile = ctx.reviewFile(ctx.sampleFile('near-tree-reviews'));
  const reviews = fs.existsSync(reviewsFile)
    ? JSON.parse(fs.readFileSync(reviewsFile))
    : { groundId: ctx.groundId, sites: {} };
  if (reviews.groundId !== ctx.groundId || !reviews.sites || Array.isArray(reviews.sites))
    throw Error('Invalid near-tree review record');
  // A new directory makes concurrent inspections safe and preserves earlier private panels.
  const parent = path.join(ctx.paths.cacheDir, 'near-tree-review', ctx.round.id);
  fs.mkdirSync(parent, { recursive: true });
  const dir = fs.mkdtempSync(path.join(parent, 'run-')),
    selected = [],
    reused = [];
  const candidates = new Map(trees.map((t) => [t.id, t]));
  for (const site of result.sites) {
    if (selected.length === 10) break;
    const { signature, source, inputs } = siteEvidence(ctx, site, methods, raster, segment.values);
    const prior = reviews.sites[signature];
    if (prior && ['retained', 'unresolved'].includes(prior.verdict) && typeof prior.note === 'string' && prior.note.trim()) {
      reused.push({ signature, ...prior });
      continue;
    }
    const file = signature + '.png';
    const sheet = renderSite(site, source, inputs, raster, segment.values, candidates);
    fs.writeFileSync(path.join(dir, file), sheet.png());
    selected.push({ ...site, signature, file, inputs });
  }
  const screenSeconds = (performance.now() - start) / 1000;
  if (base && selected.length) {
    const { captureNearTreeViews } = await import('./near-tree-views.mjs');
    await captureNearTreeViews(ctx, publicRoot, base, selected, dir);
  }
  const report = {
    groundId: ctx.groundId,
    round: ctx.round.id,
    photoDate: ctx.presence.date,
    eligible: result.eligible,
    inPlayers: result.inPlayers,
    unavailable: result.unavailable,
    totalSites: result.sites.length,
    queue: result.sites,
    reused,
    selected,
    directory: dir,
    screenSeconds,
    captureSeconds: base ? (performance.now() - start) / 1000 - screenSeconds : null
  };
  fs.writeFileSync(path.join(dir, 'review.json'), JSON.stringify(report, null, 2) + '\n');
  const escape = (value) =>
    String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
  const images = selected
    .map((site) => {
      const native = Object.entries(site.captures ?? {})
        .map(([mode, file]) => `<figure><figcaption>${escape(mode)}</figcaption><img src="${escape(file)}"></figure>`)
        .join('');
      return `<section><h2>${escape(site.course)} · hole ${escape(site.hole)}</h2><p>${site.flags.map((f) => escape(f.reason + ' · ' + f.treeIds.join(', '))).join('<br>')}</p><img src="${site.file}" alt="Dated aerials, infrared crown tops and both player footprints"><div>${native}</div></section>`;
    })
    .join('');
  fs.writeFileSync(
    path.join(dir, 'index.html'),
    `<!doctype html><meta charset="utf-8"><title>Near-play tree review</title>
<style>body{font:16px system-ui;max-width:1500px;margin:2em auto;padding:0 1em;color:#18251d}section{border-top:1px solid #acb6ae;margin:2em 0}img{width:100%;height:auto}div{display:flex;gap:12px}figure{flex:1;margin:0}figcaption{margin:.5em 0}</style>
<h1>${escape(ctx.groundId)} near-play trees</h1><p>${selected.length} locations selected from ${result.sites.length}. Reused ${reused.length} earlier reviews, including ${reused.filter(r => r.verdict === 'unresolved').length} unresolved. Yellow marks the trees to inspect. Blue outlines show neighbouring placements in each game mode. The photo dates appear on each sheet.</p>${images}<p><a href="review.json">Coordinates, source measurements and unscorable trees</a></p>`
  );
  return report;
}
