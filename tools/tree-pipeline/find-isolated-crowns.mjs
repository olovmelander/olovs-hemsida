/* Discover near-play stand candidates suitable for the dated photographic review
   in measure-isolated-crowns.mjs. No reviewed coordinates enter this search.
   node tools/tree-pipeline/find-isolated-crowns.mjs CANDIDATES.json RASTER.bin CAMPAIGN */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { measureSurveyCrowns } from '../../packages/course-v2/vegetation/isolated-crowns.mjs';

export function findIsolatedCrowns(candidates, grid, bytes, campaign, { fairway = false } = {}) {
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
  const eligible = c => c.campaignId === campaign && c.truthZone === 'A' && !c.touchesRasterEdge &&
    (fairway ? c.representation === 'excluded' && c.exclusionReason === 'fairway' : c.representation === 'stand' && !c.exclusionReason);
  for (const c of candidates) {
    if (!eligible(c)) continue;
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
    patches.push({ left, right, top, bottom, owners: [] });
  }
  // An apex and a centroid can touch different components. Both claimants
  // must be counted, including already accepted trees and overlapping scans.
  for (const c of candidates) {
    const ids = new Set([labels[cell(c.centroid)], labels[cell(c.apex)]]);
    for (const id of ids) if (id) patches[id].owners.push(c);
  }
  const findings = [], margin = Math.ceil(2 / spacing) + 1;
  for (const p of patches.slice(1)) {
    if (!p.owners.every(eligible) || (!fairway && p.owners.length !== 1)) continue;
    const x = p.left - margin, y = p.top - margin, w = p.right - p.left + 2 * margin + 1, h = p.bottom - p.top + 2 * margin + 1;
    if (x < 0 || y < 0 || x + w > width || y + h > height) continue;
    const cut = Buffer.alloc(w * h * 4);
    for (let r = 0; r < h; r++) bytes.copy(cut, r * w * 4, ((y + r) * width + x) * 4, ((y + r) * width + x + w) * 4);
    const c = p.owners[0], window = { id: c.key, west: east + x * spacing, north: north - y * spacing, width: w,
      height: h, spacing, seed: c.centroid, heightsFloat32: cut.toString('base64'), floatWindowSha256: createHash('sha256').update(cut).digest('hex') };
    if (p.owners.length > 1) {
      // A low-resolution candidate can fall between cells of the finer survey.
      // Seek its local summit within three metres. A shared summit or saddle
      // without sufficient relief is rejected by the ordinary group measurement.
      window.members = p.owners.map(owner => {
        const apex = owner.apex ?? owner.centroid, d = Math.ceil(3 / spacing);
        const col = Math.floor((apex.easting - window.west) / spacing), row = Math.floor((window.north - apex.northing) / spacing);
        let bestHeight = -Infinity, bestDistance = Infinity, peak = apex;
        for (let j = Math.max(0, row - d); j <= Math.min(h - 1, row + d); j++) {
          for (let i = Math.max(0, col - d); i <= Math.min(w - 1, col + d); i++) {
            const e = window.west + (i + .5) * spacing, n = window.north - (j + .5) * spacing;
            const distance = Math.hypot(e - apex.easting, n - apex.northing), height = cut.readFloatLE((j * w + i) * 4);
            if (distance <= 3 && (height > bestHeight || (height === bestHeight && distance < bestDistance))) {
              bestHeight = height; bestDistance = distance; peak = { easting: e, northing: n };
            }
          }
        }
        return { id: owner.key, ...peak };
      });
    }
    let crowns;
    try { crowns = measureSurveyCrowns(window); } catch (error) { if (error.code === 'ERR_ASSERTION') continue; throw error; }
    if (!crowns.every((crown, i) => {
      const owner = p.owners[i];
      return crown.contains(owner.centroid.easting, owner.centroid.northing) && Math.abs(crown.heightMetres - owner.heightMetres) <= 1.5 && owner.radiusMetres > 0;
    })) continue;
    for (const [i, crown] of crowns.entries()) {
      const owner = p.owners[i];
      findings.push({ candidate: owner.key, ...owner.centroid, distanceToHoleLineMetres: owner.distanceToHoleLineMetres,
        heightMetres: crown.heightMetres, areaSquareMetres: crown.areaSquareMetres, radiusMetres: crown.radiusMetres,
        ...(fairway ? { surface: 'fairway', group: p.owners.map(o => o.key) } : { standReasons: owner.standReasons }) });
    }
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
  const [inventory, raster, campaign, groundId, publicDir, ...extra] = process.argv.slice(2).filter(arg => arg !== '--fairway');
  if (!inventory || !raster || !campaign || Boolean(groundId) !== Boolean(publicDir) || extra.length)
    throw Error('Usage: find-isolated-crowns.mjs CANDIDATES.json RASTER.bin CAMPAIGN [GROUND PUBLIC_DIR] [--fairway]');
  const grid = JSON.parse(fs.readFileSync(path.join(path.dirname(raster), path.parse(raster).name + '.json')));
  const findings = findIsolatedCrowns(JSON.parse(fs.readFileSync(inventory)), grid, fs.readFileSync(raster), campaign, { fairway: process.argv.includes('--fairway') });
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
