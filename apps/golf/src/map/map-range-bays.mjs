/* A range's tee line traced as a line, in the map.

   A course that has measured its mats gives their centres (`placement: 'mat-centres'`, range-mat-line.mjs) and both
   modes draw those. A course that traced only the tee line gives the line and a bay pitch (Johannesberg's two points
   and 5 m, Puttom's seven and 3 m), and the detailed course lays it out (main.js, "The tee line, where a course has
   traced one"): a station every pitch along the line, a pale strip from 1.6 m behind the line to 2.4 m in front of
   it toward the field, and a 1.8 m mat in every bay but the last, from 0.1 m behind the line to 1.7 m in front. The
   map took each point of the line as a mat, so it drew one mat at each end and none between (Johannesberg's blind
   look of 14 December: "the row of hitting bays ... is missing"). This is that layout, flat, for the map to paint.
   The dividers and the kerb stand up from the strip and are not ground; keep the numbers in step with main.js. */
import { centroidOf, hyp, lerp } from '../engine/geom.js';

export const TRACED_TEE_LINE = Object.freeze({ pitch: 3, stripBack: 1.6, stripFront: 2.4, matHalf: 0.9, matBack: 0.1, matFront: 1.7 });

const isPoint = point => Array.isArray(point) && Number.isFinite(point[0]) && Number.isFinite(point[1]);

/** The detailed course's `resamp`: every segment cut into equal steps no longer than `step`, its last point kept. */
export function stationsAlong(line, step) {
  const stations = [];
  for (let i = 0; i < line.length - 1; i++) {
    const n = Math.max(1, Math.ceil(hyp(line[i], line[i + 1]) / step));
    for (let k = 0; k < n; k++) stations.push([lerp(line[i][0], line[i + 1][0], k / n), lerp(line[i][1], line[i + 1][1], k / n)]);
  }
  stations.push(line[line.length - 1]);
  return stations;
}

/** The mats and the strip of a tee line traced as a line, in the pack's own metres; null for measured mats. */
export function tracedTeeLine(range, field) {
  if (!range || range.placement === 'mat-centres' || !Array.isArray(range.bays) || range.bays.length < 2 || !range.bays.every(isPoint)) return null;
  const { stripBack, stripFront, matHalf, matBack, matFront } = TRACED_TEE_LINE;
  const stations = stationsAlong(range.bays, range.bayPitch || TRACED_TEE_LINE.pitch);
  const fieldCentre = centroidOf(Array.isArray(field) && field.length >= 3 ? field : range.bays);
  const side = i => {
    const p = stations[i], q = stations[Math.min(stations.length - 1, i + 1)], o = stations[Math.max(0, i - 1)];
    let ux = q[0] - o[0], uz = q[1] - o[1];
    const length = Math.hypot(ux, uz) || 1;
    ux /= length; uz /= length;
    let nx = -uz, nz = ux;                                  /* toward the field */
    if ((fieldCentre[0] - p[0]) * nx + (fieldCentre[1] - p[1]) * nz < 0) { nx = -nx; nz = -nz; }
    return { p, ux, uz, nx, nz };
  };
  const sides = stations.map((_, i) => side(i));
  const paving = [], mats = [];
  for (let i = 0; i < sides.length - 1; i++) {
    const a = sides[i], b = sides[i + 1];
    const at = (s, across) => [s.p[0] + s.nx * across, s.p[1] + s.nz * across];
    paving.push([at(a, -stripBack), at(b, -stripBack), at(b, stripFront), at(a, stripFront)]);
    const { p, ux, uz, nx, nz } = a;
    const mat = (along, across) => [p[0] + ux * along + nx * across, p[1] + uz * along + nz * across];
    mats.push([mat(-matHalf, -matBack), mat(matHalf, -matBack), mat(matHalf, matFront), mat(-matHalf, matFront)]);
  }
  return { stations, mats, paving };
}
