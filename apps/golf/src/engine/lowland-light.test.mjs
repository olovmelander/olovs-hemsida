import { describe, expect, it } from 'vitest';
import { Color, HemisphereLight } from 'three/webgpu';
import { float } from 'three/tsl';
import { ATMOSPHERE_PRESETS } from './atmosphere-presets.mjs';
import { paintedAtmosphere } from './painted-world-palette.mjs';
import { airOverLowGround, createSkyReturn, lowlandLightOptions, skyReturnFor } from './lowland-light.mjs';
import { valleyMistAmount } from './aerial-perspective.mjs';
import { groundCloudShadeFor } from './water-above.mjs';
import { preparedTintAllowed } from './prepared-ground-tint.mjs';

const light = name => paintedAtmosphere(name, ATMOSPHERE_PRESETS[name]);

describe('light in cloud shade', () => {
  it('can isolate each change with the normal prepared ground and keeps the original phone path', () => {
    expect(lowlandLightOptions('')).toEqual({ sky: true, air: true });
    expect(lowlandLightOptions('?skyreturn=0')).toEqual({ sky: false, air: true });
    expect(lowlandLightOptions('?hollowair=0')).toEqual({ sky: true, air: false });
    const off = { sky: false, air: false };
    expect(lowlandLightOptions('?skyreturn=1&hollowair=1', { phone: true })).toEqual(off);
    expect(lowlandLightOptions('?lights=before')).toEqual(off);
    expect(preparedTintAllowed('?skyreturn=0&hollowair=0')).toBe(true);
  });

  it('takes its strength from incident light, including the changing sun under Nu', () => {
    const p = light('noon'), gain = skyReturnFor(p);
    expect(gain).toBeGreaterThan(0);
    expect(skyReturnFor({ ...p, dir: p.dir.map(x => 2 * x) })).toBeCloseTo(gain, 12);
    expect(skyReturnFor({ ...p, dir: [0, -1, 0] })).toBe(0);
    expect(skyReturnFor({ ...p, int: 0 })).toBe(0);
    for (const name of Object.keys(ATMOSPHERE_PRESETS)) {
      if (name !== 'noon') expect(skyReturnFor(light(name)), name).toBe(0);
    }
    const changing = [0.3, 0.5, 0.7, 0.8].map(y => skyReturnFor({ ...p, dir: [0, y, Math.sqrt(1 - y * y)] }));
    expect(changing[0]).toBeCloseTo(0, 12);
    for (let i = 1; i < changing.length; i++) expect(changing[i]).toBeGreaterThan(changing[i - 1]);
  });

  it('returns the upper sky colour to the shade and clears the same uniforms when the sun comes out', () => {
    const h = new HemisphereLight(), sun = float(0.36), fill = createSkyReturn(h, sun);
    const sky = h.colorNode.bNode.aNode, weight = h.colorNode.bNode.bNode;
    expect(weight.op).toBe('-');
    expect(weight.aNode.value).toBe(1);
    expect(weight.bNode).toBe(sun);
    expect(fill.sunlit.isVaryingNode).toBe(true);
    const mix = fill.sunlit.node.node;
    expect(mix.method).toBe('mix');
    expect(mix.aNode).toBe(sun);
    expect(mix.bNode.value).toBe(1);
    const noon = light('noon'), gain = skyReturnFor(noon);
    fill.setPreset({ ...noon, skyReturn: gain });
    expect(sky.value.toArray()).toEqual(new Color(noon.hemiS).multiplyScalar(gain).toArray());
    expect(mix.cNode.value).toBeGreaterThan(0);
    expect(mix.cNode.value).toBeLessThan(0.5);
    fill.setPreset({ ...light('summer'), skyReturn: 0 });
    expect(sky.value.toArray()).toEqual([0, 0, 0]);
    expect(mix.cNode.value).toBe(0);
  });

  it('carries the same cloud shade across a bank without changing the open-sky denominator', () => {
    const p = light('noon'), gain = skyReturnFor(p);
    const share = x => groundCloudShadeFor({ ...p, skyReturn: x });
    const a = share(0), b = share(gain), mid = share(gain / 2);
    for (const c of ['r', 'g', 'b']) {
      expect(b[c]).toBeGreaterThan(a[c]);
      expect(b[c]).toBeLessThan(1);
      expect(mid[c]).toBeCloseTo((a[c] + b[c]) / 2, 12);
    }
  });

  it('leaves authored mist, clear summer air and snow alone and separates low ground from high', () => {
    for (const name of ['dawn', 'mist', 'storm', 'summer', 'winter', 'bluehour', 'golden', 'host', 'midnight']) {
      const p = light(name);
      expect(airOverLowGround(p), name).toBe(p);
    }
    const p = light('noon'), layer = airOverLowGround(p).valleyMist;
    expect(p.valleyMist).toBeUndefined();
    const amount = (length, y) => valleyMistAmount({ ...layer, length, base: 0, fromY: y, toY: y });
    expect(amount(5, 0)).toBeLessThan(0.002);
    expect(amount(300, 0)).toBeGreaterThan(amount(300, 30) * 2);
    expect(amount(300, 0)).toBeLessThan(0.08);
  });
});
