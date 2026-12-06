import fs from 'node:fs';
import { loadNativeMosaic, openCampaignPacks } from '../../../tools/tree-pipeline/panels.mjs';
import { createHash } from 'node:crypto';
import { ctx, reference, privateFile } from './inputs.mjs';
const photos = openCampaignPacks(ctx, ctx.presence.key);
const metadata = [];
for (const w of reference.windows.windows) {
  const b = w.bbox,
    halo = 8;
  const box = [b[0] - halo, b[1] - halo, b[2] + halo, b[3] + halo];
  const { data, ...raster } = loadNativeMosaic(ctx, ctx.presence.key, box, { packs: photos });
  const rgb = new Uint8Array(raster.width * raster.height * 3);
  for (let i = 0; i < raster.width * raster.height; i++) rgb.set(data.subarray(i * 4, i * 4 + 3), i * 3);
  fs.writeFileSync(privateFile(w.id + '.rgb'), rgb);
  metadata.push({
    id: w.id,
    bbox: box,
    sha256: createHash('sha256').update(rgb).digest('hex'),
    minEasting: raster.minEasting,
    maxNorthing: raster.maxNorthing,
    width: raster.width,
    height: raster.height,
    pixelMetres: raster.pixelMetres,
  });
}
for (const p of photos) p.close();
fs.writeFileSync(privateFile('native-windows.json'), JSON.stringify(metadata));
