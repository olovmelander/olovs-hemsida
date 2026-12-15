# Ängsö tree placement (review 2026-12-14)

**Status (15 December 2026): the tree check PASSES on its first reading (drawn trees that stand 96.6%, standing trees
that are drawn 96.2%); the candidates are rebuilt with what both readers found (23,181 trees) and confirmed. Not
published: the owner's items below (the felled list, the species-mix flags, the frame cost of 23,181 trees against
14,991 published) come first.** Round r1 (the type-aware detector): reference frozen, held-out gate **FAIL** on recall
(P 0.959, R 0.740 on 127 crowns). Nothing in `apps/golf/public` is touched by this work.

Scope: one ground, one routing (`angso`). Inner window E 604897.5-606433.5, N 6604185.5-6607257.5 (the course's
extent with a 200 m margin, on the published ground's 256 m tile edges; 6 x 12 tiles), with a 60 m halo. EPSG:3006
with RH 2000 heights. Lantmäteriet only; Skogsstyrelsen's data and the surface model matched from aerial photos are
not used.

Who interpreted: every reference crown, every drop and every chip verdict in this review is **agent-led interpretation
(Claude)**, not a survey, not the club and not the owner.

## Owner's standing orders this round runs under

- 13 December 2026, relayed by the main session: *"You shuld ask no questions, just work with whats recommended until
  you feel happy with johannesberg and Ängsö."* and *"always do whats recommended"*. Where the method says stop and ask,
  the finding and the recommended course are recorded here and the recommended course is taken. The exceptions stand:
  no `ownerExceptions` entry is written, no gate is weakened, nothing is tuned on a scored held-out sample.
- 13 December 2026: the tree check (80 drawn trees beside play and every undecided not-drawn crown, read blind by two
  readers, 90% on both questions) is the release measure. A failed held-out gate is reported, not a stop.
- 7 December 2026: dense forest is drawn by rule and judged as forest; ground logged since the laser is marked uncertain
  and not counted (`--stage woods`).
- 12 December 2026: effort in proportion to what a golfer sees; no days of tracing; difficult cases are not dropped to
  reach a score, and uncertain trees are not removed to improve the percentages.

## Sources

| Source | Date | What was used |
|---|---|---|
| Laser 21C036 (`dsm-skoglig-copc`) | 2021-03-20 (flown 8 March to 1 April), leaf-off | 4 COPC items (2.5 km re-tiling), 1.87 first returns/m²; the only scan over the ground |
| Orthophoto `orto-o2-2021` | 2021-04-14, leaf-off | 0.16 m RGBI, 880 tiles; sun 132.39°, 31.89° |
| Orthophoto `orto-o2-2023` | 2023-05-11 (presence) | 0.16 m RGBI, 880 tiles; sun 131.01°, 40.45°. Birch in leaf, oak and ash only leafing out |

- The pinned items and the photo campaigns are in [`source-inventory.json`](source-inventory.json); the 2025-04-24 flight
  is bare and the 2019 one older than the scan, so neither is read here (`trees.json`, `orthophotos.notFetched`).
- **Registration** ([`registration.json`](registration.json)): 2021 is moved dE -0.48, dN -0.52 m (36 patches on open
  ground, near-infrared against the laser's intensity, 6 m high-pass); 2023 dE -0.32, dN -0.52 m (80 patches,
  brightness against 2021).
- **Terrain**: the cloud's ground agrees with the published terrain (median 0.000 m, |p95| 0.095 m); no stop.
- **Relief displacement** ([`relief-displacement.json`](relief-displacement.json)): |k| median 0.47 (2021, p10 0.17,
  p90 0.73) and 0.38 (2023). A 15 m crown top is drawn 5-11 m from its laser apex in the April photo.
- **Census** ([`strata.json`](strata.json)): 75,627 laser apexes of 3 m and more in the window, 44% in closed canopy,
  about two thirds leafless in April. The stage warns that closed canopy at 1.87 first returns/m² is a data limit.

## Woods by rule, and what the May photo does to it

[`woodland-review.json`](woodland-review.json), [`uncertain-ground.json`](uncertain-ground.json),
[`pipeline/woods.json`](pipeline/woods.json). The rule's settings are Tjusta's, carried unchanged and fixed in
`trees.json` (`woods`) before any reference window was declared, on the owner's rule of 7 December relayed for Ängsö on
15 December. They were not fitted on Ängsö.

- Canopy of 3 m and more: 147.8 ha; closed: 76.4 ha; closed and standing in the May 2023 photo: 31.5 ha (41%).
- Woods drawn by rule: 126 outlines, 29.6 ha, of which 2.3 ha beside play.
- **Uncertain ground** (closed in the 2021 laser, not standing in the 2023 photo): 215 outlines, 28.1 ha, of which
  9.6 ha beside play.
- **Finding.** On the overview of the whole window most of the uncertain ground beside play (holes 5-11 and 18) is not
  logged ground: it is closed groves of leafless oak, ash and alder that the 11 May photo shows as bare branches and
  their shadows, so the rule's "standing" test (green or shadow in the presence photo) fails there. The one clear
  cut seen is in the north, by holes 13 and 14. The rule was kept as fixed (the method forbids fitting it on this
  ground's trees). The effects: those groves are not drawn as woods but tree by tree by the detector; crowns on that
  ground are matchable and never scored in the benchmark; the tree check reads the drawn trees there like any others.
  A presence photo in full leaf (June or later, after the scan) would let the rule see them; Lantmäteriet has none
  over Ängsö since 2021 (the 2025 flight is April, bare).

## Reference sample (round r1)

Declared in [`reference-windows.json`](reference-windows.json) before any crown was marked; drawn by a seeded rule
([`scripts/draw-windows.mjs`](scripts/draw-windows.mjs), seed `angso-r1-2026-12-15`):

- 40 m squares on a 40 m lattice from the inner window's corner; laser apexes of 3 m and more classed by the census
  rule; a square's bucket is its dominant stratum, beside play (centre within 90 m of a hole line or the practice
  ground) or woodland; role by the nearest hole (calibration on holes 1-4 and 12-16, held-out on holes 5-11 and 17-18);
  at least 15 m between the roles; squares more than half uncertain ground are not eligible.
- Quotas per role beside play: isolated, group, edge and closed (3/3/3/2 calibration, 2/3/4/3 held-out), plus one
  closed conifer and one edge window in the woodland each. Closed squares score their central 25 m.
- Matching: one to one within 4 m, most pairs; reference crowns under 3 m are not scored; the woods rule's uncertain
  ground is pinned (SHA-256) and crowns on it are matchable, never scored.
- **Not declared: woods as canopy.** That needs a woodland qualification read by two independent readers, which this
  agent cannot start; writing both itself would pretend a review. The round counts every crown one by one, with the
  uncertain ground pinned. The reasoning is in the windows file (`woodsRule`).
- What the detector is held to was declared before scoring (`declaredBeforeScoring`): one detector (r1, typed) tuned on
  calibration only and scored once on the held-out windows beside the published September placement; the gate's 90%
  on both P and R on 30 or more held-out crowns.

**Interpretation** ([`scripts/reference-annotate.mjs`](scripts/reference-annotate.mjs),
[`reference-annotations.json`](reference-annotations.json)): each window was drafted by the written grouping rule of
Johannesberg's round 3 and looked at on one sheet of six panels (CHM with the candidate numbers, CHM heights, May 2023
natural colour and colour infrared, April 2021 natural colour and colour infrared;
[`scripts/draft-sheets.mjs`](scripts/draft-sheets.mjs)), the photos moved onto the canopy where the relief could be
measured. The protocol is written in the annotations file. In short: a leafless broadleaf crown is a web of branches
in April and only leafing on 11 May, so where the laser shows two tops 3.5-5 m apart in one leafless crown, the taller
is kept and the other is an ambiguity box; a mass or a wood's edge band with no separable crown is one box; roofs,
caravans and garden shrubs at roof height are rejected; types are read from the photos, not from the draft's April
share, which often reads the lawn under a leafless crown.

**Dropped before anything was marked or scored** (reasons in `reference-windows.json`, `dropped`), each replaced by
its bucket's next reserve in the draw's order:

| Dropped | Why | Replaced by |
|---|---|---|
| C01-h2-closed | closed grove of leafless broadleaves, no crown separable in either photo; 38% uncertain ground | C14-h2-closed |
| C02-h3-closed | closed thicket of young broadleaves 5-9 m | C15-h15-closed |
| C07-h16-group | dense young mixed woodland 3-12 m | C16-h1-group |
| H02-h18-closed | closed grove of leafless broadleaves, partly uncertain | H15-h10-closed |

**The sample therefore measures closed leafless broadleaf canopy only where the laser's dips separate its crowns.**
Groves like these are a large part of Ängsö's canopy beside play; the tree check reads them.

**Frozen** ([`reference-lock.json`](reference-lock.json), [`reference.geojson`](reference.geojson)): 27 windows,
13 calibration with 82 scored crowns and 14 held-out with 127 scored crowns (12 and 6 more on uncertain ground; 4 and
6 under 3 m; 182 and 218 margin crowns, matchable only).

| Role | Scored | Isolated | Group | Edge | Closed | Broadleaf | Conifer | Unknown |
|---|---|---|---|---|---|---|---|---|
| Calibration | 82 | 16 | 32 | 31 | 3 | 60 | 18 | 4 |
| Held-out | 127 | 16 | 35 | 41 | 35 | 69 | 45 | 13 |

Calibration holds only 3 scored closed crowns: its closed windows (C14, C15) lie mostly on uncertain ground, and the
closed conifer window C12 scores as edge. The tuning therefore barely sees closed canopy.

| Window | Role | Bucket | Hole | Scored | Uncertain | Boxes | Rejected |
|---|---|---|---|---|---|---|---|
| C03-h13-edge | calibration | near/edge | 13 | 13 | 0 | 2 | 0 |
| C04-h1-edge | calibration | near/edge | 1 | 6 | 0 | 4 | 1 |
| C05-h4-edge | calibration | near/edge | 4 | 3 | 0 | 1 | 0 |
| C06-h15-group | calibration | near/group | 15 | 6 | 0 | 1 | 0 |
| C08-h1-group | calibration | near/group | 1 | 2 | 0 | 0 | 0 |
| C09-h16-isolated | calibration | near/isolated | 16 | 9 | 0 | 0 | 0 |
| C10-h1-isolated | calibration | near/isolated | 1 | 2 | 0 | 1 | 25 (cottage roofs) |
| C11-h1-isolated | calibration | near/isolated | 1 | 2 | 0 | 6 | 0 |
| C12-h13-wood-closed | calibration | woodland/closed conifer | 13 | 11 | 0 | 0 | 0 |
| C13-h16-wood-edge | calibration | woodland/edge | 16 | 4 | 0 | 1 | 0 |
| C14-h2-closed | calibration | near/closed | 2 | 4 | 3 | 4 | 0 |
| C15-h15-closed | calibration | near/closed | 15 | 2 | 9 | 6 | 0 |
| C16-h1-group | calibration | near/group | 1 | 18 | 0 | 2 | 0 |
| H01-h6-closed | held-out | near/closed | 6 | 0 | 1 | 0 | 0 |
| H03-h8-closed | held-out | near/closed | 8 | 4 | 0 | 0 | 0 |
| H04-h18-edge | held-out | near/edge | 18 | 17 | 1 | 3 | 0 |
| H05-h8-edge | held-out | near/edge | 8 | 5 | 0 | 0 | 0 |
| H06-h11-edge | held-out | near/edge | 11 | 14 | 0 | 4 | 0 |
| H07-h11-edge | held-out | near/edge | 11 | 9 | 0 | 9 | 0 |
| H08-h18-group | held-out | near/group | 18 | 10 | 0 | 5 | 0 |
| H09-h11-group | held-out | near/group | 11 | 4 | 0 | 2 | 0 |
| H10-h5-group | held-out | near/group | 5 | 3 | 0 | 0 | 0 |
| H11-h6-isolated | held-out | near/isolated | 6 | 7 | 0 | 2 | 0 |
| H12-h17-isolated | held-out | near/isolated | 17 | 14 | 0 | 2 | 0 |
| H13-h11-wood-closed | held-out | woodland/closed conifer | 11 | 25 | 0 | 2 | 0 |
| H14-h11-wood-edge | held-out | woodland/edge | 11 | 11 | 0 | 2 | 0 |
| H15-h10-closed | held-out | near/closed | 10 | 4 | 4 | 5 | 0 |

## Benchmark (round r1; held-out 127 crowns, one to one within 4 m)

[`detector-lock.json`](detector-lock.json), [`benchmark.json`](benchmark.json). The full typed descent of
`benchmark --tune` ran to its end on the 13 calibration windows (82 s); nothing reduced.

| Method | Role | TP / miss / extra | P / R / F1 |
|---|---|---|---|
| published September placement, individual records | held-out | 19 / 108 / 0 | 1.000 / 0.150 / 0.260 |
| published September placement, records and stand trees | held-out | 57 / 70 / 29 | 0.663 / 0.449 / 0.535 |
| 1 m published-method detector, all crowns | held-out | 59 / 68 / 0 | 1.000 / 0.465 / 0.634 |
| **r1 (typed detector)** | calibration | 71 / 11 / 2 | 0.973 / 0.866 / 0.916 |
| **r1 (typed detector)** | **held-out** | **94 / 33 / 4** | **0.959 / 0.740 / 0.836** |

**Gate: FAIL** (`gate.mjs`): precision 0.959 (95% interval 0.900-0.984) passes, recall 0.740 (0.658-0.809) misses
the 90% on 127 unseen crowns. There is no owner exception and none was written. On the owner's order of 13 December
the work goes on to the candidates and the tree check, which is the release measure.

Held-out recall by stratum and kind:

| Stratum | Recall | | Height | Recall | | Type | Recall |
|---|---|---|---|---|---|---|---|
| isolated | 15/16 | | 3-8 m | 16/22 | | broadleaf | 49/69 |
| group | 23/35 | | 8-15 m | 29/46 | | conifer | 37/45 |
| edge | 30/41 | | 15 m and more | 49/59 | | unknown | 8/13 |
| closed | 26/35 | | | | | | |

By window (held-out, found/scored, extras): H03 3/4 x1; H04 11/17 x1; H05 3/5; H06 8/14; H07 8/9; H08 9/10; H09 2/4;
H10 2/3; H11 6/7 x1; H12 12/14; H13 20/25; H14 10/11 x1; H15 0/4; H01 none scored.

**Where it fails and why.** Precision is high everywhere. Recall is lost in leafless broadleaf groups and edges at
8-15 m (H06 8/14, H04 11/17, H09 2/4, H15 0/4): touching bare crowns of oak, ash and alder share one laser maximum in
a leaf-off scan at 1.87 first returns/m², and the detector draws them as one crown. The closed spruce window (H13,
20/25) loses touching spruces, as at Johannesberg. Calibration had 3 scored closed crowns, so the tuning could not
learn closed canopy. The centre offset of 0 m is the reference's own: reference crowns are placed on laser tops, so a
detector that finds a top finds it exactly; it is not an accuracy.

Options, for the owner (none taken now): a new round with a new unseen sample and a better method for leafless
broadleaf groups (calibration with closed broadleaf crowns first, as Johannesberg's round 3 taught); a photo in full leaf
after the scan (Lantmäteriet's are of 11 May 2023, leafing out, and 24 April 2025, bare) or a newer scan; or his
exception.

## Type rule

[`type-rule.json`](type-rule.json): the type round's search chose `(aprilContrastP90 >= 0.241) AND
(aprilVegetatedShare >= 0.194)`, balanced accuracy 0.915 on calibration and 0.914 held-out (172 and 203 matched
examples). The candidates stage types each crown by the logistic of its April share and calls broadleaf only below
`typeRule.broadleafMaximumAprilShare`.

**Rechecked before it was trusted.** Johannesberg's 0.2 would call 6 of 50 calibration reference conifers broadleaf
here (lowest 0.092), among them spruces plainly red in the colour infrared (H08's 24 m conifer reads 0.115, H12's
21 m spruce 0.181): conifers in shadow, and narrow ones whose disc takes in brown meadow. The threshold was set to
**0.09**, below every calibration reference conifer, chosen on calibration only (`trees.json`, `typeRule.note`).
Held-out, reported only: 1 of 89 reference conifers lies below it (0.078, a margin crown); 88 of 114 held-out
broadleaves still lie below it and are called broadleaf; between the calls the type is unknown.

## Reviews of the screened and held crowns (agent-led, 15 December 2026)

All verdicts below are **agent-led visual review (Claude, tree-placement subagent)** of compact chips: 16 m of the May
2023 photo in natural colour and of the April 2021 photo in colour infrared at native 0.16 m, the laser crown's circle
at its base and a cross at its top moved by the block's relief. Not a field check, not the club, not the owner. The
review stage's own `--only screens` would also draw every held crown (over ten thousand chips here), so the screened
crowns were drawn alone by [`scripts/screen-chips.mjs`](scripts/screen-chips.mjs) (photo pixels stay in the cache),
and every verdict is written by [`scripts/write-reviews.mjs`](scripts/write-reviews.mjs).

- **Felling screen** ([`felling-review.json`](felling-review.json)), 30 crowns on 2 sheets: 13 present (leafless
  broadleaves with their own shade), 7 not a tree (a flagstick on a green, single returns over fields and a cleared
  lot, vehicles or bales), **5 absent** and 5 unclear (held). The five absent crowns are one grove by holes 5 and 6
  (about E 606075-606083, N 6605022-6605047): crowns and shadows in April 2021, bare ground and stumps in May 2023.
- **Pole-like crowns** ([`pole-review.json`](pole-review.json)), 1,037 crowns on 44 sheets. Beside play, 149: 127
  trees, 4 not trees (a utility pole, two lamp posts, a post or vehicle by the road), 18 unclear. In the woodland, 888:
  796 trees, 23 not trees (lamp posts, poles and a flagpole on lawns, a roof edge and a chimney, the wire under power
  lines, a jetty, single returns over fields, two returns 44 m and 58 m over open water), 69 unclear (cleared ground with
  logs in May 2023, reed beds, poles or trees beside houses and power lines). As at Johannesberg, most pole-like crowns
  are narrow trees in stands.
- **Holds** ([`hold-review.json`](hold-review.json)). The candidate stage holds a crown whose May 2023 disc has a
  vegetated share under 0.15 ("roof, vehicle, heap or felled?"). On 11 May 2023 Ängsö's oaks, ashes and alders are
  leafless, so the first run held 12,686 crowns for that reason alone, 3,900 of them beside play, and drew only 1,217
  trees beside play. On Tjusta, with a June photo, this hold, buildings and structure suspects together held standing trees 5
  times in 106; here it is the other way round. **Decided by reason** (the
  workflow's "read holds by reason"; agent-led rule on the owner's standing order, not looked at one by one): a detector
  crown held for that reason alone, 3 m or taller, not a structure suspect, on no holding surface, outside the felling
  screen, with a presence score (vegetation, near-infrared texture, shade) at or above the calibration reference floor
  of 0.316 is entered `present`: 12,050 crowns, 3,617 beside play and 8,433 in the woodland (a held crown in the
  woodland is not drawn and its canopy is withheld from the stand fill, so leaving them held would leave the woods
  thin). On the frozen reference, measured by the script: on the calibration windows 62 of the
  63 crowns the rule releases are reference trees (52 scored, 8 on uncertain ground, 2 in the margin; one has no
  reference crown within 4 m); on the held-out windows, reported only, 34 of 37. Crowns under the floor, structure
  suspects, crowns on buildings, played surfaces, water, roads and paths, and crowns held for anything else stay held:
  beside play, the tree check's readers read them. The 479 pole-like crowns read as trees that were also held for low
  vegetation are entered `present` from the same chips (`by: "chips"`).
- **Species spot check** (`review-checklist.json`): the 12 broadleaf calls sampled beside hole 1 are all broadleaves
  on the chips (leafless crowns with their own shade in April 2021, 11 still bare in May 2023, one leafing out); no
  conifer among them.

## Candidates (round r1, after the reviews)

[`candidates.csv`](candidates.csv) (the table the compiler imports), [`candidates-summary.json`](candidates-summary.json),
[`unresolved.json`](unresolved.json), receipt [`pipeline/candidates.json`](pipeline/candidates.json). The locked r1
detector over the inner window: 41,194 laser crowns, 33,856 owned by the window. IDs continue after the ground's highest
sequence; a published record within 1.5 m (then 3 m) of a crown keeps its ID. The stage no longer stops: every felling-
screened and pole-like crown has a verdict.

| | Beside play (90 m) | Woodland | All |
|---|---|---|---|
| **Drawn one by one** (add / adjust / retain) | **4,909** (4,024 / 786 / 99) | 18,108 (15,172 / 2,535 / 401) | **23,017** |
| of which broadleaf / conifer / unknown | 2,695 / 1,094 / 1,120 | 6,552 / 7,919 / 3,637 | 9,247 / 9,013 / 4,757 |
| In the woods drawn by rule (stand) | 426 | 8,821 | 9,247 |
| Held | 445 | 1,339 | 1,784 |
| Not placed (felled or not a tree) | 9 | 30 | 39 |
| Published records merged into a crown | 146 | 422 | 568 |

- **Beside play** the first run drew 1,217 trees; after the reviews it draws 4,909. The published September placement
  has 14,991 individuals on the whole ground (`vegetation/RUN`); 3,821 of its records match a laser crown here (885
  beside play), 568 merge into one and 153 are held as records with no crown near them ("canopy present but no placed
  crown within 6 m"). On the held-out sample the published placement found 57 of 127 crowns with its stand trees
  (R 0.449) and r1 finds 94 (R 0.740).
- **Held beside play, 445**: 285 for low May vegetation alone (presence under the floor, or under 3 m), 68 low vegetation
  with a structure suspect, 31 published records with no crown, 18 pole-like crowns reviewed unclear, 29 on mapped water,
  paths, the practice ground or fairways, 6 on buildings, 6 structure suspects, 2 felling unclear. Every detector crown
  among them of 3 m and more that no review decided goes to the tree check (347); the published records are not read,
  and neither are 26 crowns read as trees on the pole chips that the structure-suspect rule (no leaf-on vegetation, no
  ground return, every pulse stopped) still holds: a hold review cannot lift that rule.
- **Held in the woodland, 1,339**: mostly low vegetation with a structure suspect (687) or alone (354), 122 records with
  no crown, 68 pole-like unclear. They are not drawn, and their canopy is withheld from the stand fill.
- **Types**: the typed calls agree with the interpreter's reference types 131 of 134 on calibration (0.978) and 135 of
  148 held-out (0.912); 43 and 25 matched crowns are unknown.
- **Unresolved** (`unresolved.json`): laser crowns with too few returns and no photo crown are never placed (the next
  evidence would be a field check or a newer leaf-on laser).

## For the owner: felled and not a tree since the laser

After the tree check the candidate stage lists **21** crowns as felled since the March 2021 laser (19 not placed and 2
removed; `felled-list-confirmed`, an owner item; each is a `candidates.csv` row with the reason "felled after 2021").
Most come from the tree check's readers; before the check there were 6:

- **The grove by holes 5 and 6**, 5 crowns 6-8 m (4 beside play, 1 just outside), about E 606075-606083,
  N 6605022-6605047: crowns and shadows in April 2021, bare ground and stumps in May 2023.
- **One pole-like crown on a clear-felled lot** with log piles in May 2023 (woodland; pole review "not a tree", its note
  says clear-felled).

Not trees, not placed (33): from the felling screen a flagstick on a green, five single returns over fields or a cleared
lot and one group of vehicles or bales; from the pole review a utility pole, seven lamp posts, a post or vehicle by a road,
three poles or flagpoles on lawns, a roof edge and a chimney, white objects by a building, the wire under power lines
(five), a jetty, three single returns over fields, and two returns 44 m and 58 m over open water.
The list with positions is in `felling-review.json` and `pole-review.json`
(verdicts `absent`, `structure`, `not-tree`).

## Species mix

[`species-mix.json`](species-mix.json): beside play 2,695 broadleaf, 1,094 conifer and 1,120 unknown of 4,909 drawn
trees (55% broadleaf); in the woodland 36%. Every hole but the 18th (29%) is flagged above the 0.3 share the check uses
(the 3rd 48%, the 15th 33%, the 12th 80%). The flag was set for conifer grounds (Johannesberg); Ängsö's reference crowns
are broadleaf-led too (69 of 127 scored held-out crowns, 60 of 82 calibration), and the spot check found no conifer among
the broadleaf calls. Accepting the flags is the owner's (`species-mix-flags`), as are the screenshots on his GPU. Unknown
records and the stand fill take the runtime's own mix (the course's species rule or the engine's conifer-led
background), so 1,120 unknown trees beside play and the woods may draw as pine and spruce on an oak ground: the
workflow's species steps (the NMD2023 map, kept in `vegetation/nmd2023-tradslag.tif`, and `species-evaluation.mjs`) were
not run in this round.

## Tree check (the release measure), reading 1

`node tools/tree-pipeline.mjs --ground angso --stage review --only tree-check` on the final candidates: 4,874 drawn
laser crowns of 3 m and more beside play, and 347 not-drawn crowns that no earlier review decided (54 more were decided
by the reviews: 26 trees, 20 unclear, 4 not trees, 4 felled; 12 trees drawn from other sources are outside the check).
Reading 1 of round r1 (sheet codes S001-S427, seed 20261213): 80 drawn trees by seed and all 347 held crowns, 427 coded
sheets in 9 batches of up to 48, drawn into a private folder that is never committed
(`output/release-angso/tree-check-r1/reading-1/`; `output/` is not git-ignored, so it must not be staged); the key stays
in the ignored cache (`angsobuild/cache/trees-2026-12-14/tree-check/r1/reading-1/key.json`). Two `tree-reader` agents
read each batch blind; this agent did not open the sheets.

**Result ([`tree-check.json`](tree-check.json)): PASS.** Eighteen readers, two a batch, each given only its own folder;
they agree on 385 of 427 sheets. Of the 80 drawn trees, 58 are settled (both readers sure): 56 stand, 1 is gone and 1 is
not a tree, so 96.6% of drawn trees stand (70.0% at the worst end of its interval). Of the 347 held crowns, 209 are
settled: 187 stand. Standing trees that are drawn: 96.2% (93.2% at worst). What both readers found was entered with
`--apply` (2 drawn trees removed, 164 held crowns returned, 22 held crowns gone), the candidates were rebuilt and
`--confirm` tied the check to the new `candidates.csv`. Two crowns where an earlier review says otherwise are left for a
person (tree-angso-041720, tree-angso-041569); 20 held crowns whose earlier verdict was unclear stay to their own rule.

The readers' notes say the May 2023 photo stood 7-20 m off the ring on some sheets. That is the relief displacement
above (a tall crown drawn away from its laser apex), not a misregistration; where they could not tell, they answered
unclear, which counts on neither side.

The reader brief now says that on an early-May photo a bare full crown among bare broadleaves is not by that a dead tree
(`.claude/agents/tree-reader.md`).

**For whoever briefs the readers.** Ängsö's newer photo is 11 May 2023, when the oaks, ashes and alders beside play are
still bare (Lantmäteriet has no later leaf-on flight over the ground). The reader brief describes the newer photo as
"leaves on" and offers `standing-dead` for "a leafless or dead stem", which counts on neither side. Bare living broadleaves
read as standing-dead or unclear would leave the drawn sample unsettled (30 settled drawn sheets are the least the check
accepts).

## Open problems and the owner's questions

1. **Held-out gate FAIL** (recall 0.740 on 127 crowns; leafless broadleaf groups and edges at 8-15 m, H15 0/4). No
   exception was written. The tree check is the release measure; if it fails twice the numbers go to the owner.
2. **Felled and not-a-tree list** (above): the owner confirms it (`felled-list-confirmed`).
3. **Species mix**: every hole but the 18th flagged on the conifer-ground threshold; unknown trees and the stand fill
   draw the engine's conifer-led mix unless the species steps are run. The owner's screenshots and frame times on his
   GPU (`species-mix-screenshots`, `runtime-cost-measured`): 23,017 individuals plus the woods' fill, against 14,991
   published.
4. **Holds by reason**: 12,050 crowns entered `present` by a rule measured on the reference (62 of 63 calibration), not
   looked at one by one. The tree check's drawn sample tests it beside play; nothing tests it in the woodland.
5. **Still held, not reviewed** (`holds-reviewed` open): 1,563 crowns on buildings or with low May vegetation, 385 of
   them beside play and 3 m or more (the tree check reads those), 1,107 in the woodland (not drawn, their canopy withheld
   from the stand fill), 71 under 3 m.
6. **Woods rule on leafless groves**: 9.6 ha of uncertain ground beside play is mostly standing oak, ash and alder the May
   photo shows bare (see Woods by rule). The rule was not refitted on this ground.
7. **Woods as canopy** was not declared (it needs two independent woodland-qualification readers).
8. **No later leaf-on photo**: a June photo after the scan, or a newer laser, would settle the leafless-crown questions
   (holds, woods rule, readers) at once.

## Reproduce

From the repository root. Only the acquire stage's `--fetch` needs Lantmäteriet's credentials, loaded from the main
checkout's env file and never printed. Raw laser, photo pixels, chips and sheets stay in the ignored cache
(`angsobuild/cache/trees-2026-12-14/`); only their hashes are evidence (the receipts in [`pipeline/`](pipeline/)).

```sh
node --env-file=<the main checkout's .env> tools/tree-pipeline.mjs --ground angso --stage acquire --fetch
node tools/tree-pipeline.mjs --ground angso --stage canopy
node tools/tree-pipeline.mjs --ground angso --stage detect
node tools/tree-pipeline.mjs --ground angso --stage verify
node tools/tree-pipeline.mjs --ground angso --stage verify --relief
node tools/tree-pipeline.mjs --ground angso --stage woods
node geo_data/course-v2/angso/vegetation/review-2026-12-14/scripts/draw-windows.mjs
node tools/tree-pipeline.mjs --ground angso --stage reference --prepare --native
node geo_data/course-v2/angso/vegetation/review-2026-12-14/scripts/draft-sheets.mjs
node geo_data/course-v2/angso/vegetation/review-2026-12-14/scripts/reference-annotate.mjs
node tools/tree-pipeline.mjs --ground angso --stage reference --freeze
node tools/tree-pipeline.mjs --ground angso --stage benchmark --tune      # calibration only
node tools/tree-pipeline.mjs --ground angso --stage benchmark --types
node tools/tree-pipeline.mjs --ground angso --stage benchmark --score
node tools/tree-pipeline.mjs --ground angso --stage benchmark --gate      # FAIL, recall 0.740
node tools/tree-pipeline.mjs --ground angso --stage candidates            # first run stops: screens unreviewed
node geo_data/course-v2/angso/vegetation/review-2026-12-14/scripts/screen-chips.mjs --screen felling --play all
node geo_data/course-v2/angso/vegetation/review-2026-12-14/scripts/screen-chips.mjs --screen poles --play near
node geo_data/course-v2/angso/vegetation/review-2026-12-14/scripts/screen-chips.mjs --screen poles --play woodland
node geo_data/course-v2/angso/vegetation/review-2026-12-14/scripts/write-reviews.mjs
node tools/tree-pipeline.mjs --ground angso --stage candidates            # rerun after each write-reviews run
node tools/tree-pipeline.mjs --ground angso --stage review --only types,mix
node tools/tree-pipeline.mjs --ground angso --stage review --only tree-check --sheets <new folder>
```
