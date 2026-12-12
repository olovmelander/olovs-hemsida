#!/usr/bin/env node
/* Round r1c (7 December 2026): trees felled for the putting course, still placed.

   node geo_data/course-v2/bro-hof/vegetation/review-2026-11-24/scripts/record-putting-course-review.mjs
   node tools/tree-pipeline.mjs --ground bro-hof --stage candidates

   The putting course (`putting-course` in brohofbuild/mapping/facilities.geojson, 7,368 m², traced on the 2025-06-14
   photo) was built after the laser was flown: the April 2021 photo has a wooded slope there and leafless trees round
   it, the June 2025 photo a mown putting course, a clipped hedge along its south-east side and a re-routed path. Two
   laser crowns at its south tip stood inside the traced course and were refused by the game, two more beside them
   were drawn on its lawn (owner question, 7 December: "can we have trees on the fringe?"). The round r1 gone screen
   kept them: the new hedge and the wood's shadow put a dark share of 0.1 or more in their discs.

   Every published tree within 15 m of the course's outline (33) was looked at on 24 m chips of the laser and both
   photos. These twelve stood in 2020-21 and are mown lawn, the hedge or the path in June 2025, with no crown and no
   shadow of their own: they are recorded as spot checks (hold-review.json, `absent`), which removes a placed crown.
   Nine others still stand. The other twelve, in the strip between the course and the wood to its south, stood in a
   closed conifer stand in 2021; in June 2025 the strip reads as cleared ground with stones, but the photo's
   displacement there changes from tree to tree and no crown can be told from its neighbour's: they are left placed,
   for a newer laser or a free photo-matched height model, as the western building site is (README, round r1b).

   Two more crowns south of the course's tip, on the lawn below the new hedge in June 2025 and in the wood in April
   2021, are held by the felling screen and not placed. They sit just below its threshold: the presence floor taken
   only from the type-training crowns (the pipeline's next revision) lets them through. They are recorded too, so the
   look decides them and not the threshold. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const at = 'the agent (Claude), 2026-12-07, on 24 m chips of the 2020-21 laser and the 2021-04-16 and 2025-06-14 orthophotos';

const FELLED = [
  ['tree-bro-hof-012188', 648667.2, 6598070.99, 'a leafless broadleaf in 2021; lawn beside the round practice target in 2025'],
  ['tree-bro-hof-011826', 648668.89, 6598078.15, 'a leafless broadleaf in 2021; lawn at the course\'s north-west edge in 2025'],
  ['tree-bro-hof-010843', 648674.51, 6598070.25, 'a broad leafless broadleaf in 2021; lawn at the course\'s north-west edge in 2025'],
  ['tree-bro-hof-001417', 648729.52, 6598020.37, 'a broadleaf crown in 2021; the course\'s mown surround in 2025'],
  ['tree-bro-hof-012569', 648768.34, 6598011.93, 'a conifer in the wood\'s edge in 2021; the putting course\'s south tip in 2025'],
  ['tree-bro-hof-014118', 648773.25, 6598013.75, 'a crown in the wood\'s edge in 2021; the putting course\'s south tip in 2025'],
  ['tree-bro-hof-016944', 648779.75, 6598018.75, 'a small crown in 2021; the course\'s edge in 2025'],
  ['tree-bro-hof-015726', 648781.53, 6598022.56, 'a crown in 2021; the course\'s edge by the new hedge in 2025'],
  ['tree-bro-hof-016051', 648781.75, 6598011.25, 'a crown in 2021; the new clipped hedge across the lawn in 2025'],
  ['tree-bro-hof-015498', 648786.35, 6598018.76, 'a crown in 2021; the new clipped hedge across the lawn in 2025'],
  ['tree-bro-hof-013995', 648800.22, 6598080.13, 'a leafless broadleaf beside the path in 2021; lawn where the path was re-routed in 2025'],
  ['tree-bro-hof-001472', 648804.41, 6598075.13, 'a leafless broadleaf at the path junction in 2021; lawn and the re-routed path in 2025'],
  ['tree-bro-hof-016162', 648784.75, 6598003.25, 'a crown in the wood in 2021, held by the felling screen; lawn below the new hedge in 2025'],
  ['tree-bro-hof-017513', 648778.25, 6597999.25, 'a crown in the wood in 2021, held by the felling screen; lawn below the new hedge in 2025'],
];

const holdPath = path.join(DIR, 'hold-review.json');
const hold = JSON.parse(fs.readFileSync(holdPath, 'utf8'));
for (const [id, easting, northing, what] of FELLED) {
  hold.decisions[`${easting.toFixed(1)}_${northing.toFixed(1)}`] = {
    kind: 'spot', verdict: 'absent', easting, northing, record: id,
    note: `felled for the putting course: ${what}, no crown and no shadow of its own (${at}; owner question 2026-12-07)`,
  };
}
hold.counts = Object.values(hold.decisions).reduce((counts, d) => {
  const key = `${d.kind}:${d.verdict}`;
  counts[key] = (counts[key] ?? 0) + 1;
  return counts;
}, {});
hold.roundR1c = 'fourteen trees felled for the putting course recorded as spot absent on 2026-12-07 (scripts/record-putting-course-review.mjs)';
fs.writeFileSync(holdPath, `${JSON.stringify(hold, null, 1)}\n`);
console.log(`${FELLED.length} felled trees recorded; ${JSON.stringify(hold.counts)}`);
