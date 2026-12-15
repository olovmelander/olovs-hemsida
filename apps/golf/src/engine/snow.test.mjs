import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { vec3, vec4, float } from 'three/tsl';
import { SNOW, isBroadleaf, snowOnGround, snowOnCrown, snowOnRoof, snowHidesLay, setSnowDrawn } from './snow.mjs';
import { ATMOSPHERE_PRESETS } from './atmosphere-presets.mjs';
import { paintedAtmosphere } from './painted-world-palette.mjs';
import { setPaintedWorldLighting, paintedSnow, paintedSeason } from './painted-world-lighting.mjs';

describe('winter (snow.mjs)', () => {
  it('lies in the winter light alone among the ten', () => {
    for (const name of Object.keys(ATMOSPHERE_PRESETS)) {
      const p = paintedAtmosphere(name, ATMOSPHERE_PRESETS[name]);
      setPaintedWorldLighting(p, name);
      expect(paintedSnow.value, name).toBe(name === 'winter' ? 1 : 0);
      expect(p.bare ?? 0, name).toBe(name === 'winter' ? 1 : 0);
    }
    /* winter's grass is under the snow, not autumn's ochre; Nu's pale grass is `straw` */
    setPaintedWorldLighting(paintedAtmosphere('winter', ATMOSPHERE_PRESETS.winter), 'winter');
    expect(paintedSeason.value).toBe(0);
    setPaintedWorldLighting({ ...paintedAtmosphere('noon', ATMOSPHERE_PRESETS.noon), straw: 1 }, 'noon');
    expect(paintedSeason.value).toBe(1);
    setPaintedWorldLighting(paintedAtmosphere('noon', ATMOSPHERE_PRESETS.noon), 'noon');
  });
  it('stands its January sun low in the south-south-west, its shade the bluest of the ten', () => {
    const { dir } = ATMOSPHERE_PRESETS.winter, elevation = Math.asin(dir[1] / Math.hypot(...dir)) * 180 / Math.PI;
    expect(elevation).toBeGreaterThan(12); expect(elevation).toBeLessThan(18);
    /* z is south, x east: south, a little west */
    expect(dir[2]).toBeGreaterThan(0); expect(dir[0]).toBeLessThan(0);
    const shade = name => paintedAtmosphere(name, ATMOSPHERE_PRESETS[name]).shadowSky ?? 0;
    for (const name of Object.keys(ATMOSPHERE_PRESETS)) if (name !== 'winter') expect(shade('winter')).toBeGreaterThan(shade(name));
  });
  it('takes the broadleaves\' leaves and leaves the conifers their needles', () => {
    for (const key of ['bjork', 'al', 'ek']) expect(isBroadleaf(key)).toBe(true);
    for (const key of ['tall', 'gran', 'martall']) expect(isBroadleaf(key)).toBe(false);
  });
  it('settles most on wild ground and least on mown turf, and sheds from steep faces', () => {
    expect(SNOW.settle.wild).toBeGreaterThan(SNOW.settle.bare);
    expect(SNOW.settle.bare).toBeGreaterThan(SNOW.settle.mown);
    /* a course still reads under it, as on the map */
    expect(SNOW.settle.mown).toBeLessThan(0.95);
    expect(SNOW.slope[0]).toBeLessThan(SNOW.slope[1]);
    /* the snow is the brightest thing on the ground, and still under white */
    expect(Math.max(...SNOW.albedo)).toBeLessThan(0.95);
    expect(SNOW.albedo[2]).toBeGreaterThan(SNOW.albedo[0]);
    /* thick cover still starts on the crown tops */
    expect(SNOW.crown.facing[0]).toBeGreaterThanOrEqual(0.5);
  });
  it('dusts upward needles on the inspected spruce while shaded boughs, undersides and the top keep their own light', () => {
    // Sample the material expression itself at the measured needle normals.
    // Evaluate its red channel at constant inputs without requiring a GPU.
    function red(node) {
      if (node.isConstNode || node.isUniformNode) return typeof node.value === 'number' ? node.value : node.value.x;
      const a = red(node.aNode), b = red(node.bNode);
      if (node.op === '+') return a + b;
      if (node.op === '*') return a * b;
      if (node.method === 'max') return Math.max(a, b);
      const c = red(node.cNode);
      if (node.method === 'mix') return a * (1 - c) + b * c;
      if (node.method === 'smoothstep') {
        const u = Math.max(0, Math.min(1, (c - a) / (b - a)));
        return u * u * (3 - 2 * u);
      }
      throw Error('Unsupported snow material operation ' + (node.op ?? node.method));
    }
    const sample = (key, up, light = 1, dab = 0) => red(snowOnCrown({
      colour: vec3(.05), normal: { y: float(up) }, key, light: float(light), dabs: float(dab),
    }));
    const previous = paintedSnow.value;
    paintedSnow.value = 1;
    try {
      for (const key of SNOW.conifers) {
        for (const up of [-.7, -.01, 0, .1]) expect(sample(key, up, 1, .07)).toBeCloseTo(.05, 8);
        const lower = sample(key, .44);
        expect(sample(key, .28)).toBeGreaterThan(.05);
        expect(lower).toBeGreaterThan(sample(key, .28));
        expect(lower).toBeLessThan(.05 + (.8 - .05) * .11);
        expect(sample(key, .44, .25)).toBeLessThan(lower);
        expect(sample(key, .97)).toBeCloseTo(.05 * .4 + .8 * .6, 8);
      }
      paintedSnow.value = 0;
      expect(sample('gran', .44)).toBeCloseTo(.05, 8);
    } finally { paintedSnow.value = previous; }
    const mesh = fs.readFileSync(new URL('./ghibli-foliage-material.mjs', import.meta.url), 'utf8');
    const impostor = fs.readFileSync(new URL('./tree-impostor.mjs', import.meta.url), 'utf8');
    expect(mesh).toMatch(/m\.colorNode=paintedFoliageColour\(\{key,normal:lightNormal/);
    expect(impostor).toMatch(/paintedFoliageColour\(\{key:atlas\.foliage\.key,normal:nWorld/);
  });
  it('hides the mown passes\' and the rake\'s tilt of the light where it lies, so a low sun draws no stripes on it', () => {
    const lay = snowHidesLay(vec3(0, 1, 0));
    expect(lay).not.toBe(null);
    setSnowDrawn(false);
    try { expect(snowHidesLay(vec3(0, 1, 0)).value).toBe(0); } finally { setSnowDrawn(true); }
    const here = path => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
    expect(here('./material.js')).toMatch(/import \{ snowOnGround, snowHidesLay \} from '\.\/snow\.mjs';/);
    expect(here('./material.js')).toMatch(/^\s+snowHidesLay,$/m);
    expect(here('./ground-material-core.mjs')).toMatch(/const lay = shading\.snowHidesLay \? materialSlope\.mul\(oneMinus\(shading\.snowHidesLay\(normalWorld\)\)\) : materialSlope;/);
    expect(here('./ground-material-core.mjs')).toMatch(/vec4\(lay\.x, 0, lay\.y, 0\)/);
  });
  it('draws nothing with ?snow=0: every colour passes through unchanged', () => {
    setSnowDrawn(false);
    try {
      const colour = vec3(0.2, 0.4, 0.1), rgba = vec4(0.5, 0.2, 0.2, 1), normal = vec3(0, 1, 0);
      expect(snowOnGround({ colour, normal })).toBe(colour);
      expect(snowOnCrown({ colour, normal, light: float(1), key: 'gran' })).toBe(colour);
      expect(snowOnRoof(rgba, normal)).toBe(rgba);
    } finally { setSnowDrawn(true); }
    /* and a broadleaf's crown takes none in any light: it is not drawn in winter */
    const colour = vec3(0.2, 0.4, 0.1);
    expect(snowOnCrown({ colour, normal: vec3(0, 1, 0), light: float(1), key: 'bjork' })).toBe(colour);
  });
  it('is wired in main.js: the light, the bare broadleaves after the boot, the lakes and what hides under it', () => {
    const main = fs.readFileSync(new URL('../main.js', import.meta.url), 'utf8');
    expect(main).toMatch(/const SNOW_ON = new URLSearchParams\(location\.search\)\.get\('snow'\) !== '0';\nsetSnowDrawn\(SNOW_ON\);/);
    expect(main).toMatch(/vinter: 'winter', winter: 'winter',/);
    expect(main).toMatch(/setPaintedWorldLighting\(p, presetName\);\n\s+applyWinter\(p\);/);
    /* the impostors are baked again in the frame, never inside the boot's compiles */
    expect(main).toMatch(/if \(WINTER\.rebake && BOOT_PERF\.doneAtMs > 0\) applyBareTrees\(\);/);
    expect(main).toMatch(/bakeImpostorAtlas\(renderer, \{ \.\.\.args, into: atlas, bare \}\)/);
    expect(main).toMatch(/if \(name === 'crown' && isBroadleaf\(GHIBLI\.species\[s\]\.foliage\.key\)\) WINTER\.crowns\.push\(im\);/);
    /* the lakes freeze, the sea does not */
    expect(main).toMatch(/freezes = !ocean && !sea/);
    expect(main).toMatch(/if \(nearGrass && WINTER\.snow\) nearGrass\.mesh\.visible = false;/);
  });
});
