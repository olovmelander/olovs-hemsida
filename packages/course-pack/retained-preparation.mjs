import { groundTintIdentity } from '../../apps/golf/src/engine/prepared-ground-tint.mjs';
import { preparedScatterIdentity, scatterVariant } from '../../apps/golf/src/engine/prepared-scatter.mjs';
import { preparedVistaIdentity, vistaVariant } from '../../apps/golf/src/engine/prepared-vista.mjs';
import { preparedWaterIdentity } from '../../apps/golf/src/engine/prepared-water.mjs';

// The record is reused only when the player would accept it for this exact input.
// Keeping the reference also leaves damaged registered bytes visible to the normal quality gate.
export async function retainedPreparation(meta, previous, groundSha256, revision) {
  const inputs = { meta, groundSha256, revision };
  const out = {};
  const water = await preparedWaterIdentity(inputs);
  if (previous.preparedWater?.identity === water) out.preparedWater = previous.preparedWater;
  if (previous.preparedWaterUnsupported?.identity === water && previous.preparedWaterUnsupported.revision === revision) {
    out.preparedWaterUnsupported = previous.preparedWaterUnsupported;
  }
  for (const lowQuality of [false, true]) {
    const variant = { ...inputs, lowQuality };
    for (const [family, key, getIdentity] of [
      ['preparedTint', lowQuality ? 'painted-lo' : 'painted-hi', () => groundTintIdentity({ ...variant, painted: true })],
      ['preparedVista', vistaVariant(lowQuality), () => preparedVistaIdentity(variant)],
      ['preparedScatter', scatterVariant(lowQuality), () => preparedScatterIdentity(variant)],
    ]) {
      const record = previous[family]?.[key];
      if (record && record.identity === await getIdentity()) {
        (out[family] ??= {})[key] = record;
      }
    }
  }
  return out;
}
