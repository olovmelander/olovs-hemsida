import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { ctx, reference } from '../low-tree-study/inputs.mjs';
import { loadNativeMosaic, openCampaignPacks } from '../../../tools/tree-pipeline/panels.mjs';

const directory = process.argv[2] || path.join(ctx.paths.cacheDir, 'multispectral-study');
fs.mkdirSync(directory, { recursive: true });
const windows = [];
const packs = openCampaignPacks(ctx, ctx.presence.key);
try {
  for (const { id, bbox } of reference.windows.windows) {
    const [west, south, east, north] = bbox;
    const apron = 16;
    const area = [west - apron, south - apron, east + apron, north + apron];
    const { data, valid, width, height, minEasting, maxNorthing, pixelMetres } =
      loadNativeMosaic(ctx, ctx.presence.key, area, { packs });
    if (pixelMetres !== 0.16 || valid.includes(0)) throw new Error('Missing native 16 cm coverage at ' + id);
    fs.writeFileSync(path.join(directory, id + '.rgbi'), data);
    windows.push({ id, width, height, minEasting, maxNorthing, pixelMetres,
      sha256: createHash('sha256').update(data).digest('hex') });
  }
} finally {
  for (const pack of packs) pack.close();
}
fs.writeFileSync(path.join(directory, 'rgbis.json'), JSON.stringify(windows, null, 2) + '\n');
