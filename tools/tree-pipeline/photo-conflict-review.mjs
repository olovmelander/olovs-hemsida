import fs from 'node:fs';
import path from 'node:path';
import { groupPhotos } from './crown-group-panels.mjs';
import { photoEvidenceKey } from './crown-evidence.mjs';
import { comparePhotoPresence, loadPresenceEvidence } from './photo-presence.mjs';
import { Canvas, loadRaster, renderLayer, toPixel } from './panels.mjs';

// Older candidate files recorded the two shares but not both sampling footprints.
export function heldPhotoConflicts(candidates, photoKey) {
  const rows = [];
  let detectors = 0, compared = 0;
  for (const tree of candidates) {
    if (tree.source !== 'detector') continue;
    detectors++;
    const wideShare = tree.evidence?.[photoKey]?.vegetatedShare;
    const locked = tree.evidence?.lockedPhotoPresence;
    const direction = comparePhotoPresence(wideShare, locked?.vegetatedShare, locked?.meetsRule);
    if (!direction) continue;
    compared++;
    if (tree.decision !== 'hold' || direction === 'agree') continue;
    rows.push({ id: tree.id, play: tree.play, easting: tree.easting, northing: tree.northing,
      heightMetres: tree.objectHeightMetres, direction, wideShare, crownShare: locked.vegetatedShare,
      canopyShare: tree.evidence.closedness ?? null,
      discs: tree.evidence.photoConflict ?? null, reasons: tree.reasons ?? [] });
  }
  rows.sort((a, b) => Number(b.play === 'near') - Number(a.play === 'near') ||
    (a.canopyShare ?? Infinity) - (b.canopyShare ?? Infinity) || a.id.localeCompare(b.id));
  return { detectors, compared, rows };
}

export function preparePhotoConflictReview(ctx, candidates, id) {
  const { detectors, compared, rows } = heldPhotoConflicts(candidates, photoEvidenceKey(ctx.presence));
  const dir = path.join(ctx.paths.cacheDir, 'photo-conflicts', ctx.round.id);
  fs.mkdirSync(dir, { recursive: true });
  if (!id) {
    const file = path.join(dir, 'queue.json');
    const near = rows.filter(row => row.play === 'near');
    const crownOnly = near.filter(row => row.direction === 'crown-only').length;
    fs.writeFileSync(file, JSON.stringify({ groundId: ctx.groundId, round: ctx.round.id, date: ctx.presence.date,
      detectors, compared, zone: 'near', crownOnly, wideOnly: near.length - crownOnly, rows: near }) + '\n');
    if (!compared) return { status: 'stop', message: 'No detector crowns have both photo measurements for ' + ctx.presence.date + '. Coverage recorded in ' + ctx.rel(file) };
    return { status: 'done', message: compared + '/' + detectors + ' detector crowns have both measurements. ' +
      near.length + ' held crowns beside play, starting with the most open surroundings, in ' + ctx.rel(file) };
  }
  const row = rows.find(tree => tree.id === id);
  if (!row) throw Error('Tree is outside the held photo-conflict queue: ' + id);
  if (!row.discs?.inputs || row.discs.date !== ctx.presence.date)
    throw Error('Rebuild candidates to record both sampling discs for the active photo date');
  loadPresenceEvidence(ctx, row.discs.inputs);
  const { wide, crown } = row.discs;
  const bbox = [
    Math.min(wide.easting - wide.radiusMetres, crown.easting - crown.radiusMetres) - 3,
    Math.min(wide.northing - wide.radiusMetres, crown.northing - crown.radiusMetres) - 3,
    Math.max(wide.easting + wide.radiusMetres, crown.easting + crown.radiusMetres) + 3,
    Math.max(wide.northing + wide.radiusMetres, crown.northing + crown.radiusMetres) + 3
  ];
  const photos = groupPhotos(ctx, bbox);
  for (const { pin, mosaic } of photos) {
    const hasPixel = ({ easting, northing }) => {
      const x = Math.floor((easting - mosaic.minEasting) / mosaic.pixelMetres);
      const y = Math.floor((mosaic.maxNorthing - northing) / mosaic.pixelMetres);
      return x >= 0 && y >= 0 && x < mosaic.width && y < mosaic.height && mosaic.valid[y * mosaic.width + x];
    };
    if (![wide, crown].every(hasPixel)) throw Error('Missing native photo coverage in ' + pin.date + ' at ' + id);
  }
  const mpp = Math.max(photos[1].mosaic.pixelMetres, (bbox[2] - bbox[0]) / 320, (bbox[3] - bbox[1]) / 320);
  const panel = (kind, source) => renderLayer({ kind, ...source, bbox, metresPerPixel: mpp });
  const layers = [['LASER', panel('hill', { raster: loadRaster(ctx, 'chm-pitfree-050') })]];
  for (const { pin, mosaic } of photos) {
    for (const kind of ['rgb', 'cir']) layers.push([pin.date + ' ' + kind.toUpperCase(), panel(kind, { mosaic })]);
  }
  const marked = panel('rgb', { mosaic: photos[1].mosaic });
  for (const [disc, colour] of [[wide, [255, 195, 40]], [crown, [80, 235, 255]]]) {
    const [x, y] = toPixel(bbox, mpp, disc.easting, disc.northing);
    marked.circle(x, y, disc.radiusMetres / mpp, colour);
    marked.dot(x, y, 1, colour);
  }
  layers.push(['WIDE GOLD / CROWN CYAN', marked]);
  const { width, height } = marked;
  const column = Math.max(width, 152);
  const sheet = new Canvas(3 * column, 2 * (height + 16));
  layers.forEach(([label, image], i) => {
    const x = (i % 3) * column, y = Math.floor(i / 3) * (height + 16);
    sheet.blit(image, x + Math.floor((column - width) / 2), y + 16);
    sheet.text(x + 2, y + 3, label, [255, 255, 255], 1);
  });
  const file = path.join(dir, id);
  fs.writeFileSync(file + '.png', sheet.png());
  fs.writeFileSync(file + '.json', JSON.stringify({ ...row, bbox, photos: photos.map(photo => photo.pin) }, null, 2) + '\n');
  return { status: 'done', message: 'Dated RGB, CIR and laser evidence with both sample footprints in ' + ctx.rel(file) + '.png' };
}
