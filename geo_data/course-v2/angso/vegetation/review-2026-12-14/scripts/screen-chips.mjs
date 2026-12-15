/* Compact chips of the felling-screened or pole-like crowns of Ängsö's candidates (review-2026-12-14), in the
   review stage's own layout (tools/tree-pipeline/review.mjs renderCompactChips: a 16 m chip of the presence photo
   in natural colour and one of the leaf-off photo in colour infrared per crown, the laser crown's circle at its
   base and a cross at its top displaced by the block's relief), drawn for one screen and one play zone at a time.
   The review stage's `--only screens` also draws every held crown, which here is over ten thousand chips; this
   draws only what is being decided. Photo pixels stay in the cache.
   node geo_data/course-v2/angso/vegetation/review-2026-12-14/scripts/screen-chips.mjs --screen poles|felling [--play near|woodland|all] [--from N] */
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { loadGroundConfig, ROOT } from '../../../../../../tools/tree-pipeline/config.mjs';
import { Canvas, loadNativeMosaic, openCampaignPacks, renderLayer, toPixel } from '../../../../../../tools/tree-pipeline/panels.mjs';
import { fieldAt } from '../../../../../../tools/tree-pipeline/relief.mjs';

const { values: args } = parseArgs({ options: { screen: { type: 'string', default: 'poles' }, play: { type: 'string', default: 'all' } } });
const ctx = loadGroundConfig(ROOT, 'angso', {});
const file = { poles: 'pole-screen.json', felling: 'felling-screen.json' }[args.screen];
if (!file) throw new Error('--screen poles|felling');
const screened = JSON.parse(fs.readFileSync(path.join(ctx.paths.candidates, file), 'utf8'));
const full = JSON.parse(fs.readFileSync(path.join(ctx.paths.candidates, 'candidates-full.json'), 'utf8'));
const byKey = new Map(full.map(t => [`${t.easting.toFixed(1)}_${t.northing.toFixed(1)}`, t]));
const list = screened.map(s => ({ ...s, tree: byKey.get(s.key) }))
  .filter(s => args.play === 'all' || s.tree?.play === args.play)
  .sort((a, b) => Number(b.tree?.play === 'near') - Number(a.tree?.play === 'near') || a.key.localeCompare(b.key));
const relief = JSON.parse(fs.readFileSync(ctx.reviewFile('relief-displacement.json'), 'utf8'));
const roles = [['presence', ctx.presence, 'rgb'], ['leafOff', ctx.leafOff, 'cir']];
const packs = Object.fromEntries(roles.map(([role, c]) => [role, openCampaignPacks(ctx, c.key)]));
const outDir = path.join(ctx.paths.reviewPanels, 'chips');
fs.mkdirSync(outDir, { recursive: true });
const size = 16, mpp = 0.1, px = Math.round(size / mpp), cols = 4, perSheet = 24;
const index = [];
for (let start = 0; start < list.length; start += perSheet) {
  const page = list.slice(start, start + perSheet);
  const cellW = 2 * px + 3, cellH = px + 14;
  const sheet = new Canvas(cols * (cellW + 8), Math.ceil(page.length / cols) * cellH, [20, 20, 20]);
  page.forEach((t, i) => {
    const x0 = (i % cols) * (cellW + 8), y0 = Math.floor(i / cols) * cellH;
    roles.forEach(([role, campaign, kind], j) => {
      const k = fieldAt(relief.campaigns[campaign.key].field, t.easting, t.northing);
      const top = k ? [t.easting + k.kx * t.heightMetres, t.northing + k.ky * t.heightMetres] : [t.easting, t.northing];
      const ce = (t.easting + top[0]) / 2, cn = (t.northing + top[1]) / 2;
      const box = [ce - size / 2, cn - size / 2, ce + size / 2, cn + size / 2];
      const mosaic = loadNativeMosaic(ctx, campaign.key, [box[0] - 1, box[1] - 1, box[2] + 1, box[3] + 1], { packs: packs[role] });
      const chip = renderLayer({ kind, mosaic, bbox: box, metresPerPixel: mpp });
      const [bx, by] = toPixel(box, mpp, t.easting, t.northing);
      chip.circle(bx, by, Math.max(2, (t.radiusMetres || 1) / mpp), [255, 230, 40], { alpha: 0.8 });
      const [tx, ty] = toPixel(box, mpp, top[0], top[1]);
      chip.cross(tx, ty, 4, [0, 255, 255]);
      chip.text(2, 2, `${role === 'presence' ? 'MAY23' : 'APR21'} ${kind.toUpperCase()}`, [255, 255, 255], 1);
      sheet.blit(chip, x0 + j * (px + 3), y0);
    });
    const n = start + i + 1;
    sheet.text(x0 + 2, y0 + px + 3, `${n} ${t.tree?.play === 'near' ? 'NEAR' : 'WOOD'} H${t.heightMetres} R${t.radiusMetres} N${t.tree?.evidence?.laser?.returns ?? '?'}`, [230, 230, 230], 1);
    index.push({ n, sheet: Math.floor(start / perSheet) + 1, key: t.key, easting: t.easting, northing: t.northing, heightMetres: t.heightMetres, radiusMetres: t.radiusMetres, play: t.tree?.play ?? null, returns: t.tree?.evidence?.laser?.returns ?? null, closedness: t.tree?.evidence?.closedness ?? null });
  });
  fs.writeFileSync(path.join(outDir, `${args.screen}-${args.play}-${String(start / perSheet + 1).padStart(2, '0')}.png`), sheet.png());
}
fs.writeFileSync(path.join(outDir, `${args.screen}-${args.play}-index.json`), JSON.stringify(index, null, 1));
for (const p of Object.values(packs)) for (const pack of p) pack.close();
console.log(`${args.screen} ${args.play}: ${list.length} crowns on ${Math.ceil(list.length / perSheet)} sheets in ${path.relative(ROOT, outDir)}`);
