import fs from 'node:fs';
import path from 'node:path';
import { fieldAt, photoBrightness, photoValley } from './relief.mjs';
import { Canvas, loadNativeMosaic, loadRaster, renderLayer, toPixel } from './panels.mjs';
import { groupPatch, groupTops, splitCandidates, mergeCandidates, sha256 } from './crown-groups.mjs';

export function groupPhotos(ctx, bbox, targets = []) {
  const displacement = JSON.parse(fs.readFileSync(ctx.reviewFile('relief-displacement.json'))).campaigns;
  return [ctx.leafOff, ctx.presence].map((campaign) => {
    const field = displacement[campaign.key].field;
    const expanded = bbox.map((v, i) => v + (i < 2 ? -32 : 32));
    const mosaic = loadNativeMosaic(ctx, campaign.key, expanded);
    for (const top of targets) {
      const shift = fieldAt(field, top.easting, top.northing);
      if (!shift) throw Error(campaign.date + ': missing crown displacement estimate');
      const x = Math.floor((top.easting + shift.kx * top.height - mosaic.minEasting) / mosaic.pixelMetres);
      const y = Math.floor((mosaic.maxNorthing - top.northing - shift.ky * top.height) / mosaic.pixelMetres);
      if (x < 0 || y < 0 || x >= mosaic.width || y >= mosaic.height || !mosaic.valid[y * mosaic.width + x])
        throw Error(campaign.date + ': crown falls outside photographed coverage');
    }
    const pin = { date: campaign.date, pixelsSha256: sha256(mosaic.data), fieldSha256: sha256(JSON.stringify(field)) };
    return { mosaic, field, pin };
  });
}

// A pair is shown clean and then numbered at native-photo scale. Centre each
// dated crop on the projected tops so tall leaning crowns stay on the sheet.
function pairSheets(out, pairs, chm, photos, prefix) {
  const size = 140,
    rows = 4,
    cols = 2;
  for (let base = 0; base < pairs.length; base += rows * cols) {
    const sheet = new Canvas(cols * 3 * size, rows * (2 * size + 16));
    for (const [index, { owner, first, second }] of pairs.slice(base, base + rows * cols).entries()) {
      const x0 = Math.floor(index / rows) * 3 * size,
        y0 = (index % rows) * (2 * size + 16);
      sheet.text(x0 + 4, y0 + 3, owner + '  ' + first.number + ' / ' + second.number, [255, 255, 255], 2);
      for (const [i, photo] of [null, ...photos].entries()) {
        const points = [first, second].map((top) => {
          const k = photo && fieldAt(photo.field, top.easting, top.northing);
          if (photo && !k) return null;
          return [top.easting + (k?.kx ?? 0) * top.height, top.northing + (k?.ky ?? 0) * top.height];
        });
        if (points.includes(null)) continue;
        const [a, b] = points;
        const side = Math.max(16, Math.hypot(a[0] - b[0], a[1] - b[1]) + 9),
          mpp = side / size;
        const e = (a[0] + b[0]) / 2,
          n = (a[1] + b[1]) / 2;
        const bbox = [e - side / 2, n - side / 2, e + side / 2, n + side / 2];
        const panel = renderLayer({
          kind: photo ? 'rgb' : 'hill',
          raster: chm,
          mosaic: photo?.mosaic,
          bbox,
          metresPerPixel: mpp
        });
        const x = x0 + i * size,
          y = y0 + 16;
        sheet.blit(panel, x, y);
        for (const [k, p] of points.entries()) {
          const [px, py] = toPixel(bbox, mpp, ...p);
          panel.circle(px, py, 4, k ? [255, 215, 35] : [70, 235, 255]);
          panel.text(px + 5, py - 5, k ? second.number : first.number, [255, 255, 255], 1);
        }
        sheet.blit(panel, x, y + size);
      }
    }
    fs.writeFileSync(path.join(out, prefix + '-' + (Math.floor(base / (rows * cols)) + 1) + '.png'), sheet.png());
  }
}

function reviewRasters(ctx) {
  const chm = loadRaster(ctx, 'residual-chm-050'),
    labels = loadRaster(ctx, fs.existsSync(path.join(ctx.paths.rasters, 'detector-labels-050.json'))
      ? 'detector-labels-050' : 'residual-labels-050');
  if (labels.sidecar.unresolved !== undefined) throw Error('Missing detector segments. Rebuild candidates before reviewing crown groups.');
  if (JSON.stringify(chm.grid) !== JSON.stringify(labels.grid))
    throw Error('candidate labels and canopy height use different grids');
  // Sparse-return discs have no segmented footprint and cannot be split here.
  for (let i = 0; i < labels.values.length; i++) if (labels.values[i] === 1 << 30) labels.values[i] = -1;
  return { chm, labels };
}

// A regular grid gives each pair one home across the entire course. Inspect
// with a halo so a pair at a tile edge has exactly the same neighbours.
function groundQueue(ctx, chm, labels) {
  const { grid } = chm,
    step = grid.sampleSpacingMetres,
    west = grid.minEasting,
    north = grid.maxNorthing;
  const east = west + grid.width * step,
    south = north - grid.height * step;
  const size = 64,
    halo = 16,
    seen = new Set(),
    tiles = [];
  let splits = 0,
    merges = 0;
  for (let top = north; top > south; top -= size)
    for (let left = west; left < east; left += size) {
      const bbox = [
        Math.max(west, left - halo),
        Math.max(south, top - size - halo),
        Math.min(east, left + size + halo),
        Math.min(north, top + halo)
      ];
      const patch = groupPatch(chm, labels.values, bbox),
        tops = groupTops(patch);
      const pairs = [...splitCandidates(patch, tops), ...mergeCandidates(patch, tops)];
      const groups = [];
      for (const pair of pairs) {
        const centreE = (pair.first.easting + pair.second.easting) / 2,
          centreN = (pair.first.northing + pair.second.northing) / 2;
        if (centreE < left || centreE >= left + size || centreN > top || centreN <= top - size) continue;
        const owners = pair.neighbour === undefined ? [pair.owner] : [pair.owner, pair.neighbour].sort((a, b) => a - b);
        const key = owners.join('/');
        if (seen.has(key)) continue;
        seen.add(key);
        if (owners.length === 1) splits++;
        else merges++;
        groups.push({ owners, peaks: [pair.first, pair.second].map((p) => [p.easting, p.northing]) });
      }
      if (groups.length) tiles.push({ bbox, groups });
    }
  const out = path.join(ctx.paths.cacheDir, 'crown-groups', ctx.round.id, 'queue.json');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify({ groundId: ctx.groundId, round: ctx.round.id, splits, merges, tiles }) + '\n');
  return {
    status: 'done',
    message:
      splits +
      ' possible splits and ' +
      merges +
      ' possible merges in ' +
      tiles.length +
      ' review windows. Use --bbox with a window from ' +
      ctx.rel(out)
  };
}

export function prepareGroupPanel(ctx, area) {
  const { chm, labels } = reviewRasters(ctx);
  if (!area) return groundQueue(ctx, chm, labels);
  const bbox = String(area)
    .split(',')
    .map((value) => (value.trim() ? Number(value) : NaN));
  if (
    bbox.length !== 4 ||
    !bbox.every(Number.isFinite) ||
    !(bbox[2] > bbox[0] && bbox[3] > bbox[1]) ||
    Math.max(bbox[2] - bbox[0], bbox[3] - bbox[1]) > 120
  )
    throw Error('Supply --bbox west,south,east,north for a review window up to 120 m wide');
  const patch = groupPatch(chm, labels.values, bbox),
    photos = groupPhotos(ctx, bbox);
  const tops = groupTops(patch);
  const mpp = Math.max(0.1, Math.max(bbox[2] - bbox[0], bbox[3] - bbox[1]) / 560);
  const hill = renderLayer({ kind: 'hill', raster: chm, bbox, metresPerPixel: mpp });
  const sheet = new Canvas(hill.width * 3, hill.height * 2);
  const tiles = [hill, ...photos.map(({ mosaic }) => renderLayer({ kind: 'rgb', mosaic, bbox, metresPerPixel: mpp }))];
  const legend = tops.map((top, i) => ({ number: i + 1, ...top }));
  for (const [col, canvas] of tiles.entries()) {
    sheet.blit(canvas, col * hill.width, 0);
    for (const top of legend) {
      let { easting, northing } = top;
      if (col) {
        const shift = fieldAt(photos[col - 1].field, easting, northing);
        if (!shift) continue;
        easting += shift.kx * top.height;
        northing += shift.ky * top.height;
      }
      const [x, y] = toPixel(bbox, mpp, easting, northing);
      canvas.circle(x, y, 3, [255, 224, 40]);
      canvas.text(x + 4, y - 5, top.number, [255, 250, 195], 1);
    }
    sheet.blit(canvas, col * hill.width, hill.height);
  }
  const lock = ctx.reviewFile(ctx.sampleFile('detector-lock', 'json', ctx.round.publishes || ctx.round.id));
  const pairs = splitCandidates(patch, legend);
  const merges = mergeCandidates(patch, legend).map((pair) => {
    const valleys = photos.map(({ field, mosaic }) =>
      photoValley(field, (e, n) => photoBrightness(mosaic, e, n), pair.first, pair.second, 1)
    );
    return { ...pair, valleys };
  });
  const strongestValley = (pair) => (pair.valleys.every(Number.isFinite) ? Math.max(...pair.valleys) : Infinity);
  merges.sort((a, b) => strongestValley(a) - strongestValley(b) || a.distance - b.distance);
  const packet = {
    schemaVersion: 1,
    groundId: ctx.groundId,
    detectorSha256: sha256(fs.readFileSync(lock)),
    bbox,
    patchSha256: patch.digest,
    photos: photos.map((p) => p.pin),
    tops: legend,
    merges: merges.map(({ owner, neighbour, first, second, valleys, distance }) => ({
      owners: [owner, neighbour],
      peaks: [first.number, second.number],
      valleys,
      distance
    })),
    splits: pairs.map(({ owner, first, second }) => ({ owner, peaks: [first.number, second.number] }))
  };
  const out = path.join(ctx.paths.cacheDir, 'crown-groups', ctx.round.id, bbox.join('_'));
  fs.mkdirSync(out, { recursive: true });
  pairSheets(out, pairs, chm, photos, 'pairs');
  pairSheets(out, merges, chm, photos, 'merges');
  fs.writeFileSync(path.join(out, 'panel.png'), sheet.png());
  fs.writeFileSync(path.join(out, 'peaks.json'), JSON.stringify(packet, null, 2) + '\n');
  return {
    status: 'done',
    message:
      legend.length +
      ' measured peaks. Clean and numbered laser / leaf-off / leaf-on views and peak IDs in ' +
      ctx.rel(out)
  };
}
