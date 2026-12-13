import fs from 'node:fs';
import path from 'node:path';
import { loadRaster, renderLayer, drawGrid, Canvas } from './panels.mjs';
import { fieldAt, medianCanopyHeight } from './relief.mjs';
import { groupPhotos } from './crown-group-panels.mjs';
import { woodlandLaserPin } from './woodland.mjs';

// A closed block surrounded by other closed blocks is a candidate for an
// interior. Its photo still has to establish persistence and separability.
export function suggestWoodland(raster, labels, blockMetres = 16) {
  const { grid, values } = raster,
    step = grid.sampleSpacingMetres;
  const cells = blockMetres / step;
  if (!Number.isInteger(cells) || cells < 1 || labels.length !== values.length)
    throw Error('incompatible woodland grid');
  const cols = Math.floor(grid.width / cells),
    rows = Math.floor(grid.height / cells),
    blocks = [];
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      let valid = 0,
        canopy = 0,
        largest = 0;
      const owners = new Map();
      for (let r = y * cells; r < (y + 1) * cells; r++)
        for (let c = x * cells; c < (x + 1) * cells; c++) {
          const i = r * grid.width + c;
          if (!Number.isFinite(values[i])) continue;
          valid++;
          if (values[i] < 3) continue;
          canopy++;
          const label = labels[i];
          if (label < 0 || label >= 1 << 30) continue;
          const count = (owners.get(label) ?? 0) + 1;
          owners.set(label, count);
          largest = Math.max(largest, count);
        }
      const west = grid.minEasting + x * blockMetres,
        north = grid.maxNorthing - y * blockMetres;
      blocks.push({
        bbox: [west, north - blockMetres, west + blockMetres, north],
        cover: canopy / Math.max(1, valid),
        measured: valid / (cells * cells),
        segments: owners.size,
        largestSegmentShare: largest / Math.max(1, canopy)
      });
    }
  const closed = (b) => b.measured >= 0.9 && b.cover >= 0.75;
  const result = [];
  for (let y = 1; y < rows - 1; y++)
    for (let x = 1; x < cols - 1; x++) {
      const block = blocks[y * cols + x];
      if (!closed(block)) continue;
      let interior = true;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) if (!closed(blocks[(y + dy) * cols + x + dx])) interior = false;
      if (interior) result.push(block);
    }
  return result.sort((a, b) => b.largestSegmentShare - a.largestSegmentShare || b.cover - a.cover);
}

export function prepareWoodlandPanel(ctx, bounds) {
  const out = path.join(ctx.paths.cacheDir, 'woodland', ctx.round.id);
  fs.mkdirSync(out, { recursive: true });
  if (!bounds) {
    const raster = loadRaster(ctx, 'residual-chm-050');
    const name = fs.existsSync(path.join(ctx.paths.rasters, 'detector-labels-050.json'))
      ? 'detector-labels-050'
      : 'residual-labels-050';
    const labels = loadRaster(ctx, name);
    if (JSON.stringify(raster.grid) !== JSON.stringify(labels.grid) || labels.sidecar.unresolved !== undefined)
      throw Error('rebuild candidate segments for woodland review');
    const blocks = suggestWoodland(raster, labels.values);
    const file = path.join(out, 'suggestions.json');
    fs.writeFileSync(
      file,
      JSON.stringify({ groundId: ctx.groundId, laserDate: ctx.config.laser.capturedOn, blocks }) + '\n'
    );
    return {
      status: 'done',
      message: blocks.length + ' historical interior blocks for current-photo review in ' + file
    };
  }
  const bbox = bounds.split(',').map(Number);
  if (
    bbox.length !== 4 ||
    !bbox.every(Number.isFinite) ||
    bbox[2] <= bbox[0] ||
    bbox[3] <= bbox[1] ||
    Math.max(bbox[2] - bbox[0], bbox[3] - bbox[1]) > 256
  )
    throw Error('use a positive woodland review bbox up to 256 m per side');
  const raster = loadRaster(ctx, 'chm-pitfree-050'),
    laserSha256 = woodlandLaserPin(raster, bbox);
  const photos = groupPhotos(ctx, bbox);
  const step = Math.max(0.125, (bbox[2] - bbox[0]) / 640, (bbox[3] - bbox[1]) / 640);
  const h = medianCanopyHeight(raster.grid, raster.values, bbox, 3, 0.8) ?? 0;
  const shifts = photos.map(({ field }) => {
    const k = fieldAt(field, (bbox[0] + bbox[2]) / 2, (bbox[1] + bbox[3]) / 2);
    return k ? { dE: k.kx * h, dN: k.ky * h } : null;
  });
  const layers = [
    renderLayer({ kind: 'hill', raster, bbox, metresPerPixel: step }),
    ...photos.flatMap(({ mosaic }, i) => [
      renderLayer({ kind: 'rgb', mosaic, bbox, metresPerPixel: step }),
      renderLayer({ kind: 'rgb', mosaic, bbox, metresPerPixel: step, shift: shifts[i] }),
      renderLayer({ kind: 'cir', mosaic, bbox, metresPerPixel: step, shift: shifts[i] })
    ])
  ];
  const sheet = new Canvas(layers[0].width * layers.length, layers[0].height + 16);
  const keys = [
    'laser',
    ...photos.flatMap(({ pin }, i) => [
      pin.date + ' ground',
      pin.date + (shifts[i] ? ' canopy RGB' : ' unshifted RGB'),
      pin.date + (shifts[i] ? ' canopy CIR' : ' unshifted CIR')
    ])
  ];
  layers.forEach((canvas, i) => {
    drawGrid(canvas, bbox, step, 5, { alpha: 0.22 });
    sheet.blit(canvas, i * canvas.width, 16);
    sheet.text(i * canvas.width, 2, keys[i], [255, 255, 255], 1);
  });
  const file = path.join(out, bbox.join('_'));
  fs.writeFileSync(file + '.png', sheet.png());
  fs.writeFileSync(
    file + '.json',
    JSON.stringify(
      { bbox, laserSha256, photos: photos.map((p) => p.pin), canopyPlaneMetres: h, shifts, features: [] },
      null,
      2
    ) + '\n'
  );
  return {
    status: 'done',
    message:
      'Dated source-only panels and patch pins: ' +
      file +
      '.png and .json. Use the ground view for openings and the height-corrected views for continuous canopy.'
  };
}
