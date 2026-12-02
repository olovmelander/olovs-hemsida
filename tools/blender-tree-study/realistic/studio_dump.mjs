/* A LOOK AT EVERY FORM (2 December 2026). The trees a checkout ships -- every species, every form, the tier the
   player would draw, fitted as the loader fits them -- as plain JSON for studio_render.py:

     node tools/blender-tree-study/realistic/studio_dump.mjs <root> <out> [hero|full]
     blender -b --factory-startup -P tools/blender-tree-study/realistic/studio_render.py -- <out> <pictures> gran,tall,björk,al,ek,martall

   <root> holds apps/golf/src/data/*.mjs and apps/golf/public/models/trees: this checkout, or an extract of a commit
   for the before (git archive <commit> apps/golf/public/models/trees apps/golf/src/data | tar -x -C <root>).
   The pictures show the SHAPES: judge the look in the player. */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const [rootArg, out, tier = 'hero'] = process.argv.slice(2);
if (!rootArg || !out) throw new Error('Pass the checkout (or extract) to read and the folder to write');
const root = path.resolve(rootArg);
const { fetchGlb, fitFoliageTier } = await import(new URL('../../../apps/golf/src/engine/ghibli-tree-assets.mjs', import.meta.url).href);
const data = name => import(pathToFileURL(path.join(root, 'apps/golf/src/data', name)).href + `?r=${encodeURIComponent(root)}`).then(m => m.default);
const trees = path.join(root, 'apps/golf/public/models/trees');
const [tiers, pine, sprigs] = await Promise.all([data('woodland-tree-tiers.mjs'), data('scots-pine-assets.mjs'), data('woodland-sprigs.mjs')]);
const v2 = JSON.parse(fs.readFileSync(path.join(trees, 'realistic-v2.json'))), visby = JSON.parse(fs.readFileSync(path.join(trees, 'realistic-visby.json')));
fs.mkdirSync(out, { recursive: true });
const species = {};
const add = async (label, entry, variants, foliage) => {
  species[label] = { atlas: path.join(trees, foliage.atlas.file), mean: foliage.mean, bark: path.join(trees, entry.bark.atlas.file),
    barkNormals: path.join(trees, entry.bark.normals.file), barkMean: entry.bark.mean, forms: [] };
  for (const [i, v] of variants.entries()) {
    const rec = v[tier], template = entry.variants[v.habit ?? Math.min(i, entry.variants.length - 1)];
    const mesh = await fetchGlb(rec.file, rec, async file => new Response(fs.readFileSync(path.join(trees, file))));
    fitFoliageTier(mesh, template.templateHeight, template.templateRadius);
    const part = g => ({ position: [...g.attributes.position.array], uv: [...g.attributes.uv.array], index: [...g.index.array],
      normal: [...g.attributes.normal.array], color: g.attributes.color ? [...g.attributes.color.array] : null, colorSize: g.attributes.color?.itemSize ?? 0 });
    fs.writeFileSync(path.join(out, `${label}-${i}.json`), JSON.stringify({ crown: part(mesh.crown), trunk: part(mesh.trunk), tris: rec.tris,
      height: template.templateHeight, radius: template.templateRadius }));
    species[label].forms.push({ tris: rec.tris, height: template.templateHeight, radius: template.templateRadius });
  }
};
const entry = key => v2.species.find(s => s.key === key);
for (const key of ['gran', 'björk', 'al', 'ek']) await add(key, entry(key), tiers[key], sprigs[key] ?? entry(key).foliage);
await add('tall', entry('tall'), pine.inland.variants, pine.inland.foliage);
await add('martall', visby.species.find(s => s.key === 'tall'), pine.coastal.variants, pine.coastal.foliage);
fs.writeFileSync(path.join(out, 'species.json'), JSON.stringify(species, null, 1));
console.log(Object.entries(species).map(([k, s]) => `${k}: ${s.forms.map(f => f.tris).join('/')}`).join('  '));
