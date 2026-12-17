# The rock beside play, traced from the photos and the laser (14 December 2026)

The owner, 13 December 2026: "how do we get the rock formations to be seen on the detailed 3d and light 3d?" and
"Rock with boulders", and "if you find a good way for that we need to be able to trace and have it in the pipeline
etc. ... save it so it can be reused making other courses or updating courses." Until then a ground's rock was
whatever its builder had drawn (Johannesberg: nine hand rings of rock and rubble by the 6th and the 13th, read by
the blind look of 13 December as flat grey patches), and no ground had a stone a golfer could see.

This is the rock step: a tool that traces the rock beside play and its stones on any published ground, a record
that is looked at and blind-reviewed as rings are, and both modes standing the result from one set of functions.

## The tool

```sh
node tools/rock-trace.mjs --ground <id> [--photos-root <checkout>] [--laser-root <checkout>]   # trace: sheets and blind sheets in output/rock-trace/<id>/
node tools/rock-trace.mjs --ground <id> --record --reviewer "<who, on what>"   # the first look, recorded: the record
node tools/rock-trace.mjs --ground <id> --second <verdicts.json>      # the blind look (.claude/agents/ring-reviewer.md)
node tools/rock-trace.mjs --ground <id> --resolve <sheet>="why" | --fault <sheet>="what"
node tools/rock-trace.mjs --ground <id> --check [--looked]
```

The rebuild runs it as its `rock` step, after `water` (`tools/course-rebuild.mjs`), and its quality step checks that
every pack stands the record's stones.

The driver gathers the job from the published ground: every layout's model compiled as its pack is, its hole
lines, the ground mapped as something else (the water tracer's dry ground: played surfaces, scenery, car parks,
buildings and ways, with sand, yards and farmland), the water, the builder's own rock as seeds, the ground's
4-band photos (the water tracer's `orthophoto-*.json`, private, under the ground's cache) and, where the ground's
tree cache holds them, the laser's ground returns (`tools/rock-trace-laser.mjs`, from the COPC tiles: class 2 and 9). The private caches may live in different
checkouts: `--photos-root` names the one with the photos, `--laser-root` the one with the tree cache's COPC tiles.
The photo and laser work is `packages/course-geo/mapping/trace-rock.py`; it needs the mapping environment
(`BANVY_MAPPING_ROOT` names a checkout that has one).

## What it decides

- **Only beside play.** Rock within 110 m of a hole line or the practice ground (the range and the practice greens,
  as the trees' near zone has them), stones within 90 m. Tjusta's outcrop island between its range and its practice
  green, 139 m from any hole line, was the blind look's largest miss there.
- **Bare rock** is grey, cool and bare in summer. Each leaf-on photo is calibrated on itself, on the ground's own
  mapped turf against its own mapped paths, roads and car parks. A pixel is rock where its vegetation index lies
  well below the turf's, it is as bright and as grey as the paths and no warmer, and it is so in every leaf-on year.
  Bare rock is rock in spring too: not green, not tan and not dark in the leaf-off photo, however bright. Tjusta's
  2025 summer was a drought, and its hay meadow beside a ditch was as bare and grey as rock in 2025 and 2023 (the
  blind look's largest outline there, 550 m² running 20 m into the meadow); it is tan in spring. Ground dug after the
  spring photo was green or in shade then: a ditch's fresh spoil, a gravel road cut through a wood since 2021.
- **Lichen rock**, most of an outcrop and never as bright as a path, is read from two seasons together: bare and
  lit in the newest summer photo, grey and not green in the leaf-off spring photo (dormant grass is tan there; turf
  has greened; rock has done neither), neither in shade nor far brighter than the rough. Colour alone took an
  unmapped gravel lot, a fenced court, a dirt pile and lawns in a building's shade round Johannesberg's manor, so
  lichen rock must also **stand up out of the ground**: the laser's ground model there lies 0.3 m above itself
  opened by a 16 m square (a glacier-scoured outcrop, a boulder or a clearance cairn).
- **The newest summer is a leaf-on photo.** Lichen rock and outcrops are read from the newest year with a leaf-on
  photo, never a leaf-out one: Ängsö's newest, of May 2023, shows a broadleaf wood's bare grey crowns, and read as
  newest it took 958 areas (63,770 m²), mostly crowns. A leaf-out year still checks bare rock as every other year
  does, which can only take rock away (15 December; Johannesberg's and Tjusta's newest is a leaf-on 2025).
- **A slab is rock as a whole.** A gravel lot or yard, a court or a farm yard's stacks are as bright and grey as a
  slab, so every slab must be mottled across as granite is with its cracks and lichen (the spread of the summer
  photo's brightness over 1.1 m: granite 0.07-0.14, a gravel yard 0.02-0.035, grass 0.04), and grey in the spring
  photo over 40% of itself (granite 54-96%; Tjusta's white silage bales 7-23%, its brown logs low). A slab the
  laser's ground stands up under over half of itself may be bright in spring, unless it is shaped as a way: a
  white-topped boulder in its own mown ring on Johannesberg's fairway and a stone island in another were dropped as
  too bright, while the laser's ground model never rises under a stack of bales, and a white gravel path over a rise
  is a way's shape. A slab that lies
  flat in the laser must be the more mottled (0.075; a fenced court 0.06): the big flush slabs above Johannesberg's
  11th green lie as flat as a lot. `slabs.json` beside the sheets lists every slab judged, with its measures and why.
- **The ground's judgement** is `geo_data/course-v2/<ground>/rock/rock-decisions.json`: `notRock` rings in
  EPSG:3006 (an id, `decidedOn`, `why`), ground the trace may not take, kept with the look that asked for it. Man-made
  clutter (a farm yard's machinery rows and log piles, a burn heap) can pass every test; where no map marks the yard
  the looks do, here. Judgement goes in the decisions, never into a result.
- **Never on ground mapped as something else** (bridges and piers among it), and never within 2 m of a building.
- **Never a ditch's bank.** A ditch's or a stream's channel is never rock, and a slab lying over half within 6 m of
  the channel is the bank: the spoil of the ditch's cleaning, pale and lumpy as broken stone, and fresh (Tjusta's
  drains, cleaned since 2021: the blind looks could not tell spoil from stone on a dozen sheets). Spoil heaped along a
  bank is a ridge and stands up in part, so only a slab the laser's ground stands up under over three quarters of
  itself is kept there: an outcrop stands as a whole. A pond's boulder edging is not a ditch's bank.
- **A way lies flat, or is even.** An unmapped gravel way is long and thin, and a slab of that shape is dropped only
  where it lies flat in the laser (stands up over less than a quarter of itself). A glacier-scoured granite ridge is
  as long and as narrow, and stands: tested on shape alone, 6,100 m² of Johannesberg's outcrops beside play were
  dropped as ways (55% of what was kept), and the blind look named them as misses on 13 of its 41 doubted sheets.
  A way among knolls stands too (Tjusta's clubhouse paths), so before the slabs are judged the even bare ground is
  taken out as a way at any height: a long, narrow band of it (asphalt and gravel are even, under 0.04, where
  granite is mottled), and any of it that runs on from a mapped way (a way mapped a few metres off its gravel left
  pieces of Johannesberg's white paths outside its margin), grown by 2 m. A dappled forest track over a rise is as
  mottled as a ridge, as long, as narrow and as rough in the laser (at 1-3 ground returns a square metre its relief
  overlaps the granite's), so no measure here parts the two: those go in the ground's decisions.
- **Never under a crown.** Rock is seen from above only where the laser's highest return over the square metre
  stands less than 2.5 m over its ground (`rock-trace-laser.mjs` writes both). Under a crown the photo's grey is
  shade, a crown's own or a felled stand's slash, and the blind looks could tell none of it.
- **Only in the open.** Not where crowns stand over 60% of the ground within 10 m (a gap in a wood under some 12 m
  across), each metre read with the highest return within 3 m, a crown's width: at 1-3 returns a square metre many a
  metre under a crown has only its ground return, and Tjusta's dense spruce read half open metre by metre. In such a gap the ground is in shade in every photo: the second round of blind looks answered "cannot
  tell" some 100 times on four batches, most of them there, and a golfer does not see it past the trees. The owner,
  14 December: are we making this too complex? A rule that leaves out what nobody can see is simpler than a look at
  each patch.
- **Areas**: the slabs closed over their cracks and grown a little; a builder's seed is kept where the photos
  confirm it (5% of it bare, or three stones in it), and else kept as the builder drew it, so no reviewed rock is lost.
- **Stones**: an exposure the size of a stone (0.12 to 4 m²) on or beside rock, its length, width and heading
  from its own pixels; on a slab, a knob the laser measures 0.4 m or more above the ground round it. A stone's height
  is the laser's where the laser measures it, and else 0.55 of its width (at 1-3 ground returns a square metre a
  laser ground model does not resolve a small stone, and the record says so: `source`).
- **Rock with boulders**: every rock area beside play carries at least one stone for every 12 m², measured stones
  first, the rest placed by rule from the area's own hash, apart from each other, and marked `source: 'rule'`.

## The record and the packs

The record is `geo_data/course-v2/<ground>/rock/traced-rock.json`: the calibration, the sheets (one 128 m tile
each, with a signature of the rock and stones it shows), the two looks, and for each layout its areas (in the
layout's own frame) and its stones, each `[x, z, length, width, height, heading]`.

Every pack is compiled through `compile-pack.mjs`, whatever builder made its model (`emit-pack.mjs`, and
`production-mapping.mjs` for the production grounds), and it takes the record there
(`packages/course-pack/traced-rock.mjs`):
- the vegetation's `rock` is the traced areas, which both modes already paint as rock (`SURFACE.ROCK`);
- the stones are carried as `rock.stones`, the last key, so a pack the record does not name is byte for byte as before;
- a record is used only once both looks have seen every sheet as it is.

A sheet asks for a look again only where its rock or stones changed, so an area no change touches must come out
byte for byte as before. The tiles' pieces are joined in one union, which starts each ring wherever the whole
ground's pieces lead it, and the 12 cm simplification follows the start: on 14 December eight small decisions on
Tjusta moved the outlines of 41 of its 66 sheets by a few tenths of a metre, and six on Johannesberg 53 of 79. Every
area is now put in normal form before it is simplified (`normalize()` in `trace-rock.py`); on blobs cut into tiles
as the trace cuts them, removing three blobs left 151 of 151 others identical (94 of 138 before).

`check-pack.mjs` declares the change as a migration. `MAP_KNOWS.rock` holds the phone map to the stones.

## Both modes

`apps/golf/src/engine/rock-stones.mjs` (pure) is the one description of a stone: one of six granite lumps (an
icosahedron split once and pushed by its own lobes), chosen and toned by the stone's position, scaled to its size,
turned to its heading and seated on the lowest ground under its rim with a fifth of its height below. Detaljerad 3D
instances the lumps (`rock-stones-mesh.mjs`: flat shading, shadows, the instance colour mottled by the ground's detail
texture); Lätt 3D raises the same faces in its houses' batch (`map-houses.mjs` `raiseRockStones`).
`rock-stones.test.mjs` holds the two to the same corners. `?rockstones=0` is the before in Detaljerad 3D.

## The looks

As the water's: the first look is mine, on `output/rock-trace/<id>/sheets` (each sheet: the newest summer photo with
the rock in cyan and the stones in red as the packs draw them, the builder's rock no area holds among it, the same
photo bare, and the leaf-off photo); the second is the `ring-reviewer` agent on the blind sheets, the same pictures
without the trace's counts, in batches of about 40 (`blind-list.txt`). Its doubts bind: answer each with `--resolve`
(evidence that the sheet is right) or `--fault` (what is wrong, kept as a known fault in the walkthrough). A sheet
whose rock or stones change asks for a look again; the others keep theirs. One call may answer several sheets,
with `--resolve` and `--fault` mixed.

How far the looks go (the owner asked on 14 December whether this was getting too complex): the rules decide, the
looks check. A decision (`rock-decisions.json` `notRock`) is written only for ground a golfer walks over or a built
thing (a path, a yard, a road's shoulder, a bench, a roof, solar panels, bales or timber in a yard), never to trim a
natural patch the rules read; what the last blind look still doubts is answered once, by evidence or as a known
fault, and starts no further round.

## Johannesberg and Tjusta, the first grounds

Both grounds have the same evidence: a leaf-off spring photo of 2021, summer photos of 2023 and 2025, and
Lantmäteriet's laser scan of 2021.

| | Johannesberg | Tjusta |
|---|---|---|
| Rock areas | 311 | 248 |
| Rock | 15,707 m² | 12,682 m² |
| Stones (from the laser) | 1,004 (59) | 840 (29) |
| Sheets | 79 | 66 |
| Decisions (`notRock`) | 39 | 47 |
| Last blind look: doubts, cannot-tells | 20, 36 | 13, 32 |
| Known faults | 19 | 15 |

Four rounds of the blind look were run in all. Each was answered by a rule, not by a patch:
- staying out of small gaps in a wood and from under crowns;
- reading ditch banks with the laser;
- leaving out ways, yards and built things;
- the normal form.

The last round (four batches, every sheet as it is, 14 December) was answered once:
- **Resolved (evidence).** Rock in shade is answered by the laser, which saw no crown there in 2021. Colour the photos
  cannot settle is answered by the photo tests. Outcrops past the 110 m reach are left out by rule (two sheets).
  Stones on a ditch bank are answered by the bank test, and verges by the road margin.
- **Known faults.** What a golfer may notice, most first:
  - Rock left out beside play. On Johannesberg this is a stone island in the middle of a fairway, the outcrops by
    the cart paths, between the clubhouse and the car park, and by several tees and greens. On Tjusta it is the
    boulder edging round two ponds (one touches a green) and several outcrops in the rough. These are drawn as rough.
  - Stone banks and blocks laid by Johannesberg's ponds since 2021. The spring photo shows rough there, so the
    trace cannot read them.
  - A few outlines that are not on rock: a wedge over a road verge, a likely gravel heap by a pond path, a shrub
    at a path's end, a wet hollow. Each is a few metres.
  - In stands felled before 2021, grey slash can pass the tests (one clearing on Johannesberg, two stands on Tjusta).
  - One Tjusta outline where young conifers have closed since the scan.

Worth a look later, not in this release:
- **The way-shape guard.** It keeps a white gravel path over a rise out of the rock, and it also keeps out
  Johannesberg's long, narrow fairway island (14 m by under 3 m, standing up in the laser).
- **Tile edges.** On Tjusta an outcrop's outlines stop at a tile's edge. A slab across an edge may be judged
  differently on each side.

**The rock's colour, before the next ground.**
- **What went wrong.** The painted palette's rock (`painted-world-palette.mjs`) is a pale blue-grey. Under the sky's
  light, Tjusta's blind course review of 14 December read every traced outcrop drawn in it as standing water or ice
  with stones in it.
- **What fixed it.** Johannesberg draws its granite in the grey its ground review measured. Tjusta now takes the
  same grey: its traced rock reads a median of 90, 90, 86 on the 2025 photo, against Johannesberg's 87, 91, 86
  (`output/rock-proto/rock-colour.py`, the median inside the outlines).
- **Still open.** Bro Hof's and Upsala's mapped rock, and the steep-slope rock of every course without a measured grey,
  are still drawn in the blue-grey. Ängsö's granite reads 81, 80, 82 on its 2019 photo and takes the same grey
  (15 December).
- **Before the next ground's rock is released,** do one of two things:
  - set the palette's rock to a measured granite grey (a shared change, with a full bake);
  - or give that ground its measured colour in its scenery module, as Tjusta has it.

## Ängsö, 15 December

Ängsö's photos are a leaf-on summer of 2019, a leaf-off spring of 2021, a leaf-out May of 2023 and a leaf-off April of
2025; its laser scan is of 2021-03-20.

| | Ängsö |
|---|---|
| Rock areas | 14 |
| Rock | 924 m² |
| Stones (from the laser) | 65 (3) |
| Sheets | 5 |
| Decisions (`notRock`) | 80 |
| Last blind look: doubts, cannot-tells | 0, 2 |
| Known faults | 1 |

- **The rule that changed.** With the leaf-out May of 2023 read as its newest summer, the tracer took a broadleaf
  wood's bare grey crowns as lichen rock: 958 areas, 63,770 m². It now reads lichen rock and outcrops from the newest
  leaf-on year (2019), which left 267 areas on 71 sheets.
- **The decisions.** On the first look at all 71 sheets the colour tests had taken canopy gaps in the woods, ground
  felled since 2019, gardens and yards, and paths and the edges of play: 66 sheets are `notRock` boxes, and two small
  rings take out a path and a cottage. What is left is the grey stones of two grazed meadows and three outcrops, on 5
  sheets. The first blind look's two doubts and ten cannot-tells were also decided as `notRock` and traced again. That
  was a second round, which the rule above advises against, since most were natural patches in shade. The second
  blind look doubted nothing; its two cannot-tells were answered once, by the laser and as a known fault.
- **Known fault.** One 36 m² outline on a reddish-brown mound in a grazed meadow (sheet t605312_6605952) may be a
  heather-covered knoll or a clearance cairn rather than bare rock.
- **The colour.** The granite reads 81, 80, 82 on the 2019 photo, a neutral grey, and takes Johannesberg's grey in
  `scenery/angso.js`, as Tjusta's does.

## Bro Hof, 17 December: put off

Bro Hof's traced rock is not published. The tracer ran on its newest summer (14 June 2025) and its leaf-off spring
(April 2021), and found 420 areas (26,641 m²) and 1,730 stones on 106 sheets. The blind look doubted 69 of the 106 sheets
and could not tell on 34. It took meadows, gardens, sheds, bales, soil heaps, scrub, a yard and the edges of water for
rock, and it missed the white boulder edgings round the ponds and along the creek, the rock a golfer sees most there.

- **Why it fails here.** Bro Hof has one leaf-on summer, and its spring photo was taken while the Castle course was
  still being built. The 2025 photo is a dry June: turf and bare ground lie close together in it (the green index of
  turf 0.17 against bare ground's -0.08), so a meadow in drought reads as bare. The April 2021 photo, which should
  say grey, shows bare earthworks all over the Castle side. And the earthworks left knolls everywhere, so the laser's
  "stands up out of the ground round it" holds nearly everywhere. The 2023 photo is a leaf-out May, which the tracer
  rightly does not read as a summer, and the 2019 summer is older than most of the course.
- **What is kept.** The first look's `notRock` decisions are in `geo_data/course-v2/bro-hof/rock/rock-decisions.json`;
  the trace and the three blind verdicts are in `output/bro-hof-overhaul/rock-deferred/` (ignored, local).
- **What would fix it.** The lichen test should agree across every leaf-on summer a ground has, not only the newest
  one, and a boulder edging should be read as a row of stones along a shore. Both are rule changes, so Johannesberg,
  Tjusta and Ängsö would be traced and looked at again. Until then Bro Hof draws only the rock its builders mapped.
