#!/usr/bin/env node
/* Cut reviewed windows out of the registered float32 canopy raster. Running
   without --write verifies the committed windows and prints their dimensions.
   node tools/tree-pipeline/measure-isolated-crowns.mjs SURVEY.json RASTER.bin [--write] */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { measureSurveyCrowns } from '../../packages/course-v2/vegetation/isolated-crowns.mjs';

const [surveyPath, rasterPath, option, ...extra] = process.argv.slice(2);
assert(surveyPath && rasterPath && (!option || option === '--write') && !extra.length,
  'Usage: measure-isolated-crowns.mjs SURVEY.json RASTER.bin [--write]');
const survey = JSON.parse(fs.readFileSync(surveyPath));
const sidecar = JSON.parse(fs.readFileSync(path.join(path.dirname(rasterPath), path.parse(rasterPath).name + '.json')));
const hash = createHash('sha256');
for await (const chunk of fs.createReadStream(rasterPath)) hash.update(chunk);
assert.equal(hash.digest('hex'), survey.laser.sha256, 'source canopy raster changed');
assert.equal(sidecar.sha256, survey.laser.sha256);
assert.equal(sidecar.dtype, 'float32');
assert.equal(fs.statSync(rasterPath).size, sidecar.width * sidecar.height * 4);
const fd = fs.openSync(rasterPath, 'r');
try {
  for (const w of survey.windows) {
    assert.equal(w.spacing, sidecar.sampleSpacingMetres);
    const x = (w.west - sidecar.originEasting) / w.spacing;
    const y = (sidecar.originNorthing - w.north) / w.spacing;
    assert([x, y, w.width, w.height].every(Number.isInteger) && x >= 0 && y >= 0 &&
      w.width > 0 && w.height > 0 && x + w.width <= sidecar.width && y + w.height <= sidecar.height,
      w.id + ': requested window does not lie on this raster grid');
    const rowBytes = w.width * 4, bytes = Buffer.alloc(rowBytes * w.height);
    for (let row = 0; row < w.height; row++) {
      const offset = ((y + row) * sidecar.width + x) * 4;
      assert.equal(fs.readSync(fd, bytes, row * rowBytes, rowBytes, offset), rowBytes);
    }
    const cut = { heightsFloat32: bytes.toString('base64'), floatWindowSha256: createHash('sha256').update(bytes).digest('hex') };
    if (option === '--write') Object.assign(w, cut);
    else for (const key of Object.keys(cut)) assert.ok(w[key] === cut[key], w.id + ': changed ' + key);
    for (const crown of measureSurveyCrowns(w)) console.log(crown.id, JSON.stringify({ heightMetres: crown.heightMetres, areaSquareMetres: crown.areaSquareMetres,
      radiusMetres: crown.radiusMetres }));
  }
} finally { fs.closeSync(fd); }
if (option === '--write') fs.writeFileSync(surveyPath, JSON.stringify(survey, null, 2) + '\n');
