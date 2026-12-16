import woodland from './woodland-tree-tiers.mjs';
import pine from './scots-pine-assets.mjs';
import placementCrowns from './tree-placement-crowns.mjs';
import sprigs from './woodland-sprigs.mjs';
import * as before from './woodland-before.mjs';

// Only Visby has surveyed coastal pine forms. The species, seeds and size
// records always come from the course's existing catalogue.
export function woodlandTrees(coastal, { pineBoughs = true, birchVeil = true, birchSprigs = true } = {}) {
  const { variants, foliage } = coastal ? pine.coastal : pine.inland;
  const tiers = { ...woodland, tall: coastal || pineBoughs ? variants : before.pine };
  const leaves = { ...sprigs, tall: foliage };
  if (!birchVeil) tiers['björk'] = before.birch;
  if (!birchSprigs) leaves['björk'] = before.leaves;
  return { tiers, sprigs: leaves, placementCrowns };
}
