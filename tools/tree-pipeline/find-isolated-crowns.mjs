/* Discover near-play stand candidates suitable for the dated photographic review
   in measure-isolated-crowns.mjs. No reviewed coordinates enter this search.
   node tools/tree-pipeline/find-isolated-crowns.mjs CANDIDATES.json RASTER.bin CAMPAIGN */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { measureIsolatedCrown } from '../../packages/course-v2/vegetation/isolated-crowns.mjs';

export function findIsolatedCrowns(candidates, grid, bytes, campaign) {
  const { width, height, originEasting: east, originNorthing: north, sampleSpacingMetres: spacing } = grid;
  if (![width, height].every(n => Number.isSafeInteger(n) && n > 0) || ![east, north].every(Number.isFinite) ||
      !(spacing > 0 && spacing <= 1) || grid.dtype !== 'float32' || bytes.length !== width * height * 4 ||
      createHash('sha256').update(bytes).digest('hex') !== grid.sha256) throw Error('Canopy raster differs from its sidecar');
  if (!campaign || !candidates.some(c => c.campaignId === campaign)) throw Error('Campaign missing from the machine candidate inventory');
  const cell = point => {
    if (!point) return -1;
    const x = Math.floor((point.easting - east) / spacing), y = Math.floor((north - point.northing) / spacing);
    return x >= 0 && x < width && y >= 0 && y < height ? y * width + x : -1;
  };
  const labels = new Int32Array(width * height), queue = new Int32Array(labels.length);
  const patches = [null];
  for (const c of candidates) {
    if (c.campaignId !== campaign || c.truthZone !== 'A' || c.representation !== 'stand' || c.exclusionReason || c.touchesRasterEdge) continue;
    const start = cell(c.centroid);
    if (start < 0 || labels[start] || !(bytes.readFloatLE(start * 4) >= 2)) continue;
    const id = patches.length;
    labels[start] = id; queue[0] = start;
    let size = 1, left = width, right = 0, top = height, bottom = 0;
    for (let i = 0; i < size; i++) {
      const col = queue[i] % width, row = Math.floor(queue[i] / width);
      left = Math.min(left, col); right = Math.max(right, col); top = Math.min(top, row); bottom = Math.max(bottom, row);
      for (let y = Math.max(0, row - 1); y <= Math.min(height - 1, row + 1); y++) {
        for (let x = Math.max(0, col - 1); x <= Math.min(width - 1, col + 1); x++) {
          const k = y * width + x;
          if (!labels[k] && bytes.readFloatLE(k * 4) >= 2) { labels[k] = id; queue[size++] = k; }
        }
      }
    }
    patches.push({ left, right, top, bottom, candidate: c, owners: 0 });
  }
  // An apex and a centroid can touch different components. Both claimants
  // must be counted, including already accepted trees and overlapping scans.
  for (const c of candidates) {
    const ids = new Set([labels[cell(c.centroid)], labels[cell(c.apex)]]);
    for (const id of ids) if (id) patches[id].owners++;
  }
  const findings = [], margin = Math.ceil(2 / spacing) + 1;
  for (const p of patches.slice(1)) {
    if (p.owners !== 1) continue;
    const x = p.left - margin, y = p.top - margin, w = p.right - p.left + 2 * margin + 1, h = p.bottom - p.top + 2 * margin + 1;
    if (x < 0 || y < 0 || x + w > width || y + h > height) continue;
    const cut = Buffer.alloc(w * h * 4);
    for (let r = 0; r < h; r++) bytes.copy(cut, r * w * 4, ((y + r) * width + x) * 4, ((y + r) * width + x + w) * 4);
    const c = p.candidate, window = { id: c.key, west: east + x * spacing, north: north - y * spacing, width: w,
      height: h, spacing, seed: c.centroid, heightsFloat32: cut.toString('base64'), floatWindowSha256: createHash('sha256').update(cut).digest('hex') };
    let crown;
    try { crown = measureIsolatedCrown(window); } catch (error) { if (error.code === 'ERR_ASSERTION') continue; throw error; }
    if (!crown.contains(c.centroid.easting, c.centroid.northing) || Math.abs(crown.heightMetres - c.heightMetres) > 1.5 || !(c.radiusMetres > 0)) continue;
    findings.push({ candidate: c.key, ...c.centroid, distanceToHoleLineMetres: c.distanceToHoleLineMetres, heightMetres: crown.heightMetres,
      areaSquareMetres: crown.areaSquareMetres, radiusMetres: crown.radiusMetres, standReasons: c.standReasons });
  }
  return findings.sort((a, b) => a.distanceToHoleLineMetres - b.distanceToHoleLineMetres || a.candidate.localeCompare(b.candidate));
}

/** Leave a photographed crown eligible for identity review even if a nearby
 * procedurally placed tree already occupies the spot. Count it separately. */
export function rankPlayerOmissions(findings, plots, radius = 4) {
  return findings.map(row => {
    const placement = {};
    for (const mode of ['detailed', 'map']) {
      const trees = plots[row.candidate]?.[mode];
      if (!Array.isArray(trees)) throw Error(row.candidate + ': missing ' + mode + ' sample');
      const nearest = trees.reduce((min, t) => Math.min(min, Math.hypot(row.easting - t.easting, row.northing - t.northing)), Infinity);
      placement[mode] = nearest <= radius ? nearest : null;
    }
    return { ...row, nearestWithinRadiusMetres: placement, missingIn: Object.keys(placement).filter(mode => placement[mode] === null) };
  }).sort((a, b) => b.missingIn.length - a.missingIn.length || a.distanceToHoleLineMetres - b.distanceToHoleLineMetres || a.candidate.localeCompare(b.candidate));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [inventory, raster, campaign, groundId, publicDir, ...extra] = process.argv.slice(2);
  if (!inventory || !raster || !campaign || Boolean(groundId) !== Boolean(publicDir) || extra.length)
    throw Error('Usage: find-isolated-crowns.mjs CANDIDATES.json RASTER.bin CAMPAIGN [GROUND PUBLIC_DIR]');
  const grid = JSON.parse(fs.readFileSync(path.join(path.dirname(raster), path.parse(raster).name + '.json')));
  const findings = findIsolatedCrowns(JSON.parse(fs.readFileSync(inventory)), grid, fs.readFileSync(raster), campaign);
  const review = { campaign, rasterSha256: grid.sha256, status: 'needs photographic review', findings };
  if (groundId && findings.length) {
    const { checkGroundQuality } = await import('../check-course-quality.mjs');
    const radius = 4;
    const treePlots = findings.map(({ candidate: id, easting: e, northing: n }) => ({ id, bbox: [e - radius, n - radius, e + radius, n + radius] }));
    const { summary } = checkGroundQuality({ groundId, publicRoot: path.resolve(publicDir), treePlots });
    review.routings = Object.fromEntries(summary.courses.map(course =>
      [course.slug, rankPlayerOmissions(findings, course.drawProof.trees.plots, radius)]));
  }
  console.log(JSON.stringify(review, null, 2));
}
