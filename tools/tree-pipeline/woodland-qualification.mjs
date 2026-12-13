import fs from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { digest, safePath } from '../../packages/course-workflow/io.mjs';
import { readWoodlandAreas } from './woodland.mjs';
import { CANOPY_LIMITS, woodlandLimits } from './woodland-proof.mjs';

// Each outline casts one vote per routing. It needs all its measurements in every
// player mode. Openings and other controls must pass individually.
// An owner exception that restates how many outlines passed (accepted: { passed, of })
// releases a ground with that many passing and no fewer. Nothing else lowers the count,
// and it lowers nothing for openings, landmarks or incomplete measurements.
export function verifyWoodlandFindings(proof, canopy, passFraction = 1, accepted = null) {
  const strict = proof.findings.find(row => row.failures.length && (!canopy || row.treatment !== 'stand'));
  if (strict) throw Error(strict.course + ' hole ' + strict.hole + ' ' + strict.mode + ' ' + strict.feature + ': ' + strict.failures.join(', '));
  if (!canopy) return;
  if (![0.9, 1].includes(passFraction) || !canopy.length) throw Error('missing canopy or invalid canopy pass fraction');
  if (accepted && !(Number.isInteger(accepted.passed) && accepted.passed >= 0 && accepted.passed <= accepted.of && accepted.of === canopy.length)) {
    throw Error('the owner exception restates ' + accepted.passed + '/' + accepted.of + ' canopy outlines; this round judges ' + canopy.length);
  }
  const needed = Math.ceil(canopy.length * passFraction), least = accepted ? Math.min(needed, accepted.passed) : needed;
  const courses = Object.keys(proof.landmarks);
  if (!courses.length) throw Error('missing woodland player measurements');
  for (const slug of courses) {
    const failed = [];
    for (const { id } of canopy) {
      const rows = proof.findings.filter(row => row.course === slug && row.feature === id && row.treatment === 'stand');
      if (!['map', 'detailed', 'detailedLow'].every(mode => rows.some(row => row.mode === mode &&
          row.measured.sampledAreaM2 > 0 && row.measured.outline && row.measured.height))) {
        throw Error(slug + ' ' + id + ': incomplete canopy measurements');
      }
      if (rows.some(row => row.failures.length)) failed.push(id);
    }
    const passed = canopy.length - failed.length;
    if (passed < least) throw Error(`${slug}: ${passed}/${canopy.length} canopy outlines pass together in both views; need ${least < needed ? 'the ' + least + ' the owner exception accepted' : passFraction * 100 + '%'}. Failed: ${failed.join(', ')}`);
  }
}

/**
 * The canopy a round that declares matchingRule.woods "as-canopy" judges as canopy: every stand outline of its
 * verified qualification file (`qualificationSource`). Each is judged by all three measures, so each needs its whole
 * edge traced and the laser's height inside it, and the file's limits may be tighter than CANOPY_LIMITS, never wider.
 */
export function qualificationCanopy(file, groundId) {
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  const limits = woodlandLimits(data);
  for (const [key, most] of Object.entries(CANOPY_LIMITS))
    if (limits[key] > most) throw Error(`canopy judged as canopy is held within ${key} ${most}; the qualification states ${limits[key]}`);
  const stands = readWoodlandAreas(data, groundId).filter(area => area.treatment === 'stand');
  for (const area of stands) {
    if (area.completeCanopyOutline !== true) throw Error(`${area.id}: canopy judged as canopy needs its whole edge traced (completeCanopyOutline)`);
    if (!(area.independentHeight?.p95Metres > 0)) throw Error(`${area.id}: canopy judged as canopy needs the laser's height inside it (independentHeight)`);
  }
  return stands;
}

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
