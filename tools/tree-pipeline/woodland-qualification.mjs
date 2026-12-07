import fs from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { digest, safePath } from '../../packages/course-workflow/io.mjs';
import { readWoodlandAreas } from './woodland.mjs';
import { woodlandLimits } from './woodland-proof.mjs';

// The annotations lock pins the reconciliation, which in turn pins the two source readings.
// Candidate generation reads only the separate placement file.
export function qualificationSource(root, groundId, pin, unseen) {
  function read(record) {
    if (!record?.path || !/^[a-f0-9]{64}$/.test(record.sha256)) throw Error('missing frozen woodland reference');
    const file = safePath(root, record.path);
    const bytes = fs.readFileSync(file);
    if (digest(bytes) !== record.sha256) throw Error('frozen woodland reference changed: ' + record.path);
    return { file, data: JSON.parse(bytes) };
  }
  const { file, data } = read(pin);
  if (data.purpose !== 'qualification' || !data.reconciliation?.trim()) throw Error('woodland qualification needs reconciled independent readings');
  woodlandLimits(data);
  const areas = readWoodlandAreas(data, groundId);
  if (!areas.some(a => a.treatment === 'stand' && a.completeCanopyOutline === true) || !areas.some(a => a.treatment === 'open'))
    throw Error('woodland qualification needs a complete canopy outline and an opening');
  for (const {bbox: [w,s,e,n]} of data.patches) {
    if (!unseen.some(({bbox}) => w >= bbox[0] && s >= bbox[1] && e <= bbox[2] && n <= bbox[3]))
      throw Error('woodland qualification lies outside the fresh evaluation windows');
  }
  const readings = data.readings ?? [];
  const readers = new Set(), hashes = new Set();
  const sources = record => record.patches.map(({bbox, photos, laserSha256}) => ({bbox, photos, laserSha256}))
    .sort((a,b) => a.bbox[0]-b.bbox[0] || a.bbox[1]-b.bbox[1] || a.bbox[2]-b.bbox[2] || a.bbox[3]-b.bbox[3]);
  const referenceSources = sources(data);
  for (const reading of readings) {
    const { data: observation } = read(reading);
    const reader = observation.reader?.trim().toLowerCase();
    if (!reader || observation.purpose !== 'source-reading' || readers.has(reader) || hashes.has(reading.sha256))
      throw Error('woodland qualification needs distinct source readers');
    readWoodlandAreas(observation, groundId);
    if (!isDeepStrictEqual(sources(observation), referenceSources))
      throw Error('woodland source readers used different evidence or survey bounds');
    readers.add(reader);
    hashes.add(reading.sha256);
  }
  if (readers.size < 2) throw Error('woodland qualification requires two independent source readings');
  return file;
}
