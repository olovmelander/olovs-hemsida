# Johannesberg Golf & Country Club: walkthrough

Johannesberg is Donald Steel's 1991 estate course at Gottröra: an 18-hole championship course and a full-length nine on one ground, around the white manor (the hotel; the clubhouse is the long Falu-red range west of it). It was built in September 2026 with its own builder, before [pipeline v2](../pipeline-v2.md) existed; its sources, frame and the September measurements are in [the source dossier](johannesberg-source-dossier.md), and this walkthrough starts its upgrade to pipeline v2 (13 December 2026).

<!-- generated:summary -->
## What is there

|  | Gottröra | Niohålsbanan |
| --- | --- | --- |
| Holes and par | 18, par 72 | 9, par 34 |
| Tees on the card | Vit 6,222 m, Gul 5,759 m, Blå 5,279 m, Röd 4,914 m, Orange 4,124 m | Gul 2,259 m, Röd 1,909 m |
| Greens, tee decks, fairways, bunkers | 18, 50, 21, 26 | 9, 15, 9, 1 |
| Waste areas | none | none |
| Tee marks against the card | not measured | not measured |
| Outlines looked at ring by ring | no record | no record |
| A second, blind look at them | none | none |
| Tee decks on level ground in the terrain | not measured | not measured |
| Posters, prepared data, scorecard | 5, 4 of 4, yes | 5, 4 of 4, yes |

- **Ground:** 469 terrain tiles (terrain a mosaic of flights from 2021-04-17 to 2025-06-13, photo 2025-06-14, laser 2021-04-17), 12 lakes and ponds, 5 creeks and ditches, 0 bridges. Generation `76382da99fa4`.
- **Trees:** individual placement review (review-2026-11-08). Ground 76382da99fa4 has 45,251 tree records (32,915 placed one by one) and 81,721 potential stand trees before played-surface rejection and display thinning. The benchmark baseline was ground 4f2d022d6130. r6, 105 unseen crowns, precision 0.934, recall 0.810. The 90% gate is **missed**. Owner exception dated 2026-11-09; 115 doubtful trees held back. [Review](../../geo_data/course-v2/johannesberg/vegetation/review-2026-11-08/README.md).
- **Buildings:** 307 mapped, 288 with a roof colour measured on the photo; an authored campus of 22 parts (johannesberg-building-w296165889, johannesberg-manor, johannesberg-old-stable, johannesberg-east-slottsvilla, johannesberg-east-wing, johannesberg-clubhouse, johannesberg-clubhouse-shed, johannesberg-west-slottsvilla, johannesberg-karolinerhuset, johannesberg-building-w296165900, johannesberg-west-wing, johannesberg-building-w296165903, johannesberg-johannesbergsvillan, johannesberg-johannesbergsflygeln, johannesberg-building-w296165906, johannesberg-building-w296165907, johannesberg-building-w296165908, johannesberg-private-residence, johannesberg-range-hut, johannesberg-building-w426174582, johannesberg-building-trace-tower, johannesberg-range-shelter), 56,637 triangles.
- **Quality gate:** 0 errors, 0 warnings (`tools/check-course-quality.mjs`); each is on its hole below.
- **Release:** policy `advisory`, frame `pending-control-approval`, open: `canonical-origin`, `authoritative-assets`, `nine-hole-routing`, `legacy-imagery-rights`.
<!-- /generated:summary -->

## What is known not to be right

- **The outlines have never had pipeline v2's looks.** Greens, fairways, bunkers and tee decks were traced from the 2025-06-14 orthophotos on 9 September with the course's own builder: no decision files, no ring sheets, no blind ring review, no deck-level or sand measurement (course doctor, "outlines"). On Tjusta the same look found every green 20-100% too large after two earlier looks had passed them. Fix: re-trace or export the outlines for ring-by-ring looks, as Ängsö's were.
- **No blind course review.** Nothing has been drawn and looked at blind in both modes (doctor, "release"). Fix: a production profile with dated review photos (the dated review photos must be found on this computer or downloaded again), then `course-review-pictures.mjs` and `course-review-run.mjs`.
- **The trees missed the 90% gate.** Round 6 finds 81% of 105 unseen hand-checked crowns at 93% precision; the shortfall is closed spruce stands, where touching crowns share one laser top in the 2021 leaf-off scan. Published under the owner's exceptions of 8 and 9 November. Fix: the tree check (80 drawn trees beside play and every held crown, two blind readers), which can release the trees on a measured result.
- **Ten tee references are unresolved**: main course 8 white, 10 white/blue/red, 16 red/orange, 18 blue; the nine's 1, 2 and 6 yellow, whose colour ownership is inferred. Daily marker positions are not surveyed. Fix: the club's routing or a field visit; the photos cannot settle colour ownership.
- **Hole 1's two bunkers** lie 12-30 m short and west of the green on the trace; the club's plan draws them at the green's left edge (east for a hole playing south). Same count, about 20 m apart, not resolved at 0.3 m a pixel (dossier §6, §7.2). Fix: the 2025 photo at full resolution in the ring look.
- **Out of bounds**: hole 3's line is unpublished, and hole 18's stops at the reviewed dry bank; individual posts are illustrative at 12 m.
- **The felled knoll north of the nine** was clear-felled after the 2021 laser; the published vegetation may still stand a forest on it (carried as a clear-fell ring with that caveat). The tree check will read it.
- **Water 11** (1,196 m², 44 m from hole 11) stands at its bank's height, 3 cm below it (doctor, "water"). Fix: look at it on the photo and in the app.
- **Nine pinned production inputs have changed** since they were pinned (the three mapping review ledgers), and two tree rasters are not on this computer. Fix: `pin-production.mjs`, then the six stages.
- **The frame**: the canonical EPSG:5845 origin is intentionally unset (`pending-control-approval`); no independent control survey. Topografi 10 is not acquired.

## Worth looking at

- **Hole 18 (Signaturhålet)**: two ponds, the ditch between them, the causeway and the rock ("berget"), and the most likely place for an outline or water fault.
- **Hole 1**: the bunkers whose side the plan and the trace disagree on.
- **Holes 2, 3, 11 and 17**: water in play beside greens and approaches; the ponds were measured 1.5 m off in September and corrected from the laser (dossier §8.1).
- **The clubhouse hub**: an authored campus of 22 parts, the manor, the range with its tee line and practice bunker.
- **The nine**: one bunker, inferred tee colours, the felled knoll to its north.

<!-- generated:holes -->
## Hole by hole

"Card" is the worst distance between a tee's mark and its card length. "To look at" lists what the checks flag;
an empty cell is no promise that the hole is right.

### Gottröra

| Hole | Name | Par | Index | Back tee | Decks | Bunkers | Beside it | Card | To look at | Open |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Trevlig öppning | 4 | 17 | 273 m | 2 | 2 | water |  |  | [tee](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=1&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=1&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=1&karta=1) |
| 2 | Över tallen | 4 | 11 | 344 m | 3 | 1 | water |  |  | [tee](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=2&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=2&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=2&karta=1) |
| 3 | Halvön | 5 | 7 | 492 m | 3 | 2 | water |  |  | [tee](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=3&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=3&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=3&karta=1) |
| 4 | Index 1 | 4 | 1 | 431 m | 4 | 4 |  |  |  | [tee](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=4&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=4&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=4&karta=1) |
| 5 | Runt granarna | 4 | 3 | 393 m | 3 | 1 |  |  |  | [tee](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=5&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=5&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=5&karta=1) |
| 6 | Dold svacka | 3 | 9 | 190 m | 3 | 2 |  |  |  | [tee](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=6&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=6&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=6&karta=1) |
| 7 | Gattet | 5 | 5 | 469 m | 3 | 1 |  |  |  | [tee](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=7&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=7&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=7&karta=1) |
| 8 | Dogleg vänster | 4 | 13 | 355 m | 2 | 2 |  |  |  | [tee](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=8&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=8&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=8&karta=1) |
| 9 | Upphöjd green | 3 | 15 | 172 m | 2 | 1 |  |  |  | [tee](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=9&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=9&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=9&karta=1) |
| 10 | Från höjden | 4 | 8 | 411 m | 3 | 0 |  |  |  | [tee](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=10&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=10&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=10&karta=1) |
| 11 | Vinklad green | 4 | 16 | 344 m | 3 | 2 | water |  |  | [tee](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=11&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=11&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=11&karta=1) |
| 12 | Över dungen? | 4 | 6 | 374 m | 3 | 1 |  |  |  | [tee](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=12&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=12&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=12&karta=1) |
| 13 | Mot kiosken | 3 | 18 | 154 m | 2 | 1 |  |  |  | [tee](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=13&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=13&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=13&karta=1) |
| 14 | Ut över heden | 4 | 12 | 355 m | 3 | 0 |  |  |  | [tee](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=14&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=14&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=14&karta=1) |
| 15 | Spikrakt | 4 | 2 | 381 m | 4 | 2 |  |  |  | [tee](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=15&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=15&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=15&karta=1) |
| 16 | Över kohagen | 5 | 10 | 441 m | 2 | 3 |  |  |  | [tee](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=16&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=16&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=16&karta=1) |
| 17 | Träffa green | 3 | 14 | 168 m | 3 | 0 | water |  |  | [tee](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=17&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=17&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=17&karta=1) |
| 18 | Signaturhålet | 5 | 4 | 475 m | 2 | 1 | water, creek |  |  | [tee](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=18&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=18&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=johannesberg&hal=18&karta=1) |

### Niohålsbanan

| Hole | Name | Par | Index | Back tee | Decks | Bunkers | Beside it | Card | To look at | Open |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Uppför från start | 4 | 5 | 302 m | 1 | 0 |  |  |  | [tee](https://banvy.olovmelander.workers.dev/?bana=johannesberg-9&hal=1&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=johannesberg-9&hal=1&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=johannesberg-9&hal=1&karta=1) |
| 2 | Nedför mot sjön | 4 | 11 | 270 m | 1 | 0 | water |  |  | [tee](https://banvy.olovmelander.workers.dev/?bana=johannesberg-9&hal=2&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=johannesberg-9&hal=2&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=johannesberg-9&hal=2&karta=1) |
| 3 | Vid sjökanten | 4 | 9 | 248 m | 2 | 0 | water |  |  | [tee](https://banvy.olovmelander.workers.dev/?bana=johannesberg-9&hal=3&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=johannesberg-9&hal=3&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=johannesberg-9&hal=3&karta=1) |
| 4 | Brant korthål | 3 | 15 | 126 m | 2 | 0 |  |  |  | [tee](https://banvy.olovmelander.workers.dev/?bana=johannesberg-9&hal=4&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=johannesberg-9&hal=4&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=johannesberg-9&hal=4&karta=1) |
| 5 | Dogleg vänster | 4 | 13 | 271 m | 2 | 0 |  |  |  | [tee](https://banvy.olovmelander.workers.dev/?bana=johannesberg-9&hal=5&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=johannesberg-9&hal=5&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=johannesberg-9&hal=5&karta=1) |
| 6 | Dogleg höger | 4 | 3 | 319 m | 1 | 0 |  |  |  | [tee](https://banvy.olovmelander.workers.dev/?bana=johannesberg-9&hal=6&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=johannesberg-9&hal=6&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=johannesberg-9&hal=6&karta=1) |
| 7 | Sjön till vänster | 3 | 17 | 161 m | 2 | 0 | water |  |  | [tee](https://banvy.olovmelander.workers.dev/?bana=johannesberg-9&hal=7&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=johannesberg-9&hal=7&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=johannesberg-9&hal=7&karta=1) |
| 8 | Nians par 5 | 5 | 1 | 399 m | 2 | 0 | water |  |  | [tee](https://banvy.olovmelander.workers.dev/?bana=johannesberg-9&hal=8&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=johannesberg-9&hal=8&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=johannesberg-9&hal=8&karta=1) |
| 9 | Hem uppför | 3 | 7 | 163 m | 2 | 1 | water |  |  | [tee](https://banvy.olovmelander.workers.dev/?bana=johannesberg-9&hal=9&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=johannesberg-9&hal=9&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=johannesberg-9&hal=9&karta=1) |
<!-- /generated:holes -->

## How each fault was found

Found before pipeline v2, from the dossier (the September builds); the pipeline v2 rows are added as the upgrade finds them.

| Fault | Found by | Stage | Held now by |
| --- | --- | --- | --- |
| Ponds 1.5 m off their basins | the laser read directly (dossier §8.1) | ground | the traced water record and `check-prepared-water.mjs` |
| Three bunkers drawn where the plan draws none and the terrain shows no pit | every ring against the 1 m laser (§7.10) | outlines | refused in the trace; the ring look will hold it |
| A tee terrace read as a ditch | the laser read directly (§8.3) | ground | the September trace; deck measurement will hold it |
| 138 poles and masts drawn as trees (round 2) | the owner (8 November) | trees | the pole hold (round 3 on) |
| Roof crowns split into trees | the held-out sample (round 5) | trees | `excludeBuildings` in the width split |

## Decisions

- **8 November 2026**: publish the trees under an exception to the failed 90% gate, rounds 2, 3 and 4 ("The best round go!"); the round-2 type-aware detector for fewer false trees on open ground; every placed tree on its own crown; a broadleaf call needs a clearly leafless April 2021 crown.
- **9 November 2026**: round 6 (the crown split kept off buildings) published under the same kind of exception.
- **13 December 2026**: the owner asked for the next course to be taken to Tjusta's standard, and then: "Should we not run the full pipeline on the next course?" Johannesberg is that course: the outlines' looks, the six stages, the tree check and the blind course review.
- **Still the owner's**: the canonical origin; tee colour ownership on the nine; whether a passing tree check replaces the November exceptions.

<!-- generated:checks -->
## Checking it yourself

```sh
node tools/check-course-quality.mjs --ground johannesberg          # terrain, card, tees, water, campus (CPU)
node tools/course-walkthrough.mjs --ground johannesberg --check    # this page against the records
node tools/course-walkthrough.mjs --ground johannesberg --pictures # the first pictures to take, as commands

pnpm --filter @banvy/golf build
node tools/serve.mjs apps/golf/dist 8641                      # then open http://127.0.0.1:8641/?bana=johannesberg&hal=1
BANVY_GPU=1 node tools/gfx-gallery.mjs --base http://127.0.0.1:8641 --label look --adhoc johannesberg:1:tee:dag,johannesberg:18:green:kvall,johannesberg-9:1:tee:dag,johannesberg-9:9:green:kvall
BANVY_GPU=1 node tools/gpu-pass.mjs --only johannesberg,johannesberg-9 --from boot-hi
```

The GPU and browser lines are the owner's to start (in PowerShell: `$env:BANVY_GPU=1` first).
<!-- /generated:checks -->

## Befores

The September generations are kept by their ground manifests until pruned; the tree rounds are in the review folder (`activeRound` in `course-workflows/johannesberg/trees.json`). No ground-specific before switch.
