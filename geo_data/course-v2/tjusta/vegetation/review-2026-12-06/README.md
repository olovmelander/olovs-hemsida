# Tjusta tree and height review, 6 December 2026

Both candidate populations failed the held-out placement gate. The incumbent on the same samples also falls short. On 6 December 2026 the owner delegated the threshold decision. The project keeps the existing minimum of 90% precision and 90% recall on a fresh unseen sample. Both trials remain failed. Future course builds retain the published automatic planting method. Changed surface masks can change the resulting population. The decision pins the two measured benchmarks and grants neither trial a publication exception. [Decision record](../../../../../course-workflows/tjusta/trees.json)

| Unseen sample | Method | Matched / reference | Extra | Precision | Recall |
| --- | --- | ---: | ---: | ---: | ---: |
| R1, 114 trees | Published individual + stand trees | 48 / 114 | 26 | 64.9% | 42.1% |
| R1 | Typed April laser detector | 97 / 114 | 52 | 65.1% | 85.1% |
| R2, 109 different trees | Published individual + stand trees | 51 / 109 | 31 | 62.2% | 46.8% |
| R2 | Same typed detector | 80 / 109 | 9 | 89.9% | 73.4% |
| R2 | Typed detector with June photo-presence check | 79 / 109 | 8 | 90.8% | 72.5% |

The released baseline scored by both trials is ground `bfa6f9771aea93a597f3d75b4551648da741028c59733134abbe65f16692e95e`. Its finest tiles contain 9,185 tree object records and yield 54,897 possible stand representatives from the deterministic planting rule before played-surface rejection and display thinning. Zero records carry the reviewed near-play or woodland placement tags. These totals describe the indexed ground that the production Worker still served at 17:23 UTC on 6 December 2026. A later ground generation can have different counts while using the same planting method. [Population reconstruction](../../../../../tools/tree-pipeline/published-population.mjs)

### Evidence

The inner 2,048 m square has a 60 m halo, an April 2021 airborne survey (1.651 first returns/m²), April 2021 leaf-off RGBI and June 2025 leaf-on RGBI. Public terrain versus laser ground gave an absolute p95 of 0.105 m on 3,183,681 cells. The June image registered through April. Forty-one open-ground brightness patches yielded a median residual of 0.183 m and a p90 of 1.755 m. The canopy-displacement field accounts for the sideways shift of tree crowns in the images. [Source inventory](source-inventory.json) · [Canopy measurements](canopy-rasters.json) · [Registration](registration.json)

The 2026 Meta/WRI Canopy Height Maps v2 release uses satellite imagery acquired on 14 June 2020 across the entire Tjusta 2,168 m review square, including the halo. Reprojecting all seven acquisition polygons in quadkey `1200312033` to EPSG:3006 gives 100% coverage on that date and zero overlap for the six other entries. The metadata file is 7,406,744 bytes, SHA-256 `743f3d5171ca8b91eeae8e21e564c59f529c9f33d9c3e33db274f25bbc5d4f33`. The CC BY 4.0 height estimates predate the April 2021 laser and the observed harvesting. They add no contemporary canopy observation to either trial. [Source acquisition polygons](https://dataforgood-fb-data.s3.amazonaws.com/forests/v2/global/dinov3_global_chm_v2_ml3/metadata/1200312033.geojson) / [Data and licence](https://registry.opendata.aws/dataforgood-fb-forestsv2/) / [Methods](https://doi.org/10.1038/s41597-026-07882-0)

The interpreter read both photos, the two colour infrared images, laser hillshade and relative-height panels without numbered candidate overlays. R1 froze fourteen source windows with 116 calibration and 114 scored held-out crowns. The second round used all 230 previously scored crowns as calibration. Its eight new plots were on seven other primary holes and at least 30 m from the previous windows. The radius was 4 m with one-to-one matching and a 3 m minimum laser height. Trees appearing after the laser may be too small in that survey to qualify even if the latest photo shows a crown. The reference is agent-led interpretation. Its ambiguous regions and limited subcanopy visibility remain material. [R1 window lock](reference-lock.json) · [R2 window lock](reference-lock-r2.json)

R1 produced 26 extras in the thinned plot and 15 in the felled plot. Comparing April crowns with timber piles, bare extraction tracks and surviving June crowns supports a temporal cause. The R2 rule used a relief-adjusted disc on the June RGBI and held calibration recall fixed. During calibration extras fell from 71 to 44 with 210 correct matches both ways. On the separate sample it removed one true crown and one extra. The original logged parcel supplied no geographically independent repeat of the same logging operation. [First benchmark](benchmark.json) · [Second benchmark](benchmark-r2.json)

R2 recalled 29/33 in closed forest, 28/42 on edges, 20/32 in groups and 2/2 isolated trees. The mixed edge by the sixteenth and the group by the sixth account for 19 of its 30 missed trees. At 3–8 m it found 6/15. On interpreter-labelled broadleaf it found 18/34, versus 58/68 conifers. In R1 the April conifer/broadleaf rule matched the interpreter on 94 held-out typed examples, which only measures already matched and typed crowns. The photos did not establish a publishable pine/spruce breakdown. [R2 measurements by plot and stratum](benchmark-r2.json) · [Type-rule sample](type-rule.json)

### Lower crowns and a third placement round

The second detector missed 30 of its 109 unseen trees. A follow-up used all 22 previously scored windows as calibration. They contain 339 trees on 18 primary holes. A candidate would need at least 306 matches while retaining 90% precision to justify freezing it and interpreting a fresh sample. [Study receipt](low-tree-feasibility.json)

| Combined calibration method | Matched | Extra | Missed | Precision | Recall |
| --- | ---: | ---: | ---: | ---: | ---: |
| Published individuals and stands | 154 | 107 | 185 | 59.0% | 45.4% |
| Locked R2 detector | 289 | 52 | 50 | 84.8% | 85.3% |
| Best balance after restoring photo-supported low laser tops | 289 | 51 | 50 | 85.0% | 85.3% |
| Best recall at 90% precision, across both searches | 240 | 24 | 99 | 90.9% | 70.8% |
| Highest recall in the native-photo fusion search | 293 | 89 | 46 | 76.7% | 86.4% |

The first search tested 1,648 selections across 16 typed, finer broadleaf and photo-refereed laser geometries. Its spectral classifier learned on other primary holes for each prediction. The second search tested 960 selections using 2,095 pretrained crown boxes from the native June RGB image. Both re-used the April 2021 canopy, measured relief displacement and the original 4 m matching rule. The best balanced result matched 35 of 47 trees at 3–8 m and 41 of 57 grouped trees. Eighteen of the 52 R2 extra crowns came from the two harvested plots. Another 17 came from two standing woods. A felling correction alone cannot account for those errors. [Source interpretations](reference-annotations-r2.json)

No selection met both thresholds. R1 and R2 keep their original held-out scores. The follow-up produced no third detector lock, newly scored geographic window, owner decision or publication. Two independent executions reproduced every photo box, both result summaries and the recorded hashes. [CPU replay](../../../../../tjustabuild/reference/low-tree-study/README.md)

### Newer canopy observations and stereo

Skogsstyrelsen’s four intersecting cells all date to April 2021. NASA’s 2025–26 passes add 92 finite 100 m canopy-height observations. Three segment centrelines cross parts of two reference plots. Their spatial support cannot distinguish individual stems. [Coverage, measured values and access](../../acquisition/current-canopy-coverage.json)

A five-model U-Net used native June RGB and near infrared. Across 1,200 settings its strongest result on the 339 spent reference crowns was 290 matched, 51 extra and 49 missed. Choosing a setting on the other 17 primary holes produced 286 matched, 50 extra and 53 missed. [Measurement and replay](multispectral-crown-feasibility.json)

National aerial camera previews covered all 22 plots in pairs. Each preview pixel represents about 3 m. Their best median absolute disagreement with the reference crown heights was 5.2 m. None of the 720 stereo and laser configurations reached either 90% requirement. The full 15 cm RGBI originals and orientation for strip 27, frames 3504, 3505 and 3506, are available by licence. These three frames cover every prior plot in stereo and provide an actionable source for a new calibration. [Frame IDs, coverage and terms](../../acquisition/stereo-canopy-sources.json) · [CPU replay](../../../../../tjustabuild/reference/stereo-tree-study/README.md)

### Repeat the measurement

The public JSON files include source and detector hashes. Native aerials, COPC and full rasters stay in the private cache. From the repository root, an authorized source machine can restore those inputs and reproduce either locked score.

```sh
node --env-file=.env tools/tree-pipeline.mjs --ground tjusta --stage acquire --fetch
node tools/tree-pipeline.mjs --ground tjusta --stage canopy
node tools/tree-pipeline.mjs --ground tjusta --stage verify
node tools/tree-pipeline.mjs --ground tjusta --stage verify --relief
node tools/tree-pipeline.mjs --ground tjusta --round r1 --stage benchmark --score
node tools/tree-pipeline.mjs --ground tjusta --round r1 --stage benchmark --gate
node tools/tree-pipeline.mjs --ground tjusta --round r2 --stage benchmark --score
node tools/tree-pipeline.mjs --ground tjusta --round r2 --stage benchmark --gate
```

Each gate exits 4 against its recorded result. Native review sheets can be regenerated with `--round r1 --stage reference --prepare --native` or `--round r2 --stage reference --prepare --native`. The two dated benchmark locks preserve the failed trials. A changed method needs fresh windows. A contemporary canopy elevation source or an independently benchmarked photo detector could address missing trees in a new sitting.

### Surveyed terrain

All six new bunker footprints fall entirely within April 2021 laser coverage according to the national bare-earth tile's per-area lineage. A June 2025 stereo surface model is catalogued. Tjusta's authorized raster requests returned 403, and passage over exposed sand would still have to be checked against stable surroundings. Sigtuna offers a survey-data service. Its exact coverage and a survey date after construction are unconfirmed. The bowl depths remain unresolved. [Six polygons and source digests](../../acquisition/bunker-survey.json)

The six first-fairway cut stations cover 16 m in each transect, sampled every half metre. The finest published RH2000 triangles differ from the native bilinear heights by at most 0.009 m. The 2–16 m light-mode patch spacings differ by at most 0.055 m. Maximum native change per half metre is 0.046 m. This distinguishes the mapping error in the horizontal edge from the gradual slope at the sampled positions. Camera LOD, lighting and vertical exaggeration need a separate device view. [All 198 samples](../../acquisition/fairway-height-sections.json)

```sh
node tools/measure-fairway-sections.mjs --config tjustabuild/mapping/trace-config.json --controls tjustabuild/mapping/fairway-edges.json --feature tjusta-fairway-01-1 --raw-root . --out output/h1-sections.json
```

### Release on the tree-by-tree check, 12 December 2026

What a golfer sees: the trees beside every hole are placed one by one from the laser scan
and the dated photographs, 14,019 of them inside the reviewed square where the ground
published before held 9,248. Woods further from play stand as before.

How it was decided. The fresh round r3 was opened once, on the owner's word, and did not
pass: 10 of 14 agreed canopy outlines hold where 13 are needed, and its 15 squares hold two
free-standing trees to score where the gate needs 30 (precision 0.4, recall 1). A second
fresh round could only have been drawn from ground with no doubts left on it, so it would
not have been a fair sample. Instead two blind readers read the trees beside play one by
one on the dated source sheets: 95.4% of the drawn trees beside play stand, and 98.2% of
the standing ones are drawn. The gate result stands as measured and is not relabelled.

The owner's decisions, all of 12 December 2026 and quoted in `course-workflows/tjusta/trees.json`:

- "Now do what you recommend!!!": release on the tree-by-tree check, with no new fresh round.
- "I confirm!": the 196 crowns judged cut since the laser and the 106 judged not to be trees
  stay out; the mix of conifers and leafy trees at the tees looks like Tjusta; the speed is
  acceptable as measured.
- "So do all this until you have merged and gotten this to cloudflare.": merge once the
  re-bake, the blind course review and the rehearsal are done.

The exception (`ownerExceptions`) names the round as scored and the one ground it releases,
`ace4e1e1`. That ground must draw no worse on the round's own squares than the round
recorded, and every accepted outline, opening and landmark must hold
(`tree-admission.mjs`, `verifyLaterGroundPlacements`).

Left open, and not hidden:

- 2,211 held laser crowns were read by nobody and stay undrawn (`review-checklist.json`,
  `holds-reviewed`). Where the audit read crowns held for the same reasons, about two in
  three of the "crown only" ones stood (66 of 102), and almost none of the wide, low or
  building ones (5 of 100). About 53 crown-only holds lie beside play and 508 in woodland.
- Two or three knoll trees typed conifer look broadleaf, and three tiny records typed
  broadleaf may be no tree.
- No phone was measured for speed.
- Low quality is two to three times heavier than the course published before on the wooded
  holes (hole 9 free view 6.1 to 16.4 ms on the owner's laptop). Whether it should thin a
  reviewed wood's fill is the owner's decision.

Published on 13 December 2026: the release check passes on the promoted ground
(`release.allowed`). The speed the owner confirmed was measured on open holes against a
like-for-like stage. Against the published course the wooded holes were two to three times
slower, because a reviewed wood's fill was drawn as the Hero model inside the corridor. It is
now drawn as the band's Full model there (hole 9 free view 11.5 ms before, 24.1 to 25.9 with
the fill as Hero, 17.7 now); see `release.finalGround.speedCorrection` and
[the fill tier](../../../../../docs/tree-fill-tier-2026-12-13.md).

The figures and their sources are in `woods-rule-development.json` (`release`, `freshSample`).

### The tree check, 13 December 2026

What a golfer sees: 19 more trees beside the holes, nearly all trees left standing after the
thinning in the logged wood west of the course and two by the new road in the east, and three
trees fewer where the 2025 photo shows them cut. 14,035 trees are placed one by one.

The owner, asked "Want me to run the tree check on Tjusta and add the trees it finds?",
answered "Tun the tree check!". The standard tree check
([the workflow](../../../../../docs/tree-placement-workflow.md#the-tree-check)) was read on the
published trees: 80 drawn trees beside play picked by seed and all 424 undecided held crowns
beside play, 504 coded sheets, two blind readers a sheet. It passed on its first reading
(`tree-check.json`):

- 95.4% of the drawn trees stand (62 of 65 settled; 77.5% if every unsettled sheet counted
  against the drawing);
- 99.1% of the standing trees are drawn (94.0% if every unsettled held crown stood);
- the readers agreed on 413 of 504 sheets.

What both readers found is entered in `hold-review.json` (295 verdicts, no conflict with an
earlier review): 3 drawn trees removed, 19 held crowns drawn, 273 held crowns recorded as
felled (they were not drawn before either). A shore bush held on mapped water keeps its rule,
and five held crowns of 22 to 23 m where a reader saw a small tree stay held for a person's
look. The rebuilt `candidates.csv` changes exactly those rows and is tied to the result
(`--confirm`). Shown that the owner's exception had to name the ground with these corrections,
the owner answered "Do that!": `ownerExceptions[r3].releasedGround` names ground 693bd8b1.
On the round's own scored plots that ground draws what the ground before it drew (2 matched,
4 extra, 0 missed; the pinned player scores are 2, 6 and 0).

The usage limit of the model the readers ran on stopped ten of them partway. Two had already
written complete files; the other eight readings were made again by fresh readers on another
model (batches 4, 6, 7, 8, 9 and 10), each file checked complete before the join.

Left open: 1,919 held laser crowns away from play were read by nobody (was 2,211).
