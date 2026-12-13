# Tree placement workflow for every golf ground

For setup, staged execution and release evidence, start with the
[course production workflow](course-production-workflow.md). Use this guide
for the detailed methods within those stages.

Updated 2026-11-08 (the improved method of the Johannesberg review). Use this for improving an existing course, adding a routing to an existing ground, or building a new ground. Start by copying the [course review template](templates/tree-placement-review.md). The [production guide](v2-course-runbook.md) still owns spatial, runtime and release contracts; the [mapping workflow](v2-course-mapping-workflow.md) owns general source acquisition and adoption.

Our recommended method is **LiDAR + RGB orthophotos + near-infrared imagery where available + visual review + an unseen evaluation sample**. Keep individual, play-relevant trees distinct from woodland represented by measured density. Keep the current tree assets while testing geography, then improve appearance separately.

This is the reusable quality process we want across the app. It now runs as a staged pipeline with an agent to drive it (next section), but it is not a claim that one detector is universally best, that every course has sufficient source data, or that a ground can be done in one command: its reference and review stages stop for a person, and its gates stop for the owner. lidR explicitly describes detection and segmentation as data-dependent; algorithm and canopy-model choices change the result. Select settings for each ground through a benchmark. [lidR method documentation](https://r-lidar.github.io/lidRbook/itd.html)

## The pipeline and the agent (November 2026)

The Johannesberg method is now one pipeline, run per ground and stage by stage:
[`tools/tree-pipeline.mjs`](../tools/tree-pipeline.mjs) (modules in
[`tools/tree-pipeline/`](../tools/tree-pipeline/)). Everything ground-specific
lives in `course-workflows/<ground>/trees.json`: the inner window, the laser
campaign and items, the orthophoto campaigns with their dates and the sun at
each flight, the baseline generation, the play-zone distance, the reference
rounds, the type-rule calibration, the pole-like hold and the owner's
exceptions and decisions. [Johannesberg's](../course-workflows/johannesberg/trees.json)
is the worked example. The agent
[`.claude/agents/tree-placement.md`](../.claude/agents/tree-placement.md) runs it on
a new course end to end, under the hard rules below, and stops for the owner.

```sh
node tools/tree-pipeline.mjs --list
node tools/tree-pipeline.mjs --init --ground <id>        # a trees.json full of TODOs
node tools/tree-pipeline.mjs --ground <id> --status
node --env-file=<repository .env> tools/tree-pipeline.mjs --ground <id> --stage acquire --fetch
node tools/tree-pipeline.mjs --ground <id> --stage <stage>
```

| Stage | Kind | What it does |
|---|---|---|
| `acquire` | network with `--fetch` | Lantmäteriet laser COPC and RGBI orthophotos into the ignored cache, verified against the pins; offline it re-verifies the cache. The source policy refuses anything else. |
| `canopy` | automatic | Pit-free 0.5 m CHM, return rasters, the 1 m published-method CHM; cloud ground against the published terrain. Stops on a terrain disagreement. |
| `detect` | automatic | A detector-neutral treetop census and strata (isolated, group, edge, closed; leaf-off type; near play) for choosing reference windows; warns when closed canopy dominates. |
| `verify` | automatic | Photo registration on open ground; the credential-free source inventory. |
| `woods` | automatic, optional | With `woods` in `trees.json`: the closed woods drawn by rule from the laser canopy and the newest leaf-on photo, and the ground logged since the scan marked uncertain. See [Dense woodland and recent clearing](#dense-woodland-and-recent-clearing). |
| `reference` | person | Interpretation panels for the declared windows, then the frozen reference and its lock. |
| `benchmark` | gate | Tuning on calibration windows only, the type rule, every method on every role, and the held-out gate. |
| `candidates` | automatic, then person | Locked detector, per-tree evidence, stable IDs, decisions, holds and residual rasters. Stops while felling-screened or pole-like crowns are unreviewed. |
| `review` | person and owner | Spot panels, the species spot check, screened-crown chips, `species-mix.json` and `review-checklist.json`. |
| `publish` | gate | Gate PASS or the owner's recorded exception, a closed checklist and unchanged receipts; then a staging root, never the live one. |

### Touching tree crowns

Run `review --only groups` after the candidates stage to list possible splits and merges across the ground. Each queue entry has one owner window. Run `review --only groups --bbox west,south,east,north` on a listed window. The clean and numbered sheets show the laser, the native leaf-off photo and the native leaf-on photo. Photo markers use the measured displacement for the height of each peak. The files stay in the private tree cache.

Generate all review windows from the same unedited detector run. Record a group only when the dated views establish a count. In the decision file, copy the window, source hashes and detector owner IDs from `peaks.json`. Set `keep` to the laser **cell** of each distinct tree, using the numbered peaks to find the cells. Include the observation that supports the decision. Unresolved pairs keep their existing placement. The candidates stage verifies the sources and partitions the existing footprint among the selected peaks. Positive surveyed landmarks retain their source, ID and measured footprint when the detector changes.

Use `candidates --population-root <staged-public> --group-review <decision-file>` to apply the decisions against the same registry the compiler will replace. Use the existing cache and review-directory options to keep development runs separate. Course Doctor replays the locked population on the fresh evaluation plots in both players at final admission. Tjusta’s first trial removed two extras on 230 development crowns. [Tjusta decisions](../geo_data/course-v2/tjusta/vegetation/review-2026-12-06/development-crown-group-merges.json)

For a measured width correction or a missed laser top, use the optional `fits` in the same file. Pin the laser patch and both dated photos. Record individual losses in the existing hold or felling review. Rebuild from `candidates.csv` without editing it. For private map checks, pass `--public-root <trial-public>` to `tools/bake-map-tree-placement.mjs` for both the bake and `--check`.

**Rules the pipeline enforces.**

- Lantmäteriet's laser and photos, and since 25 November 2026 (the owner's decision) also
  Lantmäteriet's surface model matched from aerial photos and Naturvårdsverket's tree-species
  map; never Skogsstyrelsen data. The laser places the trees: the other sources add to it.
  Credentials only through `node --env-file`, never printed. See [species](#species).
- Use free sources only. Sentinel-2 L2A can flag woodland change since the newest dated Lantmäteriet photo.
  Use the existing laser and dated course evidence for tree placement, dimensions, type,
  edges and uncertain ground. The satellite report has no role in scoring or admission.
- No GPU, browser or deep-learning step. One heavy process at a time.
- The held-out gate is fixed at 90% precision and recall on at least 30 unseen
  crowns. A failed gate stays failed; publication needs an owner exception in
  `trees.json` that pins the benchmark's SHA-256. A scored held-out sample is never
  tuned on again: a changed detector needs a new round and a new sample. On a round
  that judges woods as canopy, an exception accepts failed outlines only when it
  restates them (`measured.canopyOutlines: { passed, of }`, since 12 December): the
  release then needs that many outlines passing in every view and no fewer, and every
  opening and landmark still has to pass. An exception that restates none accepts none.
  An exception releases the ground its round scored. Where the trees were reviewed
  further after the round (held crowns read one by one, a surface corrected), the
  exception names the ground it releases and the record of what changed
  (`releasedGround: { groundManifest, changedSince, record }`, since 12 December). That
  ground's trees are no longer the frozen ones, so the replay cannot be byte for byte:
  instead the released trees and both players must draw no worse on the round's own
  plots than the pinned benchmark recorded for the players (as many matched, no more
  missed, no more extra). A ground no exception names is refused as before. Prefer
  scoring the round last; this is for a round whose ground beside play has since been
  read, where a new round could only be drawn from the easy ground that is left.
- Every stage writes a receipt with the hashes of what it read and wrote
  (`<reviewDir>/pipeline/`); publication refuses outputs changed since.
- Publication goes to a staging root. Adoption into `apps/golf/public`, the
  `production.json` pins and the re-bakes stay the owner-authorised promotion of the
  [course production workflow](course-production-workflow.md).

**Johannesberg reproduces.** From the cached laser and photos alone, written into
an empty cache, the stages rebuild review-2026-11-08 byte for byte: the canopy
rasters and point file, the photo registration, the reference panels and the
round-2 frozen reference, the type rule, the typed tune's selection (1,149
evaluations, the same trajectory), the benchmark results, `candidates.csv`
(`9bddbfc5…`) and the residual rasters (`4ffe2e5b…`, `c0c612bc…`) that
`production.json` pins, `unresolved.json`, the cached candidate records and the
spot panels. `candidates-summary.json` differs only in its elapsed time. The
computed record is
[`pipeline-reproduction.json`](../geo_data/course-v2/johannesberg/vegetation/review-2026-11-08/pipeline-reproduction.json).
The pilot scripts in `tools/johannesberg-tree-pilot/` stay as that review's dated
record (its detector locks pin their hashes); new grounds use the pipeline.

**Round 3 additions (2026-11-08).** `verify --relief` measures where each
orthophoto draws a crown top (relief displacement k per 64 m block; standard
orthophotos are rectified on the ground, and at Johannesberg a 20 m crown is drawn
5-15 m from its laser apex). `reference --prepare --native` draws the panels at the
photos' 0.16 m, moved onto the canopy. A `refined` round
([`tree-refine.mjs`](../tools/tree-pipeline/tree-refine.mjs)) keeps a typed round's
settings and takes back a suppressed top only on its own laser cone and apex and a
separate crown in the photo; the photo never places a tree. `benchmark --subtypes`
fits a pine/spruce rule on calibration conifers and publishes it only when held-out
conifers agree; a published call travels as a `species` column, a record subtype
under `object-registry-tree-species-v1`, and is drawn as that species. The pole-like hold is decided on compact native chips. A round the
owner has not decided can be staged for him with `publish --execute
--pending-owner` under a `pendingOwnerApprovals` record, never as an exception.

**Round 4 additions (2026-11-08).** An optional GPU stage, `photo-detect`
([`photo-detect.mjs`](../tools/tree-pipeline/photo-detect.mjs), configured by
`photoDetect` in trees.json), runs a learned crown detector (DeepForest, MIT) on the
presence photo through [`photo/crowns.py`](../tools/tree-pipeline/photo/crowns.py):
pretrained sources at several patch sizes (the patch's ground size sets the scale the
network sees), tiling-averaged sources, and fine-tuned sources that are cross-fitted on
the calibration windows. A `fused` round
([`photo-fusion.mjs`](../tools/tree-pipeline/photo-fusion.mjs)) keeps a refined lock and
takes back a suppressed laser top only when a photo crown, matched one to one in photo
space after the relief displacement, confirms it and the laser shows its own crown; the
photo never places a seed of its own. A round may declare its own tuning
(`photoDetect.tuning`): which sources, tuning on the scored whole-window detections, and a
precision floor.

**Round 4 (2026-11-08/09, published under the owner's answer "The best round go!").**
The fused detector (round 3 plus DeepForest crowns from the June 2025 photo confirming
suppressed laser tops) beat round 3 on two fresh samples:

- W1-W5 (132 crowns): P 0.935 / R 0.758, against round 3's 0.966 / 0.644. This missed
  the owner's 0.95 precision floor.
- X1-X5 (126 crowns): P 0.971 / R 0.810, against 0.976 / 0.643. Here it was chosen by
  the rule declared before scoring, ahead of a precision-tuned round 4b (0.978 / 0.714).

The gate is still not met (recall). Recall rises most in closed conifer stands; touching
broadleaves do not gain. Details: the review README's Round 4 and Round 4b.

**Round 5 additions (2026-11-09).** Two gaps, found from an owner report of missing
shore trees, each got its own fix.

- **Trees found but held.** Two fixes in the candidates and review stages:
  - The bank rule (`holds.bank`): a crown whose centroid lies over mapped water, a path,
    a road or a played surface gets a stem on its own crown's land side, when the
    presence photo shows vegetation. Inside a traced water outline, cells where the
    laser hit ground count as bank.
  - The hold review (`hold-review.json`; `--stage review --only holds` draws the chips):
    every crown held on a building or with no presence vegetation gets a verdict of
    bank, present, absent, not-tree or unclear.

  Buildings are never banked by rule: the pit-free CHM keeps roofs as canopy, and 82 of
  Johannesberg's 95 building holds were roofs.
- **Two trees drawn as one.** A `fused` round can extend an earlier fused lock
  (`photoDetect.tuning.<round>.extends`) with a width split. A crown too wide for one
  tree of its height takes back its own suppressed laser tops; typical(h) is fitted on
  calibration reference crowns. On Johannesberg's third sample (Y1-Y8) it raised
  recall 0.758 → 0.808. It missed the declared precision floor (0.890 < 0.95), mostly by
  splitting barn roofs, so it is not published.
- **New sample strata.** Samples now include shore and garden windows
  (`photo/window-scan-r5.mjs` measures the distance to mapped water and buildings).
- **Secondary score.** The decided candidates, what the app draws after the holds, are
  scored on the sample (`photo/score-candidates-r5.mjs`): round 4 with the fixes reaches
  P 0.978 / R 0.750 there.

**Round 6 (2026-11-09, published under the owner's exception).** The width split never
takes a top on a mapped building (`excludeBuildings`, `geometry.mjs` `buildingMask`;
fixed per round with `photoDetect.tuning.<round>.splitFixed`). On a fourth sample
(Z1-Z6) it found 4 more of 105 crowns than round 4 with the same extras, five of them
unsplit roofs. It missed the declared absolute 0.95 floor, which round 4 also missed, so
the owner accepted it. 32,915 trees are placed. As the app draws them, the score is
P 0.978 / R 0.829.

Declare a floor relative to the live round, or score the decided candidates: an absolute
floor rejects a round that is strictly better when the live one is below it too.

**Norrfällsviken, the second ground (2026-11-09; gate passed, published after the owner saw the screenshots).**
Norrfällsviken's laser is the leaf-on June 2025 scan, and its photos are June 2024 and May 2020. See the
[review README](../geo_data/course-v2/norrfallsviken/vegetation/review-2026-11-09/README.md).

- **One sample for the whole stack.** The sample was frozen first: 11 calibration windows and 6 held-out
  windows. Johannesberg's four steps (typed, refined, fused, split) were tuned in order on calibration
  only. The selection rule was declared, and all four locks were scored once on the held-out windows
  together. Rounds r2-r4 carry the sample verbatim.
- **The simplest detector passed.** The typed detector reached P 0.938 / R 0.938 on 112 held-out
  crowns, and the later steps added extras without finding more crowns. In a leaf-on scan of
  separate pines, the closed-stand limit of Johannesberg's April scan does not arise.
- **New options.**
  - `registration.highPassMetres` correlates detail only: a leaf-on laser's ground is too smooth for
    the raw correlation.
  - `registration.ownerAccepted` pins an owner-accepted direct shift below 30 patches.
  - `typeRule.broadleafMinimumPresenceShare`: a broadleaf call also needs a crown in leaf in the
    presence photo, since shaded pines are dark in both photos.
  - A `spot` verdict in hold-review.json removes a placed crown a spot check found not to be a tree.
  - `photo-detect` keeps an earlier record's unchanged crowns by default, because GPU training is not
    deterministic.
  - `record-laser-campaigns --window` makes a tree-window laser inventory without touching the
    ground's pin.
  - `photo/window-measure.mjs` measures proposed windows and scans for shore and garden windows.

**Still manual.** Choosing and interpreting reference windows; the felling, hold,
pole and species reviews on the photo chips; the owner's screenshots of the app
and frame-time measurements on his GPU; owner exceptions; and the promotion of a
staged root. The sun position of each photo flight is entered in the config, not
computed (`apps/golf/src/engine/solar.mjs` `solarPosition` gives it from the item's capture time).

## What Visby established

We are satisfied with the source-reviewed improvements and the reproducible comparison. We have **not** established accurate automatic placement of every tree or surveyed trunk positions.

The [second Visby pass](../geo_data/course-v2/visby/vegetation/pilot/round2/README.md) added 18 reviewed individuals to the first pilot, retained its 3,151 records, and left 11 further candidates unresolved. Its fresh evaluation had 64 scorable crowns. The new method and current Node detector both scored 66.7% F1; mean crown overlap increased from 51.5% to 57.3% on their respective matched subsets, while median centre disagreement worsened from 1.77 to 1.94 m. The 90% precision/recall target was missed. Production remains unchanged.

The subsequent [coverage and paired-accuracy audit](../geo_data/course-v2/visby/vegetation/pilot/coverage-audit/README.md) separates image availability from completed review. Recorded RGBI footprints cover the defined playing/practice corridor plus 30 m, but the first two passes' detailed review windows intersect only **26.4%** of it; even that is an upper bound on review opportunity, not completed inspection. At that checkpoint, hole 1 had no dedicated sample, 34 catalogue cases remained unresolved, and eight retained individual records were absent from exported renderer instances. On the **same 31 references matched by both detectors**, crown overlap improves from 51.8% to 59.3% and median centre disagreement from 1.71 to 1.32 m; p95 slightly worsens. This post-evaluation diagnostic does not change the failed detection gate or establish whole-course accuracy.

The [third Visby pass](../geo_data/course-v2/visby/vegetation/pilot/round3/README.md) adds **61 source-reviewed individuals**, retaining all 3,169 previous records, for **3,230 records / 3,222 rendered individuals**. It inspects 26 owned grid cells, including hole 1's full diagnostic corridor: **166,321 m² / 25.3%** of the whole corridor in this pass. Seven cells have no linked unresolved cases; 19 retain ambiguity after reconciling neighbouring and previous cases. This inspected-area measure must not be added to the older 26.4% sample-window measure. It rejects 12 structure detections, holds 11 ground-conflicting additions without clearing their prior stands, and provides a cross-pass issue index. The eight retained suppressed records remain unresolved after source/filter review. The frozen detector score and production default are unchanged.

The [full-facility Visby checkpoint](../geo_data/course-v2/visby/vegetation/pilot/round5/README.md) extends the completed fourth-pass corridor review to **1.237 km² in 156 cells**, including clubhouse, range, practice/service areas and connecting woodland. It adds **156 rendered individuals** over round four, for **3,524 records / 3,516 rendered individuals**. All editable facility area is inspected; protected evaluation leaves the full-area inspection measure at **95.17%**. The new full-facility representation audit retains **11,428 m² of unresolved height gaps** across 102 cells. These can include structures, overhang and inherited woodland-mask omissions, so they are not a missing-tree count. This distinction between completed review and incomplete representation is part of the reusable workflow.

The [focused sixth pass](../geo_data/course-v2/visby/vegetation/pilot/round6/README.md) inspects all **79 residual components at least 25 m²**: 6,915.5 m², about 60.5% of the prior unresolved gap area. It enlarges six existing crown estimates without moving bases, accounting for **183 m²** of additional height support. Six building patches explain another **720 m²**; this is an accounting correction, not added tree coverage. **10,525 m² remains unresolved.** The 27 distinct-crown patches conflicting with fairway/practice/path masks identify the next ground-geometry review; they are not 27 accepted new trees. Smaller residuals remain in the ledger. Tree counts and the frozen detector score are unchanged.

The [Visby closeout](../geo_data/course-v2/visby/vegetation/pilot/closeout/README.md) ends the bounded local pilot with the round-six placement unchanged. It audits all 27 distinct-crown ground conflicts and reinspects six clear examples. Each exception has a retained identity and a specific resolution dependency. All editable facility area was inspected, but ambiguous cells, incomplete tree representation and the failed detector gate remain explicit. No automatic next pass or production promotion follows from closing the pilot.

Reuse the process, evidence formats and checks. Do not copy Visby's dates, coverage, origin, annotation coordinates, tree IDs, species assumptions, detector settings or reported accuracy into another ground. Its scripts are a worked implementation requiring adaptation, not a generic course builder.

## What Johannesberg established (November 2026)

The [Johannesberg review of 2026-11-08](../geo_data/course-v2/johannesberg/vegetation/review-2026-11-08/README.md) is the first ground published by the improved method below, under explicit owner decisions. It used Lantmäteriet data only: the leaf-off laser of 2021-04-17, re-tiled into 2.5 km items, and RGBI orthophotos of 2021-04-18 and 2025-06-14.

**Accuracy on the new, unseen held-out sample.** This sample has 52 crowns on holes not used before, including a closed spruce stand and a closed mixed stand.

| Detector | Precision | Recall |
|---|---|---|
| Today's published population | 0.75 | 0.58 |
| Current 1 m detector | 1.00 | 0.44 |
| Round 2, type-aware (the one published) | 0.95 | 0.79 |

**The 90% gate was missed on closed stands only.** There, touching spruces share one maximum in a 1.8 pulse/m² leaf-off scan. The owner chose to publish anyway, and the exception is recorded.

**Round 3 (2026-11-08, accepted by the owner below the 90% target, as round 2 was).** A new unseen sample drawn from the strata near play (89 crowns: closed 50, edge 30, group 6, isolated 3) scores the photo-refereed refined detector at P 0.984, R 0.685 (round 2 0.984 / 0.674, round 1 0.971 / 0.764 on the same crowns). It gains on calibration (R 0.814 → 0.868, closed 42/56 → 48/56) and on the earlier held-out windows (0.844 → 0.878), but the new sample's misses are touching broadleaves, edge crowns and mid-height trees. The gate is not met; pine/spruce could not be measured reliably (held-out balanced accuracy 0.63) and is not published. Details: the review README's Round 3.

| Tree placement | Published trees (inner frontier) |
|---|---|
| Before: individual records | 2,458 |
| Before: stand trees, hashed into 4 m cells | 16,272 |
| After: one record per detected crown | 26,249 |
| After: stand top-up | residual canopy only (no crown claims it) |

**The improved method:**

1. **Pit-free canopy model at 0.5 m** (`pit-free-chm.mjs`).
   - Layers of returns above 0, 2, 5 … 30 m, each interpolated on the grid by quadrant inverse-distance weighting.
   - The per-cell maximum across layers, then a median pit pass.
   - Normalised by the cloud's own ground, checked against the published terrain: median 0.000 m, \|p95\| 0.10 m.
2. **Conifer/broadleaf map before detection** (`typeMapFromPhoto`). It comes from the leaf-off orthophoto nearest the laser date, where evergreen needles are vegetated and bare twigs are not.
3. **Type-aware treetops and crowns** (`detectTreesTyped`).
   - Each type gets its own smoothing, height-scaled window, minimum height (tested on the unsmoothed model) and saddle merge.
   - Crowns grow from all treetops at once (a priority-queue Dalponte). Tallest-first growth swallowed neighbours, and fixing that alone took recall from 0.47 to 0.90 on calibration.
4. **Per-tree evidence.**
   - Leaf-off return shares inside each crown.
   - April and June photo statistics in a disc widened by 0.3·h + 1 m for relief displacement.
   - A felling screen outside closed stands: own shadow in April, none in June. Every screened crown is reviewed (absent, structure, present or unclear).
   - Sparse leaf-off broadleaf recovery: laser position and height, confirmed by the June photo. Photo-only canopy is never placed.
5. **Type and play fields.**
   - Type confidence from a logistic fit on calibration crowns only; below 0.6 the type is unknown.
   - A broadleaf call also needs a clearly leafless April crown (Johannesberg: vegetated share below 0.2). In leaf-off April a conifer in a neighbour's shadow, or a narrow one whose disc takes in brown ground, reads as partly leafless. Unchecked, the logistic called 43–59% of the trees near holes 1 and 17 broadleaf, and the photos showed shaded or edge conifers in about a third of a 24-crown sample of those calls. Between the two calls the type is unknown and the runtime's own mix chooses. Spot-check the calls near play on the photos (`type-panels.mjs`) before publishing.
   - `play` is `near` within 90 m of any hole line or practice area (the app's zone A), else `woodland`.
6. **Decisions and stable identities.**
   - Decisions: retain, adjust, add, merge, remove, hold or not placed.
   - Identity: a current record within 1.5 m keeps its ID (a second pass extends this to 3 m). Previous-generation IDs are kept as lineage, and IDs are never reused.
7. **Publication.**
   - `compile-vegetation.mjs --reviewed <candidates.csv>` imports the decided table; it does not re-detect.
   - The residual stand field covers only the canopy no detected or recovered crown claims.
   - Tiles outside the reviewed scope keep their chunks byte for byte.
   - The production workflow's equivalent is `reviewMode: "reviewed-candidates-v1"`.
   - A surveyed tree the table retains (`surveyed-baseline`) must restate its record. The record is the baseline generation's, or, when the tree was surveyed after that generation was published, the one in the candidates stage's `surveyed-records.json`: pin it as `vegetation.reviewed.surveyed` (`--surveyed` on the command line). Tjusta's five surveyed trees on holes 1 to 3 came that way (12 December 2026); its baseline is the published generation, whose trees outside the reviewed square are kept.
8. **Runtime** (`v2-vegetation.mjs`). A typed record draws a species of its type. An unknown record and the stand field keep the course's rule (or the engine's conifer-led background), never a broadleaf fallback. `woodland` records are thinned by ID at low quality, at the stand field's keep share of 0.55.

**Reference protocol.**

- Windows are declared and frozen (hashes, matching rule, ambiguity boxes) before any detector under test runs.
- Tuning uses calibration windows only.
- A held-out sample whose scores have been seen is marked `used-holdout`, and a new unseen sample is frozen before the next round is scored.
- Results are reported stratified (isolated, group, edge, closed; conifer, broadleaf), alongside a paired comparison on the same references.

## Species

Placement is measured against a held-out sample; until 25 November 2026 species was not
measured at all. These steps measure it, and every one is scored before anything it says is drawn.

| Step | Tool | What it gives |
| --- | --- | --- |
| The species map | `tools/tree-pipeline/forest-species-map.py` | Naturvårdsverket's NMD2023 tree-species map (CC0), cut to every ground's 5 km square and kept in git: `geo_data/course-v2/<ground>/vegetation/nmd2023-tradslag.tif`, with its source record. Crown cover of pine, spruce, larch, ordinary and noble broadleaf, beech and oak in each 10 m forest cell. One pass of about 8 GB serves every ground. |
| The photo surfaces | `node --env-file=.env tools/tree-pipeline/surface-models.mjs --ground <id>` | Lantmäteriet's surface model matched from each photo flight (2025 leafy, 2021 leafless and so on), on the laser canopy's 0.5 m grid. Pinned in `acquisition/surface-models.json`. **The pipeline's account is refused this product (HTTP 403) until it is added on Lantmäteriet's Geotorget.** |
| Each tree's evidence | `tools/tree-pipeline/species-evidence.py --ground <id>` | For every placed tree and every reference crown: laser top and the spire of its top, the photo surfaces' tops and leafless/leafy fill (where fetched), the species map's shares, the distance to water. |
| Conifer or broadleaf | `tools/tree-pipeline/type-evaluation.mjs --ground <id> --write` | The rule in use against the species map and the photo surfaces, chosen on calibration windows and reported on evaluation windows of the reference crowns. |
| The truth | `species-sample.py`, the `species-reviewer` agent, `species-check-page.mjs` | 200 placed trees spread over type, zone and forest, split by 150 m blocks; each named blind by an agent from three panels (summer, summer infrared, leafless), then by the owner on a local page. The owner's word wins: `species-truth.json`. |
| Which species | `tools/tree-pipeline/species-evaluation.mjs --ground <id> --write` | Conifer or broadleaf, pine or spruce (published only through `SUBTYPE_PUBLICATION`), and which broadleaf the app should draw (birch, alder or oak), each against the stated mix it would replace. |
| Planted and felled | `tools/tree-pipeline/canopy-change.py --ground <id>` | Canopy that is new since the laser, or gone, where two photo flights agree. Needs the photo surfaces. |

**What Bro Hof showed (25 November 2026).** On the placed trees in the evaluation windows,
the rule in use types conifer or broadleaf at 0.705 balanced accuracy, counting its unknowns as
wrong; 20.5% of the drawn trees have no type. Filling only those with the species map's conifer
share gives 0.862, with 2 unknown of 260 instead of 73. The map alone is weaker (0.660): it
decides where the rule in use cannot, never over it. The map is not a species for one tree
(its own description says so for solitary trees and small patches).

The blind species look at 200 sample trees (`species-sample.json`, agent labels in
`species-truth.json`) named almost no species: 107 unknown, 69 broadleaves it could not name,
16 spruce, 7 pine and one oak. At about 9 pixels a metre the photos show no stems, catkins or
bark, so **beyond conifer or broadleaf, a tree's species cannot be read by eye from these
photos**, and pine or spruce only for a few. On the 42 evaluation trees it could type, the
combination again beat both parts (0.652 against 0.525 for the rule in use and 0.551 for the map:
small and provisional). Pine or spruce had 9 evaluation trees, short of the gate's 30, so nothing
is published. The reviewer also found about 25 circles on open ground, paths or water and one
tree felled since 2021: a placement check for the next round. What would move species further is
the photo surfaces (leafy against leafless, the spire of a top), which wait for the account, and
the owner's own knowledge of the course on the check page.

Next, in a round of its own with a bake: type the trees the rule in use leaves unknown from the
species map, and take each woodland area's pine and spruce shares from the map instead of the
default mix.

## 1. Define the ground, scope and baseline

Trees belong to the **physical ground**, not separately to each routing. List every course slug sharing that ground and include their playing and practice areas in exclusions, near-play refinement and review.

| Starting situation | Required starting point |
|---|---|
| Existing ground | Resolve the active root → course → ground manifests. Freeze that generation, records, stand fields, source hashes, assets, views and performance. Preserve accepted geometry and stable IDs. |
| New routing on an existing ground | Reuse the ground and its tree identities. Add the routing's playing surfaces to the shared review and exclusion geometry; inspect all affected routings. |
| Entirely new ground | Establish its identity, coordinate frame, terrain, playing geometry and registered routing/fallback through the production guide first. Current acquisition/compilation tools need a registered ground and an existing ground graph. Record an initial provisional or terrain-only checkpoint; do not invent an older tree census. |

Before changing anything, record the source and runtime authority, actual hole count, review ID, all affected slugs, and whether the task is a local pilot or an authorized release. Default to existing accessible data, agent-led source review, existing assets and an isolated local preview. A new source campaign or a later experiment gets a new review directory.

Capture matched overhead and tee views for **every actual hole**, plus close views of signature trees, narrow shot corridors, forest edges and known trouble spots. Freeze cameras, lighting, quality settings and the asset catalogue. Record the current population by placement source: individual records, stand representatives and legacy scatter.

### Make review coverage measurable

**Default to the full golf facility.** Freeze an explicit facility review polygon covering all routings, clubhouse/parking, driving range, practice areas, service buildings, connecting land and relevant woodland. Check a retained cartographic outline against dated imagery and the facility inventory; label it as a review extent unless a surveyed property boundary is actually available. Record the union of playing/practice surfaces plus 30 m as a separate refinement and priority layer, along with additional shot-critical areas/signature trees. The 30 m corridor is the minimum stand-refinement scope, not the limit of important tree placement. Record each denominator in square metres; shared holes/routings must not double-count physical area.

Track these separately:

| Coverage measure | What it establishes |
|---|---|
| Valid source footprints, by source/date | Evidence is available; this does not prove suitable density, alignment or visibility. |
| Reference/review-window intersection | Where detailed interpretation was possible; selected annotations do not certify every crown in a window. |
| Systematically inspected area | Where individuals, stands, gaps and exclusions were explicitly checked. Preserve reviewed negative/treeless areas too. |
| Accepted corrections and unresolved issues | What was decided, its evidence and what remains unknown. Counts are not an area-completeness measure. |
| Rendered-instance checks and matched views | Whether intended changes appear in the app; screenshots alone are not a tree inventory. |

Use a configurable review grid (100 m cells are a practical starting point), with overlapping source panels and unique cell ownership. Mark each cell `unreviewed`, `reviewed`, `ambiguous` or `no-data`, with review date, source references, reviewer and issue links. A reviewed cell may retain measured woodland interiors without inventing individual stems. Reserve evaluation cells before tuning and keep their evidence isolated from calibration.

Use the facility polygon to select cells; a minimap rectangle is only an orientation aid. Visby's minimap is the hole centre-line bounding box plus 90 m, so it can include unrelated land and does not establish full-facility coverage. Use a stable base grid for ownership and progress, then subdivide complex review work within it: distinct trees, woodland edges, paths, buildings and small gaps need closer inspection; dense woodland interiors and verified open grass can use larger treatment areas. This adaptive review effort must never silently remove low-priority cells from the coverage denominator.

Keep **scope**, **review history** and **vegetation treatment** separate in the viewer. A pink outline used to show newly reviewed area is never an individual-tree placement boundary. Show the complete cell frame, facility intersection and protected evaluation separately, with a clickable facility overview. Individual crowns may lie anywhere in the facility where source evidence supports them; full crown footprints can cross cell/review lines. Retain earlier placements outside the latest extension and make them visible in the same map.

Keep separate, inspectable geometry layers for **facility scope**, **grid cells**, **reviewed/uncertain areas**, **individual crown footprints**, **woodland treatment**, and **clearings/exclusions**. Clearly label every line in the review UI. Selecting a cell does not authorize filling it with trees. Dense woodland is populated only within measured, reviewed canopy/stand geometry; its generated bases are representatives, not surveyed stems. Distinct open-grown and play-, view-, facility- or path-relevant crowns should have individual records where the evidence supports identity, dimensions and a defensible base. Subtract accepted individual footprints from stand coverage. Record edge overhang separately from base eligibility.

Separate the owned review area from image context and the detector halo. Visby's third pass owns centres on half-open 100 m cells, displays 130 m source panels and detects with a 20 m halo; these dimensions serve different purposes. Keep full crown geometry across seams, but count each centre once. Compute inspected area from owned cells clipped to the scope and minus protected evaluation regions. Map imagery using its actual bounds, not the smaller ownership width. Record `inspected` separately from a passing `reviewed` status: an inspected cell with unresolved cases remains `ambiguous`.

Reconcile cell status against unresolved geometry from every pass and neighbouring cells, not only candidates whose centres belong to that cell. Link cross-boundary cases without counting them as separate trees. Native pixel counts can also round the displayed raster extent; use actual pixel-edge bounds for each layer and retain any difference from the nominal panel extent.

A corridor-only checkpoint must be explicitly named as such; never label it full-cell or full-facility mapping. Extending the scope requires a new polygon/denominator and reviews of the added portions, including cells partly inspected before. Carry forward existing individual IDs, stand decisions and unresolved cases.

Before claiming completion of a stated scope, account for **every cell**: all must be reviewed or explicitly listed as blocked by ambiguity/missing data. Blocked cells do not count as passed; report reviewed area, blocked area and unreviewed area separately. An all-hole screenshot set, a sample on each hole, or 100 reference crowns does not satisfy this coverage gate. Report exact union areas and per-hole status; overlapping diagnostic hole buffers must not be summed.

## 2. Inventory and qualify the source evidence

| Evidence | Main use | Limit to retain in the report |
|---|---|---|
| LiDAR point cloud and canopy-height model | Crown candidates, height, grouping, measured canopy, gaps and density | Sparse returns and seasonal coverage can hide or merge trees. A canopy centre is not a measured trunk. |
| RGB orthophoto | Crown interpretation, forest edges, clearings, paths and visible change | Image date matters; shadows and displaced treetops can mislead. |
| Near-infrared band / colour infrared | Supporting vegetation contrast and crown interpretation | Grass also responds; shadows, leaf-off conditions and radiometry prevent a universal tree threshold. |
| Older leaf-on imagery | Supporting crown shape and seasonal interpretation | Older evidence does not prove current presence, dimensions or a removal. |
| Accepted terrain | Normalization checks and final tree-base heights | Resolution and encoding precision do not establish survey accuracy. |
| Dated tree inventories, club photographs or surveys, when already available | Important tree identity, current condition, dimensions and stronger location evidence | Verify what was measured, its date and whether positions denote stems, crowns or approximate observations. |

For Swedish grounds, use existing Lantmäteriet access and the repository's acquisition adapters. Select campaigns that cover the full property and review surroundings; inspect capture metadata instead of assuming the newest catalogue item is locally suitable. Laserdata Skog's published nominal density is 1–2 points/m²; measure actual local density and completeness rather than applying that number to every tile. [Lantmäteriet product description](https://www2.lantmateriet.se/en/geodata/our-products/product-list/laser-data-download-forest/)

Record provider/item IDs, source URLs, hashes, actual capture date or known interval, coverage, native resolution, band identities, nodata rules, horizontal/vertical CRS, stated accuracy and applicable source terms. Keep download time separate from capture time. Reuse verified cached files; acquire missing coverage without overwriting an accepted snapshot. Keep raw bulk in a verified ignored cache or external working directory, and compact evidence in the ground's source ledger. Never store credentials in reports.

Use **SWEREF 99 TM (`EPSG:3006`) and RH2000 (`EPSG:5613`), compound `EPSG:5845`**, for this app's Swedish ground pipeline. Record the frame fingerprint and immutable origin. Check axis order, metres, image pixel edges versus centres, raster orientation, tile origins, seams, masks and transform residuals using stable ground-level features. Do not align sources using treetop centres. Standard orthophotos can displace elevated objects from their ground positions. [Lantmäteriet orthophoto explanation](https://www.lantmateriet.se/sv/geotorget-produktstod/fragor-och-svar/)

**Source gate:** unresolved systematic alignment errors, missing height support, uncertain vertical datum or incomplete coverage must be visible in a coverage map and addressed before claiming precise placement in the affected area. Valid areas may still proceed as a bounded local review. If infrared is unavailable, proceed with LiDAR + RGB and label the missing evidence; do not manufacture an IR band from RGB. If LiDAR is unavailable, do not silently substitute a surveyed-looking individual-tree layer from image colours.

## 3. Prepare consistent review layers

Build or reuse canopy height, source-ground, return-density and validity rasters. Check cloud-derived ground against the accepted terrain and document the normalization method. Tree bases must ultimately sample the exact terrain generation used by the app, even if canopy normalization uses the cloud's own ground returns.

Produce co-registered RGB, false-colour infrared, vegetation-contrast and LiDAR-height panels plus campaign/coverage overlays. Verify band meaning in metadata before choosing channel order. A ratio such as `(NIR − red) / (NIR + red)` from delivered image values is a **review contrast**, not automatically calibrated reflectance/NDVI; guard zero denominators and nodata. Retain optional RGBI reading without changing existing RGB callers.

Use a common input extent, resolution and validity mask when comparing detectors. A 1 m canopy grid is a starting point for the existing pipeline, not proof of one-metre location accuracy. Raster upsampling cannot create new height observations. Use overlap around processing tiles sufficient for the largest detection/growth window, then apply deterministic ownership at seams. Validate sparse crowns, missing cells and neighbouring tile results before a full run.

## 4. Freeze a reference sample and benchmark detection

Create at least **100 clearly interpretable reference crowns per ground**, distributed across isolated trees, small groups, woodland edges, crown sizes and the source conditions actually present. Record ambiguous crowns separately and include representative clearings and forest-edge segments. A reference is an interpreted crown centre/outline unless an independent stem survey exists.

Include small/young trees, conifer/broadleaf forms where interpretable, joined crowns, shadow, leaf-on/leaf-off differences and campaign seams. Record trees excluded by the detector's minimum-height rule as a separate class: for example, a 3 m cutoff must not silently turn a young tree into a correct negative. Report source support and detection results by height/size class; if height is indeterminate, retain the ambiguity instead of forcing it into the score.

Reserve at least **30 scorable crowns in spatially separate evaluation areas**, normally on two or more holes. Use the routing's actual hole count and distribution; holes 9 and 16 are not universal holdouts. Keep whole crown groups and adjacent windows together rather than randomly splitting neighbouring trees. Declare review/scoring polygons, ambiguity masks and the matching rule before looking at predictions. Freeze their hashes and the annotation time.

Compare the current Node detector with real lidR Dalponte and Silva implementations on the same inputs. Pin executable/package versions, algorithm code, source hashes and parameters. Tune only in calibration areas. Record window **diameter versus radius** explicitly; smoothing, minimum height and maximum crown extent can all change which trees are detected. Optional sparse-canopy recovery, image-assisted segmentation or point-cloud methods must earn their place in this comparison.

Rank calibration results by detection F1, then crown-boundary agreement, then centre disagreement. Freeze the selection before scoring evaluation areas. Report TP, extra/missed crowns, precision, recall, F1, crown IoU, median/p95 centre disagreement, and forest-edge/gap disagreement. Use one-to-one matching; the Visby default is 4 m, declared in advance and assessed against the new ground's uncertainty. A round also declares how trees are paired (`matchingRule.pairing`): `nearest-first`, the rule of every round to December 2026, or `most-pairs`, which Tjusta's owner adopted on 7 December 2026 for rounds marked after it ([the two rules](../tools/tree-pipeline/pairing.mjs)). Apply a zone such as the ground beside play after pairing (`scoreWindows` `counted`), never by filtering the trees first. Also inspect important misses and false positives individually. Report stratified results so a strong isolated-tree score cannot conceal poor woodland edges.

Report geometry metrics both on each method's full matched subset and on the **intersection of reference IDs matched by baseline and candidate**, retaining the IDs and per-crown measurements. This paired comparison makes a centre/boundary improvement easier to interpret when methods detect different trees; it must accompany full detection counts, since it omits misses. Predeclare this comparison for future experiments. An added post-evaluation diagnostic must be labelled as such and must not retrospectively choose the winner.

Measure forest boundaries in **both directions**, reference to predicted occupancy and predicted to reference, with declared sampling, mean/p95 distances and separate omission/commission areas. Score reviewed clearings by false occupied area, gap size and whether important openings remain connected. Two favourable edge segments or a one-way distance can miss extra forest and closed gaps. Keep individual-crown occupancy, stand coverage and rendered bases distinguishable in these checks.

**Benchmark gate:** the pilot target is at least 90% precision and recall for clearly distinguishable reference crowns, with better boundary/centre agreement than the baseline. Record counts, sample selection and metric uncertainty; a small purposive sample is not a course-wide accuracy certificate. Metric tolerances must be chosen before evaluation, not relaxed after seeing failures. If targets are missed, retain the accepted baseline/default and use candidates only for explicit local review. Do not infer that a named algorithm, more trees, or more detail is automatically better.

Include uncertainty intervals with their assumptions. Binomial intervals may describe the sample but do not account for spatially clustered, purposively selected crowns; use spatial blocks if making broader statistical comparisons. The minimum 30 held-out crowns is a starting sample requirement, not proof of 90% accuracy throughout a ground.

Let observed errors determine the next experiment. For merged/missed crowns, test canopy-model construction and smoothing, multi-scale height-dependent treetop windows, or point-cloud treetop detection on the same calibration evidence. Pin normalization, masks and height thresholds as well as segmentation settings. lidR documents both point-cloud and canopy-model approaches and their dependence on input quality. A finer raster or a more complex model is a candidate to benchmark, not an automatic improvement. [lidR detection and segmentation](https://r-lidar.github.io/lidRbook/itd.html)

Editing against a reference is source conformance, not a new held-out accuracy measurement. Preserve evaluation areas for future checks where possible. If evaluation annotations inform later edits or tuning, label that sample as used and create a genuinely unseen sample before claiming a new independent evaluation.

## 5. Make explicit placement decisions

Review play-relevant candidates over RGB, infrared where available, height, actual return support, existing individuals and playing geometry. Prioritize trees that shape a tee shot, landing area, green approach, recognizable silhouette or narrow woodland opening.

| Decision | Required evidence and action |
|---|---|
| Retain | An existing record represents the crown; preserve identity and accepted geometry. |
| Add / promote from stand | Distinguishable crown with defensible LiDAR height and source-relative position. Assign a stable ID and remove its footprint from stand eligibility. |
| Adjust | Explicit positional, height or crown-size evidence; retain the existing ID and before/after values. Do not move a tree merely to match an image centre. |
| Merge / split | Inspect actual source support and existing identity. Record lineage and retired/reserved IDs; never renumber the whole ground or reuse a removed ID. |
| Remove | Dated, corroborated evidence of absence/removal, accounting for visibility and source-date differences. A missing detection, empty query or low IR response is insufficient. |
| Hold | Ambiguous tree/shrub identity, joined crowns, clipped coverage, conflicting dates, unsupported height or uncertain base. Keep the reason and next useful evidence; do not invent a location. |

An image-only apparent new tree without defensible height support stays unresolved. Crown overhang and base position are separate claims: canopy above a fairway does not prove a trunk in the fairway. If the renderer's ground exclusion suppresses a proposed tree, inspect source and surface geometry; do not move it sideways merely to make it render. Correct an exclusion only with evidence. Any held overhang mask must itself be a documented decision, not an unrecorded clearing.

The offline correction catalogue must contain stable ID/lineage, source references/hashes/dates, crown geometry and CRS, position semantics, height support, before/after values, decision, reason, reviewer kind, uncertainty and unresolved status. Export a QGIS-compatible layer. Confidence settings are judgements unless calibrated; the existing 1.5 m floor is not measured accuracy. Never turn an unknown capture date into an invented exact date. If a runtime field requires a single date, record any compatibility bound explicitly in the catalogue.

Maintain one issue index across review passes, referencing the immutable source catalogues. Give each issue a stable ID, geometry, affected holes, play impact, reason, required next evidence, status and related record/crown IDs. Reconcile repeated observations before counting unique unresolved trees. Track ambiguous source crowns and runtime-suppressed registry records separately: neither automatically proves a missing real tree. Resolve source-supported high-impact cases first; preserve unresolved history rather than silently dropping it in a new pass.

Review height-supported candidates for buildings and other structures as well as vegetation. Height alone does not establish a tree; Visby's third pass rejected roof and lighthouse detections using the source panels. When two detections describe one crown, preserve both source IDs, union their supported geometry, and recompute dimensions/centre from unique LiDAR cells. Do not average image centres or double-count overlapping height samples. A defensible crown merge can still remain held if its inferred base conflicts with the ground.

Agent-led review is valid evidence of agent review. Do not relabel it as a survey, independent club confirmation or human visual approval. Follow the production guide's applicable independent-control and human-review gates, together with any explicit owner-authorized review policy. Local source review can proceed without waiting for a new approval request.

## 6. Build individuals, stands and asset dimensions together

Publish distinguishable, play-relevant crowns as individual records. Keep dense woodland interiors as **measured stand coverage/density/height**, with representative rendering rather than a claimed tree census. Preserve clearings, narrow gaps, woodland fingers and important edge trees.

Use **1 m stand fields on tiles intersecting playing/practice surfaces and their 30 m surroundings**, starting with the union across all routings. Keep **4 m fields elsewhere** unless a documented source/performance case warrants another choice. The 30 m rule controls stand resolution; it does **not** replace the larger gameplay truth zones in the production guide. A tile intersecting the corridor may be refined in full for format simplicity.

Subtract all individual-crown footprints and reviewed gaps from stand eligibility, including across tile seams. Keep semantic exclusions for played surfaces, water, buildings and infrastructure. When refining an existing field, preserve its conservative eligibility unless evidence explicitly justifies expansion; a finer grid alone does not recover canopy the old mask omitted. For incremental edits, retain unaffected records and stand cells instead of replanting the whole ground. Remove legacy scatter ownership inside authoritative v2 coverage.

For a proposed addition, subtract its footprint only after accepting the individual for the runtime generation. A held base does not authorize a clearing: rebuild from the prior field and retain its stand coverage unless a separate reviewed decision justifies removal. Keep reserved IDs in the offline catalogue so they cannot be reused accidentally. Verify all accepted additions in actual rendered instances before reporting their count.

Audit that inherited eligibility explicitly. Overlay measured residual canopy with current individual footprints, stand coverage and the exclusion reason, then inspect uncovered components and narrow woodland fingers. Distinguish crown overhang, real gaps, source noise, old coarse-mask omissions and incorrect surface geometry. Propose a local mask correction only where evidence supports it; do not globally relax exclusions or fill every LiDAR/IR patch. Inspect retained individuals suppressed at runtime through the same source/exclusion overlay.

Run a **full-facility representation audit**, including areas outside the latest review extension: on the native aligned height grid, identify supported canopy-height pixels outside both published individual footprints and eligible measured stand cells. Exclude suppressed individuals from representation. Preserve unknown-height pixels separately; a missing return is not evidence of open ground. Compare before/after using the identical scope, threshold and lattice. This diagnostic includes roofs and overhang, so it is not a missing-tree count, crown recall or surveyed accuracy.

Account spatially for every gap, including small components. Explicit source-reviewed structure geometry may explain its overlapping part; protected evaluation stays protected; remaining editable gaps stay unresolved, linked to their owner cells and previous issues. Grouping small gaps by cell is acceptable if their actual geometry and area are retained. Raster-centre counts and exact polygon-clipped areas can differ at boundary pixels; record both conventions. Never mark a gap resolved merely because its surrounding cell was inspected. Export individual footprints, measured woodland coverage and unresolved gap geometry as separate QGIS-compatible layers. A completed cell-review ledger can coexist with incomplete tree representation.

For a focused residual pass, predeclare the component priority/size threshold and the area it covers. Inspect RGB, CIR, seasonal context, height, current representation and the reason for exclusion together. Record structures, distinguishable missing crowns, connected woodland edges, overhang, subtraction fringes, retained suppressed records and protected edges separately. A narrow ring around an existing footprint is not automatically another tree. Preserve smaller components and unaccepted portions of mixed patches. Update older issues by exact subgeometry, with lineage; inspecting part of a cell does not close all its issues.

Do not treat a broad fairway or practice-area polygon as proof that no tree exists there. When a clearly visible, height-supported crown conflicts with it, record the actual runtime surface probes and review the ground boundary's source and reliability. Correct a boundary only where evidence supports the ground beneath the crown; otherwise retain the conflict. Do not shift the record to an eligible pixel, globally relax exclusions or equate an overhead canopy with a surveyed trunk (the player's own seat for a leaning crown is described under "Measured trees in the player" below). This check can be more useful than running another detector over the same cells.

Separate **boundary errors**, **exclusion-policy conflicts**, and **uncertain bases**. A real tree can stand in correctly mapped mown grass; canopy alone does not justify carving a tree-shaped hole in that surface. A diagnostic point outside a fairway may still be rejected by its runtime margin. Record the source polygon identifier, inside/outside distance, actual atlas/analytic probe, and provenance separately. A residual-gap centroid is not an approved tree position, and a classifier's hole identifier may not establish ownership. If resolution requires changing the treatment of source-reviewed individuals on grass, scope and validate that runtime change explicitly, preserving hard-surface exclusions, source trust, duplicate prevention and the distinct rules for procedural woodland. Do not disguise a runtime-policy change as a ground-boundary correction.

For crown-size corrections, preserve the ID, base, height, heading and unaffected fields. Associate only the unambiguous height-supported crown portion; keep neighbouring crowns separate. Record the irregular source footprint and the approximate equivalent radius used by the current asset. Subtract the accepted extension from stand eligibility, then verify the changed width in actual rendered transforms and matched low-angle views. Report additional represented canopy separately from area explained as buildings, and report neither as improved detection precision without a new independent evaluation.

Trace suppression through every stage: source record → vegetation plan → drawn instance. Check analytic playing geometry, the actual sampled ground atlas, later green/tee aprons and post-planning facility filters. An analytic point can look eligible while the atlas excludes it; a planned tree can disappear at the facility filter. Record actual probes and label inferred filter attribution as inference unless the renderer reports the rejection directly. Crown evidence above a bunker or roof does not establish a safe stem base, and a record's position stays the laser's: never move a record into nearby open space merely to make it render.

**Measured trees in the player (owner, 7 December: "if we have a clear tree standing there, we need to have that tree!").** The runtime rule for a tree whose own position was measured (`isMeasuredTree`: laser, hand trace or survey) is scoped and validated as the paragraph above asks:

- **No margin.** The 13 m apron round greens and 7 m round tees is for trees a rule placed (stand fill, the lattice). A measured tree is judged by the course's exact surfaces, in both views. On Tjusta it had removed twenty clear trees on rough, among them the 9 m tree beside hole 6's left bunker, 11.4 m from the green.
- **Where the trunk stands** (`measuredTrunkSpot` and `trunkGround` in `v2-vegetation.mjs`). The laser's position is the crown's centre, not the stem, so the ground under it is read in three kinds:
  - *Open* ground (rough, woods, fields): the tree stands where measured.
  - *Kept* ground, which the course keeps but where a tree can stand: a fairway, the semi-rough, the fringe, a path, a gravel or asphalt yard, a waste area, grass the photo shows mown. Real trees stand there: the pair on Tjusta 1's fairway, the trees in Bro Hof's gravel car park, six beside Bro Hof Castle 14's tee. The fringe and the semi-rough are bands the game draws round the traced surfaces (3.2 m round a green, 2.2 m round a tee, 4.5 m round a fairway), not traced cuts. When open ground lies within the tree's reach, its crown leans over from there, and the trunk stands there. Otherwise the tree stands where measured.
  - *Never*: a traced green, tee or bunker. The trunk stands on the nearest open ground within reach, else the nearest kept ground, else nowhere, and the draw proof lists the tree for a look at its evidence or the outline.

  The reach is the record's stated accuracy or half its crown's radius, at most 3 m. The crown keeps the laser's size, and the record keeps the laser's position. In Spela a tree on the fairway is an obstacle like any other: the trunk turns the ball back, and the crown slows and scatters it.
- **Both views agree.** The map takes each seat from the same baked record as its omissions (`models/map-tree-placement/<slug>.json`, `seats`). A tree that stands where measured on kept ground is a seat on its own spot, since the map's own rule keeps trees off its fairway rings and mown ground. `bake-map-tree-placement.mjs --check` fails when the record is stale.

On 7 December this stood 32 trunks on Tjusta's staged build and 202 on Bro Hof's two courses (184 of them over gravel or asphalt), moved 0.25-2 m (139 of the 234 by 0.5 m or less), with both views equal and every landmark as before. The evening's kinds of ground then drew every measured tree beside Bro Hof Castle's holes (34 had been left out) and all but one beside Stadium's (4 had been): 134 and 68 trunks beside the ground they lean over, and 47 and 44 where measured on kept ground, the 43 trees in the gravel car park among them. On Tjusta only three laser crowns lie on a fairway (hole 1's pair and hole 2's tree, all surveyed) and none on a green, tee or bunker. Two laser crowns inside Bro Hof's putting course (7,400 m², 144 by 110 m) stayed refused, and two more stood on its lawn. The outline was right: the putting course was built after the laser was flown, and the trees were felled for it. Bro Hof's tree round r1c decides fourteen felled trees there from both photos ([its review](../geo_data/course-v2/bro-hof/vegetation/review-2026-11-24/README.md)). A refused measured tree can be a felled one: look at both photos before blaming the outline or the rule. A crown held in the pipeline (a building, a felling screen, a disagreeing photo) is still decided by its review, never by this rule.

Preserve the existing runtime object and stand chunk formats. Store detailed decisions and irregular crown geometry offline; compile only compatible placement/dimension fields to the app. Sample every base from the published terrain, preserve stable headings/variation seeds, and verify asset pivot, height and crown-radius scaling in actual rendered instances. Never jitter a measured position for visual variety.

Use the current species/type asset families first. Match height, crown width, spacing and group structure before commissioning new meshes. Where species is uncertain, label the asset choice as a visual/type default. Use identifiable dated photographs or stronger inventory evidence for signature-tree appearance; RGBI alone is not a botanical inventory. Changing assets is a separate visual comparison with its own LOD, shadow, wind and low-quality checks.

When a course supplies a tree selection rule in its scenery module, keep `SPECIES_RULES` and `speciesCount` in `map-trees.mjs` in sync. Include the course in the existing comparison in `map.test.mjs`. The placement check uses the map rule for both draws, so it can miss a difference in tree shape. Check one clearly visible group from the same camera in both players.

## 7. Compile an isolated comparison and verify the result

Compile into a new staging public root with the frozen terrain/surface/routing dependencies, root/catalogue and matching source evidence. Existing commands that default to `apps/golf/public` are publication commands, not preview commands. Do not run them against production during a local pilot. Shared-ground changes must re-emit every affected routing against the same ground generation.

Regenerate **startup packages for the new graph**; stale startup catalogues can cause hundreds of fallback requests despite valid chunk geometry. Use identical app build, assets and render settings for the comparison. Record the exact roots and source hashes; retain rollback bytes.

| Check | Evidence required |
|---|---|
| Data integrity | Band and nodata handling, coordinate/pixel conventions, density, campaign seams, stable IDs, deterministic rebuild, correct tile ownership and retained unaffected records. |
| Review coverage | Frozen scope/denominators; per-source valid area; reviewed, ambiguous, no-data and unreviewed cell areas; all-hole status and explicit incomplete regions. |
| Placement | Every accepted addition visible in actual exported instances; correctly grounded bases; no stand bases in individual footprints; no unintended bases in reviewed clearings or excluded surfaces; no legacy duplicate ownership. |
| Visuals | Matched overhead/tee views for every hole, plus close and grazing-angle views of important changes. Inspect real WebGPU and WebGL backends, low-quality mode, silhouettes and crown overhang separately from bases. |
| Performance | Same device/browser, viewport, scene, quality and assets; at least three interleaved runs per comparison/backend. Record startup, median/p95 frames, vegetation planning, requests, bytes and relevant memory/draw budgets. Run captures/profile serially and avoid competing workloads. Investigate changes above 10%; retain the original observation and any follow-up. |
| Integration | All shared routings, course/hole switching, object/stand streaming, startup generation, caching, offline reopening and rollback as required by the production guide. A local screenshot pass is not a production release pass. |

Use tolerances that account for diagnostic rounding and intentional asset-base offsets. For example, Visby's diagnostic included 0.25 m trunk burial; verify the current renderer before applying that correction elsewhere. Grounding consistency is not surveyed terrain accuracy.

**Completion status must be specific:**

| Status | Meaning |
|---|---|
| Source-reviewed local improvement | Bounded accepted edits have source and runtime checks; remaining gaps and detector failures are reported. |
| Local pilot closed with exceptions | The bounded delivery and its checks are complete. Exceptions remain open in the evidence ledger; no further automatic pass is scheduled. This is not a full-tree census or a release approval. |
| Detector target met on held-out sample | The frozen method passes the declared sample targets; this still does not establish every stem or every tree across the course. |
| Ready for release | The applicable source, review, runtime, performance and publication gates pass for the stated scope. Deployment follows the task's existing authorization and release process. |
| Surveyed stem accuracy | Only when independent stem measurements and measured residuals support that claim. |

We can be happy with a reviewed local improvement while keeping automatic rollout and survey-level claims open. If existing data repeatedly cannot resolve a play-critical tree, name the missing evidence. Further parameter tuning may not help; targeted club confirmation, newer imagery, denser LiDAR or a controlled survey are possible next steps, not assumed purchases or silently invented data.

### Stop a bounded pilot

Declare the final pass's selection and stop condition before extending work: for example, one review of a fixed set of important residuals. Close the local delivery when all selected cases have a disposition, accepted edits pass the applicable source/runtime checks, coverage and remaining gaps are accounted for, required regressions have been investigated, and the preview plus reproduction evidence is delivered. Retain failed accuracy/release gates explicitly; a delivered pilot may close even when these targets are missed. Do not label blocked cells as passed or imply that every tree was mapped.

Provide a short prioritized exception list linked to the complete issue ledger. For each exception, specify what would change the decision: source evidence, crown identity, a ground-boundary correction, or a separately scoped runtime fix. Keep uncertainty about real stems separate from known renderer suppression. Reopen only for a confirmed planting/removal, changed source campaign or ground geometry, a demonstrated defect, or a newly scoped integration/release task. Repeatedly processing the same unresolved evidence is not an automatic maintenance requirement.

If the final pass changes only review data and documentation, retain the existing runtime measurements after verifying the graph, application build, assets, records, stand fields and evidence hashes. State that those measurements are inherited. Do not claim fresh performance improvements or repeat expensive captures without a runtime change or an unresolved validation concern.

## 8. Keep a reusable evidence package and maintain it

Suggested per-ground layout (a documentation convention, not a new runtime schema):

```text
geo_data/course-v2/<ground-id>/vegetation/reviews/<review-id>/
  plan.md                    # completed review template and status
  source-inventory.json      # items, dates, hashes, coverage and tool versions
  baseline-lock.json         # root/ground/records/assets/camera identities
  coverage.geojson           # scope, source footprints and review-cell status
  coverage.json              # denominators, per-hole status and incomplete areas
  reference.geojson          # crown, clearing, edge and scoring-area annotations
  reference-lock.json         # freeze identity and calibration/evaluation split
  detector-lock.json          # code/tool versions, selected settings and inputs
  benchmark.json              # baseline/candidates, counts, metrics and limitations
  corrections.json           # offline decisions and uncertainty
  corrections.geojson        # source-relative review geometry
  issue-index.json           # reconciled unresolved cases across review passes
  validation.json            # data, runtime, screenshot and regression checks
  performance.json           # original measurements plus investigations
  README.md                  # findings, exact commands, preview and next work
```

Raw point clouds, rasters, source images, tool caches, generated graphs and screenshots belong in a verified ignored/external working directory. Link their checksums and reproduction instructions from the compact evidence. Existing Visby artifacts retain their original locations; do not move or overwrite them to fit this convention.

Maintain a coverage/status row for **each hole of each routing**: last source dates, reviewed region/area, individual/stand treatment, important unresolved trees, last visual check and accepted generation. Accepted-tree count alone does not measure completeness. Reopen affected areas when playing surfaces change, new planting/removal is confirmed, a new campaign arrives, an alignment issue appears or an asset change alters crown/base appearance. Preserve old decisions; review a difference, then evaluate on fresh samples if tuning has used the previous holdout.

The coverage and issue files above are an offline evidence convention, not implemented generic runtime schemas. Visby's [audit script](../tools/visby-tree-pilot/coverage_audit.py) reconstructs existing window coverage and detector diagnostics; it does not retrospectively mark cells reviewed or resolve issue identities. A new review must author those records from its actual inspection.

## Current tools: reuse boundaries

| Tool | Reusable capability | Adaptation or caution |
|---|---|---|
| [COPC canopy builder](../packages/course-geo/copc-reader/build-canopy.mjs) | `--ground`, `--out`, campaign/tile selection, density/height evidence; optional `--tight-grid` | Registered ground, pinned campaigns and active ground graph required. Resolves the current public graph. Use explicit evidence/output locations and sufficient halo; verify the lattice for the chosen ground. |
| [Detector v2](../packages/course-v2/vegetation/tree-detect-v2.mjs), [pit-free CHM](../packages/course-v2/vegetation/pit-free-chm.mjs) | Pit-free 0.5 m model, type map, type-aware treetops and simultaneous crown growth, matching and scores | Settings are per ground from a calibration benchmark; the Johannesberg lock is evidence, not a default. |
| [Tree pipeline](../tools/tree-pipeline.mjs) and its [agent](../.claude/agents/tree-placement.md) | The Johannesberg method per ground: acquisition, CHM, strata, registration, reference panels/freeze, benchmark and gate, type rule, candidates with IDs and holds, review material and checklist, staged publication | Ground constants live in `course-workflows/<ground>/trees.json`; every ground needs its own reference sample. Proven by reproducing Johannesberg; not yet run on a second ground. |
| [Johannesberg tree pilot](../tools/johannesberg-tree-pilot/) | The dated scripts of review-2026-11-08 | Kept as that review's record (its detector locks pin their hashes). Use the pipeline instead. |
| [Node vegetation compiler](../packages/course-v2/vegetation/compile-vegetation.mjs) | Ground geometry, candidates, previous registry/IDs, approvals and standard stand output; `--reviewed` imports a decided candidate table with residual-canopy stands | Current CLI reads the active public ground; stock stand generation is 4 m. It does not consume the pilot correction catalogue or automatically provide near-play 1 m refinement. Do not equate machine approval with visual or survey verification. Use repository-relative `--raster` paths on Windows because of the colon parser. |
| [Object compiler](../packages/course-v2/vegetation/object-compiler.mjs), [ground sampler](../packages/course-v2/vegetation/ground-sampler.mjs), [stand format](../packages/course-v2/stand-field.mjs) | Reusable library primitives for compatible records, terrain bases and variable-resolution fields | A reviewed ground adapter must supply validated decisions, coverage and cell geometry. |
| [Vegetation publisher](../packages/course-v2/vegetation/publish-vegetation.mjs) | `assembleVegetationGraph` library; CLI supports a staged `--public` tree and all shared routings | CLI default is the real public tree; staging must already contain the referenced graph/resources. Protect unrelated object classes when assembling object layers. |
| [Startup pack builder](../tools/build-startup-packs.mjs) | `publishStartupPacks(stagedPublicRoot)` | Run against the staged catalogue and matching graph, not an inherited startup manifest. |
| [RGBI acquisition](../visbybuild/mapping/lm_ortho.py) and [reader](../visbybuild/mapping/lm_ortho_read.py) | Verified acquisition and optional four-band reading, with existing RGB behaviour retained | Visby adapters: review plan validation, cache, frame conversion, band metadata and output paths before another ground uses them. |
| GDAL/Rasterio, QGIS, lidR/terra/sf | Offline rasters/transforms, manual GIS/source review, detection benchmarking and crown geometry | Pin versions per experiment. QGIS is a review option; a checked source-overlay viewer can serve agent-led review. Existing acquisition remains preferred over an unvalidated replacement. |
| [Visby pilot scripts](../tools/visby-tree-pilot/README.md) | Worked references for annotation, benchmark, correction catalogue, 1 m refinement, isolated graph, browser comparison and performance | Ground IDs, origin, scenes, capture list, source dates and paths are embedded. Parameterize/implement a new adapter and test it on the next ground; changing a directory name is insufficient. |
| [Vegetation browser baseline](../tools/vegetation-baseline.mjs) | Population, source ownership and visual diagnostics | Supply fresh report/shot paths and the appropriate v2 label. Current provenance lookup has slug/ground assumptions; independently resolve the active root, especially for a shared routing. |

A reusable description, reusable primitives and a parameterized pipeline (above) are in place. Its human review stages stay human. The next ground should run the pipeline with its own `trees.json`, exercising the same evidence gates. Do not copy the Visby compiler unchanged: its tree-only object assembly is not a general merge policy for grounds that already contain other object classes.

Before calling an adapter reusable, exercise it on a second ground with different bounds/hole count. Make ground/frame, source dates and bands, coverage, review/evaluation regions, thresholds, cache/staging paths and routing list explicit inputs. Fail on missing metadata or frame mismatch instead of falling back to Visby constants. Verify identity preservation, seams, exclusions and non-tree objects on that second ground; document any remaining manual steps.

## Reusable task brief

> Improve tree placement for ground `<ground-id>` and all its course slugs `<slugs>`. Read `docs/tree-placement-workflow.md`, `docs/v2-course-runbook.md`, `docs/v2-course-mapping-workflow.md` and the ground's latest handoff. Complete `docs/templates/tree-placement-review.md` in a new review directory. Preserve the accepted generation, terrain, user changes, assets and stable IDs. Freeze review scopes and a cell-based coverage ledger; separate source availability, sample windows and completed inspection. Inventory verified LiDAR, RGB/IR and seasonal sources; check dates, coverage, density, alignment and datum. Freeze at least 100 interpretable reference crowns with at least 30 spatially separate evaluation crowns. Benchmark and freeze settings on calibration areas only; report full detection counts, paired geometry metrics and bidirectional edge/gap checks. Review play-relevant individuals and gaps, audit inherited exclusions, retain measured woodland interiors, refine near-play stands to 1 m where justified, and prevent duplicate ownership. Use existing object/stand formats through a ground-specific adapter; do not assume Visby scripts are generic. Deliver an isolated comparison, source map, all-hole matched views, WebGPU/WebGL/low-quality checks, performance measurements and an honest findings report. Reconcile unresolved cases across passes, report incomplete areas and retain the baseline/default if targets are missed. Implement only the authorized release scope; do not infer deployment from this local review request.

For a new ground, precede that brief with the production guide's [bootstrap workflow](v2-course-runbook.md#starting-without-an-existing-course-model). For an existing ground, begin from its exact accepted root and apply only the reviewed difference.

## Isolated crowns in the rough

Use the machine vegetation stage’s `candidates.json` and the registered float32 canopy raster with its sidecar. From the repository root, search the full near-play zone before selecting photographic controls.

```sh
node tools/tree-pipeline/find-isolated-crowns.mjs CANDIDATES.json RASTER.bin CAMPAIGN GROUND PUBLIC_DIR
node tools/tree-pipeline/measure-isolated-crowns.mjs SURVEY.json RASTER.bin
```

The first command reports isolated stand candidates, ordered by an omission in both players and proximity to a hole line. Supply a public directory with the matching map placement record and facility models. The shorter form without the final two arguments lists laser candidates alone. Compare at least two dated orthophotos, check the candidate centre and adjacent open ground, and resolve structures and neighbouring crowns. A tree drawn nearby can come from a stand. The second command reproduces the measured crown window from the original raster. A surveyed correction enters through the production vegetation profile. The quality gate checks individual trees one-to-one and also checks for stand instances on open controls in both modes.

For a new independent round, use `--population-root PUBLIC_DIR` with both `--stage benchmark --tune` and `--stage benchmark --score`. It freezes the ground manifest and both players’ actual placements across the declared plots and matching halo before scoring. The ordinary detector benchmark remains available. Promotion of a corrected population requires the exact staged ground, disjoint photographic controls, and at least 90% precision and recall in each player. [Tjusta source measurements](../geo_data/course-v2/tjusta/acquisition/isolated-crown-survey.json)

## Quick review of individual trees beside play

The existing `--stage review --only screens` sheets show pending decisions first, ordered by distance from the crown edge to the nearest playing line. A negative distance means the crown overlaps the line in plan. Use this to choose a view to check. Keep decisions keyed by coordinates, since the sheet order changes as reviews close.

When the screens hold hundreds of crowns, clear them in one sitting with two blind readers instead of one crown at a time. Draw each screened crown on one coded sheet (its own laser crown in the leaf-off and newest photos), shuffle both screens together with a few controls (trees a reading already found gone, and drawn slim trees with no hold), and give each batch to two readers who see only the sheets: not the game, not the key, not which screen a sheet came from, not each other. Write the rule down first: a verdict stands when both readers give it and at least one with medium or high confidence, and everything else, dead wood included, is entered as `unclear` and stays held. Enter the verdicts in `felling-review.json` (`absent`, `structure`, `present`, `unclear`) and `pole-review.json` (`tree`, `not-tree`, `unclear`) with each sheet's box, photo pins and laser patch pin; a verdict lifts only its own screen. At Tjusta on 12 December 2026 sixteen readers read 375 sheets and agreed on 338. Of 355 screened crowns 72 are trees, 34 are gone, 93 never were trees and 156 stay held; all eight known-gone controls were read gone and none of twelve drawn controls was read gone or as no tree. The candidate stage then ran to its end for the first time, with 66 more trees drawn. A verdict on one screened crown spends no ground: a later fresh sample may hold such a crown, as long as its windows are drawn by a rule that never reads the sheets or their verdicts.

After compiling a candidate, run Course Doctor against its public directory and matching tree cache. It uses the ground’s registered historical and recent photos and the segmented laser canopy already prepared by the pipeline.

```sh
node tools/course-doctor.mjs --ground GROUND --near-tree-review --public-root COMPILED_PUBLIC --cache TREE_CACHE
```

Use `--raw DIR` and `--review-dir DIR` when the source tiles or review records live outside the normal ground directories. Open the reported local `index.html`. Add `--base URL` to capture both native players from a running copy of that build. The browser verifies the ground manifest. The dated photos stay in the private cache.

The report starts with the ten highest-ranked unreviewed locations. It looks for a previously vegetated crown over possible open ground and two treetops sharing a single canopy shoulder in both flights. Nearby flags on the same routing share one view. The complete queue and trees with insufficient evidence are in `review.json`. Read the photos and the neighbouring crowns before making a change. Feed confirmed clearances into `hold-review.json` and confirmed joins into the candidates stage’s `--group-review` file. Review continuous forest using the stand procedure below.

To carry a reading forward, copy the site signature to the active round’s `near-tree-reviews` JSON file (`near-tree-reviews-r2.json` in round two). Set `groundId` and add an entry in `sites` keyed by that signature, with a `retained` or `unresolved` verdict and an explanatory `note`. Course Doctor reuses the reading only while the photographs, coverage, registration, laser patch, nearby draws and flagged locations still match. An unresolved reading counts as unresolved on every update. Release qualification uses independent plots.

## Dense woodland and recent clearing

### Woods drawn by rule (7 December 2026)

Dense forest is drawn by rule and judged as forest, by its cover, height and edge. It is no longer placed or counted tree by tree. Single trees outside dense forest are still traced and counted one by one. The owner decided this on 7 December 2026 after [a trial on Tjusta](../geo_data/course-v2/tjusta/vegetation/review-2026-12-06/woodland-outline-development.json); the 90% thresholds did not change.

`node tools/tree-pipeline.mjs --ground GROUND --stage woods` reads the laser canopy model and the newest leaf-on photo and writes two records for the round. It takes about 25 seconds for a 2 km ground, most of it hashing the photo pixels each patch pins.

| Term | Rule ([woods-rule.mjs](../tools/tree-pipeline/woods-rule.mjs)) |
|---|---|
| Closed | The laser's canopy covers at least `cover` of the measured cells within `windowHalfMetres`. |
| Standing | Closed, and at least `standing.share` of the photo's cells in the same window are canopy: green, or darker than `standing.shadowBelowOpenGround` of the photo's open ground. A closed wood from above is lit crowns and the shadow between them. |
| Wood | Standing ground more than `fringeMetres` inside the standing canopy's edge, at least `minimumAreaM2`. The fringe keeps its single trees. |
| Uncertain ground | Closed on the laser and not standing on the photo: logged or thinned since the scan. |

- **`woodland-review<suffix>.json`** is the woodland review `candidates` reads, with `purpose: "placement"`. Each wood is a `stand` polygon in a patch marked `drawnBy: "rule"`. Landmarks, surveyed trees, single trees a person confirmed and hand-read areas are cut out. The openings and unresolved strips of an earlier hand-read review (`woods.handRead`) are kept beside the rule's woods; its hand-drawn stands are not.
- **`uncertain-ground<suffix>.json`** holds the uncertain ground as polygons. Nothing reads it to draw: the trees there are drawn as before, less those the candidate stage's own photo checks hold. No free source says which of the rest survive tree by tree. On Tjusta two blind readers looked at 50 randomly chosen trees drawn on this ground (12 December 2026): of the ones they could settle, about four in five stand. A rule that held every tree whose own crown top had left the newest photo was tested on the same sample before it was adopted and would have dropped two living trees for each felled one (pale sunlit pine tops fall under the photo's vegetation contrast), so there is no such rule. Beside play, let two readers decide instead: [the top-loss review](#trees-beside-play-that-left-the-newest-photo).

Every setting of the rule is stated in the ground's `trees.json` (`woods.rule`), with `woods.chosenBy` saying what evidence fixed it. Fix the settings on ground whose status a person named and on a hand-drawn edge, never on a tree score. [Tjusta's record](../geo_data/course-v2/tjusta/vegetation/review-2026-12-06/woods-rule-development.json) shows the method: counting shadow as canopy was the only photo test that separated its standing sites from its logged plots, and the fringe is the one whose edge lies nearest the wood drawn by hand.

A round that uses the rule names itself in `woods.rounds` and declares three things in its reference windows before anything is marked:

1. `"uncertainGround": { "path", "sha256" }` pins the uncertain ground record. Its outline is drawn on the panels. A crown marked on it is matchable and never scored, as in an ambiguity box, and a drawn tree left over there is no extra. The reference lock records how many square metres of each plot it takes.
2. `matchingRule.woods`: how the forest the readers trace is judged.
   - `"as-canopy"` (the owner's decision of 7 December, evening, for every round marked after it): groups and forest edges are judged as the woods are. The readers trace the canopy in the round's woodland qualification (below), and the freeze takes every `stand` outline of it as the round's canopy. Each outline needs its whole edge traced (`completeCanopyOutline`) and the laser's height inside it (`independentHeight`). The qualification's limits may be tighter than 10 cover points, 4 m of edge and 2 m or 15% of height, never wider (`CANOPY_LIMITS`). A mark inside the canopy is not scored (zone `canopy`), and no drawn tree inside it is an extra, of either kind. Only the trees outside it are counted one by one, against the unchanged 90% thresholds. For Tjusta's next round, freeze `matchingRule.canopyPassFraction: 0.9` in the reference windows. At least 90% of the same distinct outlines must pass all three limits in the map, detailed and low-detail views on each routing. Missing measurements block qualification. Every opening and landmark must still pass. Earlier rounds without this field require every outline to pass. Its drawing is the crowns that reach the outline: a crown clear of it is a tree of its own, counted one by one. Its edge is its outline: a gap between crowns inside it is judged by the cover, never as edge, while a gap that opens past it and a glade it leaves out stay edges (`measureWoodland`). The annotations then carry no `standCores` of their own.
   - `"as-forest"` (the rule of 7 December, afternoon): a wood's drawn stand tree left over inside a stand core the readers traced is no extra, whichever way the population is counted. A stand tree outside every core is still an extra, and an identifiable tree a reader marks inside a core still needs a single tree of its own.
3. `matchingRule.pairing: "most-pairs"`, as every round marked since 7 December does.

Rule-drawn patches are not spent ground for the held-out sample, because nobody read the photo there. Admission accepts that only when the placement file is the `woods` stage's own output for the round, drawn by the rule `trees.json` states, and that rule is the one the windows pinned. Patches a person read stay spent. The independent readers still trace the forest outline and an opening inside the fresh windows (the qualification below), and both players' cover and height are measured there.

**A wood's height and crown radius.** Course Doctor compares the laser's 95th-percentile height with the 95th percentile of the trees whose crowns reach the outline, counting each tree once. On reviewed stand cells the compiler can fit crown radius to the ground's measured individual detector trees. The fit uses placed crowns at least 5 m tall with more than a single pixel of footprint. It fits a straight line up to the height at which crowns stop widening. The stand chunk carries the coefficients and radius limits. The game uses its cell's 95th-percentile height for both radius and planting density. Older fields retain their original planting.

**Regrowth since the laser.** Tjusta's `woods.regrowthReview` records dated hand-traced polygons on ground that was cut at the laser survey and wooded in the later photo. The woods stage verifies the laser, photo and displacement hashes against the source patch before adding the polygons to the uncertain-ground mask. The individual tree drawing is independent of this scoring mask. The whole inspected patch and matching margin are spent for a fresh test.

When a dated photo shows felling on previously wooded ground, a course can add a `logged-since-laser` review to `woods.handRead`, alongside its existing reviews. Trace only the cleared ground the sources establish. The woods stage verifies the source pins, clears the reviewed strip of stand placements and adds it to the same uncertain-ground mask.

Any ground with sparse-laser recovery can opt into `holds.singlePixelSparsePair` after testing it on its own practice plots. The two elevated returns must occupy a single native laser pixel and the leaf-on disc must fall below that ground's calibration crowns' medians for both infrared texture and dark-pixel share. A previously matched tree, a reviewed woodland area or a positive site review keeps its existing treatment. The held observation stays in the candidate ledger with its ID and source evidence. Tjusta enables this rule.

On a staged course, run `node tools/course-doctor.mjs --ground <ground> --woodland-review <development-outlines.json> --public-root <staged-public>`. For a fully traced outline, the report counts drawn edge cells beyond the tolerance on each side of the reference canopy and measures how far the crowns extend outside it within the plot. For inside errors, inspect gaps in the drawn cover. For outside errors, inspect the crown extent on the open side. Compare the dated photographs and the view from the affected tee or fairway before changing placement. Where the source only establishes part of a wood, record a partial review. Reserve the fresh independent outlines for qualification.

Replay the 22 spent Tjusta plots with `node tools/tree-pipeline/tjusta-canopy-development.mjs STAGED_DIRECTORY [OUTPUT_JSON] [CONTEXT_METRES] [FROZEN_SOURCE_DIRECTORY]`. To compare two placements using the same laser and scoring masks, pass the earlier staged directory as the last argument to both runs. The report also scores every complete outline listed in Tjusta's `canopy-development-set.json` in each view.

The scorer uses the frozen ambiguity boxes and typed player draws. It traces connected groups and measures canopy edges with surrounding laser and player geometry. Cover uses the observed cells in each 20 m block of the original window. The dated uncertain-ground mask excludes cells from cover and edge measurements. A boundary against uncertain ground supplies no observed woodland edge. A plot with no measurable edge stays unresolved. The output also counts all previously scored marks outside the estimated canopy, including historical group marks that the laser proxy leaves outside.

### Compare complete canopy groups on any course

Use the same set of previously studied groups for both builds. Give the reader only dated, approved photo and laser panels. Freeze the outlines, height evidence and ambiguous areas before looking at the game. Keep partial edges, uncertain groups and groups without measured height in the review notes. Retain every complete measurable group in the comparison, including failures.

Run the following command twice, once against each private build. Use a separate output file for each run.

```sh
node tools/course-doctor.mjs --ground GROUND --canopy-development SET.json --public-root STAGE/public --laser-rasters STAGE/rasters --json
```

Use the [Tjusta development set](../geo_data/course-v2/tjusta/vegetation/review-2026-12-06/canopy-development-extended.json) as an example. Set `schemaVersion` to 1, `purpose` to `development` and `groundId` to the physical ground. Each entry in `outlines` gives the relative `source` file, its `sha256`, and the selected `features` by ID. Use the dated woodland patch format below with `completeCanopyOutline` and `independentHeight`. An optional `independentReading` pins a separate source reading. Use a new set file when expanding the comparison so the earlier set remains reproducible.

Read each routing separately. A group passes when map, detailed and low detail all meet the existing cover, two-way edge and height limits. The percentage of the outline covered by crowns is descriptive. The cover test uses mean absolute error across 20 m blocks. Compare the same set and ground hashes against the intended build. Omit `--json` for a short report. Use `--check` to flag **any** failed development group in a script. Release sampling and thresholds remain separate.

- Inspect the worst gaps and overhangs in both directions. Each location is a one-metre cell centre in EPSG:3006. Crown IDs refer to the nearest drawn rim, including ties. An individual outlier can exceed the limit even when the 95th percentile passes.
- With `--laser-rasters`, the report verifies the cached point bytes against `points.json` and scans them once. For gaps along the source edge, it looks within the edge tolerance, inside the photographed group and outside all submitted crown discs. It records the highest positive return and lists all returns of at least 3 m as easting, northing and height above ground. Check dates, source pins, neighbouring segments and the photo before interpreting them. A high return may be a branch. Omit this option when the raw cache is unavailable.
- For alignment checks, supply `planeMetres`, `displacementPerMetre` as east and north offsets, and `sensitivityMetres` as alternative heights in the patch's `reading`. The report shifts the photo trace by the nominal height minus the alternative height times the offsets. It keeps the laser and player geometry fixed and flags a clipped trace. Only the original reading counts.
- Confirm visibility at golfer height from the playing line. Match both cameras across builds. Hide just the candidate within one session, repeat and restore it to distinguish its effect from unrelated rendering changes. Keep source pixels and captures private. A local recovery stays local until other sites support a shared placement rule.

Read `alignmentSummary` alongside the nominal result. A stable group passes on every supplied plane in all modes. A sensitive group passes at the nominal height but fails at least one alternative. An incomplete comparison lacks an alternative or reaches the survey boundary. Nominal failures stay separate. Never replace the frozen alignment with the best one after viewing the results. Always report the sampled area and covered fraction for small plantings. A few occupied cells can satisfy the block tolerance while leaving much of the polygon uncovered.

### Compare trees near every playing line

Run this read-only check on a staged course. It reads the published routing, verifies the course, ground and routing hashes and compares both players with low detail. No photos or fresh sampling are needed.

```sh
node tools/course-doctor.mjs --ground GROUND --tree-corridors --public-root STAGE/public --json
```

Each routing has its own holes and camera positions. The report follows every bend, includes crown discs reaching within 30 m of the line and lists overlaps and differences in either direction. A negative clearance means the projected crown crosses the line. Distances are horizontal. They cannot establish a blocked shot or a tree's visibility. A routing can also cut across woods at a dogleg. Use the real aiming guide, inspect the overhead view and check from the tee or the closest playing position. Low detail can thin woodland representatives. Investigate missing individuals separately.

Start with what a golfer will notice. Serve the reviewed build at BASE and run the detailed player's normal guide from every tee, including forward tees off the routing line. Use the course slug for each layout.

```sh
node tools/check-spellinje.mjs BASE STAGE/guide-hi --course SLUG
node tools/check-spellinje.mjs BASE STAGE/guide-lo --course SLUG --quality lo
```

In `audit.json`, check missing routes first, then starts shifted within the teeing area. A playable route needs a target, clear shots and allowed landings with the default bag. Check the same tees in the map and look back from the mark if foliage hides the view. A tree can be behind the player and in front of the camera. Compare rendered widths with the source-supported crown radii before changing placement. For courses with reviewed widths, the scenery export `useMeasuredCrownWidths` lets the detailed player use the map's width scale and move an obstructed camera to the mark. Compare the views and rerun both tiers before enabling it.

Keep the placement benchmark separate. Check isolated trees, landmarks and open gaps along the shots against dated sources. Judge connected woods by cover, edge and height. Neither view agreement nor a clear route establishes individual-tree precision.

For matched captures, keep the same routing hash, eye, aim, terrain-relative heights, lens and lighting. The suggested tee camera starts 1.7 m above the first routing vertex and looks toward the first bend, up to 110 m away. It represents the route start, which can differ from a tee marker. The overhead camera frames the tee-to-pin chord. Check framing on curved holes. Save the served ground hash with each capture. `--check` propagates course quality errors. Line overlaps are advisory.

When a trial changes precision, call `scoreWindows` with `explain: true` to see the assignment made by the scorer, including matches to unscored marks, missed references and counted extra draws. The Tjusta practice replay also accepts `--explain`. Compare against unchanged references before reviewing a local change. Do not edit a mark, omit a confirmed tree or change a threshold to improve a historical score.

### Check a disputed group against older flights

For a previously studied window, use the Lantmäteriet imagery STAC to select the dated `orto-*` features covering it. The optional archive reader accepts separate three-channel RGB and colour-infrared products. Keep them out of the four-band analysis cache. Never compute a vegetation index by combining separately processed products.

Make a private plan containing `groundId`, `sites` (an object mapping short labels to [west, south, east, north] in EPSG:3006), `metresPerPixel` for display, and `items` (the complete selected STAC features). Each item must cover all the selected windows. Split plans by tile when needed. Use one product per type and date. The first run writes a fresh private directory. Omit the fetch flag to verify the plan, tile bytes and rendered panels offline.

```sh
node --env-file=.env tools/tree-pipeline/archive-panels.mjs PLAN.json PRIVATE_DIR --fetch
node tools/tree-pipeline/archive-panels.mjs PLAN.json PRIVATE_DIR
```

Give the reader the source panels, dates and scales without game markers. Keep observations separate from interpretation. The images use the ground plane without a crown correction. A finer display pitch magnifies native pixels. Compare stable features outside the disputed area before matching tops between flights. A pale limb, changing shade or disappearing foliage cannot by itself establish an absent trunk.

### Collect a field reading without showing the predicted count

Use the JSON output of `--tree-corridors` from the exact candidate plus the existing verified orthophoto cache. Make a private request with `groundId`, `courseName`, `campaignKey` from the ground config and a `sites` array. Each site has a unique short `id`, a `course` slug, `hole` number, `centreEN` in EPSG:3006, a `title` and a neutral `note` identifying a landmark. Use an approximate group centre. Omit predicted stem counts and individual coordinates.

```sh
node tools/tree-pipeline/field-review.mjs locate REQUEST.json ROUTES.json RAW_CACHE NEW_DIR
node tools/tree-pipeline/field-review.mjs check NEW_DIR/sites.json RETURNED.json
node tools/tree-pipeline/field-review.mjs check NEW_DIR/sites.json RETURNED.json ORIGINAL_PHOTOS
```

The `locate` command verifies the selected campaign and generates two north-up locators per site, a pinned plan and a self-contained `field.html`. The HTML can be copied alone to an offline device or printed. To regenerate it from unchanged locators, use `field-review.mjs prepare NEW_DIR/sites.json NEW_FILE.html`. All images, notes and plans stay private.

Record each group from two directions. A clear count of zero differs from hidden bases. Save the notes before closing the page. Reopen the downloaded JSON to continue. Linked photos stay on the device. Only their filenames, sizes and checksums are saved. The optional photo directory lets the checker verify those files. The check ties the notes to the plan, build and hole. A `review` result means the observations are ready for a person's inspection. No result edits a candidate, changes the historical reference, or authorises release.

### Hand-read woodland

Use individual records for distinguishable crowns, including leaders inside forest. A reviewed stand describes continuous canopy whose internal crowns cannot be separated. Draw its outline in EPSG:3006 and cut out distinct trees, skyline landmarks and glades. Mark a photographed clearing as `open` and mark conflicting evidence as `unresolved`. An earlier laser scan on its own cannot establish that woodland survived a later harvest.

1. Run `node tools/tree-pipeline.mjs --ground GROUND --stage review --only woodland` to locate closed historical interiors. Add `--bbox west,south,east,north` for dated RGB, infrared, canopy-plane and laser panels with source hashes. A bounded panel can be prepared before the detector runs.
2. Fill in the resulting patch with named Polygon features and the source interpretation. Review holes and edges at both dates. Apply the review with `--stage candidates --woodland-review FILE`. The round can also adopt a `woodland-review<round suffix>.json` in its review directory. An explicitly named development pilot stays local to the candidate build. The compiler reports individual, stand, excluded, unresolved and unmeasured area.
3. Run `node tools/course-doctor.mjs --ground GROUND --woodland-review FILE --public-root CANDIDATE_PUBLIC --json --check`. Check individual IDs, stand representatives, overhanging crowns, open corridors and the lower-detail population. For a fully traced canopy outline within its survey bounds, set `completeCanopyOutline` to measure cover and two-way edge distances. Use `visibleFromAbove` for a photographed opening where the ground is visible. Projected crown discs are a diagnostic approximation. Verify discrepancies at playing height before changing a tree.
4. Freeze new individual references and any independently traced `standCores` before scoring. Each core carries an absolute Polygon and a note in its source window. Only individual draws can satisfy identifiable trees. Calibrated woodland patches stay outside the unseen plots. Course Doctor's woodland measurements are development checks. Release still requires the retained individual thresholds and the original whole-population replay.

Tjusta’s pilot covers holes 9, 10 and 11 and separately replays the hole 1 landmarks. [Source polygons](../geo_data/course-v2/tjusta/vegetation/review-2026-12-06/woodland-pilot-r2.json) · [Measured results in both players](../geo_data/course-v2/tjusta/vegetation/review-2026-12-06/woodland-development.json)

For qualification, freeze a separate `woodlandQualification` file reference (`path`, `sha256`) in the round's reference annotations. The file uses the dated patch format with `purpose: "qualification"`. Include a complete canopy outline and named opening in fresh evaluation windows. Its `readings` array pins two independent files with the same source bounds and dates, each recording its own `reader`, observations and `purpose: "source-reading"`. Record how the readers resolved differences in `reconciliation`. Set `limits.coverErrorPoints`, `edgeMetres`, `heightMetres` and `heightFraction` with a `rationale` based on registration and reader agreement. The candidate builder uses a separate review with `purpose: "placement"` for production. Admission rechecks the frozen inputs, actual player measurements, protected controls and original placement gate.

### A fresh round read by two blind readers

A release round does not need days of tracing. On Tjusta round r3 (12 December 2026) took about 25 minutes of reading and under a minute of scoring. Its scripts are private to that ground for now; the steps are the method.

1. **Write the rules first.** One for how the windows are drawn, one for how two readings become one reference. Fix every threshold before any window is drawn.
2. **Draw the windows by seed.** A 40 m lattice near play, clear of every earlier plot and of every box a person or reader examined, stratified by what the laser shows (free-standing, edge, closed). Data extents (photo and laser fetch bounds, raster windows) are not examined ground: list what counts as examined explicitly, or every square is excluded.
3. **Declare the round** (`reference-windows<suffix>.json` with `woods: "as-canopy"`, the earlier round's plots as training only) and run `--stage reference --prepare --native` for the numbered laser tops.
4. **Give two readers a window, each alone, the dated sources only**: the laser as hillshade and height, both photos in colour and infrared, one picture a panel at 0.05 m a pixel, with a 5 m grid and the numbered tops. Each gives single trees (by top number), a loose line round every place where crowns touch, tops gone or never trees, one open rectangle, and boxes for what cannot be settled.
5. **Join mechanically.** The readers say which ground is canopy and the laser draws its edge: a reader's line off a grid is good to 2 m, half the edge limit. A connected piece of the laser's canopy is an outline when each reader's line holds 80% of it, and disputed (an ambiguity box) when they differ. A single both gave is a reference crown; one only one gave is unscored. An opening is the overlap of both open rectangles.
6. **Rehearse the whole chain on spent plots** with made-up readings in a scratch review folder (declare, prepare, join, freeze, tune, score, gate, canopy proof). On Tjusta three rehearsals found three faults in the joining rule before any fresh panel existed.
7. **Run once**, report each reader's reading scored alone beside the result, and treat the squares as examined ground afterwards.

What Tjusta's round showed, to carry into the next one on any ground:

- **Measure the reference height the way the drawing is measured.** The canopy proof reads the drawn height from the tree tops whose crowns reach the outline. A reference taken as the 95th percentile of every 1 m cell sits 0.2 to 3.8 m below the same wood's tree tops, and failed three outlines whose trees stand at the laser's own heights. Take the laser's tree tops inside the outline.
- **Low and new canopy has no laser outline.** Where both readers draw canopy and the old laser has nothing at 3 m (scrub grown since the scan, groups of 3 to 4 m), make the ground unscored. Left to be counted tree by tree, every drawn tree there is an extra, although the readers saw trees and were told not to list them.
- **A wood that fills its window has no edge to judge.** The proof fails an outline that shows no edge. Record such a piece as unresolved and report its cover.
- **Squares do not measure single trees where trees stand in groups.** Ten squares the laser called free-standing held two scored single trees; the readers read the rest as small groups of touching crowns. The gate needs 30. To score single trees, sample trees: draw laser crowns at random beside play, drawn and held alike, and let two blind readers say what stands at each ([the top-loss sheets](#trees-beside-play-that-left-the-newest-photo) are the same instrument).
- **Closed woods read thinner than the laser's canopy.** The two closed squares drew 84 and 88% cover, with holes between drawn crowns more than 4 m inside the canopy. That is the woods rule's thinning, not a reading fault.

[The round's record](../geo_data/course-v2/tjusta/vegetation/review-2026-12-06/woods-rule-development.json) (`freshSample`).

### The tree check

The standard release measure for a ground's trees since 13 December 2026 (owner: "Continue with your recommendations!"). It replaces fresh rounds of squares: where trees stand in groups, squares hold too few single trees to score, and each round cost an hour and spent its ground. It answers the two things a golfer cares about: do the trees the game draws stand, and are the standing trees drawn.

The rule, as the owner agreed it:

- A separate reader looks at **80 drawn trees beside play, picked by seed, and at every laser crown beside play that is not drawn** and that no earlier review has decided. Beside play is within 90 m of a hole line or practice area; a crown is a laser crown of 3 m and more outside the woods drawn by rule.
- It sees each on the ground's two dated photos, **without knowing which ones are drawn**: both kinds are shuffled together on coded sheets.
- **Two readers look at every sheet, and only answers they agree on count** (the same verdict, at least one of them with medium or high confidence). Dead wood, a split and a doubt settle nothing.
- It **passes at 90% on both questions**. The numbers are constants (`TREE_CHECK_GATE` in `tools/tree-pipeline/gate.mjs`); no config, flag or record can lower them, and a result on fewer than 30 settled drawn trees does not pass.
- **Trees both readers find gone are removed, and missed ones are added.**
- **One reading, and one repeat if it fails.** After that the numbers go to the owner; the tool draws no third set of sheets. The record in the review folder counts the readings, so another checkout or an emptied cache does not start over. A repeat reads drawn trees the first reading did not; only on a ground with too few left does it read some again.

```sh
node tools/tree-pipeline.mjs --ground GROUND --stage review --only tree-check                    # who would be read
node tools/tree-pipeline.mjs --ground GROUND --stage review --only tree-check --sheets NEW_DIR   # the coded sheets, 48 a batch
node tools/tree-pipeline.mjs --ground GROUND --stage review --only tree-check --readings a.json,b.json,... --apply
node tools/tree-pipeline.mjs --ground GROUND --stage candidates                                  # rebuild with what was entered
node tools/tree-pipeline.mjs --ground GROUND --stage review --only tree-check --confirm
```

1. **Draw the sheets** into a new private folder. The key (which code is which crown) stays in the cache under `tree-check/ROUND/reading-N/`.
2. **Give each batch folder to two `tree-reader` agents** (`.claude/agents/tree-reader.md`) that see nothing else: no key, no candidate table, no game picture, no other reader's file. Each writes one file: `{ "batch": 1, "reader": "one", "readings": { "S001": { "verdict": "tree | absent | not-tree | standing-dead | unclear", "confidence": "high | medium | low", "note": "what is at the ring" } } }`.
3. **Join the readings.** The result is written to `tree-check.json` in the ground's review folder: the two shares, the same shares with every unsettled sheet counted against the drawing, how often the readers agree, and what both found. `--apply`, with `--readings` or on its own afterwards, enters the agreed verdicts in `hold-review.json` with each sheet's box, photo pins and laser patch pin.
   - A drawn crown both find gone, or no tree, leaves the drawing.
   - A held crown both find standing returns when only a photo check held it. A crown held on a mapped building or a played surface stays with that rule and is listed.
   - A held crown of 15 m and more where a reader speaks of a small tree is listed for a person's look and stays held: drawn, it would stand at its old height.
   - An earlier review's entry at the same crown is never overwritten. Where it says otherwise than the two readers, the crown is listed as a conflict for a person and stays as it is; it still counts in the share as the readers found it.
4. **Rebuild the candidates and confirm.** `--confirm` checks that the rebuilt table is the read one with the check's own corrections (a crown within 10 m of a corrected one may change with it) and ties the result to that `candidates.csv`. Any other change to the trees beside play leaves the result untied: a changed ground needs its own reading.

A passing result that is tied to the candidates lets the publish and promotion stages go ahead where the round's squares did not pass (`gateReport` in `benchmark.mjs`). The held-out gate's own status is never rewritten. It does not stand in for a decision the owner has recorded: a ground with an owner exception for the round, or with a decision to retain its placement gate for any round, is released on that record, as before, until the owner records otherwise. The doctor and the walkthrough report a release on the tree check as such.

**What it cannot see**: a tree the laser never separated from its neighbour or that grew after the scan, two drawn trees on one real crown, a wrong position or height, trees placed from other sources than the detector, and the woods drawn by rule, which are judged as canopy. Say so with the numbers.

Tjusta's check of 12 December 2026, the private run this tool grew from: 80 of 2,118 drawn trees and all 178 undecided held crowns, 274 sheets with controls, the readers agreed on 250. 95.4% of the drawn trees stand (62 of 65 settled; 77.5% if every unsettled sheet counts against the drawing) and 98.2% of the standing trees are drawn (96.9% at worst).

What Tjusta's check showed, to carry to any ground:

- **Read holds by reason.** A crown whose own disc disagrees with the wide disc ("crown-only") was a standing tree two times in three, and a crown held over a played surface ten times in eleven. A wide-disc conflict, low vegetation, a mapped building and a structure suspect together were standing trees 5 times in 106. Read the first two and leave the rest held.
- **On logged ground, read the crown-only holds beside play.** Of 115 on Tjusta, 45 stand, 43 of them trees of 15 m and more, nearly all left as a screen along one hole. The same hole had lost 13 drawn trees to the top-loss review: both readings are needed where a wood was thinned.
- **A tall laser crown may now be a small tree.** Where a 20 m tree was cut, a 3 m tree can stand in its ring and two readers will rightly call it standing. Look once more at every released crown of 15 m and more whose notes speak of a small tree, a sapling or a stump, and keep it held when the newest crown and shadow are plainly smaller. Tjusta withheld three.
- **Several standing trees held on one played surface mean the surface is wrong.** Ten of Tjusta's stand 4 to 24 m inside the driving range's outline, which runs straight across a rocky knoll and a wood edge. Redraw the outline; do not add a way round the rule. Redrawn the same night from both photos ([its record](../geo_data/course-v2/tjusta/acquisition/range-field-east-edge.json)): all ten are drawn. A blind look at 0.125 m a pixel passed a rim that a second look on a close-up at 0.04 m a pixel put 1 to 2 m out, so give the reviewer a close-up of every stretch the trees depend on.
- **Say what the check cannot see**: trees the laser never separated or that grew since the scan, duplicates, positions and heights, and every tree the readers could not settle (179 beside play on Tjusta).

Tjusta's own check was run before the tool existed and released its trees on the owner's exception, not on this rule. [Its record](../geo_data/course-v2/tjusta/vegetation/review-2026-12-06/woods-rule-development.json) (`golferViewDevelopment.auditReview`). The tool's first reading, on Tjusta's published trees on 13 December 2026, passed: 95.4% of the drawn trees stand and 99.1% of the standing trees are drawn, on 504 sheets read by 22 readers; 3 trees were removed and 19 drawn ([its record](../geo_data/course-v2/tjusta/vegetation/review-2026-12-06/tree-check.json)). A stopped reader may have written its file already: check every file before reading a batch again.

## Trees inside fairways

Run the same inventory search with `--fairway` to find isolated high canopy that the semantic fairway filter excluded. The search starts with machine candidates across the near-play zone. Inspect every result against dated photographs and a hole guide or located ground photograph. A group needs an independently supported count, distinct laser summits and a measured dip between them. The compiler attributes the shared lower canopy once. Each player checks the surveyed record and its actual fairway. Keep neighbouring mown ground, greens, bunkers and structures as controls. [Tjusta source and player measurements](../geo_data/course-v2/tjusta/vegetation/review-2026-12-06/fairway-crown-player-check.json)

### Reviewing woodland change since the latest course photo

The shared rebuild runs `woodland-change` once per physical ground, across all its routings.
Read the report in `geo_data/course-v2/<ground>/vegetation/sentinel-woodland-review.json`.
To run it alone use `node tools/tree-pipeline.mjs --ground <id> --stage review --only woodland-change`.
A current report is reused. A new dated course photo, published routing or ground, or a later
summer observation window triggers a new scan. Add `--fetch` to refresh it explicitly.
An unavailable source is reported in the rebuild log and the last dated result is retained.

The report selects June–August scenes with at least 85% clear land or water across the course
window. Only clear land enters the comparison. The report records the scene IDs, dates, coverage and
Copernicus credit from the [review source register](../geo_data/course-v2/review-source-catalog.json).
The pre-photo baseline and the first clear observation on or after the
photo must both show forest for a repeated alert. Two distinct later dates must both show
the NDVI drop and SWIR rise on at least three connected 10 m pixels. The report lists
smaller, single-date and timing-unresolved signals separately. Areas count only changed
cells containing a published woodland representative. This keeps neighbouring fields out and
can understate change in sparse woods. Thresholds come from Tjusta.

Start with repeated changes within 90 m of a hole. Check the latest photo for standing
woodland, compare with a known clearing and stable woods on that ground, then look from
the fairway in both game views. Record any supported action in the ground's existing
decision file. A coarse alert alone leaves the trees, outlines and scores as drawn.
See the [hole 14 field trial](../geo_data/course-v2/tjusta/vegetation/review-2026-12-06/sentinel-woodland-change-development.json).

### Reviewing individual trees after canopy change

Run `node tools/tree-pipeline.mjs --ground GROUND --stage review --only photo-conflicts` after building candidates. The list contains only held detector trees beside play, starting with those surrounded by open ground. Dense woodland is reviewed by its stand outline, height and course-facing edge. It reports how many detector crowns have both measurements. Older candidate archives can list disagreements if they retain both values. A round with no paired measurements reports the missing coverage.

Add `--tree ID` to see the laser surface, two dated RGB and infrared views, and both sampling circles on the later image. Gold marks the wide disc centred on the laser summit. Cyan marks the smaller disc used by the locked photo rule. The accompanying JSON records each circle's position, radius, vegetation threshold and measured share, and whether the displacement was measured locally or filled from a neighbour. Drawing the circles requires a build that records their footprints. Changed photo or registration inputs require a new candidate build.

Check for a distinguishable surviving crown, adjacent foliage and exposed ground. Existing building, pole and felling holds still apply. Use the dated woodland review for a visible clearing. Course Doctor measures open-ground obstruction at 0.25 m spacing and reports trunks separately from overhanging crowns. Check native player views wherever rendered branches extend beyond the circular crown approximation. [Tjusta field example](courses/tjusta-walkthrough.md#timber-stacks-and-surviving-trees)

For an obvious single, record its position and two dated photo readings in the existing hold review. An isolated laser window can provide its measured dimensions. The reviewed compiler reproduces that window and passes the confirmed rough-tree identity to both players. A distinct landmark outside the near-play zone can use the same individual review by ID. Review the stand from the fairway and preserve the fringe that defines the view. [Worked example on holes 9 and 11](courses/tjusta-walkthrough.md#individual-trees-beside-play)

On recently logged ground, run `node tools/tree-pipeline.mjs --ground GROUND --stage review --only spots --tree ID` against the candidate cache. The RGB panels show the ground without marks. Yellow dots in the infrared panels locate the upper two metres of the tree's historical laser crown in each photograph. Cyan marks the placement. Read the crown shape, shadow, neighbouring trees and the registration quality together. On Bro Hof even a lamp post had one green sample. When the evidence resolves a removal, copy the panel's bounding box, photo fingerprints and laser patch fingerprint into its existing spot decision. A rebuild checks all three inputs. Keep the photos in the private cache.

When Course Doctor flags a crown over a photographed opening, hold the overhead camera still in each player and compare the tree shown, hidden and restored. A second view from the tee or fairway shows whether that crown affects the golfer's sightline. If the local photo alignment was estimated from nearby survey blocks, recheck the upper laser returns with those measured alignments. After a source-supported correction, replay the openings and landmarks and inspect the rebuilt view for foliage from neighbouring trees. [Tjusta hole 10 review](../geo_data/course-v2/tjusta/vegetation/review-2026-12-06/woods-rule-development.json)

### Trees beside play that left the newest photo

Where a wood beside play was thinned after the laser scan, a felled tree can pass the photo rule on its neighbours' foliage, because the rule reads a wide disc. After building candidates, run:

```sh
node tools/tree-pipeline.mjs --ground GROUND --stage review --only top-loss
```

It measures every detector tree, drawn or held, whose crown edge is within 30 m of a hole line (`--reach METRES`), and chooses a drawn tree on any of three signs:

- under a quarter of the top two metres of its own laser crown is still on vegetation in the newest photo;
- it cast a shadow of its own in the leaf-off photo and casts none now;
- its wide disc has neither foliage nor shadow (a tree too small for the first two).

The queue (`top-loss/ROUND/queue.json` in the cache) lists the measured trees nearest play first, with the ones it could not measure. It takes a minute. If it chooses no drawn tree, stop there.

The measurements never decide a tree. At Tjusta 13 of the 58 trees whose top read as lost were standing and three more stood dead. Add `--sheets NEW_DIR` to write one coded sheet a tree: both dated photos, a ring where the crown top projects, infrared with the upper laser cells, the laser height and a wide view. Controls the screen did not choose are mixed in, and the key stays in the cache. Give each batch folder to two readers who see nothing else: not the game, not the queue and not each other. Each writes one file:

```json
{ "batch": "A", "reader": "reader1", "readings": { "T001": { "verdict": "present | absent | standing-dead | unclear", "confidence": "high | medium | low", "note": "what is at the mark" } } }
```

`--only top-loss --readings a.json,b.json,...` joins them. A drawn tree leaves the drawing only when both readers call it absent and a held tree returns only when both call it present, at least one of them with medium or high confidence. A split, a doubt and a tree standing dead change nothing. `--apply` enters the supported decisions in `hold-review.json` with the sheet's box, photo pins and laser patch pin, which the candidate stage checks on every rebuild. Report the controls with the result. The sheet views are examined ground afterwards, so keep a fresh release sample clear of them.

At Tjusta on 12 December 2026 the queue chose 91 of 721 drawn trees. Two readers a batch read 164 sheets and agreed on 135. 24 drawn trees left the drawing: 13 along hole 11's thinned edge and one on the 10th tee, where a tee was built after the scan. One held tree returned, nine holds closed, six trees were found standing dead and stay as they were, and none of 41 live controls was called absent. [The reading and its rule](../geo_data/course-v2/tjusta/vegetation/review-2026-12-06/woods-rule-development.json)

A whole tree can be missing for the opposite reason. The sparse recovery places laser returns of 3 m and more that no detector crown claims only where the newest photo shows a crown, and a tree in its neighbours' shade reads as no vegetation. `unresolved.json` lists these objects with their returns and cells. One with dozens of returns beside play is worth a sheet of its own, read by two people as above. When both find it standing, enter it as a reviewed recovery in the crown-group review's `fits` (the candidates stage's `--group-review` file): a site with its `bbox`, laser patch pin, photo pins and note, and one tree with the next free `id`, its `peakENH` (the object's highest return), a `boxEN` round its laser crown, its `type` and the crown's `areaM2` from the laser cells. The candidate stage checks the pins and the peak on every rebuild and numbers it after every other tree, so no existing id moves. Tjusta's 12 m pine in front of the 10th tee (73 returns, 35.5 m2) is the first whole tree entered this way. Canopy the newest photo shows with no laser return stays unplaced, since a photo gives no height.
