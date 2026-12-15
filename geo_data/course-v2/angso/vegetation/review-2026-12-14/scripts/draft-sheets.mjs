/* One interpretation sheet per reference window of Ängsö's round r1 (review-2026-12-14): six panels of the declared
   window and its 6 m margin, from the cached sources only (photo pixels stay in the ignored cache). An aid for the
   interpreter, never a detector under test: it reads the panels' numbered candidates and the written-rule drafts of
   tools/tree-pipeline/photo/reference-draft.mjs.

   Top row:    CHM hillshade with the numbered candidates; May 2023 natural colour; May 2023 colour infrared.
   Bottom row: CHM height ramp; April 2021 natural colour; April 2021 colour infrared.
   Each photo is moved onto the canopy by the window's relief shift (reference-panels/<id>.relief.json). Draft crowns
   are circles with their D labels (orange conifer-like, blue leafless, white unknown); the scoring rectangle is
   magenta, the uncertain ground orange, the woods by rule green; the grid is 5 m from the window's south-west corner.

   node geo_data/course-v2/angso/vegetation/review-2026-12-14/scripts/draft-sheets.mjs [--only C01,H02] [--mpp 0.1] */
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { loadGroundConfig, ROOT } from '../../../../../../tools/tree-pipeline/config.mjs';
import { Canvas, loadNativeMosaic, loadRaster, openCampaignPacks, renderLayer, toPixel } from '../../../../../../tools/tree-pipeline/panels.mjs';

const { values: args } = parseArgs({ options: { only: { type: 'string', default: '' }, mpp: { type: 'string', default: '0.1' }, labels: { type: 'string', default: 'on' } } });
const ctx = loadGroundConfig(ROOT, 'angso');
const mpp = Number(args.mpp);
const declared = JSON.parse(fs.readFileSync(ctx.reviewFile('reference-windows.json'), 'utf8'));
const windows = declared.windows.filter(w => !args.only || args.only.split(',').some(p => w.id.startsWith(p)));
const chm = loadRaster(ctx, 'chm-pitfree-050');
const presence = ctx.presence.key, leafOff = ctx.leafOff.key;
const packs = { [presence]: openCampaignPacks(ctx, presence), [leafOff]: openCampaignPacks(ctx, leafOff) };
const ringsOf = file => JSON.parse(fs.readFileSync(ctx.reviewFile(file), 'utf8')).patches.flatMap(p => p.features.flatMap(f => f.geometry.coordinates));
const uncertain = ringsOf('uncertain-ground.json'), woods = ringsOf('woodland-review.json');
const outDir = path.join(ctx.paths.referencePanels, 'sheets');
fs.mkdirSync(outDir, { recursive: true });

for (const window of windows) {
  const dir = ctx.paths.referencePanels;
  const { candidates } = JSON.parse(fs.readFileSync(path.join(dir, `${window.id}.candidates.json`), 'utf8'));
  const draft = JSON.parse(fs.readFileSync(path.join(dir, `${window.id}.draft.json`), 'utf8')).crowns;
  const relief = JSON.parse(fs.readFileSync(path.join(dir, `${window.id}.relief.json`), 'utf8')).relief;
  const margin = 6;
  const bbox = [window.bbox[0] - margin, window.bbox[1] - margin, window.bbox[2] + margin, window.bbox[3] + margin];
  const pad = [bbox[0] - 24, bbox[1] - 24, bbox[2] + 24, bbox[3] + 24];
  const mP = loadNativeMosaic(ctx, presence, pad, { packs: packs[presence] });
  const mL = loadNativeMosaic(ctx, leafOff, pad, { packs: packs[leafOff] });
  const shift = key => relief[key].shift;
  const label = key => (shift(key) ? ` ON CANOPY ${shift(key).dE.toFixed(1)} ${shift(key).dN.toFixed(1)}` : ' NO SHIFT');
  const panels = [
    ['CHM', renderLayer({ kind: 'hill', raster: chm, bbox, metresPerPixel: mpp }), 'numbers'],
    [`RGB 2023-05${label(presence)}`, renderLayer({ kind: 'rgb', mosaic: mP, bbox, metresPerPixel: mpp, shift: shift(presence) }), 'drafts'],
    [`CIR 2023-05${label(presence)}`, renderLayer({ kind: 'cir', mosaic: mP, bbox, metresPerPixel: mpp, shift: shift(presence) }), 'drafts'],
    ['HEIGHT', renderLayer({ kind: 'chm', raster: chm, bbox, metresPerPixel: mpp }), 'drafts'],
    [`RGB 2021-04${label(leafOff)}`, renderLayer({ kind: 'rgb', mosaic: mL, bbox, metresPerPixel: mpp, shift: shift(leafOff) }), 'drafts'],
    [`CIR 2021-04${label(leafOff)}`, renderLayer({ kind: 'cir', mosaic: mL, bbox, metresPerPixel: mpp, shift: shift(leafOff) }), 'drafts'],
  ];
  for (const [, canvas, marks] of panels) {
    for (const [rings, colour] of [[woods, [40, 255, 40]], [uncertain, [255, 150, 0]]]) for (const ring of rings) for (let i = 1; i < ring.length; i++) {
      if (Math.max(ring[i - 1][0], ring[i][0]) < bbox[0] || Math.min(ring[i - 1][0], ring[i][0]) > bbox[2] || Math.max(ring[i - 1][1], ring[i][1]) < bbox[1] || Math.min(ring[i - 1][1], ring[i][1]) > bbox[3]) continue;
      const [x0, y0] = toPixel(bbox, mpp, ...ring[i - 1]), [x1, y1] = toPixel(bbox, mpp, ...ring[i]);
      canvas.line(x0, y0, x1, y1, colour);
    }
    const [ax, ay] = toPixel(bbox, mpp, window.bbox[0], window.bbox[3]);
    const [bx, by] = toPixel(bbox, mpp, window.bbox[2], window.bbox[1]);
    for (const [x0, y0, x1, y1] of [[ax, ay, bx, ay], [bx, ay, bx, by], [bx, by, ax, by], [ax, by, ax, ay]]) canvas.line(x0, y0, x1, y1, [255, 60, 255]);
    for (let e = window.bbox[0] - 5; e <= bbox[2]; e += 5) { const [x] = toPixel(bbox, mpp, e, bbox[3]); canvas.line(x, 0, x, canvas.height - 1, [255, 255, 255], 0.18); canvas.text(x + 2, 2, String(Math.round(e - window.bbox[0])), [255, 255, 0], 1); }
    for (let n = window.bbox[1] - 5; n <= bbox[3]; n += 5) { const [, y] = toPixel(bbox, mpp, bbox[0], n); canvas.line(0, y, canvas.width - 1, y, [255, 255, 255], 0.18); canvas.text(2, y + 2, String(Math.round(n - window.bbox[1])), [255, 255, 0], 1); }
    if (marks === 'numbers') for (const c of candidates) {
      const [x, y] = toPixel(bbox, mpp, c.easting, c.northing);
      canvas.cross(x, y, 2, c.heightMetres >= 3 ? [0, 255, 255] : [120, 120, 120]);
      canvas.text(x + 3, y + 2, String(c.number), [0, 230, 230], 1);
    }
    if (args.labels === 'on') for (const k of draft) {
      const [x, y] = toPixel(bbox, mpp, window.bbox[0] + k.at[0], window.bbox[1] + k.at[1]);
      const col = k.type === 'conifer' ? [255, 140, 0] : k.type === 'broadleaf' ? [90, 170, 255] : [255, 255, 255];
      if (marks === 'drafts') canvas.circle(x, y, 0.9 / mpp, col, { thickness: 1 });
      canvas.text(x - 6, y - 14, k.label.slice(1), col, marks === 'drafts' ? 2 : 1);
    }
  }
  const w = panels[0][1].width, h = panels[0][1].height;
  const sheet = new Canvas(3 * w + 12, 2 * h + 6, [40, 40, 40]);
  panels.forEach(([name, canvas], i) => { canvas.text(4, canvas.height - 14, `${window.id} ${name}`, [255, 255, 255], 2); sheet.blit(canvas, (i % 3) * (w + 6), Math.floor(i / 3) * (h + 6)); });
  const file = path.join(outDir, `${window.id}.sheet${args.labels === 'on' ? '' : '-clean'}.png`);
  fs.writeFileSync(file, sheet.png());
  console.log(ctx.rel(file), sheet.width, 'x', sheet.height);
}
for (const list of Object.values(packs)) for (const p of list) p.close();
