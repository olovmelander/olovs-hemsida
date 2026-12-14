#!/usr/bin/env node
/* Keep the measured records that the photo shows to be a club building's roof out of both modes.

   node johannesbergbuild/facilities/apply-roof-returns.mjs [--write]

   Each record a roof-returns evidence file (geo_data/course-v2/johannesberg/acquisition/roof-returns-*.json)
   calls a "roof return" is a laser return off a modelled building, read as a tree. Each is written to its facility
   in apps/golf/public/models/johannesberg/facilities-v1.json as a vegetation exclusion: its record, its evidence and
   its place, 1 m round, which johannesberg.js isFacilityInterior and the map's draw proof both read. One inside the
   building's footprint (or within the 0.2 m both modes allow) is kept out by the footprint already; it is named all
   the same, so the published model says which registered trees it withholds, and the doctor's landmark check reads
   that (tools/course-doctor.mjs). This is a display exclusion, as main.js keeps every roof return out of the
   authored buildings: the tree records themselves are decided with the tree rounds. Without --write it reports
   what it would write. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { legacyGridBridge } from '../../apps/golf/src/engine/geodetic-frame.mjs';
import { JOHANNESBERG_V2_CONFIG as config } from '../../apps/golf/src/engine/v2-johannesberg-config.mjs';
import { withinRing } from '../../apps/golf/src/engine/geom.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MANIFEST = 'apps/golf/public/models/johannesberg/facilities-v1.json';
const EVIDENCE = 'geo_data/course-v2/johannesberg/acquisition';
const RADIUS = 1, SIDES = 8, MARGIN = 0.2;

const bridge = legacyGridBridge(config.legacyFrame), origin = config.legacyOriginEpsg3006;
/** SWEREF 99 TM to the facilities' local frame (x east, z south), as the site inventory's paired rings agree. */
export const toLocal = (easting, northing) => bridge.toLegacy(easting - origin.easting, -(northing - origin.northing));
const round = v => Math.round(v * 1000) / 1000;
export const disc = ([x, z]) => Array.from({ length: SIDES }, (_, k) => {
  const a = (k + 0.5) * 2 * Math.PI / SIDES;
  return [round(x + RADIUS * Math.cos(a)), round(z + RADIUS * Math.sin(a))];
});

/** The facilities manifest with each roof return beside its walls kept out; every other field untouched. */
export function withRoofReturns(manifest, evidence) {
  const facilities = manifest.facilities.map(f => ({ ...f }));
  for (const f of facilities) delete f.vegetationExclusionsLocal;
  const written = [];
  for (const { file, records } of evidence) for (const r of records) {
    if (r.verdict !== 'roof return') continue;
    const f = facilities.find(x => x.id === r.facility);
    if (!f?.excludeVegetation) throw new Error(`${file}: ${r.id} names ${r.facility}, which keeps no vegetation out`);
    const at = toLocal(r.easting, r.northing), inside = withinRing(at[0], at[1], f.footprintLocal, MARGIN);
    (f.vegetationExclusionsLocal ??= []).push({ record: r.id, evidence: file, ring: disc(at) });
    written.push(`${f.id} ${r.id}${inside ? ' (inside the footprint)' : ''}`);
  }
  return { manifest: { ...manifest, facilities }, written };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const read = file => JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8'));
  const evidence = fs.readdirSync(path.join(ROOT, EVIDENCE)).filter(n => /^roof-returns-.*\.json$/.test(n)).sort()
    .map(n => ({ file: `${EVIDENCE}/${n}`, records: read(`${EVIDENCE}/${n}`).records }));
  const before = fs.readFileSync(path.join(ROOT, MANIFEST), 'utf8');
  const { manifest, written } = withRoofReturns(JSON.parse(before), evidence);
  const after = `${JSON.stringify(manifest, null, 2)}\n`;
  console.log(written.length ? written.map(w => `exclusion: ${w}`).join('\n') : 'no roof return beside a wall');
  if (process.argv.includes('--write') && after !== before) { fs.writeFileSync(path.join(ROOT, MANIFEST), after); console.log(`wrote ${MANIFEST}`); }
  else if (after !== before) console.log(`${MANIFEST} would change (--write)`);
}
