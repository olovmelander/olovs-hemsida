import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { loadMosaic } from './panels.mjs';
import { photoDisc } from './crown-evidence.mjs';
import { fieldAt } from './relief.mjs';

export function loadPresenceEvidence(ctx, expected = null, mosaic = loadMosaic(ctx, ctx.presence.key)) {
  const relief = fs.readFileSync(ctx.reviewFile('relief-displacement.json'));
  const field = JSON.parse(relief).campaigns[ctx.presence.key]?.field;
  if (!field) throw new Error('Leaf-on canopy displacement must be measured before tuning photo presence');
  const hash = bytes => createHash('sha256').update(bytes).digest('hex');
  const identity = { campaign: ctx.presence.key, photoSha256: hash(mosaic.data), reliefSha256: hash(relief) };
  if (identity.photoSha256 !== mosaic.sha256) throw new Error('Leaf-on mosaic digest disagrees with its sidecar');
  if (expected && Object.keys(identity).some(key => identity[key] !== expected[key])) {
    throw new Error('Photo presence lock belongs to a different mosaic or canopy displacement measurement');
  }
  return { mosaic, field, identity };
}

// Crown relief moves photo foliage away from the mapped laser centre. A
// canopy-to-photo offset is a displacement per metre of crown height.
export function crownPresence(evidence, crown, rule) {
  const { easting, northing, height, radius } = crown;
  const displacement = fieldAt(evidence.field, easting, northing);
  const dx = (displacement?.kx ?? 0) * height * rule.displacementFraction;
  const dy = (displacement?.ky ?? 0) * height * rule.displacementFraction;
  const radiusMetres = Math.max(1, Math.min(4.5, 0.75 * radius));
  const disc = photoDisc(evidence.mosaic, easting + dx, northing + dy, radiusMetres, { vegetated: rule.ndvi });
  return disc?.vegetatedShare ?? null;
}

export function meetsPresence(share, rule) {
  // A tile with no photo coverage supplies no basis to remove a laser crown.
  return share === null || share >= rule.minimumShare;
}
