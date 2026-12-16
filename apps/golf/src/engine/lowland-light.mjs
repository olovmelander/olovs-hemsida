import { Color, MathUtils } from 'three/webgpu';
import { float, mix, renderGroup, uniform } from 'three/tsl';
import { cloudShadowOf } from './cloud-shadow.mjs';

export function lowlandLightOptions(search, { phone = false } = {}) {
  const q = new URLSearchParams(search);
  const enabled = !phone && q.get('lights') !== 'before';
  return {
    sky: enabled && q.get('skyreturn') !== '0',
    air: enabled && q.get('hollowair') !== '0',
  };
}

/* Broken cloud in bright daylight. Fade in after the last low-sun preset
   (winter, sin elevation 0.26) and reach full strength just before noon.
   The sun in Nu can cross both limits, so keep the ends smooth. */
function highSun(p) {
  if (!p.dir || !(p.int > 0) || !cloudShadowOf(p).opacity) return 0;
  const up = Math.max(0, p.dir[1]) / (Math.hypot(...p.dir) || 1);
  return p.int * up * up * MathUtils.smoothstep(up, 0.30, 0.80);
}

/** Additional sky irradiance at full cloud cover, before applying hemiS. */
export const skyReturnFor = p => highSun(p) * 0.40;

/* The hemisphere already knows which way a surface faces. Add the scattered
   light to its upper half only, weighted by the existing cloud sample. The
   transmission through cloth and sprigs and the painted crowns use a scalar
   instead. Fold that into their existing per-vertex share, including the
   impostors. A gap in the clouds leaves both lights alone. */
export function createSkyReturn(hemi, cloud) {
  const colour = new Color();
  const sky = uniform(colour).setGroup(renderGroup)
    .onRenderUpdate(() => colour.copy(hemi.color).multiplyScalar(hemi.intensity));
  const scatter = uniform(new Color(0, 0, 0)).setGroup(renderGroup);
  const share = uniform(0).setGroup(renderGroup);
  hemi.colorNode = sky.add(scatter.mul(float(1).sub(cloud)));
  return {
    sunlit: mix(cloud, float(1), share).toVertexStage(),
    setPreset(p) {
      scatter.value.setHex(p.hemiS).multiplyScalar(p.skyReturn);
      share.value = Math.min(0.44, p.skyReturn * 0.52);
    },
  };
}

/* Reuse the analytic layer in aerial-perspective. The dilute layer in
   broken sunlight sits higher than the banks of early morning mist. Keep
   the latter, and the cloudless summer day, exactly as painted. */
export function airOverLowGround(p) {
  const strength = highSun(p);
  if (p.valleyMist || !strength || p.snow > 0) return p;
  return { ...p, valleyMist: { density: Math.min(0.00020, strength * 0.000075), height: 34 } };
}
