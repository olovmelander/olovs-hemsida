# Every water body traced from the photos and the laser (5 December 2026)

The owner, 5 December 2026: "solve water generation properly, using the best available tools and techniques so
every water body is accurately shaped and sits seamlessly in the terrain. And it must be implemented and used in
the pipeline." Earlier that day the runtime had been stopped from drawing water past its outline
([the water in both modes](visual-water-modes-2026-12-05.md)). That made the outline the whole of the water's
shape, and the outlines were whatever each ground's builder had taken. They included OpenStreetMap sketches drawn
in 30 to 90 m chords, laser plates, hand rings and break lines, and Tjusta's lakes were cut into pieces at fixed
northings. This is how every body is now drawn instead.

## The tool

```sh
node tools/water-trace.mjs --ground <id>                          # trace: sheets and blind sheets in output/water-trace/<id>/
node tools/water-trace.mjs --ground <id> --record --reviewer "<who, on what>"   # the look, recorded: the record
node tools/water-trace.mjs --ground <id> --second <verdicts.json>  # the blind look (.claude/agents/ring-reviewer.md)
node tools/water-trace.mjs --ground <id> --resolve <id>="why" | --fault <id>="what"
node tools/water-trace.mjs --ground <id> --check [--looked]
```

A run restricted with `--body` produces diagnostic sheets for those bodies. Recording a ground requires the complete trace. Run the first command again without the body selector, then review and record it. The recorder checks every current traced, merged and untraced ID before replacing the ground file.

A full trace also checks the land within 80 m of every routing’s play line for water beyond the registered shore windows. On a completed full job, `node tools/water-trace.mjs --ground <id> --discover` repeats that calculation using the archived calibrations and registered photo bytes. Add `--attach` to save the resulting measurement in `geo_data/course-v2/<ground>/water/near-play-water.json` when the accepted shore rings, terrain, dated photos and calibration agree. The measurement carries its own source identity, independently of the geometry-producing water record and its first and second looks.

The search compares 1 m pixels across calibrated flights. A component needs at least 28 m² of connected support, an interior radius of 2 m and probability at least 0.8 on the newest flight and two-thirds of the available years, with at least two years observed. Known shores include a 5 m allowance for small seasonal shore movement. The result identifies mapped roof footprints, gives the distance to the nearest play line and samples the ground heights. Each uncovered signal names a coordinate for source inspection. Confirmed ponds enter the ordinary layer builder and full trace. Source interpretations are attached to the measurement with `node tools/water-trace.mjs --ground <id> --survey-answers answers.json`. Supply a JSON array with the component coordinates (`easting` and `northing`), `inputsSha256`, `interpretation` (existing-channel, shadow, mapped-land or seasonal-limit), a `reason` and `photos` containing accepted hashes from windows covering this point on two separate dates. Repeated surveys retain the original answer identity. A changed input requires a fresh interpretation, and a seasonal limit remains open. The reference Doctor reports missing coverage or a stale measurement.

The driver gathers the job from the published ground: every layout's pack, its water matched across the
layouts, the runtime's own level for each body (`shoreLevel`, as the boot reads it) and the published ground
under a window round each. The seeds are the rings each layout's builder made, read from the model the card names
(`course-workflows/<ground>/ground.json` `routings[].build`, its `course-model.json`), never from the published
pack. A pack draws the trace of whichever record it was emitted with: a trace seeded from it would start from the
last and walk, and Ängsö's 15th and 16th kept an old trace's key after a re-emit, so their pack drew them as built. The photo work is done by `packages/course-geo/mapping/trace-water.py`. The result is
the ground's record, `geo_data/course-v2/<ground>/water/traced-water.json`. Every pack is compiled through
`compile-pack.mjs`, whatever builder made its model (`emit-pack.mjs`, and `production-mapping.mjs` for the
production grounds), and it takes the record there (`packages/course-pack/traced-water.mjs`):
- a body whose builder ring is the seed of a traced body is drawn with the trace;
- a piece merged into another body is not drawn;
- every other body is drawn as before, byte for byte.

`check-pack.mjs` declares the change as a migration. A builder that changes a ring changes the ring's key, so a
new seed is never given an old trace silently. The body keeps its id and its looks' history: a builder ring that
holds half of a recorded body's trace, and half of whose own area that trace holds, is the same water. A box's
centre was the first test, and it lies on the land of a bending lake (Ängsö's 15th, which came back as a new body).

## How a body is traced

**The photo, calibrated on itself.** Each photo year (R, G, B and near infrared, 0.16 to 0.25 m) is a classifier
of its own: a logistic regression on quadratic features of NDWI, NDVI, log NIR, log brightness, blue against red
and the near infrared's local texture. It is fitted on pixels whose answer the laser gives:
- open water: inside a seed, on its flattened plate, or under its level where it has none;
- dry land: ground half a metre above the level, 5 to 30 m outside a seed.

It is measured on bodies it was not fitted on: the bodies are dealt into up to eight folds, and each body is judged
by a model fitted on the other folds. The measure is the balanced accuracy over every held-out pixel. A ground
traced twice is traced alike. Each body's samples are drawn by a generator keyed to the year and the body, and a
wider window's pass keeps the first pass's models. With one shared generator, a decision that stopped Tortuna's
42nd at its window's edge moved every other body by a square metre or two, and voided a look. Two halves were
the first measure: on Lidingö's five bodies each model saw two or three, and the score was noise. A body whose laser
water the model fitted without it mostly does not call water is not open water on that photo
(a pond under algae, a reed bed on a flattened plate), and its water samples are left out. A body whose laser land
the photo mostly calls water lies by a reed belt the laser took for ground (Bro Hof's Mälaren shore, 1.6 to 2.2 m
over water the photo shows open), and its land samples are left out. Both are recorded in the calibration. A year
still under 0.92 balanced accuracy is not used. Fixed thresholds such as the shared builder's N < 52 are one
exposure's. A calibration is each photo's own.

**The laser, twice.**
- *The bank.* Ground more than 0.3 m above the water's own height (below) is a bank, and no water stands on it,
  whatever the photo says (a shadow, a dark roof). Measured from the level, which stood 15 to 17 cm over the water
  at Veckefjärden, it let shade on banks 40 cm over the water in (its 4th, 6th and 16th).
- *The plate.* Lantmäteriet's ground model is flattened over every larger body, to a plane flat to the millimetre
  at the water's height on the day of the flight. That is 6 to 25 cm under the level the runtime fits, so it is
  found body by body. The plate is the agency's map of the water, not a sight of it. It counts within 3 m of
  water a photo shows (the crowns at a shore), and beyond that only as far as the photo half agrees or lies as
  dark as the body's water. It never counts where a photo sees ground.

**The water's own height** is measured where a photo sees the waterline: the laser's ground along the rim of the
photo's sure water (0.8) joined to the seed, never along the window's frame. It is never under the plate and never
over the level. On a small
pond the ground model is a flat patch inside margins that slope up to the banks. Measured from that patch,
Ängsö's 11th lost a shaded corner of open water. Measured from the level, the shadows on three of Ängsö's banks
were taken as water.

**Grow, then the shore.** Water grows from the sure photo water and the plate into ground no more than 5 cm above
the water's height that the photo half agrees is water. On ground the laser has at that height, any calibrated
year's open water counts: a mat of weed or ice in one spring hides water another spring shows. The shore is then
measured on the body itself, where the near infrared crosses halfway from the body's own water to its own bank.
It reaches at most 3 m, and only over ground within 10 cm of the water's height. A classifier fitted on the whole
ground put the shore up to a metre inside a black pond.

**Open water is dark in the near infrared.** Water the newest photo shows brighter than that halfway mark is not
open water, however sure the calibration is. Two things keep it:
- the laser's plate within 3 m of open water as dark as the body's, open for 4 m across at least (the crowns at a
  shore, not the dark gaps in a reed bed). On a body narrower than 8 m on average, half its mean width is enough,
  or the crowns across a creek cut it in two (Tortuna's 14th and 39th). The plate is the agency's water at the
  laser's flight, often high spring water, and it can lie wider than the photo's: then it keeps a pale bank lip or a
  strip beside a ditch where no crown stands (Norrfällsviken's 2nd, by the green; Tortuna's 44th). The photo's bands
  cannot tell those from the crowns. On the flights' colour-balanced bands a leaf-off crown, a bare lip and a dead
  reed all read NDVI -0.1 to 0.1 (Tortuna's 2026 crowns 0.04 and -0.05, its 44th's strip -0.03), so a decision
  answers it; only a surface model, with something standing over the plate, would;
- open water, as dark as the body's own in that year's near infrared, in most of the photo years (ice, or a glint,
  in one spring).

A patch cut out of the water's inside and nothing else is filled back where another year shows open water there
(lilies, a mat, a floe): the line follows the bank, not each patch. One bright in every year is a standing island of
reed, and it is left an island (Ribbingsfors's off its south cape). Cover that grew in after most of the photo
years is kept by the second exemption: on a pond dug a few springs before the newest photo, cover joined to the bank
is answered by a decision (Veckefjärden's 4th; the willows grown onto Johannesberg's 5th and 6th since 2021,
which two leaf-off springs outvoted). So is cover in a wood's shadow on the newest photo: shade reads as
dark as water in the near infrared (a sedge belt under spruces 20-45, against 80-127 in another year's sun), and a
spring photo taken before the sedge grew gives it the years' vote (Puttom's 5th, its west shore). The rule was first written for water the calibration was unsure of, and it let the plate
keep any of it. Ribbingsfors's lake then drew 112 stands and belts of dead reed as water, about 3,900 m². The
reeds stood on the agency's plate inside the builder's ring, so a calibration fitted on that plate was 0.85 sure of
them. Their near infrared read 50 to 100, against 8 for the lake and 73 for its bank (5 December).

**The ground mapped dry** (fairways, greens, tees, bunkers, paths, roads, car parks and buildings:
`waterDryGround`, the runtime's own rule) stays dry in two cases only:
- the photo is sure (0.8) that it is water;
- the evidence agrees against the drawing: the near infrared is as dark as the body's water, the laser has the
  ground at the water's own height, and at least half the photo years show water there (a strip a metre wide
  beside bright turf is water to few of the models).

The second case was added for Ängsö's 14th, where a builder's fairway ring cut off a wedge of open water. Water
drawn over a mapped ring is flagged on the body's sheet.

A ring that holds the water is not its bank. Where a mapped ring holds 80% or more of a seed (a fairway drawn round
its pond), it is not dry within 5 m of that seed. Otherwise the whole shore lies under the ring, and no bank is left
to read the near infrared's edge from. The trace then stopped at the photo's sure water, a metre or two inside the
pond, as it did at Ribbingsfors's 2nd and 9th.

**A stream leaves its pond.** The packs draw their ditches and streams as lines with a width, in their cut channels
(`stream-water.mjs`). A trace does not run on along them: each channel (its width and 4 m of bank either side) is
closed 5 m past the body's seed. A pond broader than the channel flows round the gate. Tortuna's creeks ran a
71 m² seed out to 880 m² of creek, and joined two ponds through the ditch between them.

**One water, one body.** Pieces whose seeds (or whose own traces) lie in each other's traces, at one water height (within 10 cm: laser
tiles flown on other days flatten one water up to a hand apart), are one body. It is drawn once, with the trace of its largest piece, and the other pieces are recorded as `merged` and
drawn no more. A pond 40 cm higher beside it is a neighbour, never a piece. This was Tjusta's case: its builder
cut three lakes into seven pieces, and every piece traced the whole lake. Bro Hof's builder drew a strip of Mälaren
whose plate was flown on another day as a body of its own. Johannesberg's 12th took in a sand bank west of its lobe
that the 4th's trace rightly leaves out: 78% of its seed, but 99% of its own trace, lies in the 4th's.

**The outline.** The traced mask is smoothed, holes under 6 m² are filled, and only what is joined to the seed is
kept. A piece of the trace cut off from its body's main water is drawn as a piece of the body (flag `pieces`) when it
is at least 20 m² and lies at least half in the seed. Two things cut a body this way: a bridge's mapped deck, as on
Ribbingsfors's lake past its causeway and Upsala's pool past a footbridge, and a creek that leaves its seed and comes
back, as at Upsala's 24th. The pack draws each piece as water of its own at the body's level. Pieces lying mostly
outside the seed are still dropped (flag `split`). The outline is opened and closed by 0.4 m, given two Chaikin passes and simplified to 6 cm. Where a window
runs past the photos, the seed stands. Where the water runs into a window's edge and the photos go on, the body
is traced again in a window three times wider, at most twice. Ängsö's 7th met its first window in a shaded lobe.

**What is not adopted.** Photo water that no seed reaches is listed as a candidate with its size, never drawn: a
new pond is a decision. A body beyond every photo keeps its builder's ring (Ängsö's five far lakes). The sea is
not traced: its shore is where the ground meets its plane, inside a coast's own field (`coastal-water.mjs`).

**Water over raised ground.** Where the photo is sure of water on laser ground more than 0.3 m over the level, the
body is flagged `photo-water-above-bank` and the bank stands. In most such places the laser took a reed belt for
ground (Bro Hof's Mälaren shore). No outline can show water there, because the ground the runtime draws stands over
it. It is a fault of the terrain, and the flag sends it to the look.

**Measured grounds.** Visby, Lidingö and Tortuna draw each body at its pack's level on the laser's ground as it is,
uncarved. Their bodies are traced the same way, at that level, and no level is read off the trace.

## The looks

The record is held as the ring review holds outlines ([pipeline v2](pipeline-v2.md), stage 3):
- a look holds for a body until it moves (`lookHolds`: 0.3 m, or half a square metre or half a percent). A body
  with shore tiles is held tile by tile as well. The record keeps each tile's window and the body's stretch inside
  it (`look.tiles`), and a tile whose stretch moved, or a new tile, is owed a look by its own sheet. Held whole, half
  a percent of Mälaren is 20,000 m², and the reed bed redrawn in its 18th tile was 76 m², so the redraw asked for
  no look. A look recorded before tiles were held saw every tile of the ring it saw. The trace's `toLookAt` and the
  gate's message name the sheets owed. The other tiled lakes (eight, on six grounds) were traced again and nothing moved, so their tiles
  were recorded as their looks saw them. Mälaren had been redrawn after its looks. It was traced again without the
  18th tile's decision, and that ring signed exactly as the look had recorded it. Its tiles were written from that
  ring, which left the 18th tile alone owed. A blind look given only some of a body's tiles says nothing of its
  other tiles: what an earlier look doubted or could not tell there stays, and what this look says of its tiles is
  joined to it, so the answer covers both;
- the first look is recorded from the sheets;
- the blind sheets go to `.claude/agents/ring-reviewer.md`, whose doubts bind.

Each sheet holds four panels: the newest photo, its near infrared, the calibrated probability, and the laser
(under the water's own height, the plate, the bank), with the seed in yellow, the trace in cyan and the mapped dry rings in red.
The blind sheets hold only the photos and the trace. A body whose blind sheet is coarser than half a metre a pixel
(a window over 450 m across; the line's own tolerance is a metre) also has shore tiles, `<id>~NN.png`: a 200 m
square wherever its traced shore runs through the newest photo, at the photo's own scale. Each panel is stretched on
its own tile. Stretched on a whole lake's window, the dark end is squeezed, and a mat and a loose patch read alike.
Ribbingsfors's lake drew at 3.5 m a pixel, where the blind look could not tell a reed belt, and Puttom's 5th at
0.67 m, where a 3 m outlet channel read as fen. A later look that names a body's sheet or
tiles replaces what an earlier one could not tell. A doubt is answered in one of three ways:
- by a decision in `geo_data/course-v2/<ground>/water/water-decisions.json`, and a trace again. A `notWater` ring
  is ground the trace may not take; with `holes`, it may still take the water inside them (a reed marsh round its
  pool, Visby's). `keepSeed` leaves a body as its builder drew it. `--at <body> x,y ...` gives a sheet's pixels in
  EPSG:3006, and `--at <body>~NN x,y ...` a shore tile's, from the windows the trace writes to `tiles/<body>.json`
  (which tiles a lake has depends on where its shore runs, so a tile's place cannot be worked out afterwards);
- by `--resolve` with a reason the trace stands;
- by `--fault`.

Plant cover is judged by one rule on every ground, the newest photo's. Solid cover joined to the bank on the newest
photo (pale, olive or khaki in colour; grey, mauve or pink in its near infrared) is the edge's ground, not water,
whether it stands as reeds or floats as a mat, even where an older photo shows water under it (Ängsö's 13th). Loose
patches lying on open water, holed by it or with open water between them and the bank, stay water: the line
follows the bank, not each patch (Upsala's 5th and 10th, Norrfällsviken's 9th). A bloom or scum of algae on
open water is water, not a mat. Johannesberg's 10th lies on the laser's plate at the water's height and is black in
the older years, and its bright blotches have lacy edges and dark holes. Ground left at a pond's level grows reeds
by itself (`reedWaterAt`).

`--check` holds a ground to its looks, to the trace just made (`--looked`, the rebuild's `water` step) and to
every layout's pack drawing what the record says (the rebuild's `quality` step, and
`tools/water-trace.node-test.mjs` in `pnpm test`).

## In the pipeline

- `tools/course-rebuild.mjs` has a `water` step after `layers`, for every published ground. It traces, then
  checks the record against the trace and its looks. Its gate says what to do.
- The `quality` step checks that the packs draw the record.
- A production ground's mapping stage takes the record as a pinned input once the ground has one
  (`configuredWorkflow`), so a new record expires the stage.
- A ground's photos are found in any checkout of the repository on the machine, by their record's file name and
  size, and admitted by checksum. The pixels stay private, as every orthophoto does: offline measurement and
  review only, never published as runtime textures.
- A production ground whose pinned acquisition is not on the machine cannot run its six stages: the `sources`
  stage hashes the terrain rings and canopy rasters with the water record, so a new record expires every stage.
  Puttom's and Johannesberg's were on neither this machine nor CI on 5 December. Read again, Lantmäteriet's
  terrain came back in different bytes, as did CI's retained copy of 21 September, and the laser's COPC addresses
  answered 404. Both grounds also keep their own builders, and the builder's pack was proved to be the published
  pack with only the water changed: every stream but the vector one byte-identical, and in the vector stream every
  key but `water` (holes, marking, streams, trees, cover, infrastructure, surroundings, scenery). So both were
  emitted from their builders (`emit-pack.mjs`, the manifest, `rebind-v2-fallback.mjs`, `rebind-roof-colours.mjs`
  with the ground's main layout last, since a ground's roof colours pin one pack). Re-pinning their acquisitions
  is a new acquisition revision, and is the owner's to decide. Puttom's builder also compiles a surface preview from
  its pack, bound to the pack's checksum: after an emit, run `compile-puttom-surface-preview.mjs --replace` and set
  `PUTTOM_PREVIEW_CONFIG.surfaceDescriptorSha256` to the hash it reports, or the course does not boot (the GPU pass's
  water bake found it; `check-app-build.mjs` holds it too). The water changed two of its 30 tiles.
- Visby's builder checks held the pack's water equal to its model's. The pack draws the model's water with the
  record applied (`compile-pack.mjs`), so they compare against that (`compile-visby-ground-graph.mjs`,
  `visbybuild/course.node-test.mjs`).
- Johannesberg's ponds keep a source review of 13 September (`johannesbergbuild/mapping/water-source-review.json`):
  levels read off interior controls, which its scenery module gives each pond in place of the shore rule, and which
  finds them in the pack by their whole pinned ring, since the pack's water carries no ids. Traced, every pond's ring
  changed and the module refused the pack, at boot and in the map's shore bake. The review's baseline ring is the
  trace's seed, so `johannesbergbuild/mapping/rebind-water-review.mjs --write` follows each pond to its trace and pins
  each piece by its index and a fingerprint of its ring. The 18th's north pond, which the trace merged into the
  first at the same reviewed level (10.27 m), is drawn as part of it. Run it whenever the ground's packs are emitted
  again; the module's refusal says so.

## Ängsö, the first ground

Nine bodies traced, five far lakes beyond the photos kept, three candidates (950, 186 and 59 m²) not adopted.
The blind look took four rounds. Each round found something a rule then fixed for every ground:
- the black water inside the 18th's line (the shore on the body's own infrared);
- the 14th's wedge cut off by a fairway ring (dry rings give way to agreeing evidence);
- the 11th's shaded corner (the water's height at its waterline);
- the 12th's north-west hook of brush, kept out by a decision.

The 7th's lobe east of its open water lies on the laser's plate at the pond's height, in shade under the crowns
on every photo. The reviewer could not tell, and the plate stands. The 13th's south end is open water in 2019
and 2021 and a grey mat in 2025. The line cut through the mat in a ragged notch, following neither edge, and the
blind look doubted it. A `notWater` ring keeps the mat out: the line follows the open water's edge in the newest
photo, and keeps the dark strip along the east bank.

## Every ground

Every published ground's water was traced, looked at first and blind, and emitted on 5 December 2026. Kept: bodies
left as their builders drew them, beyond the photos, or the sea and bodies with no evidence. Merged: pieces of one
water traced whole as another body. Tiles: the shore tiles the looks are held by. Blind doubts: answered by a
decision and a trace again (then resolved), by a resolution that the trace stands, or written down as a fault.

| Ground | Layouts | Traced | Kept beyond the photos | Merged | Sea, no evidence | `notWater` decisions | Tiles | Blind doubts | Resolved | Faults | Emitted from |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Ängsö | 1 | 9 | 5 | 0 | 0 | 2 | 2 | 2 | 2 | 0 | own builder |
| Bro Hof | 2 | 24 | 17 | 2 | 1 | 4 | 23 | 6 | 1 | 5 | production stages |
| Johannesberg | 2 | 8 | 3 | 1 | 0 | 4 | 9 | 3 | 3 | 0 | its builder (acquisition not here) |
| Lidingö | 1 | 5 | 2 | 0 | 0 | 4 | – | 0 | 0 | 0 | own builder |
| Norrfällsviken | 1 | 7 | 0 | 2 | 1 | 7 | – | 2 | 2 | 0 | own builder |
| Puttom | 1 | 3 | 10 | 0 | 0 | 4 | 16 | 1 | 1 | 0 | its builder (acquisition not here) |
| Ribbingsfors | 1 | 9 | 3 | 1 | 0 | 9 | 13 | 2 | 2 | 0 | own builder |
| Tjusta | 1 | 22 | 3 | 4 | 0 | 10 | – | 8 | 8 | 0 | production stages |
| Tortuna | 1 | 21 | 34 | 0 | 1 | 5 | – | 8 | 7 | 1 | own builder |
| Upsala | 2 | 16 | 8 | 0 | 0 | 11 | – | 6 | 5 | 1 | own builder |
| Veckefjärden | 2 | 11 | 5 | 0 | 0 | 8 | 14 | 5 | 4 | 1 | own builder |
| Visby | 1 | 20 | 9 | 3 | 8 | 10 | 3 | 5 | 4 | 1 | own builder |

A ground's faults are in its record (`second.doubts`, each with its `fault`) and in its doctor's report. Bro Hof's
five are its terrain over Mälaren's reed belt (the 1st, 11th, 12th), a reed hollow with no open water (the 16th)
and the 29th's loose stand of sedge holed by open water, which the fill does not take. Re-pinning Puttom's and Johannesberg's acquisitions is the owner's
to decide.

## What the looks found that no rule yet does

The looks on every ground were answered by decisions, resolutions and faults, as the design means them to be. Some
answers came back the same way on several grounds. Each is a candidate for a rule, written down with what it was
measured on. None was made a rule on 5 December. A new rule moves lines on every ground, and the next round of
looks would have to take them again.

- **Dark reed passes the halfway cut.** On Ribbingsfors's lake the 2026 near infrared reads 7.5 on open water and
  65 to 73 on the bank, so the cut lies near 38. Its reed belts read 22 to 39 and stayed water along about 2 km of
  the lake's 3.6 km of line under the photos. Five `notWater` rings took them out. Brightness alone cannot do it:
  a meadow flooded on the newest photo reads 21, and the rule keeps those as water. Texture tells them apart. The
  near infrared's spread within about a metre is 3.5 to 4.6 in reed, 1.3 to 2.5 over flooded meadow and shallows,
  and 0.5 on open water. The share of 0.16 m pixels 15 brighter than the water is 0.4 to 0.5 in reed, under 0.2
  in the flooded margins. Ribbingsfors's south cove is the same case: the laser's plate covers it, and it reads 80
  and 100 in 2022 and 2024 and 32 in spring 2026, against 7 on the open lake. Upsala's 16th answered the same doubt
  by a decision. On Veckefjärden's lake the mark follows a bright bank. The June 2024 bank reads 173 and the water 7
  to 11, so the mark lies at 86, and a standing stand reading 79 to 89 and a sedge fringe reading 57 to 100 passed
  as water (four rings, about 3,600 m²). A mark taken from the bank's brightness is only as good as the bank. A
  measure of cover, such as texture, would not lean on it.
- **The exceptions hand cover back.** On the same lake the plate's vouch kept bright fringes facing open water,
  and the May 2020 photo, taken before the summer's growth, filled bright cores back as loose patches. Every
  decision also moves the line elsewhere on a lake by under a metre, because the refused rings leave the bank's
  sample and the marks move with it.
- **Piers are cut out as land.** Veckefjärden's T-dock head is drawn as a 34 m² island, a double pier cuts about
  110 m² out of the lake, and a pier's end is a 12 m² island. They are wider than the line's metre, and no decision
  can add water.
- **The years' vote keeps newest-only cover.** Most photo years open is one of the near-infrared rule's
  exceptions, so cover that grew in after the older photos stays water until a decision cuts it. This happened
  at Upsala (5th, 10th), Johannesberg (5th, 6th: willows), Puttom and Veckefjärden. A rule that took the exception
  only for pixels brighter than the bank in visible light (ice, glint) would fix these. It would also cut
  Johannesberg's 10th, whose bloom is water.
- **A leaf-off older photo and a summer newest one disagree by season, not by year.** Upsala's 2023 is leaf-off
  and 2025 is in summer leaf, so a reed bed or a willow stand reads as open water in one and cover in the other.
  The newest photo decides, which suits a course played in summer. The blind look reads it as "years disagree"
  every time. Ribbingsfors has it the other way round: its newest photo is from spring 2026, and its 2024 one from
  summer. A reed belt by the lake's north-west shore (tile ~05) reads 72 in the 2024 near infrared and 9 in 2026,
  against 7 on open water, so it stays water by the rule. In summer it stands as reed. A sheet could say which photos
  are leaf-off, and the rule could weigh a summer photo's cover over a spring one's open water.
- **Crowns hide the water's edge in leaf-on photos** (Tjusta's 28th). The plate under the crowns is the only
  evidence there.
- **The tracer cannot remove a body.** Bro Hof's 16th and Upsala's 20th are reed hollows with no open water in any
  year, and are recorded as faults. The builder's map still draws them.
- **The laser's ground stands above the water in places.** A mound 8 m across rises 1.04 m over Ribbingsfors's lake
  under open water (submerged stones), and Mälaren's terrain over its reed belt splits Bro Hof's lake (11th, 12th).
  The trace follows the laser there, and no decision can add water. At Bro Hof this is the largest fault on any
  ground. About 10,600 m² of Mälaren's shore that both photos show open (near infrared 20 in 2025 and 12 in 2021,
  against an edge of 59) lies under published ground 0.3 to 1.5 m over the water. Most likely the laser's returns came
  off a reed belt that stood in the water when it was flown, and the ground was built from them. The blind look
  doubted ten of the lake's tiles for it (lines through open water, rings round nothing). The flag
  `photo-water-above-bank` cannot catch it on a lake, since it needs a tenth of the body's area. Drawing that water
  means lowering the ground under it, which is the terrain's change, not the trace's.

  Measured on 17 December, when the blind look doubted it again (Bro Hof's tiles ~14, ~23, ~08, ~20, ~19). It is a
  reed belt in the laser. In a 22 by 18 m pocket off the east shore (tile ~14), the November 2020 flight has 314
  ground and 249 unclassed returns at 1.3 to 2.4 m, over water at 0.99. The open lake just beyond it has five
  returns in 400 m², as water does. Both photos show open water there: near infrared 19 in June 2025 against 18 on
  the open lake, and 10 in April 2021 against 9. A rule was tried and taken out again. It let water stand on the
  laser's bank where the newest photo shows open water, every older one is as dark as the body's own water, and the
  ground is at most 1.5 m over the water. On Mälaren it took 14,300 m² of shore, with 215 m² within 50 m of a hole
  and 1,645 m² within 200 m. But 8,900 m² of that ground stands more than 0.5 m over the level, and the bed carve
  (`carveTerrainTile`, `surfaceToleranceMetres`) lowers nothing higher than that, inside a coarse shore's ring
  (`mapped-water-bed.mjs`) only within two 8 m cells of the broad mask's shore. The game would have drawn ragged
  islets where it now draws a dry beach. Both changes would have to ship together: the rule, and a carve that lowers
  a traced ring's ground to its bed up to 1.5 m over the level, over the ring's whole inside. The carve is engine
  code every course runs, so every course is baked again and Tjusta reviewed. It would also take back what the trace
  takes on other grounds, once each is traced again. Left for that change; the doubts are answered as this fault.
- **Loose patches joined to the bank by a neck.** The fill takes a loose patch only where the water encloses it.
  Mälaren's floating blobs in tile ~09 (near infrared 84 to 109 in 2025, open water in 2021) touch the bank at a
  neck 1 to 2 m wide, and stay land. A `notWater` ring cannot add water.
- **Near infrared cannot tell a dense reed bed from sparse reed in water.** Mälaren's edge (59) lies above a dense
  bed's 45 to 63, so only the laser keeps such beds out. Where the laser has a lane at the water's height, the trace
  takes the bed (tile ~18, cut by a decision). Sparse reed standing in water reads 40 to 58 (the 12th).
- **Streams the tracer does not own.** Tortuna's streams are context only, and its second runs 6 to 8 m off its
  creek. Tjusta's 24th's stream line runs 3 to 4 m off. Visby draws no stream lines at all.
- **Possible ponds no builder drew**: candidates of 312 m² at Johannesberg, about 83 m² at Norrfällsviken, 105 m² at
  Visby, 69 m² at Tortuna, and pools at Veckefjärden. They are listed in each trace's `candidates` and not adopted.

Faults found on the way that are not the water's, all already on main: Johannesberg's 16th, whose white stakes call
458 of 1,228 shots onto its own fairway or green out of bounds (`check-course-quality.mjs`); Puttom's facility
flagpole material, at 0.8443 linear luminance over the glow's 0.82 ceiling; Puttom's root page's tees, which no
longer match its pack (`check-pack.mjs`); and Veckefjärden's marking, which no longer matches its page.

## Rebuilding from current vectors, 6 December 2026

The water step compiles each routing's current builder model in memory, using its measured heightfields. It takes dry polygons, dry lines, play bounds and streams from those same vectors. Its quality check compares the emitted pack with the approved record after the build. A fresh Tjusta compile had 319 dry polygons and 29 streams; the previous published pack supplied 333 and 26 respectively. Small local shoreline changes included 0.70 m at the fifth-hole pond and 0.42 m behind the twelfth green.

The first water look stores each reviewed shoreline and its islands at centimetre precision. A material local change beyond the existing 0.30 m tolerance or a change of topology asks for another look. On an older record the next proposal compares against its actual recorded polygon. A 1.76 m change at Tjusta W15 had kept the previous aggregate signature and a 4 cm reprojection still passes. The second look must name every owed body and tile in the current blind directory. A receipt that supplies sheet SHA-256 values must match the pictures on disk. What the look says of a body's shore tile (`<id>~NN`) is the body's, naming the tile (`verdictsByBody`): until 15 December a doubt filed on a tile was dropped as a ring the record did not know, and Ängsö's Mälaren lost one that way.

A ground can identify a verified wet interior in an older flight under floating plants or seasonal shadow. Each `observedWater` decision names the body, bounded regions, two distinct captures and raster hashes, a raw near-infrared cutoff and the wet and dry controls that bracket it. The comparison must cover the whole region. A qualifying pixel still yields to mapped dry ground, banks, permanent exclusions and connecting stream gates. A seasonal bank or terrestrial causeway stays land. [Tjusta source observations, controls and blind decisions](../geo_data/course-v2/tjusta/water/review-2026-12-06/README.md)
