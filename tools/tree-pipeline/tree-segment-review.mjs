import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { groupPatch } from './crown-groups.mjs';
import { groupPhotos } from './crown-group-panels.mjs';
import { defaultVegetationContrast } from './crown-evidence.mjs';
import { fieldBlockAt } from './relief.mjs';
import { Canvas, loadRaster, renderLayer, toPixel } from './panels.mjs';

// Examine the top two metres of the detector's own laser segment. The stem
// position and the visible top of a tall tree can occupy different photo pixels.
export function readUpperCrown({ local, owners, edge }, segmentId, photo) {
  if (!Number.isInteger(segmentId) || segmentId < 0 || edge.has(segmentId))
    throw Error('A complete detector segment is required for a tree spot check');
  let peak = -Infinity;
  for (let i = 0; i < owners.length; i++) {
    if (owners[i] === segmentId && Number.isFinite(local.values[i])) peak = Math.max(peak, local.values[i]);
  }
  if (!Number.isFinite(peak)) throw Error('The saved laser segment is missing from this spot');
  const locations = [];
  const states = new Set();
  const { mosaic } = photo;
  let vegetated = 0;
  for (let i = 0; i < owners.length; i++) {
    const height = local.values[i];
    if (owners[i] !== segmentId || !Number.isFinite(height) || height < peak - 2) continue;
    const e = local.originEasting + (i % local.width + .5) * local.sampleSpacingMetres;
    const n = local.originNorthing - (Math.floor(i / local.width) + .5) * local.sampleSpacingMetres;
    const block = fieldBlockAt(photo.field, e, n);
    if (!Number.isFinite(block?.kx) || !Number.isFinite(block?.ky)) throw Error('Missing local photo registration');
    const x = e + height * block.kx, y = n + height * block.ky;
    const col = Math.floor((x - mosaic.minEasting) / mosaic.pixelMetres);
    const row = Math.floor((mosaic.maxNorthing - y) / mosaic.pixelMetres);
    const cell = row * mosaic.width + col;
    if (col < 0 || col >= mosaic.width || row < 0 || row >= mosaic.height || !mosaic.valid[cell])
      throw Error('Missing photo coverage over the laser crown');
    const red = mosaic.data[4 * cell], nir = mosaic.data[4 * cell + 3];
    if (nir - red > defaultVegetationContrast * (nir + red)) vegetated++;
    states.add(block.state);
    locations.push([x, y]);
  }
  return { peak, locations, vegetated, registration: [...states].sort() };
}

export function crownBounds(points) {
  const east = points.map(p => p[0]), north = points.map(p => p[1]);
  return [Math.min(...east) - 2, Math.min(...north) - 2, Math.max(...east) + 2, Math.max(...north) + 2];
}

export function reviewTreeSegment(ctx, tree) {
  const segmentId = tree?.evidence?.laser?.segmentId;
  if (!Number.isInteger(segmentId) || !tree?.outline?.length)
    return { status: 'stop', message: 'Select a detector tree from a candidate build that records its laser segment.' };
  const bbox = crownBounds(tree.outline);
  const raster = loadRaster(ctx, 'residual-chm-050');
  const labels = loadRaster(ctx, 'detector-labels-050');
  if (!isDeepStrictEqual(raster.grid, labels.grid)) throw Error('Candidate laser and segment grids differ');
  const patch = groupPatch(raster, labels.values, bbox);
  const photos = groupPhotos(ctx, bbox);
  const readings = photos.map(photo => readUpperCrown(patch, segmentId, photo));
  const view = crownBounds([[tree.easting, tree.northing], ...tree.outline, ...readings.flatMap(r => r.locations)]);
  const mpp = Math.max(.125, (view[2] - view[0]) / 400, (view[3] - view[1]) / 400);
  const layers = [];
  for (const [i, photo] of photos.entries()) {
    for (const kind of ['rgb', 'cir']) {
      const canvas = renderLayer({ kind, mosaic: photo.mosaic, bbox: view, metresPerPixel: mpp });
      if (kind === 'cir') {
        for (const p of readings[i].locations) canvas.dot(...toPixel(view, mpp, ...p), 1, [255, 215, 30]);
        canvas.circle(...toPixel(view, mpp, tree.easting, tree.northing), 3, [0, 230, 245]);
      }
      layers.push([photo.pin.date + ' ' + kind.toUpperCase(), canvas]);
    }
  }
  const { width, height } = layers[0][1];
  const col = Math.max(width, 152);
  const sheet = new Canvas(col * layers.length, height + 16);
  layers.forEach(([label, canvas], i) => {
    sheet.text(col * i + 2, 2, label, [255, 255, 255], 1);
    sheet.blit(canvas, col * i, 16);
  });
  const dir = path.join(ctx.paths.cacheDir, 'spots', ctx.round.id);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, tree.id);
  const evidence = {
    id: tree.id, bbox, segmentId, patchSha256: patch.digest, ground: [tree.easting, tree.northing],
    photos: photos.map(p => p.pin),
    readings: readings.map(({ peak, locations, vegetated, registration }) =>
      ({ peak, upperCells: locations.length, vegetated, registration }))
  };
  fs.writeFileSync(file + '.json', JSON.stringify(evidence, null, 2) + '\n');
  fs.writeFileSync(file + '.png', sheet.png());
  return { status: 'done', message: 'Dated RGB and infrared in ' + ctx.rel(file) + '.png. Yellow marks the upper laser returns and cyan the placement. Source measurements in the adjacent JSON.' };
}

