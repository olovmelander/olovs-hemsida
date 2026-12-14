import fs from 'node:fs';
import { describe, expect, it } from 'vitest';

/* main.js plants the trees between the campus's two installs (before the surfaces with
   loadFacilitiesBeforeSurfaces, after the trees without it). A scenery module that keeps trees out of its
   club buildings (isFacilityInterior, isFacilityTreeObstruction) and installs its campus late answers nothing
   while the trees are planted: Johannesberg's roof returns stood in its buildings in Detaljerad 3D until
   14 December, while the map, which reads the campus receipt, left them out. */
const LATE_PENDING_REVIEW = {
  // Found on 14 December with Johannesberg's; each loads early once its own pictures are reviewed again.
  norrfallsviken: 'its tree exclusion has not drawn since it was written; to be put right with its own review',
  visby: 'its tree exclusion has not drawn since it was written; to be put right with its own review',
};

describe('a campus that keeps trees out of its buildings is installed before the trees', () => {
  const folder = new URL('./', import.meta.url);
  const modules = fs.readdirSync(folder).filter(name => /^[a-z0-9-]+\.js$/.test(name));
  it.each(modules)('%s', name => {
    const text = fs.readFileSync(new URL(name, folder), 'utf8');
    const keepsTreesOut = /export (?:const|function|\{[^}]*\b)(?:isFacilityInterior|isFacilityTreeObstruction)\b/.test(text)
      || /export \{[^}]*\b(?:isFacilityInterior|isFacilityTreeObstruction)\b/.test(text);
    const installs = /\bloadFacilities\b/.test(text);
    const early = /export const loadFacilitiesBeforeSurfaces = true/.test(text);
    const ground = name.replace(/\.js$/, '');
    if (!keepsTreesOut || !installs) return;
    if (LATE_PENDING_REVIEW[ground]) expect(early, `${ground} loads early now: remove it from the pending list`).toBe(false);
    else expect(early, `${ground} keeps trees out of its buildings but installs its campus after the trees`).toBe(true);
  });
});
