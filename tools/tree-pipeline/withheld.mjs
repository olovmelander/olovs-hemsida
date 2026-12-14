import fs from 'node:fs';
import { readJson, safePath } from '../../packages/course-workflow/io.mjs';

/** A ground whose tree stage cannot run again keeps a roof return in its registry; its club's published model withholds
 * it from both players by record (`vegetationExclusionsLocal`, read by the scenery module and the map's draw proof).
 * Kept out of `landmarks.mjs`, which the production stages import, so that reading it expires no stage. */
export function withheldTrees(root, groundId) {
  const file = `apps/golf/public/models/${groundId}/facilities-v1.json`;
  if (!fs.existsSync(safePath(root, file))) return new Map();
  return new Map((readJson(root, file).facilities ?? []).filter(facility => facility.excludeVegetation)
    .flatMap(facility => (facility.vegetationExclusionsLocal ?? []).map(entry => [entry.record, { facility: facility.id, evidence: entry.evidence }])));
}

/** A no-tree landmark that the registry fails but both players keep clear: the tree found there is withheld by name.
 * The golfer sees the clear ground; the registry clears at the ground's next tree stage. */
export const heldLandmark = (row, withheld) => !row.ok && row.expect === 'no-tree' ? withheld.get(row.treeId) ?? null : null;
