/* A leaf atlas's alpha as a short distance field round its 0.5 contour.

   A rendered alpha is coverage: 1 inside a leaf, 0 outside, one texel of ramp between. Magnified, the
   bilinear filter's 0.5 contour of such an alpha follows the texel grid in steps, so a leaf seen from
   close has a staircase for an outline. With the alpha rewritten as the signed distance to that same
   contour (0.5 on it, +-0.5 at `spread` texels either side), the filter interpolates a field that is
   linear across the edge, and its 0.5 contour is a smooth curve at any magnification
   (Green, "Improved Alpha-Tested Magnification for Vector Textures and Special Effects", 2007).
   The contour itself does not move: the cut keeps its area.

   `alpha`: Float32Array of coverage in 0..1, row-major; `cells`: the atlas's grid, whose cells are
   separate UV islands and never lend distance to each other. Returns a Float32Array of the same size. */
const INF = 1e20;

/* the realistic atlases: 2 x 2 cells, the field 4 texels either side of the outline (an eighth of the alpha's
   range a texel, 32 of its 8-bit levels: enough for the filter, and short enough that a leaf a few texels wide
   keeps an inside) */
export const LEAF_CONTOUR = Object.freeze({ spread: 4, cells: 2, supersample: 4 });

/* Felzenszwalb & Huttenlocher's exact squared distance transform, one dimension */
function edt1d(f, n, d, v, z) {
  let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
  for (let q = 1; q < n; q++) {
    let s;
    do { const p = v[k]; s = ((f[q] + q * q) - (f[p] + p * p)) / (2 * q - 2 * p); } while (s <= z[k] && --k >= 0);
    k++; v[k] = q; z[k] = s; z[k + 1] = INF;
  }
  k = 0;
  for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; const p = v[k]; d[q] = (q - p) * (q - p) + f[p]; }
}
function edt(grid, w, h) {
  const n = Math.max(w, h), f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = grid[y * w + x];
    edt1d(f, h, d, v, z);
    for (let y = 0; y < h; y++) grid[y * w + x] = d[y];
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) f[x] = grid[y * w + x];
    edt1d(f, w, d, v, z);
    for (let x = 0; x < w; x++) grid[y * w + x] = d[x];
  }
}

export function contourAlpha(alpha, W, H, { spread = 4, cells = 1, supersample = 4 } = {}) {
  const out = new Float32Array(W * H), S = supersample, cw = W / cells, ch = H / cells;
  if (!Number.isInteger(cw) || !Number.isInteger(ch)) throw new Error('The atlas does not divide into its cells');
  for (let cy = 0; cy < cells; cy++) for (let cx = 0; cx < cells; cx++) {
    const x0 = cx * cw, y0 = cy * ch, w = cw * S, h = ch * S;
    /* the coverage, magnified bilinearly within the cell, says on which side of the contour a sub-texel lies */
    const tap = (x, y) => alpha[(y0 + Math.min(ch - 1, Math.max(0, y))) * W + x0 + Math.min(cw - 1, Math.max(0, x))];
    const inside = new Float64Array(w * h), outside = new Float64Array(w * h);
    for (let y = 0; y < h; y++) {
      const v = (y + .5) / S - .5, yy = Math.floor(v), fy = v - yy;
      for (let x = 0; x < w; x++) {
        const u = (x + .5) / S - .5, xx = Math.floor(u), fx = u - xx;
        const a = (tap(xx, yy) * (1 - fx) + tap(xx + 1, yy) * fx) * (1 - fy) + (tap(xx, yy + 1) * (1 - fx) + tap(xx + 1, yy + 1) * fx) * fy;
        const i = y * w + x;
        if (a >= .5) { inside[i] = INF; outside[i] = 0; } else { inside[i] = 0; outside[i] = INF; }
      }
    }
    edt(inside, w, h); edt(outside, w, h);
    /* the signed distance in texels, averaged over each texel's sub-texels */
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      let d = 0;
      for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) {
        const i = (y * S + sy) * w + x * S + sx;
        /* half a sub-texel either side puts the zero on the boundary between an inside and an outside sample */
        d += inside[i] > 0 ? Math.sqrt(inside[i]) - .5 : -(Math.sqrt(outside[i]) - .5);
      }
      out[(y0 + y) * W + x0 + x] = Math.min(1, Math.max(0, .5 + d / (S * S) / S / (2 * spread)));
    }
  }
  return out;
}
