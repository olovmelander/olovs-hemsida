# Tjusta Golfklubb: walkthrough

Tjusta Golfklubb's one eighteen runs round a working farm at Tjusta Gård, Rosersberg, south-east of Arlanda: half
of it over open fields with ponds and ditches, half through spruce wood, home to a red barn that is the clubhouse.
It was built on 26 November 2026 with [pipeline v2](../pipeline-v2.md) from the sources in
[its dossier](tjusta-source-research.md). Four aerial surveys and the laser locate the playing surfaces.
The club’s archived maps and filmed rounds confirm how all 18 holes connect. All 18 tee labels and greens
on its 2023 map are closest to their matching routes. The five green locations withheld from the fit
were 10.6 m RMS from the measured routes. The older scorecard reverse independently identifies all 18 greens.
[Measured map controls](../../tjustabuild/reference/club-archive-2026-12-06.json)

<!-- generated:summary -->
## What is there

|  | Tjusta Gård |
| --- | --- |
| Holes and par | 18, par 72 |
| Tees on the card | Gul 5,878 m, Röd 4,959 m |
| Greens, tee decks, fairways, bunkers | 18, 37, 19, 14 |
| Waste areas | none |
| Tee marks against the card | 36 marks, median 0.1 m, 31 within 5 m, worst 13.9 m (hole 18, rod) |
| Outlines looked at ring by ring | 2026-12-06: 88 rings, 1 redrawn |
| A second, blind look at them | 2026-12-06: 14 doubts, 5 stand, 9 kept as faults; 6 it could not judge |
| Tee decks on level ground in the terrain | 33 of 34 measured |
| Posters, prepared data, scorecard | 5, 0 of 4, yes |

- **Ground:** 469 terrain tiles (terrain a mosaic of flights from 2021-03-23 to 2025-06-14, photo 2025-06-14, laser 2021-04-17), 29 lakes and ponds, 29 creeks and ditches, 1 bridge. Generation `a91d18f813ea`.
- **The ground's age:** where the course is newer than the terrain under it, by what was measured. Tjusta Gård 7 (2 bunkers built or reshaped since the 2021-04-18 photo, 2 bunkers without a bowl in the terrain); Tjusta Gård 11 (1 bunker built or reshaped since the 2021-04-18 photo, 1 bunker without a bowl in the terrain); Tjusta Gård 13 (2 bunkers built or reshaped since the 2021-04-18 photo, 2 bunkers without a bowl in the terrain); Tjusta Gård 16 (1 bunker built or reshaped since the 2021-04-18 photo, 1 bunker without a bowl in the terrain). Tee decks only: Tjusta Gård 4 (1). A deck that is not level is newer than the terrain or off its deck; both photo years say which.
- **Sand:** the 2025-06-14 photo was read round every hole against the model's 14 bunkers and waste areas: 1 of them hold little sand or have sand outside their line, and 92 areas of bright sand are not in the model, 86 of those on nothing the map holds. Each has a verdict; 0 are kept as a fault.
- **Trees:** published trees are automatic. Candidate review (review-2026-12-06). Ground a91d18f813ea has 9,156 tree records (0 reviewed individual placements) and 54,934 potential stand trees before played-surface rejection and display thinning. The benchmark baseline was ground bfa6f9771aea. r2, 109 unseen crowns, precision 0.908, recall 0.725. The 90% gate is **missed**. [Review](../../geo_data/course-v2/tjusta/vegetation/review-2026-12-06/README.md).
- **Buildings:** 216 mapped, 205 with a roof colour measured on the photo; an authored campus of 5 parts (clubhouse, clubhouse-terrace, machine-hall, grey-hall, range-shelter), 2,240 triangles.
- **Quality gate:** 1 errors, 0 warnings (`tools/check-course-quality.mjs`); each is on its hole below. Not tied to a hole: tjusta: published detailed water preparation missing (error).
- **Release:** blind review blocked (historical visual review lacks candidate-bound native panels: capture and look again). Actionable views: tjusta-h13.
- **Historical owner acceptance:** on the owner's acceptance of 2026-11-26, with 5 items open:
  - `canonical-control-pending`: No independent horizontal or RH 2000 ground control has been measured at Tjusta. The frame is the 1 m national terrain and the orthophotos of four years, which agree with each other.
  - `canonical-frame`: The ground's origin is fixed in software and has not been approved against independent control, as at every other ground.
  - `release-review`: The 14-gate release review does not exist: no phone timings, no per-hole review by a person, no offline or rollback rehearsal on this candidate.
  - `routing-unconfirmed`: The club publishes no hole map and no hole-by-hole card. The routing is read from four photo years and the laser's tee decks against the card Golf i Sverige and Caddee print alike, and from Golf i Sverige's hole plates registered on the photo (16 of 18 fit; the two par 3s were read by eye). The red tees of holes 4 and 18 are on no plate and stand 8.9 and 13.7 m from the card. Nobody who has played the course has confirmed it.
  - `surface-intake-pending`: All 18 holes were traced on the 2025 orthophoto with three more photo years beside it; the agent's look at every ring is recorded, and a blind second look's 19 doubts are answered (12 stand, 7 are stated faults: six bunkers and the 18th tee's extension are newer than the 2021 laser). The 10th green's front shows on no photo. The owner has not reviewed the outlines.
- **Faults the second look and the sand audit found, kept until they can be put right:**
  - `tjusta-bunker-07-1`: built after the laser was flown (turf on the April 2021 photo, sand in 2025): the terrain has no bowl under it and it is drawn as flat sand. A newer laser flight puts it right
  - `tjusta-bunker-07-2`: built after the laser was flown (turf on the April 2021 photo, sand in 2025): flat sand on the old ground. A newer laser flight puts it right
  - `tjusta-bunker-11-1`: built after the laser was flown (rough on the April 2021 photo, sand in 2025): flat sand on the old ground. A newer laser flight puts it right
  - `tjusta-bunker-13-1`: built after the laser was flown (rough on the April 2021 photo, sand in 2025): flat sand on the old ground. A newer laser flight puts it right
  - `tjusta-bunker-13-2`: built after the laser was flown (rough on the April 2021 photo, sand in 2025): flat sand on the old ground. A newer laser flight puts it right
  - `tjusta-bunker-16-1`: built after the laser was flown (turf on the April 2021 photo, sand in 2025): flat sand on the old ground. A newer laser flight puts it right
  - `tjusta-tee-04-3`: The visible box beside the spur belongs to the neighbouring tee. The uncoloured polygon at E669677 N6611878 overlaps the adjacent 04-4 polygon by 10.96 m². Crowns and a possible path cross it on the four-flight review. A level patch alone cannot identify another cut deck. This separate deck and its extent require ground confirmation.
  - `tjusta-tee-11-1`: At E668693 N6611163 there are broken pale strips under conifers across the four flights. The terrain supports a platform and the guide locates the back tee, but no continuous deck edge is visible and Gul measures 6.2 m long. Its 64.71 m² extent and the exact marker need an on-ground measurement. April and the season-ending round place the yellow playing station between the pine bank and field. They show grass and synthetic starts, with no view of the entire concealed rear deck.
  - `tjusta-tee-04-1`: The May and June flights locate the small southwest box and the western spur. Both have crowns over the far northeast end of the inferred platform. The 71.63 m² ring extends beyond the part identifiable as a mown tee. The 2021 DTM slopes 6.3%, with 0.21 m off-plane. The Gul route is 3.4 m long. Separating platform, built box and current deck requires a measured tee outline.
<!-- /generated:summary -->

## What is known not to be right

- **Five candidate tee marks differ from the card by more than 5 m.** Of the 36 rated tee-to-green routes, the residuals over 5 m are 4 Röd −8.9 m, 11 Gul +6.2 m, 16 Gul −8.2 m, 18 Gul −6.9 m and 18 Röd −13.9 m. Hole 16’s back tee lies under crowns. The club plates and published card constrain the hole, but do not locate the grass deck or fix the route by themselves.
- **The 10th green's front is a guess.** Its rim shows round the north end and the north-west side; the mown
  tongue runs on as the approach with no rim across it, and the east side lies in the wood's shadow on all four
  photo years. The front is set where the 2021 leaf-off photo turns from green to dormant turf. It may be 3 m out.
- **A green's edge is good to about a metre.** On the dry 2025 photo each putting surface ends in a pale band a
  metre wide, its last mowing pass; a ring may lie on either edge of it.
- **The ground at six bunkers predates excavation.** April 2021 imagery shows grass at two bunkers on 7, one on 11, two on 13 and one on 16. The flight-source polygons place each entire footprint in the April 2021 terrain survey. June 2025 shows sand. The newer stereo survey is catalogued, but its height pixels require separate access. The 4th yellow deck also exceeds the terrain flatness limit at 6.3% slope and 0.21 m off its plane. [Bunker survey and acquisition dates](../../geo_data/course-v2/tjusta/acquisition/bunker-survey.json)
- **Tee identity and outline are separate questions.** The four dated photographs support 29 revised tee outlines and seven revised green outlines. The blind look still found crown cover on 4, 9, 11 and 12. Hole 4’s uncoloured proposed deck 04-3 overlaps 04-4 by 10.96 m² and no flight establishes a second mown top there. The small Röd deck on 4 lacks a clear edge or a reliable terrain flatness estimate. The terrain is level under the candidate forward tee on 12, but only part of its western edge is visible. [First and independent ring looks](../../tjustabuild/mapping/ring-review.json)
- **Individual tree placement remains unverified.** The released ground had 9,185 automatic tree records and 54,897 possible stand trees. The rebuilt ground has 9,156 and 54,934. Neither has a reviewed individual placement. Stand counts precede played-surface rejection and display thinning. On independent photo and laser references, the first detector reached 65.1% precision and 85.1% recall. The second reached 90.8% and 72.5%, finding 6 of 15 low crowns across seven unseen holes. A further 2,608 settings on previously scored plots failed to justify a new trial. A contemporary canopy survey or a different method needs a fresh independent reference. [Populations, source windows and reproduction](../../geo_data/course-v2/tjusta/vegetation/review-2026-12-06/README.md)
- **The older automatic build used an oversized canopy cache.** The candidate production input now stores the 4,096 m core. The 16 pinned laser layers fell from 16 GiB to 1 GiB. Every retained float matches the original and every discarded sample was NaN. The bounds come from all 256 finest tiles. The independent tree-placement trials still miss the recall gate. [Core bounds and per-layer verification](../../geo_data/course-v2/tjusta/vegetation/canopy-grid-2026-12-06.json) [Tree and height measurements](../../geo_data/course-v2/tjusta/vegetation/review-2026-12-06/README.md)
- **Far shoreline colour has a measured correction.** The candidate uses the surveyed lake extents with their islands and levels of 2.52 m RH2000 at Fysingen and 24.08 m at Halmsjön. The two historical forest errors on open lake fell from 3,106 and 346 sampled cells to 102 and 33. At the 18 independently selected dry-shore patches, the staged map classified 17 correctly and the detailed mode 16. Small residual shore errors remain. [Source inventory, held-out patches and reproduction](../../geo_data/course-v2/tjusta/water/review-2026-12-06/README.md)
- **Five campus parts are modelled.** They are the clubhouse barn, its elevated terrace, two halls and the open range shelter.
  The laser supplies roof and ground heights. Several wall faces remain estimates. [Source for each part](../../tjustabuild/facilities/README.md) The barn's north front, its west wing and the terrace follow the club's photographs. The 8 April 2025
  ground view from the 9th green locates the long machine hall beside the bale stacks. Its south wall and east gable
  have red vertical cladding, with grey sliding doors on the gable. The detailed and lightweight courses use the same
  red. The club's October 2025 range photo also locates the second hall's red north gable and pale sectional
  door. Seven source/model comparisons now cover the campus. The yard faces and the second hall's eaves still need evidence. The 1992 stable plans, five-dwelling permit, farm rental photograph and June 2025 roof agree on the residential row southwest of the clubhouse. Current use remains open on seven other yard footprints. Legal title is unverified. [Building evidence and survey controls](../../geo_data/course-v2/tjusta/acquisition/farm-yard-source-check.json) [Hole 9 at 16:45](https://www.youtube.com/watch?v=urEq4xGfWoE&t=1005s) [October range photo](https://tjustagolf.se/wp-content/uploads/2025/10/P1492702.jpg) [Facility comparisons](../../tjustabuild/facilities/photo-review.json)
- **Wet width and duration remain uncertain in the shaded drains.** The December review sampled all 26 original way parts and each route crossing. The candidate measures both banks every 2 m over the 686 m reach past 12 and across 13. At the section closest to 12 the June wet width is 4.72 m. Holes 7 and 15 retain different evidence: four surveys locate the bridge on 7, while the first 24 m of the channel by 15 had turf at the flight dates. The short untraced branch, seasonal levels and vegetated channel on 8 remain uncertain. [Reviewed reaches](../../geo_data/course-v2/tjusta/water/review-2026-12-06/README.md)
- **The 7th's drain lies in a dark cut in Lätt 3D.** The cut is 1.5 m deep and about 10 m between its lips
  (Detaljerad 3D stands on the same 1 m ground, to the centimetre), its bottom reed-filled in 2019, dry in 2023
  and green with algae in 2025. The map lights its relief twice as steep and from the screen's top left as well
  as by the sun, and the cut's far bank, facing back down the hole, takes the darkest shade any slope takes there
  (0.62 of the rough beside it). The water in it is blue at every zoom now; the bank beside it stays dark.
- **The two pines at the 13th green look sparse from the approach.** The December 6 reviewer saw wood where needles were expected. On the exact 15 m-high approach, hiding each crown separately exposed 5,156 and 598 stable needle pixels at the original distance. Both crowns also appeared at the capped 80 m distance. A fresh blind view must assess their appearance on the replacement candidate. [Cameras, thresholds and native image digests](../../course-workflows/tjusta/visual-case-baseline.json)
- **The range equipment changed between surveys.** Four large, bright objects with shadows can be seen in
  the range field in July 2019 and April 2021. May 2023 and June 2025 show small dark objects at three of these
  sites. The fourth site reads as turf. The candidate locates the three visible footprints and fifteen individual
  outdoor mats. The April 2025 film shows a picnic table and upright poles at the mat line. Three pole footings
  were located on the May 2023 and June 2025 flights. Their shadow-derived heights are about 5.5, 6 and 5.5 m.
  The club's October ground photo shows the shelter’s eight-colour distance board. A second inclined board has
  one circular opening and two legs. The camera locates it within a small area of mown turf, where three
  aerial flights show no persistent footing. The span between the range poles is unresolved. [October camera and equipment survey](../../geo_data/course-v2/tjusta/acquisition/range-facilities-2025-10.json)
  The club describes a flag at the centre of each short-cut circle beside the bunker. Three circles are mapped. The club's older photo shows a white pennant beside the bunker. The fourth circle, current colours and fixed cups on the two separate greens remain uncertain. [Practice survey](../../geo_data/course-v2/tjusta/acquisition/practice-flags.json)
  The range-field marks still lack verified dimensions, labels or purpose. The H9 restaurant board was a separate
  movable sign. [Mat line at 01:03](https://www.youtube.com/watch?v=urEq4xGfWoE&t=63s) [H9 signs at 00:24](https://www.youtube.com/watch?v=U1EApJQVjgQ&t=24s)
- **Five independent survey marks now check the ground height.** At Vreta and Järnberget the terrain is
  0.20 m and 0.19 m below the two surveyed marks in rock. The three closer levelling marks differ by
  0.83, 0.67 and 0.04 m and have 4 m horizontal uncertainty. Three surveyed directions to two identifiable
  road junctions locate the road centres within 1.3–3.3 m on the photos. Approval of sub-metre alignment
  still needs survey points distributed across the playing ground. [Station records and residuals](../../geo_data/course-v2/tjusta/acquisition/geodetic-controls.json)

The H4 round shows a red cup on a lower terrace and a yellow cup at the upper striking mat. The camera lacks fixed surveyed corners for the proposed 04-2. At H11 the golfer plays beside a yellow marker with a mat just ahead, pine bank on the left and field on the right. At H12 both coloured cups stand together on one mat in the season-ending video. Another view shows a taped-off turf area ahead. These observations locate historical playing setups. The concealed permanent tee edges still need independent measurements. [H4 at 06:52](https://www.youtube.com/watch?v=urEq4xGfWoE&t=412s) [H11 at 03:59](https://www.youtube.com/watch?v=2H3m1FarwVI&t=239s) [H12 at 06:40](https://www.youtube.com/watch?v=2H3m1FarwVI&t=400s) [H12 forward turf at 01:45](https://www.youtube.com/watch?v=U1EApJQVjgQ&t=105s)

Both H15 films show a diagonal worn track and changing turf before the uphill landing. The original club drone photo from 20 October 2025 places that track in a continuous corridor. Independent readers could distinguish the striped seventh-hole oval and the broad uphill fifteenth landing, while neither found a closing cut around the proposed separate 15-2. The trace retires that second piece. Mowing in other seasons remains unverified. [Original photo registration and limits](../../geo_data/course-v2/tjusta/acquisition/hole-15-drone-2025-10.json) On H9 the filmed pines establish the corridor at the crest, but the cast shadows cover its upper-west edge. H1's played main fairway has a clearly curved edge on the golfer's right. The detached patch by the car park lies outside that view. [H15 in April](https://www.youtube.com/watch?v=urEq4xGfWoE&t=1476s) [H15 in the second round](https://www.youtube.com/watch?v=2H3m1FarwVI&t=740s) [H9 at 15:49](https://www.youtube.com/watch?v=urEq4xGfWoE&t=949s) [H1 at 02:55](https://www.youtube.com/watch?v=urEq4xGfWoE&t=175s)

## Worth looking at

At its best: **18**, round the farm pond to the green under the barn, the clubhouse with its terrace beside it; **10**, round the west pond to the green at
the head of the strip; **12**, a short hole over the pond's edge; **4**, its green with two tan bunkers behind;
**2**, north over Kimstavägen with the field beside it; **13**, up along the ditch.

Most likely wrong: **18** (the red tee, the lengthened yellow tee), **4** (the red tee, the sloping yellow deck),
**10** (the green's front, the red deck), **11** (the line's bend), **7** and **13** (flat bunkers), **16** (a tee
ring under crowns), and the modelled buildings where their walls are estimates: the halls by the 9th green and the barn's yard side.

<!-- generated:holes -->
## Hole by hole

"Card" is the worst distance between a tee's mark and its card length. "To look at" lists what the checks flag;
an empty cell is no promise that the hole is right.

### Tjusta Gård

| Hole | Name | Par | Index | Back tee | Decks | Bunkers | Beside it | Card | To look at | Open |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Längs Kimstavägen | 4 | 5 | 400 m | 2 | 1 |  | 2.6 m |  | [tee](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=1&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=1&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=1&karta=1) |
| 2 | Över vägen norrut | 4 | 11 | 370 m | 2 | 0 | creek | 0.3 m |  | [tee](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=2&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=2&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=2&karta=1) |
| 3 | Gläntan | 3 | 15 | 133 m | 1 | 0 | creek | 0.0 m |  | [tee](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=3&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=3&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=3&karta=1) |
| 4 | Över dungen | 4 | 13 | 257 m | 4 | 2 |  | 8.9 m | rod tee -8.9 m against the card; gul deck not on level ground in the terrain (6.3% slope, 0.21 m off a plane); second look: `tjusta-tee-04-3` is a fault; second look: `tjusta-tee-04-1` is a fault | [tee](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=4&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=4&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=4&karta=1) |
| 5 | Långa rakan | 5 | 9 | 436 m | 2 | 0 | water | 0.2 m |  | [tee](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=5&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=5&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=5&karta=1) |
| 6 | Vid gårdsvägen | 3 | 17 | 127 m | 1 | 2 |  | 4.5 m |  | [tee](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=6&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=6&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=6&karta=1) |
| 7 | Ängen | 5 | 3 | 505 m | 2 | 2 | water, creek | 0.0 m | second look: `tjusta-bunker-07-1` is a fault; second look: `tjusta-bunker-07-2` is a fault; `tjusta-bunker-07-1` has no bowl in the terrain: built after it was flown; `tjusta-bunker-07-2` has no bowl in the terrain: built after it was flown; `tjusta-bunker-07-1` was 96% grass on the 2021-04-18 photo: built or reshaped since; `tjusta-bunker-07-2` was 100% grass on the 2021-04-18 photo: built or reshaped since | [tee](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=7&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=7&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=7&karta=1) |
| 8 | Över fältet | 4 | 7 | 310 m | 2 | 0 | water, creek | 3.0 m |  | [tee](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=8&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=8&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=8&karta=1) |
| 9 | Västra gången | 4 | 1 | 393 m | 2 | 0 |  | 0.1 m |  | [tee](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=9&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=9&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=9&karta=1) |
| 10 | Runt dammen | 4 | 8 | 346 m | 2 | 0 | water, creek | 1.7 m |  | [tee](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=10&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=10&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=10&karta=1) |
| 11 | Utmed diket | 5 | 2 | 500 m | 2 | 1 |  | 6.2 m | gul tee +6.2 m against the card; second look: `tjusta-bunker-11-1` is a fault; second look: `tjusta-tee-11-1` is a fault; `tjusta-bunker-11-1` has no bowl in the terrain: built after it was flown; `tjusta-bunker-11-1` was 100% grass on the 2021-04-18 photo: built or reshaped since | [tee](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=11&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=11&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=11&karta=1) |
| 12 | Över dammkanten | 3 | 18 | 130 m | 2 | 0 | water | 1.6 m |  | [tee](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=12&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=12&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=12&karta=1) |
| 13 | Uppför längs diket | 4 | 14 | 323 m | 2 | 2 | creek | 0.0 m | second look: `tjusta-bunker-13-1` is a fault; second look: `tjusta-bunker-13-2` is a fault; `tjusta-bunker-13-1` has no bowl in the terrain: built after it was flown; `tjusta-bunker-13-2` has no bowl in the terrain: built after it was flown; `tjusta-bunker-13-1` was 100% grass on the 2021-04-18 photo: built or reshaped since; `tjusta-bunker-13-2` was 100% grass on the 2021-04-18 photo: built or reshaped since | [tee](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=13&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=13&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=13&karta=1) |
| 14 | Tillbaka över fältet | 4 | 4 | 365 m | 2 | 0 | water | 0.0 m |  | [tee](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=14&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=14&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=14&karta=1) |
| 15 | Ut ur fältet | 4 | 12 | 332 m | 2 | 0 | water, creek | 0.0 m |  | [tee](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=15&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=15&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=15&karta=1) |
| 16 | Mittgången | 5 | 16 | 395 m | 2 | 1 |  | 8.2 m | gul tee -8.2 m against the card; second look: `tjusta-bunker-16-1` is a fault; `tjusta-bunker-16-1` has no bowl in the terrain: built after it was flown; `tjusta-bunker-16-1` was 99% grass on the 2021-04-18 photo: built or reshaped since | [tee](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=16&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=16&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=16&karta=1) |
| 17 | Rundgreenen | 3 | 6 | 180 m | 2 | 0 |  | 0.0 m |  | [tee](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=17&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=17&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=17&karta=1) |
| 18 | Hem runt gårdsdammen | 4 | 10 | 376 m | 3 | 2 | water | 13.9 m | rod tee -13.9 m against the card | [tee](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=18&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=18&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=tjusta&hal=18&karta=1) |
<!-- /generated:holes -->

## How each fault was found

Every fault that was found while building, what found it, and what holds it now. A fault that only a picture found
is a check that did not exist; the last column says whether it exists now.

| Fault | Found by | Stage | Held now by |
| --- | --- | --- | --- |
| Hole 3’s round tour stopped before the putt and skipped the offline visit | The step-by-step public field tour placed the preceding shot only 13 m away, inside the 15 m club lock | 9 | Walk separated positions along the routed hole, assert the selected club survives reload, and launch the offline tour independently |
| The frame centred on a golf facility south of the course that is not Tjusta's (OSM draws both as one way) | reading the club's address against OSM | 2 | the dossier's first section; the build's frame test |
| Tan sand read as no sand: no bunker found | the sand audit | 3 | the ground's measured `sand` bands and their test |
| The routing guessed from decks and lengths: 9 and 16 swapped, the tees of 4, 10, 11, 15 and 18 on the wrong decks | the blind look's doubts, then Golf i Sverige's hole plates | 3 | `register-guide-plates.py`; the build test holds every hole to its plate |
| Fairways as fragments (the 505 m 7th: 1,873 m² in four pieces), then one hole owning ten hectares | the first look, then a size test | 3 | the build test checks each hole’s photographed playing pieces and the signed retirements on 3, 6 and 17 |
| The 4th hole's yellow tee on a shaded platform 10 m short | three blind looks, then the May 2023 photo | 3 | the redrawn ring and the recorded looks |
| Every green 20 to 100% too large: the outline lay on the collar's outer edge | the blind look named "spurs" on four; the photo with its contrast stretched showed all eighteen | 3, after two recorded looks had passed them | `greenInsetMetres`, twelve greens fitted by hand, the build test's sizes, and the pipeline's rule to look at greens stretched. No check measures a green against its collar yet |
| The fairways changed when a hole line moved 2 m | a build test that failed after the greens were redrawn | 3 | `fit: "settled"` and its test: the fairway model's fixed steps had never settled |
| A bare patch on the lip of the 7th hole's bunker drawn as sand | the blind look | 3 | `trimMetres` in the sand decisions |
| Every fairway took in the semi-rough round it, its edge wandering 5 to 15 m (the 7th's landing area most) | the owner, on a picture of the 7th (6 December) | 3, after release | `semiRough`, `edge` and `mowerRadiusMetres` in the trace config, and the tracer's test of the split, the snap and the mower. The dated edge checker now measures 106 stations on 29 arcs across 18 of 19 retained pieces. The upper-west edge of 9-2 remains under pine shadows |
| A pond on the 14th recorded as traced but not drawn: the water step had run before the model was compiled | the quality gate's water check | 4 | `course-rebuild.mjs` runs the water step after compile, and its test holds the order |
| A separate 1,594 m² fifteenth fairway was drawn across a continuous corridor and a worn track. | two independent original October 2025 club-drone readings, corroborated by the earlier imagery and filmed rounds | 3 | The surveyed source identity is retired at its original seed. The striped seventh oval and the uphill fifteenth landing are retained as positive controls. [Source and registration](../../geo_data/course-v2/tjusta/acquisition/hole-15-drone-2025-10.json) |
| The road south of the sixth green crossed 5.58 m² of its southwest bunker in both player views. | source-based player pictures and independently measured April 2021 / June 2025 road edges | 3–4 | [Surveyed reach and cross-sections](../../tjustabuild/mapping/reviewed-roads.json). The centre was 1.57 m from the sand. The retraced centre is 6.11 m away, leaving 4.16 m to the 3.9 m travelled road, or 3.46 m including the map's edge stroke. The unmeasured farm fork keeps its estimated width. |
| Old published turf and stream vectors survived a fresh compile. Eight aggregate shoreline numbers also missed a 1.76 m change at W15. | compile against the actual candidate, compare the local shoreline and its islands, inspect the current sheets | 4 | Four flights and 22 ponds reviewed; W06/W15 floating mats, W27 canopy nib and the formerly cropped W29 corrected. W28's seasonal shore remains uncertain. See [dated source profiles and reader findings](../../geo_data/course-v2/tjusta/water/review-2026-12-06/README.md). |
| The 12th's ditch in dashes from its fairway: 80-100 m off, the ground drawn round it is coarser than its 1 m data and stood over water a hand over its floor, and one sample whose cut read a millimetre short of the rule cut it in two | the release reviewer's blind look (6 December), then the approach drawn without the ground | 8 | the ditches' water drawn over that ground as the roads are (`DRAPE_DEPTH.waterFrom`), a lone shallow sample kept in its run (`stream-water.mjs`), and their tests. The hole 12 release case measures three stretches of open water, two dry banks and the dry headwall approach on 15. [Ground and screen measurements](../../geo_data/course-v2/tjusta/water/review-2026-12-06/rendered-bend.json) |
| The approach pictures of the doglegs (8, 11) stood on the straight tee-to-green line and looked through the corner's wood; the pond the reviewer missed beyond the 11th lies outside any approach's frame, 47 degrees left | the release reviewer's blind look (6 December) | 8 | the review camera stands on the course's own shot plan (`approachOnPlay` in `course-review-pictures.mjs`) and its test |
| No bridge on the 7th: the layer decisions said no hole had one, and the 7th's drain is crossed by a 2.4 m concrete deck about 120 m short of its green, there on the 2019, 2023 and 2025 photos | the owner (6 December) | 3, after release | the bridge in the layer decisions (`bridge-07-drain`), drawn in both modes (Lätt 3D first drew the drain's water over its deck; the map now cuts every deck from its water mask, `paintMask` in `map-paint.mjs`, and its test); every other place a ditch crosses a hole's line (8, 13 twice, 15) looked at in the three years, and none has one. The crossing gate now requires observations at each route crossing, and the draw check compares the actual deck and the water mask in both modes |
| The 7th's drain a near-black band across its fairway in Lätt 3D: a 1 m ditch on a tile whose water mask has 2 m texels was half water, drawn as a streak over the cut's shaded bank | the release reviewer's second blind look (6 December), then the map drawn at the hole's zoom | 8 | a ditch is at least 1.5 texels in the mask (`STREAM_MASK_TEXELS` in `map-paint.mjs`) and its test |
| The approach pictures from 115 m and further: the sheet shows them at two thirds, a flag three pixels and a green a pale ring, so the reviewer doubted three greens that were there | the release reviewer's second blind look (6 December), then the pictures at their own size | 8 | the approach is drawn from at most 80 m (`APPROACH_MOST_METRES` in `course-review-pictures.mjs`) and its test, from the next sitting |
| The deck record measured for the outlines the fairway re-trace replaced | CI's deck test, after the pull request (6 December) | 3 | `deck-ground.mjs --check` in the rebuild's review step |
| A stage run lost to a lock left by a stopped run, and another to app files edited while it ran | the runner | 5 | the pipeline's rule ("do not edit a watched file while the six stages run"); nothing new |
| No land cover: beyond the 1 m core the map's ground was 92% forest, Arlanda included | the map's test on each ground's forest picture | 5 | that test; `sidecars.landcover` in the production profile |
| The clubhouse drawn as a block of flats, forty windows in two rows | the first GPU picture, held against the club's photograph | 6 | the authored campus (26 November), and its test: the barn's ridge stands at the laser's 33.69 m |
| The modelled wing's eaves stuck out across the barn's front; the shelter's dividing wall stood through its roof | the facility pipeline's CPU previews, before the model was published | 5 | the previews; nothing checks a part against its roof |
| Seven outdoor paving panels cut below the surveyed ground, and grass could grow through the concrete | The range-shelter view and a check of the full 1 m terrain under all 31 panels. Corner-only triangles dipped as much as 38 mm. | 5, outdoor range renderer | Subdivide long edges before sampling the ground and exclude paved footprints from grass in both detailed quality levels. The same 35 mm lift clears the ground by at least 14 mm over 2,047,458 paving samples. All 15 mats clear it by at least 56 mm. The normal map suite holds the worst old cut and matches the plan area in both modes. |
| The end mats overhung their paving in Detailed 3D. A raised rear kerb and the phone map’s 2.4 m squares disagreed with the photographed strip | The 6 December range-shelter capture, the club's ground photo and the 2023 and 2025 flights | 5, range equipment in both modes | The map test compares all 15 oriented footprints and paving with the detailed geometry, checks both end caps and verifies the mat heights on a slope. Approximate dimensions and source limits are in the [mat survey](../../geo_data/course-v2/tjusta/acquisition/outdoor-range-mats.json). |
| Grass crossed the southern covered bay, one rear frame pierced the roof, and the lightweight course closed both bays and omitted the raised terrace | The served 6 December captures, the 28 October 2025 club photographs, the 3 July terrace photo and 7,020 terrain samples | 5, facility geometry and lightweight bake | Mesh checks cover both deck levels and their open fronts, the line through the rear doorway and the raised terrace, rail, posts and west stair. [Photo and height measurements](../../geo_data/course-v2/tjusta/acquisition/range-facilities-2025-10.json) |
| The distance board broke through the shelter roof, leaving a white triangle on the black verge. | Elevated Detailed view and the full-resolution 28 October 2025 club photograph. The photo shows red wall above both upper corners. | 5, facility geometry | The model now clears the roof underside by 0.25 m at the rear corner and 0.78 m at the field corner. The previous rear corner protruded by 0.39 m. Both modes use the revised model. [Measured levels and photograph](../../geo_data/course-v2/tjusta/acquisition/range-facilities-2025-10.json) |
| The light map lost the clubhouse canopy, simplified the halls to a dominant wall colour, and showed the opposite side of the hall in its paired review. | The 6 December blind facility sheets and two independent photographs. The grey hall's Detailed camera was northwest of the building and the map camera southwest. | 5, map buildings and release cameras | The same centimetre-encoded source faces now carry the north cladding, estimated opposite walls, measured gables and west canopy on posts in both modes. Actual camera directions must agree within one degree. Native ground along the long hall varies by 0.53 m north and 0.73 m south. [Building evidence and ground profiles](../../geo_data/course-v2/tjusta/acquisition/campus-map-parity.json) |
| The practice ground drawn wrong: the putting green with its collar and the trees' shade (511 m2 for 294), the chipping green's mown apron as a diagonal piece of the 1st hole's fairway with a band of semi-rough round it, the short-game area north of the range as rough with none of its three target circles, and the tee line as a green strip with no mats | the owner, on a picture from the 1st tee (27 November) | 9 | the facility decisions, read on the 2025 and 2023 photos, and `fairwayExclude` over the apron in the trace config; the build test of the practice ground (its greens, its bays one every 3 m) |
| Hole 1’s fairway dipped approximately 6 m inside the visible mowing edge | The owner’s report of bumpiness, followed by dated transverse measurements and six terrain sections | 2, trace | The continuous edge fit checks the original bend and adjacent good mowing. The 198 terrain samples agree with the Detailed and Lätt height representations within 0.009 and 0.055 m. [Edge controls](../../tjustabuild/mapping/fairway-edges.json) |
| The classifier produced different raw fairway pieces on cold and cached runs | Independent rebuilds of the same imagery and training labels returned 35 and 34 pieces | 2, trace | Fixed numerical settings and training-input cache keys reproduce both raw grids. An empty-cache run and a cache hit produced byte-identical surfaces and route reports. [Reproduction](../../geo_data/course-v2/tjusta/acquisition/turf-classifier-repro.json) |
| Fairways on 10, 11 and 12 painted the rear collar around their greens | The first ring reader saw three wraps. Independent three-flight measurements placed rear collar points 4.7, 3.5 and 10.9 m inside the original fairways | 2, trace and export | Paired controls require the fairway to retain the photographed approach and exclude the separately mown rear strip in each mode. [Observed points](../../tjustabuild/mapping/fairway-edges.json) |
| The review windows cut rectangular steps into fairways 10, 11 and 14 | Two dated picture readers found the right-angle join on 10. Comparison against the original boundaries found joins of 4.15, 10.03 and 3.99 m | 2, trace | Reject the crop edge and require the old and new banks to meet on the photo. The changed outlines passed both new looks and all 106 independent stations. |
| Bright, interrupted water beside the third tee, fifth green and range | Blind approach and range sheets, projected back onto three dated RGB and infrared flights | 1–3, layers and compile | The full 303 m field boundary by tee three stays as drainage context. The 96 m and 284 m vegetated channels use 49 and 143 measured bank pairs in both modes. Keep the transverse farm track dry. The hydroperiod remains unknown. [Dated sections and camera controls](../../geo_data/course-v2/tjusta/water/review-2026-12-06/approach-drains.json) |
| A generic 1 m drain ran past 12 and twice across 13 | Three samples per source way and a native RGBI bank survey measured an open channel over 686 m | 1–3, water and compile | The two modes consume the measured bank pairs. A separate dry control on 15 and the four-flight bridge control on 7 preserve real interruptions and structures. [Bank survey](../../geo_data/course-v2/tjusta/water/review-2026-12-06/reach-comparison.json) |
| The source inventory rejected surveyed stream banks | Migrating the new wet reach from local coordinates raised an unclassified coordinate error | 4, model inventory | Project both ends of each of the 344 observed sections. The migration test preserves the centreline and still rejects unknown numeric pairs. |
| The automatic canopy build read 16 GiB for a 4 km core | Comparing the acquisition cache with the extents of the 256 finest ground tiles | 1, laser acquisition | All 16 original raster digests matched, each retained sample matched at the same EPSG:3006 cell, and every discarded cell was void. The production input is now 1 GiB. [Extent verification](../../geo_data/course-v2/tjusta/vegetation/canopy-grid-2026-12-06.json) |
| Tree review was described as completed placement while the player still served automatic trees | The generated walkthrough disagreed with the object records and with the failed held-out score | 7, trees and walkthrough | Count reviewed placements in the selected ground’s finest object chunks. Tjusta had zero, while Bro Hof’s accepted population supplied 15,199. |
| The Sverigekarta lost the keyboard when a group was opened under reduced motion (the groups were drawn twice, the second time over the group just focused) | the Cloudflare pipeline's browser journey `check-lobby-scale.mjs`, on main | 9, after the merge: the deploy stopped | the groups are drawn only when the zoom changes (`map.js`); that journey; the pipeline's rule to run the journeys before the pull request |


## Decisions

The GIT record for Arninge’s handicap-qualifying tournament at Tjusta on 27 August 2026 confirms all 18 stroke indexes, all 18 pars and all 36 Gul and Röd tee lengths. The filmed April 2025 card differed on twelve stroke indexes. Hole 1 played to index 5 in the 2026 event. The course model and exported scorecard use the verified values. [Competition](https://www.arningegk.se/taevla/taevlingskalender-2026/#/competition/5581287/results) · [Per-hole comparison](../../tjustabuild/reference/club-archive-2026-12-06.json)

The December crossing review found eight mapped intersections inside the trace box. On the 2025-06-14 and
2023-05-10 flights the hole 7 deck lies about 6 m east of the line of play on the same drain. The two hole 13
crossings show an open bend and bank. Holes 8 and 15 have no visible crossing structure. Three roads pass over
culverts; their internal dimensions remain unknown. The named source axes, coordinates, photographic observations
and file digests are in `tjustabuild/mapping/crossing-review.json`.

The 6 December CPU comparison found 3,873 detailed trees within 90 m of play and 3,905 map trees. Twelve of the
extra map trees were on detailed semi-rough and 20 were in a green or tee apron. The map now omits those exact
positions. All 3,873 remaining IDs, positions, heights and species matched. Low-quality detailed placement
also thinned 1,718 stand representatives. The published level check covered 27
ponds and retained the two seasonal farmland flats. The four water-island rings were below the independent
8 m picture's interior test. The earlier four-building check omitted the terrace. The candidate now carries five campus parts, including the terrace and open shelter in their measured positions.

- **26 November 2026:** the owner asked for the course to be built "following the structure", then for one more
  round "to make sure it is perfectly implemented", then for it to be added to the app, and allowed the CPU and
  GPU at full speed.
- **26 November 2026: owner acceptance.** Asked how Tjusta should reach main, and told that it cannot pass the
  full release review yet, the owner chose owner acceptance, as for Bro Hof: Tjusta is admitted as advisory with
  five items named as open (`course-workflows/tjusta/owner-acceptance.json`): no independent control, the frame
  not approved, no 14-gate release review, the routing unconfirmed, the outlines not reviewed by the owner.

- **6 December 2026:** the owner reported a bridge over the water on the 7th; it is drawn where the three photo
  years put it, as a concrete deck, from its neutral grey (no planks resolve at 16 cm).

For this rebuild the owner delegated the tree decision. The pipeline retains the 90% precision and recall requirement on independently marked trees. The owner-delegated choice keeps the automatic planting method and grants no exception to either failed candidate. Changes to the played surfaces affect the resulting counts. [Decision and benchmark identities](../../course-workflows/tjusta/trees.json) The red tee marks on 4 and 18 and the front of the 10th green still need ground measurements. The five posters were chosen by the agent from eight candidates.

<!-- generated:checks -->
## Checking it yourself

```sh
node tools/check-course-quality.mjs --ground tjusta          # terrain, card, tees, water, campus (CPU)
node tools/course-walkthrough.mjs --ground tjusta --check    # this page against the records
node tools/course-walkthrough.mjs --ground tjusta --pictures # the first pictures to take, as commands

pnpm --filter @banvy/golf build
node tools/serve.mjs apps/golf/dist 8641                      # then open http://127.0.0.1:8641/?bana=tjusta&hal=1
BANVY_GPU=1 node tools/gfx-gallery.mjs --base http://127.0.0.1:8641 --label look --adhoc tjusta:1:tee:dag,tjusta:18:green:kvall
BANVY_GPU=1 node tools/gpu-pass.mjs --only tjusta --from boot-hi
```

The GPU and browser lines are the owner's to start (in PowerShell: `$env:BANVY_GPU=1` first).
<!-- /generated:checks -->

## Before and after

The published Tjusta baseline used course revision `5a35e6ccb7a5` and ground `bfa6f9771aea`. The 6 December capture archived all 18 holes and the campus from checkout `77c545f4`. Its cameras, season and targeted measurements are recorded alongside the baseline. [Visual baseline](../../course-workflows/tjusta/visual-case-baseline.json)

On the production workstation, `output/tjusta-reference-comparison/before/` holds the published-generation pictures and `rebuilt-before-bake/` holds the rebuilt ones. The comparison directory also contains paired hole 1 and 15 views and contact sheets for the approaches, tees, overheads and campus. The display switches `?roofs=palette` and `?houses=before` isolate the roof-colour and house-kit effects within a single build.
