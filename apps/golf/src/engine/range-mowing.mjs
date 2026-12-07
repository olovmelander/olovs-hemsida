import { centroidOf } from './geom.js';

// Rendering estimate shared by the two views. The photographed outline owns the extent.
export const RANGE_PASS_METRES = 5.5;
export const RANGE_TONE = 0.6;

export function rangeMowing(scenery, buildings = []) {
  const mats = scenery.rangeFacilities?.placement === 'mat-centres' ? scenery.rangeFacilities.bays : null;
  const first = mats?.[0], last = mats?.at(-1);
  const bayNormal = mats?.length >= 2 ? [last[1] - first[1], first[0] - last[0]] : null;
  const clubhouse = buildings.find(b => b.amenity === 'clubhouse') ?? buildings.find(b => /golfklubb|klubbhus/i.test(b.name ?? ''));
  const club = clubhouse?.ring?.length ? centroidOf(clubhouse.ring) : null;
  const ranges = [];
  for (const entry of scenery.range ?? []) {
    const ring = entry?.ring ?? entry;
    if (!Array.isArray(ring) || ring.length < 3) continue;
    const c = centroidOf(ring);
    // Measured stations set the line a golfer hits across. Its normal is also a
    // better estimate of the lengthwise passes than aiming at an irregular field's centroid.
    if (!scenery.rangeTee && bayNormal && Math.hypot(...bayNormal) > 1) {
      const sign = (c[0] - first[0]) * bayNormal[0] + (c[1] - first[1]) * bayNormal[1] >= 0 ? 1 : -1;
      const length = Math.hypot(...bayNormal);
      ranges.push({ ring, axis: bayNormal.map(n => sign * n / length) });
      continue;
    }
    let from = scenery.rangeTee;
    if (!from && club) {
      let best = Infinity;
      for (const p of ring) {
        const d = Math.hypot(p[0] - club[0], p[1] - club[1]);
        if (d < best) { best = d; from = p; }
      }
    }
    let dx = from ? c[0] - from[0] : 0, dz = from ? c[1] - from[1] : 0;
    if (Math.hypot(dx, dz) < 20) {
      let xx = 0, zz = 0, xz = 0;
      for (const [x, z] of ring) {
        xx += (x - c[0]) ** 2; zz += (z - c[1]) ** 2; xz += (x - c[0]) * (z - c[1]);
      }
      const angle = 0.5 * Math.atan2(2 * xz, xx - zz);
      dx = Math.cos(angle); dz = Math.sin(angle);
    }
    const length = Math.hypot(dx, dz);
    ranges.push({ ring, axis: [dx / length, dz / length] });
  }
  return ranges;
}
