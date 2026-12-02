import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { Color, OrthographicCamera, Texture, Vector3, WebGLCoordinateSystem, WebGPUCoordinateSystem } from 'three';
import { PLAYER_TREE_SETS, REALISTIC_TREE_REVISION, REALISTIC_VISBY_REVISION, playerTreeSet } from './ghibli-trees.mjs';
import { fetchGlb, fitFoliageTier } from './ghibli-tree-assets.mjs';
import { bakeImpostorAtlas, frameNdcOffset, hemiOctahedralDecode, viewBasis } from './tree-impostor.mjs';
import pilotTiers from '../data/playing-height-tree-tiers.mjs';
import woodlandTiers from '../data/woodland-tree-tiers.mjs';
import { REALISTIC_BARK, REALISTIC_LEAVES } from './ghibli-foliage-material.mjs';

const root = new URL('../../public/models/trees/', import.meta.url);
const read = f => fs.readFileSync(new URL(f, root));
const approved = JSON.parse(read('ghibli-fluffy.json'));
const v2 = JSON.parse(read('realistic-v2.json'));

describe('the realistic catalogue (treeset v2)', () => {
  it('is the default, and ?treeset=v1 is the before', () => {
    expect(PLAYER_TREE_SETS).toEqual(['v1', 'v2']);
    expect(playerTreeSet('')).toBe('v2');
    expect(playerTreeSet('?treeset=v2')).toBe('v2');
    expect(playerTreeSet('?treeset=v3')).toBe('v2');
    expect(playerTreeSet('?treeset=v1')).toBe('v1');
    expect(v2.revision).toBe(REALISTIC_TREE_REVISION);
    expect(v2).toMatchObject({ schemaVersion: 1, kind: 'ghibli-trees', design: 'realistic-v2' });
  });
  it('stands every species exactly as tall and wide as the approved tree it replaces', () => {
    expect(v2.species.map(s => s.key)).toEqual(approved.species.map(s => s.key));
    for (const [i, s] of v2.species.entries()) {
      const a = approved.species[i];
      expect(s.foliage.key).toBe(a.foliage.key);
      /* three variants a species, every one in the approved template's box (main.js TEMPLATES: ky = kxz = 1) */
      expect(s.variants.length).toBe(3);
      for (const v of s.variants) {
        expect(v.templateHeight).toBe(a.variants[0].templateHeight);
        expect(v.templateRadius).toBe(a.variants[0].templateRadius);
      }
      expect(new Set(s.variants.map(v => v.tiers.hero.sha256)).size).toBe(3);
    }
  });
  it('publishes hash-named assets whose bytes match their records, within the hero budget', () => {
    for (const s of v2.species) {
      /* the modelled sprigs (sprig_atlas.py): a normal and light-through atlas beside the colour */
      expect(s.foliage.normals?.file).toMatch(/^realistic-v2\/[a-f0-9]{64}\.png$/);
      /* the modelled bark (bark_atlas.py): its colour and relief, wrapping round the trunk */
      expect(s.bark?.tileMetres).toBe(0.6);
      for (const rec of [s.foliage.atlas, s.foliage.normals, s.bark.atlas, s.bark.normals, ...s.variants.flatMap(v => [v.tiers.hero, v.tiers.full])]) {
        const bytes = read(rec.file);
        expect(bytes.length).toBe(rec.bytes);
        expect(createHash('sha256').update(bytes).digest('hex')).toBe(rec.sha256);
        expect(rec.file).toContain(rec.sha256);
      }
      /* fuller crowns (owner, 3 November) at about the approved hero's triangles: the spruce's dense sprays
         take up to half again, measured within the frame budget (docs/visual-trees-realistic-2026-11-03.md) */
      const before = approved.species.find(a => a.key === s.key).variants[0].tiers.hero.tris;
      for (const v of s.variants) {
        expect(v.tiers.hero.tris).toBeLessThan(before * 1.5);
        expect(v.tiers.full.tris).toBeLessThan(v.tiers.hero.tris / 2);
      }
      /* the material divides by the atlas's own mean (the manifest's): near neutral, so the palette keeps the hue */
      expect(s.foliage.mean).toHaveLength(3);
      for (const m of s.foliage.mean) { expect(m).toBeGreaterThan(0.6); expect(m).toBeLessThan(0.95); }
      expect(Math.max(...s.foliage.mean) - Math.min(...s.foliage.mean)).toBeLessThan(0.06);
      expect(REALISTIC_LEAVES.share).toBeGreaterThan(0.5);
    }
    expect(v2.source.geometry).toBe('tools/blender-tree-study/realistic/realistic_trees.py');
    expect(v2.source.atlas).toContain('sprig_atlas.py');
  });
  it('leaves the relief out at low quality, and works offline', () => {
    const main = fs.readFileSync(new URL('../main.js', import.meta.url), 'utf8');
    expect(main).toContain("relief: !LOWQ || new URLSearchParams(location.search).get('treerelief') === '1',");
    /* the service worker keeps what the default visit draws, as it keeps the painted catalogue */
    const worker = fs.readFileSync(new URL('../../vite.config.js', import.meta.url), 'utf8');
    expect(worker).toContain('(ghibli-fluffy|ghibli-visby|realistic-v2|realistic-visby)');
    expect(worker).toContain('(ghibli-fluffy|visby-pine|realistic-v2)');
    /* and the host keeps its hash-named files for good, and revalidates the catalogues that name them */
    const headers = fs.readFileSync(new URL('../../public/_headers', import.meta.url), 'utf8');
    expect(headers).toMatch(/\/models\/trees\/realistic-v2\/\*\n  Cache-Control: public, max-age=31536000, immutable/);
    for (const f of ['realistic-v2', 'realistic-visby']) expect(headers).toContain(`/models/trees/${f}.json\n  Cache-Control: no-cache`);
    expect(v2.species[0].foliage.atlas.file.startsWith('realistic-v2/')).toBe(true);
  });
  it('ends every spruce in its leader\'s needles, not in a sawn-off stem', () => {
    const top = (rec, name) => { const b = read(rec.file), g = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString());
      const node = g.nodes.find(n => n.name === name), position = g.accessors[g.meshes[node.mesh].primitives[0].attributes.POSITION];
      return position.max[1] / 32767 * node.scale[1] + node.translation[1]; };
    for (const v of v2.species.find(s => s.key === 'gran').variants) for (const rec of [v.tiers.hero, v.tiers.full])
      expect(top(rec, 'crown')).toBeGreaterThan(top(rec, 'trunk'));
  });
  it('publishes its meshes quantized, which three reads without a decoder', () => {
    const json = rec => { const b = read(rec.file); return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()); };
    for (const s of v2.species) for (const t of [s.variants[0].tiers.hero, s.variants[0].tiers.full]) {
      const g = json(t), crown = g.meshes.find(m => m.name === 'crown').primitives[0], trunk = g.meshes.find(m => m.name === 'trunk').primitives[0];
      expect(g.extensionsRequired).toEqual(['KHR_mesh_quantization']);
      expect(g.accessors[crown.attributes.POSITION]).toMatchObject({ componentType: 5122, normalized: true });
      expect(g.accessors[crown.attributes.NORMAL]).toMatchObject({ componentType: 5120, normalized: true });
      /* a crown's colour is white, and the loader's default (ghibli-tree-assets.mjs toGeometry) */
      expect(crown.attributes.COLOR_0).toBeUndefined();
      expect(g.accessors[crown.indices].componentType).toBe(5123);
      /* the bark's uvs repeat past 1, so they stay floats */
      expect(g.accessors[trunk.attributes.TEXCOORD_0].componentType).toBe(5126);
      /* one scale on all three axes: the loader carries the node's matrix into the normals */
      for (const n of g.nodes) expect(new Set(n.scale).size).toBe(1);
    }
    /* normals at half size and without their unread alpha; the colours keep theirs */
    const size = rec => { const b = read(rec.file); return [b.readUInt32BE(16), b[25]]; };
    for (const s of v2.species) {
      expect(size(s.foliage.atlas)).toEqual([1024, 6]);
      expect(size(s.foliage.normals)).toEqual([512, 2]);
      /* the bark's relief at half its colour's size (the birch's colour at 1024 since 30 November, the rest at 512) */
      for (const b of [s.bark, s.bark.foot].filter(Boolean)) expect(size(b.normals)).toEqual([size(b.atlas)[0] / 2, 2]);
    }
  });
  it('gives Visby its coastal pine in the kept growth forms, and every other tree as the other courses have it', () => {
    const coast = JSON.parse(read('realistic-visby.json')), kept = JSON.parse(read('ghibli-visby.json'));
    expect(coast.revision).toBe(REALISTIC_VISBY_REVISION);
    expect(coast).toMatchObject({ schemaVersion: 1, kind: 'ghibli-trees', design: 'realistic-visby', course: 'visby' });
    expect(coast.species.map(s => s.key)).toEqual(v2.species.map(s => s.key));
    for (const s of coast.species) {
      if (s.key !== 'tall') { expect(s).toEqual(v2.species.find(o => o.key === s.key)); continue; }
      const painted = kept.species.find(o => o.key === 'tall'), inland = v2.species.find(o => o.key === 'tall');
      expect(s.name).toBe(painted.name);
      /* its own sprig in the kept palette, the inland pine's bark, in the painted pine's boxes and seeds, a hero budget's triangles */
      expect(s.foliage.key).toBe(painted.foliage.key);
      expect(s.foliage.atlas.sha256).not.toBe(inland.foliage.atlas.sha256);
      for (const rec of [s.foliage.atlas, s.foliage.normals]) expect(createHash('sha256').update(read(rec.file)).digest('hex')).toBe(rec.sha256);
      expect(s.bark).toEqual(inland.bark);
      expect(s.variants.length).toBe(painted.variants.length);
      for (const [i, v] of s.variants.entries()) {
        const p = painted.variants[i];
        expect([v.seed, v.templateHeight, v.templateRadius]).toEqual([p.seed, p.templateHeight, p.templateRadius]);
        expect(v.tiers.hero.tris).toBeLessThan(p.tiers.hero.tris * 1.5);
        expect(v.tiers.full.tris).toBeLessThan(v.tiers.hero.tris / 2);
        for (const rec of [v.tiers.hero, v.tiers.full]) {
          const bytes = read(rec.file);
          expect(bytes.length).toBe(rec.bytes);
          expect(createHash('sha256').update(bytes).digest('hex')).toBe(rec.sha256);
          expect(rec.file).toMatch(/^realistic-v2\/[a-f0-9]{64}\.glb$/);
        }
      }
    }
  });
  it('keeps the meshes and impostors in agreement: no painted bands on either, the bake cut at the meshes\' own resolution', () => {
    const main = fs.readFileSync(new URL('../main.js', import.meta.url), 'utf8');
    expect(main).toContain('realistic: foliage.realistic === true,');
    expect(main.match(/canopy: CANOPY_ON && !GHIBLI\.species\[s\]\.foliage\.realistic/g)?.length).toBe(2);
    const impostor = fs.readFileSync(new URL('./tree-impostor.mjs', import.meta.url), 'utf8');
    expect(impostor).toContain("const mask = foliage.realistic === true ? texture(foliage.map).level(0).a : texture(foliage.map).a;");
    expect(impostor).toContain('foliageSurfacePigment(texture(foliage.map), foliage.realistic === true, foliage.mean ?? null)');
    /* the bake's normals are the leaves' own, as the mesh lights them */
    expect(impostor).toContain('foliage.realistic === true && foliage.normals ? leafNormal({ normals: foliage.normals }) : normalWorldGeometry');
    expect(main).toContain("normals: new URLSearchParams(location.search).get('leafnormals') !== '0' ? foliage.normals ?? null : null, mean: foliage.mean ?? null,");
    expect(main).toContain("if (bark?.map && bark.normals && new URLSearchParams(location.search).get('bark') !== '0') {");
  });
  it.each([WebGLCoordinateSystem, WebGPUCoordinateSystem])('bakes a full set of pine views in two passes with the original model-space normals (%s)', async coordinateSystem => {
    const pine = (await import('../data/scots-pine-assets.mjs')).default.inland;
    const rec = pine.variants[1].hero;
    const mesh = await fetchGlb(rec.file, rec, async file => new Response(read(file)));
    const foliage = { key: 'tall', map: new Texture(), realistic: true, woodland: true };
    let passes = 0;
    const renderer = { coordinateSystem, reversedDepthBuffer: coordinateSystem === WebGPUCoordinateSystem,
      getRenderTarget: () => null, setRenderTarget() {}, clear() {}, getClearColor: t => t, getClearAlpha: () => 1, setClearColor() {},
      render(scene, camera) {
        passes++;
        const geo = scene.children[0].geometry;
        expect(geo.instanceCount).toBe(256);
        expect(geo.attributes.normal).toBe(mesh.crown.attributes.normal);
        const radius = camera.right;
        const observation = new OrthographicCamera(camera.left, camera.right, camera.top, camera.bottom, camera.near, camera.far);
        observation.coordinateSystem = coordinateSystem;
        observation._reversedDepth = renderer.reversedDepthBuffer;
        observation.updateProjectionMatrix();
        const height = Math.max(mesh.trunk.boundingBox.max.y, mesh.crown.boundingBox.max.y);
        const vertex = new Vector3().fromBufferAttribute(geo.attributes.position, 0);
        for (const [i,j] of [[0,0], [7,7], [11,14], [15,15]]) {
          const direction = hemiOctahedralDecode(i / 15, j / 15);
          observation.position.fromArray(direction).multiplyScalar(radius * 2);
          observation.position.y += height / 2;
          observation.up.fromArray(viewBasis(...direction).up);
          observation.lookAt(0, height / 2, 0);
          observation.updateMatrixWorld();
          const clip = vertex.clone().project(observation);
          const tile = frameNdcOffset(i,j,16);
          const reference = [clip.x * tile.scale + tile.x, clip.y * tile.scale + tile.y, clip.z];
          for (const [r, name] of ['aBakeX','aBakeY','aBakeZ'].entries()) {
            const row = geo.attributes[name], k = j * 16 + i;
            expect(row.getX(k)*vertex.x + row.getY(k)*vertex.y + row.getZ(k)*vertex.z + row.getW(k)).toBeCloseTo(reference[r], 5);
          }
        }
      } };
    const atlas = bakeImpostorAtlas(renderer, { ...mesh, foliage, trunkColor: new Color(...mesh.trunkMean) });
    expect(passes).toBe(2);
    for (const target of atlas.targets) target.dispose();
    foliage.map.dispose(); mesh.crown.dispose(); mesh.trunk.dispose();
  });
  it.each([
    ['standard birch', 'björk', 'hero', false, true, 8, 128],
    ['pilot birch', 'björk', 'hero', true, true, 9, 112],
    ['pilot birch', 'björk', 'full', true, true, 9, 112],
    ['pilot spruce', 'gran', 'full', true, true, 8, 128],
    ['painted birch', 'björk', 'hero', false, false, 8, 96],
  ])('bakes the %s %s/%s near mesh into its distant atlas', async (_, key, tier, pilot, realistic, framesPerSide, frameSize) => {
    const species = (realistic ? v2 : approved).species.find(s => s.key === key);
    const variant = species.variants[0];
    const record = (pilot ? pilotTiers[key][0] : variant.tiers)[tier];
    const mesh = await fetchGlb(record.file, record, async file => new Response(read(file)));
    fitFoliageTier(mesh, variant.templateHeight, variant.templateRadius);
    const foliage = { key: species.foliage.key, map: new Texture(), realistic, playingHeight: pilot, meshTier: tier };
    // Record the two actual bake passes without allocating a GPU in the unit suite.
    let drawnViews = 0;
    const geometries = new Set();
    const renderer = {
      coordinateSystem: WebGLCoordinateSystem, getRenderTarget: () => null, setRenderTarget() {}, clear() {},
      getClearColor: target => target, getClearAlpha: () => 1, setClearColor() {},
      render(scene) {
        if (scene.children.length) drawnViews++;
        for (const child of scene.children) geometries.add(child.geometry);
      },
    };
    const atlas = bakeImpostorAtlas(renderer, { ...mesh, trunkColor: new Color(...mesh.trunkMean), foliage });
    expect(geometries).toEqual(new Set([mesh.crown, mesh.trunk]));
    expect(drawnViews).toBe(2 * framesPerSide ** 2);
    expect(atlas).toMatchObject({ framesPerSide, frameSize, size: framesPerSide * frameSize });
    for (const target of atlas.targets) {
      expect([target.width, target.height]).toEqual([atlas.size, atlas.size]);
      target.dispose();
    }
    expect(atlas.height).toBeCloseTo(variant.templateHeight, 4);
    expect(atlas.centreY).toBeCloseTo(variant.templateHeight / 2, 4);
    foliage.map.dispose(); mesh.crown.dispose(); mesh.trunk.dispose();
  });
});

/* A BOUGH NO GOLFER WALKS INTO (2 December 2026). A rewrite of the oak let its lowest boughs leave the stem at two
   metres and run level: under the tree the camera looked up at wood half a metre through, tapering to a thorn. Seen
   whole, with its leaves on, the tree looked fine, and that is how it was checked. So the wood itself is held: away
   from its stem a broadleaf carries none below 3.3 m at its template's height, on either drawn tier. (The live
   models' lowest stood at 3.5 m: a birch's.) */
describe("the lowest boughs of the broadleaves", () => {
  it('keeps every oak, alder and birch clear of the ground away from its stem', async () => {
    for (const key of ['ek', 'al', 'björk']) {
      const entry = v2.species.find(sp => sp.key === key);
      for (const [i, form] of woodlandTiers[key].entries()) for (const tier of ['hero', 'full']) {
        const rec = form[tier], template = entry.variants[i];
        const mesh = await fetchGlb(rec.file, rec, async file => new Response(read(file)));
        fitFoliageTier(mesh, template.templateHeight, template.templateRadius);
        const p = mesh.trunk.attributes.position;
        let lowest = Infinity;
        for (let v = 0; v < p.count; v++) if (Math.hypot(p.getX(v), p.getZ(v)) > 1.5) lowest = Math.min(lowest, p.getY(v));
        expect(lowest, `${key} ${i} ${tier}`).toBeGreaterThan(3.3);
      }
    }
  });
});

describe('the bark and the shadow-only trees', () => {
  it('gives the dark even barks their own relief, and counts the trees kept only for their shadows', () => {
    expect(REALISTIC_BARK.reliefBy.ek).toBeGreaterThan(REALISTIC_BARK.relief);
    expect(REALISTIC_BARK.reliefBy.al).toBeGreaterThan(REALISTIC_BARK.relief);
    const main = fs.readFileSync(new URL('../main.js', import.meta.url), 'utf8');
    expect(main).toContain('barkSurface({ bark, key: GHIBLI.species[s].foliage.key,');
    /* a bark's foot (the birch's black plates) by height up the template, its top a share of the species' height */
    expect(main).toContain("footMask: bark.foot ? dot(attribute('color', 'vec3'), vec3(1 / 3)) : null");
    expect(main).toContain('TREE_LOD.stats.shadowTrees = shadowTrees;');
  });
});

describe('the trees by place', () => {
  it('draws band B in the Full model at high quality, fixed by where a tree stands, in the Hero\'s materials', () => {
    const main = fs.readFileSync(new URL('../main.js', import.meta.url), 'utf8');
    expect(main).toContain("get('treebands') !== '0'");
    expect(main).toContain('zoneTiers: [1, TREE_BANDS ? 2 : 1, 4, 4],');
    /* the owner's rule: a band's tier comes from the zone map, never from screen size or distance */
    expect(main).toContain('want = want === 4 ? 4 : want === 2 && zoneMode && !force && TREE_BANDS ? 2 : 1;');
    expect(main).toContain("tier(tpl.band ? [['crown', tpl.band.crown, crownMat], ['trunk', tpl.band.trunk, trunkMat]] : [], 'band'),");
    expect(main).toContain("bandTier: TREE_BANDS ? 'full' : null,");
    expect(fs.readFileSync(new URL('./prepared-ground-tint.mjs', import.meta.url), 'utf8')).toContain("'treebands'");
  });
});

describe('the silver birch\'s foot', () => {
  it('turns the birch\'s white bark to its black plates near the ground, in both catalogues, and no other tree', async () => {
    const { BARK_FOOT } = await import('./ghibli-foliage-material.mjs');
    let top = null;
    for (const name of ['realistic-v2.json', 'realistic-visby.json']) {
      const catalogue = JSON.parse(fs.readFileSync(new URL(`../../public/models/trees/${name}`, import.meta.url)));
      for (const s of catalogue.species) {
        if (s.key !== 'björk') { expect(s.bark?.foot).toBeUndefined(); continue; }
        const { foot } = s.bark;
        expect(foot.top).toBeGreaterThan(0.03); expect(foot.top).toBeLessThan(0.15);
        top = foot.top;
      }
    }
    expect(BARK_FOOT.blend).toBeGreaterThan(0);
    /* the foot's darkness is the trunk's own colour (a CC0 photo bark carries only its plates' relief and contrast),
       so a phone, which draws no bark maps, still sees a dark foot under a white stem */
    const { default: woodland } = await import('../data/woodland-tree-tiers.mjs');
    /* the foot is meant to be uneven (lobes, tongues, white islands; black bands and the diamonds under the limbs
       above it), so shares are counted, not means: black at the ground, white on the clear stem between the foot's
       highest reach and the first limbs. The hero tier carries the rings to look at; a phone's full tier has them
       coarser, and is held to the same white stem. */
    for (const form of woodland['björk']) for (const tier of ['hero', 'full']) {
      const mesh = await fetchGlb(form[tier].file, form[tier], async file => new Response(fs.readFileSync(new URL(`../../public/models/trees/${file}`, import.meta.url))));
      const p = mesh.trunk.attributes.position, c = mesh.trunk.attributes.color;
      mesh.trunk.computeBoundingBox();
      const H = mesh.trunk.boundingBox.max.y, low = [0, 0], white = [0, 0];
      for (let i = 0; i < p.count; i++) {
        const r = Math.hypot(p.getX(i), p.getZ(i)), y = p.getY(i) / H, g = (c.getX(i) + c.getY(i) + c.getZ(i)) / 3;
        if (c.getZ(i) < c.getX(i) * 0.85) continue;   /* a young limb's warm brown, not the stem's bark */
        if (r < 0.6 && y > 0.005 && y < top * 0.5) { low[0] += g < 0.3 ? 1 : 0; low[1]++; }
        if (r < 0.35 && y > top * 1.65 && y < top * 1.9) { white[0] += g > 0.5 ? 1 : 0; white[1]++; }
      }
      if (tier === 'hero') { expect(low[1]).toBeGreaterThan(0); expect(low[0] / low[1]).toBeGreaterThan(0.8); }
      if (white[1]) expect(white[0] / white[1]).toBeGreaterThan(0.6);
    }
  });
});
