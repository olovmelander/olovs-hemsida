import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { Box3, Vector3 } from 'three';
import { expect, it } from 'vitest';
import pine from '../data/scots-pine-assets.mjs';
import { fetchGlb, fitFoliageTier } from './ghibli-tree-assets.mjs';

const root = new URL('../../public/models/trees/', import.meta.url);
const read = file => fs.readFileSync(new URL(file, root));

async function fittedMesh(rec, variant) {
  const mesh = await fetchGlb(rec.file, rec, async file => new Response(read(file)));
  fitFoliageTier(mesh, variant.templateHeight, variant.templateRadius);
  mesh.crown.computeBoundingBox();
  return mesh;
}

function outwardFraction(wood) {
  const indices = wood.index.array, p = wood.attributes.position, n = wood.attributes.normal;
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), radial = new Vector3(), tmp = new Vector3();
  let outward = 0;
  for (let i = 0; i < indices.length; i += 3) {
    a.fromBufferAttribute(p, indices[i]);
    b.fromBufferAttribute(p, indices[i + 1]).sub(a);
    c.fromBufferAttribute(p, indices[i + 2]).sub(a);
    radial.fromBufferAttribute(n, indices[i]);
    radial.add(tmp.fromBufferAttribute(n, indices[i + 1])).add(tmp.fromBufferAttribute(n, indices[i + 2]));
    if (b.cross(c).dot(radial) > 0) outward++;
  }
  return outward / (indices.length / 3);
}

/* Visby's martall grows each habit as further trees (martall.py's variations): each names the shipped variant whose
   box it fills -- its reach and top as built, so the loader's fit leaves it as it is, and its crown no lower than
   that variant's, which the placement record's facility test reads -- with that variant's triangles and its own seed. */
it('keeps the martall variations in their habits\' boxes and budgets', async () => {
  const manifest = JSON.parse(read('realistic-visby.json'));
  const original = manifest.species.find(s => s.key === 'tall');
  const budgets = manifest.budgets ?? { hero: 12000, full: 3000 };
  const forms = pine.coastal.variants.slice(original.variants.length);
  expect(forms.length).toBeGreaterThan(0);
  expect(new Set(pine.coastal.variants.map((f, i) => f.seed ?? original.variants[i].seed)).size).toBe(pine.coastal.variants.length);
  for (const form of forms) {
    const variant = original.variants[form.habit];
    expect(variant).toBeDefined();
    const reference = await fittedMesh(variant.tiers.hero, variant);
    for (const tier of ['hero', 'full']) {
      const mesh = await fetchGlb(form[tier].file, form[tier], async file => new Response(read(file)));
      const box = new Box3();
      for (const part of [mesh.crown, mesh.trunk]) { part.computeBoundingBox(); box.union(part.boundingBox); }
      expect(Math.abs(Math.max(-box.min.x, box.max.x, -box.min.z, box.max.z) - variant.templateRadius)).toBeLessThan(0.01);
      expect(Math.abs(box.max.y - variant.templateHeight)).toBeLessThan(0.01);
      expect(mesh.crown.boundingBox.min.y).toBeGreaterThan(reference.crown.boundingBox.min.y - 0.001);
      const tris = (mesh.crown.index.count + mesh.trunk.index.count) / 3;
      expect(tris).toBe(form[tier].tris);
      expect(tris).toBeLessThanOrEqual(budgets[tier]);
      expect(outwardFraction(mesh.trunk)).toBeGreaterThan(.997);
    }
    expect(form.full.tris).toBeLessThan(form.hero.tris / 2);
  }
});

it.each([['inland', 'realistic-v2.json'], ['coastal', 'realistic-visby.json']])(
  'keeps the %s pine crown envelopes, triangle budgets and outward-facing bark', async (family, catalogue) => {
    const manifest = JSON.parse(read(catalogue));
    const original = manifest.species.find(s => s.key === 'tall');
    const budgets = manifest.budgets ?? { hero: 12000, full: 3000 };
    const { foliage } = pine[family], variants = pine[family].variants.slice(0, original.variants.length);
    expect(pine[family].variants.length).toBeGreaterThanOrEqual(original.variants.length);
    if (family === 'inland') expect(pine[family].variants).toHaveLength(original.variants.length);
    for (const [map, size] of [[foliage.atlas, 1024], [foliage.normals, 512]]) {
      const bytes = read(map.file);
      expect(bytes.length).toBe(map.bytes);
      expect(createHash('sha256').update(bytes).digest('hex')).toBe(map.sha256);
      expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([size, size]);
    }
    for (const [i, variant] of original.variants.entries()) {
      const reference = await fittedMesh(variant.tiers.hero, variant);
      for (const tier of ['hero', 'full']) {
        const mesh = await fittedMesh(variants[i][tier], variant);
        for (const face of ['min', 'max']) for (const axis of ['x', 'y', 'z']) {
          const delta = mesh.crown.boundingBox[face][axis] - reference.crown.boundingBox[face][axis];
          expect(Math.abs(delta)).toBeLessThan(.0003);
        }
        const tris = (mesh.crown.index.count + mesh.trunk.index.count) / 3;
        expect(tris).toBe(variants[i][tier].tris);
        expect(tris).toBeLessThanOrEqual(budgets[tier]);
        expect(outwardFraction(mesh.trunk)).toBeGreaterThan(.997);
      }
      expect(variants[i].full.tris).toBeLessThan(variants[i].hero.tris / 2);
    }
  });
