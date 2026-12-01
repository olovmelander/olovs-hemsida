# The martall: Visby's coastal pine (30 November 2026)

The owner's request: "We really need to improve the design of the martall in Visby golf course, the martall is
iconic on Visby so we really need to get the look and feel of that tree species", with the club's course page
([Visby GK: Banorna](https://www.visbygk.com/om-banorna/)) as the reference.

![The same pine on hole 1 at golden hour, before and after](graphics/visby-martall-2026-11-30/before-golden-lone.jpg)
![](graphics/visby-martall-2026-11-30/after-golden-lone.jpg)

## What a martall is

A martall is not a species. It is Region Gotland's word for a *vindpinad tall*, a wind-tormented Scots pine
(*Pinus sylvestris*): on Gotland's coast a pine kept low, crooked and slow for centuries by the wind and the thin
soil over limestone. Gotland's pines are crooked but dense and resinous next to the mainland's, small wind-pruned
pines on its headlands are 200 to 300 years old, and old pine forest on limestone is in Sweden found mainly on
Gotland. Exposed trees are *flagged*: their windward shoots are killed or stunted, so the crown grows out to
leeward, and a leader lost to the wind lets the side branches turn up into several leaders. That is the
many-stemmed martall.

The club's own photographs show the rest (Jacob Sjöman's, kept as research in
[the September study](graphics/visby-coastal-pine-2026-09-16/reference/), never as textures):

- **465** (the principal reference): a thick trunk leaning hard from its foot, a knee and a low fork, one leader thrown
  out level as a long arm, the crown a broad flattened wing of dense needle pads with sky beneath it;
- **567** (the woodland edge): trunks that snake in S-bends, long limbs held out level and turning at elbows,
  flame-orange upper bark against grey below, silver dead twigs bristling all through the bare inner wood, and
  needles only at the limbs' ends;
- the owner's three references of September ([kept here](graphics/visby-martall-2026-09-21/reference/)): a swept
  flag tree, a serpentine trunk, and three stems from one foot under one flat crown.

## What was wrong

Visby's pine since 26 November was `scots_pine.py`'s coastal family on the September skeleton: a thin smooth stem,
a handful of limbs and round clumps of leaf-like fans (its sprig atlas was rounded rosettes). In the player it
read as an oak or an acacia. And Visby's measured pines are drawn far narrower than the template: their median
is 8.0 m tall with a 3.5 m crown radius, against the template's 9.63 m and 9.53 m, so a typical pine is the
template squeezed to **0.45** of its width to height (0.86 to 0.30 between the 10th and 90th percentile, over
38,000 pines). A thin stem and a few limbs squeezed that much are a pole with a mop.

The September boxes stay: they are the owner's decision, and the placement records, the facility test and the
prepared data are built on them. The martall is authored inside them to read after that squeeze, and judged in
the player.

## The model

`tools/blender-tree-study/realistic/martall.py` (Blender, data API, seeded) grows three habits in the three boxes,
the wind along +x (the course turns each tree by its own heading):

| variant | habit | after |
|---|---|---|
| 0, 9.63 x 9.53 m | **vindpinad**: the trunk leans from its foot to a knee and a low fork; a low arm thrown out level to leeward, an upper leader climbing and turning over it, a stunted dead limb to windward | photograph 465, owner reference 1 |
| 1, 10.17 x 8.63 m | **flerstammig**: three serpentine stems from one foot, twisting apart and back under one flat tiered umbrella | owner reference 3 |
| 2, 11.06 x 8.01 m | **slingrande**: one trunk in S-bends, its lowest limbs dead and silver, the living ones thrown out level from its elbows to carry the crown as cloud layers | photograph 567, owner reference 2 |

![The three habits, hero tier, in Blender](graphics/visby-martall-2026-11-30/blender-three-habits-hero.jpg)

- **Wood:** each habit's scaffold (trunk, stems, leaders) is authored; its limbs grow in short runs that zig-zag at
  elbows, held near level and pulled to leeward (a limb thrown to windward far less, or it hooks round on itself).
  Their outer half branches to pads; their inner half is bare and carries dead twigs. The trunks swell and hollow
  in slow lobes and spread into roots at the foot. A forking trunk keeps its girth into the fork.
- **Bark** (per vertex, over the inland pine's bark atlas): fissured grey plates low on the trunk, the flame
  orange of Scots pine's upper bark from about a third of the height up the trunk and along the limbs, grey-brown
  small branches, weathered grey dead wood.
- **Crown:** flat cushions of needles at the limbs' ends, a second clump partway along a branch so a tier fills
  into a mass, set at uneven heights and drawn out to leeward. Each cushion's cards stand up out of its top (its
  bristling upper face), lie flat under it (its dark flat underside, and what a high sun's shadow sees) and thrust
  out at its rim. The normals lean into each cushion and toward the open sky round it (the ambient pass of
  `scots_pine.py`).
- **Needles** (`martall_sprigs.py`, Cycles on the CPU into the usual 2 x 2 atlas): each card is a cushion of about a
  hundred short shoots crowded through a dome, every shoot a bottle brush of paired 3-4.5 cm needles swept forward
  round it, the year's paler flush and a bud at its tip, the older needles darker and partly shed. Cells 0 and 1
  stand up (tops and rims), 2 and 3 are flatter, older and twiggier (undersides). Near-neutral pigments: the
  player multiplies them by the `tall` palette the owner kept (the darker `martall` palette was the declined
  September proposal and is not used).
- **The fit:** every tier is held to the shipped crown's six faces (each side scaled on its own, the crown's base
  landing on the placement record's 3.48 m), to each tier's shipped triangle count exactly and to outward-facing
  bark (`scots-pine-assets.test.mjs`). The full tier is the same skeleton with fewer rings and sides, half the dead
  twigs and fewer, larger cards. `martall.py` reports each side's scale (`martall-report.json`); all are within 0.68-1.31. Hero
  tiers carry 2,134-3,100 triangles of wood and 1,188-1,682 cards, full tiers 686-1,030 and 763-915.

## More of each habit

The owner's second request the same day: keep these three, and model more variations of each. Each habit now
grows as two more trees, so a stand of 38,000 pines draws nine forms, each habit still a third of them:

| habit | original | variation 1 | variation 2 |
|---|---|---|---|
| vindpinad | photograph 465 | **flagga**: its windward limbs dead, everything living streaming downwind | **låg**: the mirror image, forking low, its tiers set lower |
| flerstammig | three stems | **tvilling**: two stems twisting round each other | **spretig**: three stems splayed wide under a broader umbrella |
| slingrande | photograph 567 | **torrtopp**: stag-headed, a crooked grey dead top over the crown | **lutande**: the serpentine stem leaning hard, its tiers thrown downwind |

![Vindpinad: the original, flagga and låg](graphics/visby-martall-2026-11-30/blender-variations-vindpinad.jpg)
![Flerstammig: the original, tvilling and spretig](graphics/visby-martall-2026-11-30/blender-variations-flerstammig.jpg)
![Slingrande: the original, torrtopp and lutande](graphics/visby-martall-2026-11-30/blender-variations-slingrande.jpg)

- **How** (`RECIPES` and `varied` in `martall.py`): a variation re-bends its habit's scaffold (lean, fork height,
  another S in the stem, a slow twist up it, the mirror image across the wind, one stem's reach longer or shorter,
  a stem left out), throws its limbs again (their angles, lengths and pitch, now and then one dead or lost to the
  wind; for the flagged tree every limb to windward), and grows every branch, pad and twig from its own random
  numbers. A recipe draws again while its fit would stretch or squeeze any side by more than 0.7-1.45.
- **The box, not the faces.** Held to the original crown's six faces, every variation came back to the same
  silhouette. A variation fills its habit's box instead (`fit_box`): its reach and top as the loader fits them, and
  its crown no lower than the habit's, which is what the placement record's facility test reads. Each tier keeps its
  habit's triangle count. The three originals come out byte for byte as they were.
- **The player** (`ghibli-trees.mjs`): the tree library may now carry more forms of a species than the catalogue.
  A further form names the catalogue variant whose box, placement and fallback meshes it shares (`habit`) and its own
  seed; the player spreads the trees over all the forms by position, as before. The loader's cap went from 4 forms
  to 12. `?martallforms=3` draws the three originals alone (display-only: the same trees, planted where they were).
- **Cost**, the same build with nine forms and with three, Visby on the RTX 5080: 24-36 more draw calls, GPU time
  within the runs' noise (+0.06, +0.33, -0.85 and +0.52 ms on four views), the same boot (opening compile 40-320 ms
  longer: more tree materials), and on a first visit 1.7 MB more to download at high quality, 0.6 MB on a phone.
  Clean boots on both backends at both qualities.
- **Shadows**, each new form with the proof's `--variant 3..8`: every mesh-against-impostor row passes except the
  low wind-leaning form at a 62° sun on the finest box (0.785 against 0.80; main's pine fails one such row too, at
  0.726). At the farthest box (2,200 m, zoomed right out) most new forms keep 0.59-0.72 of their impostor's shadow,
  the known gap above, a little deeper.
- **It needs a bake.** The loader is engine code every course runs, so this change expires every course's prepared
  data until `tools/gpu-pass.mjs` bakes all sixteen layouts again (the martall itself needed none).

| three forms | nine forms |
|---|---|
| ![](graphics/visby-martall-2026-11-30/three-forms-fairway.jpg) | ![](graphics/visby-martall-2026-11-30/nine-forms-fairway.jpg) |
| ![](graphics/visby-martall-2026-11-30/three-forms-golden-woodland-edge.jpg) | ![](graphics/visby-martall-2026-11-30/nine-forms-golden-woodland-edge.jpg) |

## The inland pine and the birch

The owner's third request the same day, after a survey of every species in the player (seven courses, a lone tree
of each by a hole): improve the inland pine (314,000 trees on those seven courses) and the birch (77,000) before the
bake. Spruce (271,000; its sprays read as fern fronds close up) is the next job; the oak and alder (about 15,000
each) were left as they are.

- **The inland pine's needles** are the martall's cushions (`martall_sprigs.py ... inland`, `pack_scots_pine.mjs`).
  Its crowns were the old leafy fans and read as broadleaf. Two inland branch ends were tried first, round tufts of
  shoots and then long brushes along open twigs; on the pine's 1.85 m cards their separate masses mipped into ovals
  and read as small round leaves, worse than before. The dense cushions keep a ragged, dark needle mass at every
  distance. The models are unchanged (byte for byte): only the atlas is new.
- **The birch** (`woodland_trees.py`, `woodland_sprigs.py`, `bark_pbr.py`), after the owner's references (three
  *Betula pendula* studio renders: mature weeping birch with 1.8 m scale figure, ascending-tiered silver birch, and
  close-up bark/weeping leaves — "we just need to do a lovely birch", "better modelled and more visually stunning and
  perfect"), in seven rounds. Round 3's long curtains read as a willow; round 4's limbs read as "straight branches
  sticking out"; round 5's crown read as a thin pale veil; round 6 raised the budget to the catalogue ceiling
  (`BIRCH_TRIS`: hero 6,500, full 2,552), but its 10–12 parallel straight comb strands of tiny leaves (`0.026–0.036`
  cell length) still mipped into fuzzy vertical static in-game, its trunk UVs were vertically stretched ~2.3× by the
  flared root radius, and twin-stemmed Form 1 had a visible trunk join gap and lower-bole bend. Round 7 rebuilt the
  leaves, skeleton, bark UVs, and crown layers to match all three references:
  - **two-role double-serrated deltoid sprig atlas** (`woodland_sprigs.py` `birch_blade` + `birch_branchlet`,
    `CURTAIN = 0.68`, no horizontal fence bar): ovate-deltoid serrated silver-birch leaves (`width 0.42`, ~2.2× larger
    and crisper than round 6 so individual leaves remain readable at playing distance alongside oak and alder, with
    veining, 3D midrib fold, and front-to-back depth shading). Cells 0–1 are lush broad arching plumes on forked dark
    twigs (core/bough volume); cells 2–3 are graceful curving dark-brown weeping trails with staggered lacy tips;
  - **three distinct Scandinavian silver birch forms** (`weeping_birch`) with **real organic secondary forks** and
    **seamless trunks** (continuous single-tube stems on Forms 0 & 2 with subtle 4-lobe root flare; silky-smooth lower
    bole and embedded Y-fork on Form 1 — eliminating the trunk crack and lower-bole kink):
    - Form 0: classic mature weeping silver birch (reference 1), conical-teardrop envelope widest at 25–35% height,
      ragged undulating weeping hem (`BIRCH_HEM = 0.19 ± 0.05`), softly nodding weeping crown apex;
    - Form 1: twin-stemmed weeping birch, two diverging-then-rising luminous white stems under a broad weeping crown;
    - Form 2: ascending-tiered silver birch (reference 2), steeper forked white limbs with airy lively feathery sprays
      and delicate weeping tips;
  - **two-layer tumbled foliage & per-bough normals** (`birch_spray`, `bake_tree`): arched plumes (`cells 0–1`) clothe
    bough shoulders at steep varied 3D angles (no flat horizontal shelves), paired with 3D cross-angled weeping cascades
    (`cells 2–3`, `BIRCH_SLANT = (0.40, 0.50)`), blended with per-bough cluster normals + `light_canopy` BVH occlusion.
    Card size dropped from `BIRCH_CARD` 14.0 to `12.0` (`aspect 0.68`), cutting overdraw area ~19% while reading far fuller;
  - **crisp horizontal birch bark UVs & foot** (`birch_bark`, `bake_tree`): fixed the ~2.3× vertical UV stretch on
    birch trunks by computing horizontal tile wraps from representative mid-bole radius rather than the flared root
    (`v_scale = 1.25`), added fine lower-bole rings (`0.18 m` hero) so the rugged dark fissured foot (`BIRCH_FOOT = 0.088`,
    ambientCG Bark 004) transitions cleanly into bright chalky silver-white bark (TextureCan Wood 0027) with sharp
    horizontal lenticels and triangular branch-collar chevrons;
  - **richer emerald-lime foliage palette** (`REALISTIC_FOLIAGE.bjork`: `[0x1c351d, 0x48792f, 0x8db951]` in
    `ghibli-foliage-material.mjs`): deeper cool-forest interior shadow and crisp sunlit leaf highlights without pale
    chartreuse washout; autumn gold (`?ljus=host`) stays vivid.

  **Performance (Round 7 vs Round 6):** identical draws and triangle ceiling (hero 6,500: wood 2,098–2,536 + 1,982–2,201
  cards; full 2,552: wood 684–930 + 811–934 cards). Uncapped (`fps=0`) 3-round interleaved RTX 5080 timings, Round 6 vs
  Round 7: high quality Ängsö 1 `4.65 -> 4.65 ms` (`0.00 ms`), Tjusta 12 `2.95 -> 3.28 ms` (earlier pass `2.69 -> 2.62 ms`,
  within clock spread); low quality (phone `full` tier) Tjusta 12 `2.10 -> 1.84 ms` (**`-0.26 ms` faster**, reclaiming
  round 6's leaf-area cost via `BIRCH_CARD = 12.0`), Ängsö 1 `2.82 -> 2.95 ms` (inside spread). The bark stays 512 px
  colour / 256 px relief (~1.1 MB desktop, none on phones).

![The three birch forms in Blender](graphics/visby-martall-2026-11-30/blender-birches.jpg)
![One with a 1.8 m person for scale](graphics/visby-martall-2026-11-30/blender-birch-scale.jpg)

| | |
|---|---|
| the strand texture, four cells | ![](graphics/visby-martall-2026-11-30/birch-curtain-atlas.jpg) |
| the two barks, one 0.6 m tile each | ![](graphics/visby-martall-2026-11-30/birch-bark-atlas.jpg) ![](graphics/visby-martall-2026-11-30/birch-foot-atlas.jpg) |
| a birch's foot at 3 m, before and after | ![](graphics/visby-martall-2026-11-30/birch-bark-before.jpg) ![](graphics/visby-martall-2026-11-30/birch-bark-after.jpg) |

  Spruce, alder and oak come out of the same builders byte for byte as before. The birch keeps its boxes; its wood is
  1,784-2,360 triangles in the hero tier, and everything else is leaves.
- **Revisions:** `realistic-v2-2026-11-30` and `realistic-visby-2026-11-30` (the birch's bark is in both
  catalogues). The catalogues are fetched network-first and every file is named by its hash, so a returning
  visitor gets the new trees at once.

| | before | after |
|---|---|---|
| inland pine | ![](graphics/visby-martall-2026-11-30/pine-before.jpg) | ![](graphics/visby-martall-2026-11-30/pine-after.jpg) |
| birch | ![](graphics/visby-martall-2026-11-30/birch-before.jpg) | ![](graphics/visby-martall-2026-11-30/birch-after.jpg) |
| birch trunks | ![](graphics/visby-martall-2026-11-30/birch-trunks-before.jpg) | ![](graphics/visby-martall-2026-11-30/birch-trunks-after.jpg) |

**Shadows** (`check-tree-shadows --species 1|2 --woodland`, each `--variant`, WebGPU, against main's in the same
sitting). The inland pine fails no row main's does not. The birch's mesh-against-impostor rows, all three forms:
on the desktop map 0.788-1.0, three rows of the eighteen just under their gates (0.788 and 0.794 against 0.80 under a
62-degree sun on the finest box, 0.758 at 850 m passing; one reading of 0.689 at 9.4 degrees that other runs put at
0.85-0.89); on the phone's map 0.722-1.0, two rows just under 0.75 (0.722, 0.741). Main's birch passes these with a
little more margin: hanging strands seen nearly edge-on from a high sun cast thin shadows that a 128 px impostor
frame matches less well, and tilting the cards further from plumb, which closes the gap, made the sprays splay
sideways like plates (round 4's look). This is the trade made; the rows stand as a known gap.
The readings of 0, identical low pairs and negative crossfade shares are the harness's flakes, in both builds.
Round 6, run twice: the 62-degree finest box reads 0.781 / 0.806 / 0.814 for the three forms (round 5 0.763-0.796
on the same rows), so form 0 alone stays just under 0.80, in both runs; on the phone's map the 62-degree 850 m row
reads 0.68-0.744 (round 5 0.654-0.694).
Round 7, run twice cleanly: desktop 62-degree finest box reads **0.826 / 0.788 / 0.852** (form 0 passes with **zero
failures** across both runs, closing round 6's 0.781 gap; form 2 passes at 0.852; twin-stemmed form 1 sits at 0.788
with massRatio 0.995, passing at 850 m with 0.853). On the phone's map (`--low --tier full --map-size 1024`), **all
three forms now pass the 62-degree 850 m gate on both runs** (**0.830 / 0.794 / 0.919** vs 0.75; form 2 passes with
zero failures across all rows). The only remaining phone-tier shortfall is coarse 1,150 m (2.25 m texel) impostor
shadow retention on forms 0–1 (0.715–0.724 vs 0.75).

**Clean boots:** Ängsö, Tjusta, Norrfällsviken and Visby on WebGPU and WebGL2, high and low quality, all clean.
**The map's trees** were baked again for both catalogues: every course's map now draws the woodland library's trees.

## What it touches

- `apps/golf/src/data/scots-pine-assets.mjs`'s coastal entry and its files (`pack_martall.mjs`). That folder is
  outside the source revision's hashed folders, so the martall alone expires no course's prepared data (its further
  forms do, through the loader: see above). The inland entry is byte for
  byte as it was, and `pack_scots_pine.mjs` now packs the inland pine only, so rebuilding it cannot undo this.
- `realistic-visby.json` (the `kust` catalogue) is unchanged: the placement record, the crown envelope and
  `?treeArt=0` read it. Plantings, exclusions and the facility test are unchanged.
- The map: `bake-map-trees.mjs --only visby` re-baked Visby's catalogue, its five species drawn from the player as
  it now is. The woodland library (26 November) chose its own impostor grids, 16 frames of 64 px for an open pine,
  which the map's shader (8 a side) cannot read, so the bake now forces every tree to the map's 8 x 192 px grid.
  `--only` keeps the other catalogue's record and files as they are.

## Checks

- `pnpm exec vitest run apps/golf`: 265 files, 2,358 tests; the map's 394 again after its bake. `lint-app.mjs`,
  the build and `check-app-build.mjs` pass.
- `check-gpu-clean-boot.mjs --course visby --backend both`, high and low quality: 4 of 4 clean.
- Pictures on the RTX 5080: the same pines, cameras and lights from the two builds (below).

### The shadow proof

`check-tree-shadows --course visby --species 1 --woodland`, each `--variant`, WebGPU, on main's pine and on the
martall: desktop (hero, 2048 map) and phone (`--low --tier full --map-size 1024`). The gates are 0.80 (finest boxes)
and 0.75 (850 m) for mesh against impostor, and 0.75 for the shadow a coarse box keeps.

| rows that fail | main's pine | the martall |
|---|---|---|
| mesh against impostor | variant 1, 61.7° sun, 850 m box: IoU 0.726 | none (0.82-1.0 on the finest boxes) |
| shadow kept, desktop | variant 0, 2200 m: impostor 0.698 | variant 0, 2200 m: impostor 0.73 (27.4° sun), mesh 0.61 (9.4° sun); variant 2, 2200 m: 0.747 |
| shadow kept, phone | variant 2, 1150 m: impostor 0.691 | variant 1, 1150 m: impostor 0.748; variant 2, 850 m: impostor 0.718 |

The first martall failed the agreement rows on the wind-leaning tree (0.72 at a 62° sun): its tiers stood 3 m
apart, and the impostor, blending neighbouring views, ghosted their offset. Filling that band between the tiers (as
photograph 465's crown is filled), larger cards and more of them laid flat brought every agreement row through.
What remains is the same kind of gap main's pine has: a crown with sky between its tiers loses part of its shadow
in a coarse box's 0.8-2.1 m texels under a low sun, most on the wind-leaning tree at a 9.4° sun when zoomed out to
the 2.2 km box. It stands as a known gap.

The harness is not steady: in both builds some runs read a box as 0 (or as an identical low pair for mesh and
impostor) while the same row's "before" reads 0.94, and some crossfade shares come out negative. Those reads moved
from box to box between runs and are not counted above.

## Pictures

The same trees from the same eye, the HUD hidden, before and after. Hole 1's lone pines, the woodland edge at
golden hour, the fairway view, and the woodland edge at low quality (the full tier every phone draws).

| before | after |
|---|---|
| ![](graphics/visby-martall-2026-11-30/before-day-lone.jpg) | ![](graphics/visby-martall-2026-11-30/after-day-lone.jpg) |
| ![](graphics/visby-martall-2026-11-30/before-golden-woodland-edge.jpg) | ![](graphics/visby-martall-2026-11-30/after-golden-woodland-edge.jpg) |
| ![](graphics/visby-martall-2026-11-30/before-day-fairway.jpg) | ![](graphics/visby-martall-2026-11-30/after-day-fairway.jpg) |
| ![](graphics/visby-martall-2026-11-30/before-phone-woodland-edge.jpg) | ![](graphics/visby-martall-2026-11-30/after-phone-woodland-edge.jpg) |

## All-species PBR bark, spruce, Scots pine, oak and alder audit (1 December 2026)

Following the birch round 7 review, the owner asked to audit and upgrade the design, foliage, and bark of every
remaining species using Blender and real photographic reference material.

### 1. CC0 1.0 photogrammetry PBR bark across all five species (`bark_pbr.py`, `sources.json`)

Every non-birch bark previously came from synthetic periodic Voronoi / sine textures (`bark_atlas.py`) — reading as
cartoonish polygonal plates on pine/martall, flat pebbles on spruce, and smooth plastic cylinders on oak and alder —
and `Wood.tube` wrapped U from the flared root radius, stretching bark vertically by ~1.7–2.3×. All four remaining
species now ship verified CC0 1.0 seamless 2K photogrammetry scans (resampled to 512 px colour / 256 px OpenGL normal +
height via `bark_pbr.py`, recorded with URLs and SHA-256 checksums in `sources.json`), paired with mid-bole UV wrap
correction and 4-lobe root buttresses in `woodland_trees.py` and `scots_pine.py`:

| species | CC0 1.0 PBR source | publisher | visual role |
|---|---|---|---|
| `björk` | Wood 0027 + Bark 004 (foot) | TextureCan / ambientCG | Chalky silver-white lenticels over dark fissured charcoal foot |
| `tall` & `martall` | Pine Bark (`pine_bark`) | Poly Haven | Chunky scaly fissured pine plates under grey-to-flame-orange vertex ramp |
| `gran` | Bark 014 (`Bark014`) | ambientCG | Flaking reddish-brown European fir/spruce scales |
| `ek` | Bark Willow 02 (`bark_willow_02`) | Poly Haven | Deeply furrowed interlaced silver-grey pasture oak ridges |
| `al` | Bark 002 (`Bark002`) | ambientCG | Tightly fissured dark weathered riparian alder bark |

`REALISTIC_BARK.reliefBy` in `ghibli-foliage-material.mjs` was re-balanced from `{ ek: 2.4, al: 2.2 }` to
`{ ek: 1.75, al: 1.45 }` for photographic OpenGL normal maps.

### 2. Norway spruce (`gran`, 271,000 trees)

- **New 3D bottle-brush sprig atlas** (`woodland_sprigs.py` `spruce_shoot` + `spruce_branchlet`, added to
  `woodland-sprigs.mjs` with a 512 px `lowAtlas` for phones): replaces the legacy flat 2D fishbone fern combs from
  `sprig_atlas.py`. Cells 0–1 model lush, airy-yet-rich 3D conifer bough fans with individually legible 4-angled
  needles radiating in golden-angle phyllotaxis; cells 2–3 model pendulous *Picea abies* hanging drapery curtains.
- **Three Scandinavian spruce forms** (`woodland_trees.py` `spruce()`): smooth ski-jump pagoda boughs (stopping wood
  at 78% of span so no bare sticks poke out), layered sweeping plumes + cross-paired hanging drapery curtains, crisp
  slender northern steeple spires, and warm cinnamon-brown flaking bark. Form 0: full low forest skirt; Form 1: tall
  clear-bole woodland spruce with blunt snapped lower dead stubs; Form 2: deeply weeping old-growth *slokgran*.
  Budgets kept strictly within shipped limits (hero 6,356–6,500 tris: 1,848–2,040 wood + 2,215–2,326 cards; full
  2,516–2,552 tris: 828–972 wood + 772–862 cards).

### 3. Inland Scots pine (`tall`, 314,000 trees)

- **Organic mature Swedish Scots pine habits** (`scots_pine.py` `inland_skeleton`, `wood_mesh`, `foliage_sites`,
  `crown_mesh`): stouter buttressed gently curved boles dividing seamlessly into 2–3 gnarled terracotta-orange
  co-leaders (classic tall fairway umbrella, asymmetric forest-edge crook, broad ancient 3-leader veteran), authentic
  grey-to-flame-orange bark vertex colours with blunt silver dead snags, and two-role `martall_sprigs.py inland`
  cushion placement (cells 0–1 standing sunlit dome tufts + cells 2–3 darker flat pad undersides) leaving glowing
  terracotta inner limbs visible against the sky. Exact shipped 6-face crown envelopes, triangle budgets, and
  `> 0.997` outward bark pass `scots-pine-assets.test.mjs`.

### 4. Swedish pasture oak (`ek`) & black alder (`al`)

- **Pasture oak (`ek`)**: dedicated `oak_blade` / `oak_branchlet` in `woodland_sprigs.py` (terminal rosettes of bold
  deeply wave-lobed *Quercus robur* leaves); rebuilt `oak()` in `woodland_trees.py` with one continuous seamless
  buttressed bole-to-leader tube, Catmull-Rom curved spreading boughs (eliminating low-poly angular elbows and the
  hollow center hole), 100% triangle budget utilization (`1,184–1,376` wood + `1,823–1,970` hero dome cards), and rich
  summer oak green (`REALISTIC_FOLIAGE.ek = [0x1c321a, 0x42682d, 0x7c974a]`, replacing the khaki-yellow palette).
- **Black alder (`al`)**: dedicated `alder_blade` / `alder_branchlet` (glossy obovate notched *Alnus glutinosa* leaves
  with woody alder cones); rebuilt `alder()` in three riparian forms (single conical-oval lakeshore stem, seamless
  twin-stemmed waterside tree, three-stemmed coppice clump) with 3D dome puff orientation (eliminating edge-on card
  slices and protruding sticks) and deep riparian emerald green (`REALISTIC_FOLIAGE.al = [0x183423, 0x3d663f, 0x789c60]`).
- **Palette harmony**: `REALISTIC_FOLIAGE.gran` deepened slightly to `[0x142a22, 0x365b41, 0x708d62]` so all five
  species read cleanly side by side across daylight, golden hour, autumn, and winter.

| species | before | after | bark closeup |
|---|---|---|---|
| Norway spruce (`gran`) | ![](graphics/visby-martall-2026-11-30/spruce-before.jpg) | ![](graphics/visby-martall-2026-11-30/spruce-after.jpg) | ![](graphics/visby-martall-2026-11-30/spruce-bark-after.jpg) |
| Inland Scots pine (`tall`) | ![](graphics/visby-martall-2026-11-30/pine-before.jpg) | ![](graphics/visby-martall-2026-11-30/pine-after.jpg) | ![](graphics/visby-martall-2026-11-30/pine-bark-after.jpg) |
| Visby martall (`tall` bark) | ![](graphics/visby-martall-2026-11-30/after-day-lone.jpg) | ![](graphics/visby-martall-2026-11-30/martall-bark-after.jpg) | |
| Pasture oak (`ek`) | ![](graphics/visby-martall-2026-11-30/oak-before.jpg) | ![](graphics/visby-martall-2026-11-30/oak-after.jpg) | ![](graphics/visby-martall-2026-11-30/oak-bark-after.jpg) |
| Black alder (`al`) | ![](graphics/visby-martall-2026-11-30/alder-before.jpg) | ![](graphics/visby-martall-2026-11-30/alder-after.jpg) | ![](graphics/visby-martall-2026-11-30/alder-bark-after.jpg) |

### Verification (1 December 2026, all five species upgraded)

- **Tests & builds:** `lint-app.mjs`, `vite build`, `check-app-build.mjs`, `vitest run apps/golf` (265 files, 2,360
  tests), map-tree re-bake for both `realistic` and `visby` (21 files, 394 map tests), and 16/16 clean GPU boots
  (Ängsö, Tjusta, Visby, Norrfällsviken × WebGPU & WebGL2 × hi & lo; max vertex outputs ≤ 14).
- **Solo uncapped RTX 5080 hardware GPU timings (`?fps=0&gputime=1`, 3 interleaved rounds, vs Birch R7 baseline):**
  - `angso-h1-hi`: `2.95 -> 3.21 ms` (`+0.26 ms`) | `angso-h1-lo`: `1.64 -> 1.70 ms` (`+0.06 ms`)
  - `tjusta-h12-hi`: `2.88 -> 2.95 ms` (`+0.07 ms`) | `tjusta-h12-lo`: `1.90 -> 2.03 ms` (`+0.13 ms`)
  - `visby-h1-hi`: `2.56 -> 2.56 ms` (`0.00 ms`)
- **Two-pass WebGPU shadow proof (`check-tree-shadows.mjs`, desktop 2048 & phone 1024):**
  - `gran`: desktop 62° finest `0.859 / 0.885 / 0.884` (all pass), phone 62° 850 m `0.835 / 0.884 / 0.927` (all pass;
    known low-sun gap: form 0 9.4° 850 m reads `0.444` across both passes).
  - `tall` (inland): desktop 62° finest `0.882 / 0.852 / 0.864`, 850 m `0.906 / 0.904 / 0.906`; phone 62° 850 m
    `0.855 / 0.885 / 0.904` (known low-sun gap: phone form 1 at 4.6°/9.4° reads `0.680 / 0.676`).
  - `al`: desktop 62° finest `0.943 / 0.945 / 0.939`, phone 62° 850 m `0.826 / 0.793 / 0.841` (0 phone failures).
  - `ek`: desktop 62° finest `0.900 / 0.864 / 0.893`, 850 m `0.940 / 0.916–1.000 / 0.919`; phone 62° 850 m
    `0.897 / 0.893 / 0.938` (**0 failures across all desktop and phone rows on both passes**).

## Open

- **One wind.** Real martallar on a shore lean the same way; the course gives every tree its own heading, so
  neighbours lean every way. A prevailing heading for Visby's pines is a yaw rule in the engine or the vegetation
  records, so it was left out here.
- **The boxes.** Visby's pines are drawn at about 0.45 of the template's width to height. Boxes fitted to the
  measured trees would draw them undistorted, but they touch the placement records and the catalogue, so they are
  the owner's call.

## Rebuild

```sh
blender -b --factory-startup -P tools/blender-tree-study/realistic/martall_sprigs.py -- <work>
blender -b --factory-startup -P tools/blender-tree-study/realistic/martall.py -- <work>
node tools/blender-tree-study/realistic/pack_martall.mjs <work>
pnpm --filter @banvy/golf dev --port 8741
BANVY_GPU=1 node tools/bake-map-trees.mjs --url http://localhost:8741/ --only visby
```

## Sources

- Visby GK, [Banorna](https://www.visbygk.com/om-banorna/) and its gallery photographs 465 and 567 (Jacob Sjöman).
- Region Gotland's local vocabulary, *martall*: *vindpinad tall* (cited in [the September study](graphics/visby-martall-2026-09-21/research.md)).
- [Halle-Vagnaren and its wind-pruned pines](https://norgig.com/wildwood/halle_vagnaren/se/p_5.html) and
  [Bränting's heath](https://norgig.com/wildwood/brantingshaid/se/p_13.html): ages, and Gotland's crooked, dense pines.
- Länsstyrelsen Gotland, [barrskog](https://www.lansstyrelsen.se/gotland/natur-och-landsbygd/hotade-arter/hotade-djur-och-vaxter/barrskog.html): old pine forest on limestone.
- [Krummholz](https://en.wikipedia.org/wiki/Krummholz): flagged crowns, killed windward shoots, side branches turning up when the leader is lost.
