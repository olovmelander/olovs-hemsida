# The hard ground round the club, traced from the photos and the laser (14 December 2026)

The owner, 14 December 2026: "In Johannesberg, i think the ground around the clubhouse and parkinglots look quite
off. Can we trace and solve that?", then "And the parkinglots and roads paths around the clubhouse and the driving
range." Until then a ground's yards, car parks and the ways through them were what its builder had drawn.
Johannesberg's car parks were three rough rectangles, one of them over a lawn and another half the size of the hotel's
car park; the hotel's rebuilt car park and the manor's gravel courtyard were grass; and its roads ran up to five
metres off the photo's.

This is the hard-ground step: a tool that traces the club's hard ground on any published ground, a record that is
looked at and blind-reviewed as rings are, and the result written into the builder models, where both modes already
draw hardstanding, car parks and ways.

## The tool

```sh
node tools/hard-ground-trace.mjs --ground <id> [--photos-root <checkout>] [--laser-root <checkout>]   # trace: sheets and blind sheets in output/hard-ground-trace/<id>/
node tools/hard-ground-trace.mjs --ground <id> --record --reviewer "<who, on what>"   # the first look, recorded: the record
node tools/hard-ground-trace.mjs --ground <id> --second <verdicts.json>      # the blind look (.claude/agents/ring-reviewer.md)
node tools/hard-ground-trace.mjs --ground <id> --resolve <sheet>="why" | --fault <sheet>="what"
node tools/hard-ground-trace.mjs --ground <id> --check [--looked]
node tools/hard-ground-trace.mjs --ground <id> --apply [--write]           # the looked record, into every layout's model
```

The rebuild runs it as its `hard-ground` step, after `rock` and before the stages (`tools/course-rebuild.mjs`); its
quality step checks that every model carries the record and every pack draws it. A ground published by its own
builder emits its packs after the apply (Johannesberg: `emit-pack.mjs` for each layout). A builder that writes its model afresh takes
the record itself, at its end: Ängsö's `reconcile.mjs` applies a looked record whose doubts are all answered, so an
apply run after it is not lost at the next reconcile (15 December).

The driver gathers the job from the published ground: each layout's builder model with any trace applied before
taken out again, compiled as its pack is; the club's zone (its facility footprints, its range and practice greens,
its mapped car parks, and the decisions' `zone` rings); the ground mapped as something else; the mapped ways and car
parks; the ground's 4-band photos (the water tracer's, private); and the laser's ground and highest return (the rock
tracer's, `readLaserGround`). The photo and laser work is `packages/course-geo/mapping/trace-hard-ground.py`, in the
mapping environment.

## What it decides

The photo tool's docstring has each rule and its parameters. In short:

- **Hard ground is bare in the newest leaf-on photo and open to the sky.** The vegetation index is read against the
  ground's own turf and its own car parks and roads, in the sun and, separately, in shade (shade is lit by the sky
  alone, and a lawn in a house's shadow is nearly as bare by its index as a road in the sun). Bare soil, sand and
  earth heaps are warm and are left out, except in a mapped way's own band, where a brown gravel road is hard, and
  inside the ground's `warmHard` decisions: a tan gravel apron or a walk the looks found, which is bare and open to
  the sky but as warm as soil. A `warmHard` ring is the club's ground too, so a walk that a bike rack or a tree's
  shade cuts off from the rest is kept. The
  laser keeps crowns and roofs out. Its highest return leaves whole rows of 1 m cells empty between scan lines, a
  third of them over Johannesberg's clubhouse, so each empty cell is filled from its neighbours first. A leaf-off photo cannot tell dormant grass from gravel: only the
  newest leaf-on photo decides.
- **A facility's site is the club's ground, drawn by its campus.** A facility footprint of kind `site` (a car park's
  hardstanding, a terrace, the range's mat strip, modelled with the campus) joins the zone as the club's ground and
  is left alone as hard ground mapped already, never as a roof. A mapped car park a facility stands in for
  (`sourceParkingIndices`) is never replaced: Ängsö's campus checks those car parks at load and falls back whole
  when one has moved (`angso-facilities.test.mjs`). Traced as open ground on 15 December, the sites gave the trace
  both clubhouse car parks, and the campus fell back.
- **Never on ground mapped as something else:** buildings, played surfaces, the range, water and ditches, sand, the
  traced rock, hard ground already mapped (Johannesberg's reviewed yards), and the ground's `notHard` decisions.
- **A car is hard ground, and so is the ground up to a wall.** Holes the size of a car are filled. A forecourt runs to
  its wall.
- **Only round the club.** The zone is the club's buildings grown by 60 m, the practice ground by 30 m and the mapped
  car parks by 20 m. From there each mapped way is followed out along its own band for 150 m, so a path does not stop
  at the zone's edge; a farmyard beyond it is not traced. A mapped car park is the club's only within 300 m of its
  buildings, practice ground or a decided zone (`CLUB_PARKING_REACH`, 17 December): a pack maps every car park in its
  window, and Bro Hof's holds Bro's village, whose 54 car parks 367 m to 1.9 km from the club made the zone the
  village's streets and yards. Every traced ground's club car parks lie within 17 m of its buildings or practice
  ground. A ground with no club buildings, practice ground or decided zone keeps every car park, as before. Ängsö's
  record of 15 December still holds three small gravel areas round a car park 640 m north of its clubhouse; they
  leave at its next trace.
- **The club's buildings are its facility record's, in either frame.** A record in the ground's grid
  (`epsg3006-local-rh2000`: Bro Hof's and Tjusta's) is turned into the pack's frame as the map's bake turns it; read
  only in the model's own frame, Bro Hof's castle, pavilion and halfway houses were no club at all (17 December). A
  record without kinds tells a building from a site piece (a courtyard, a terrace, the range's mats) by its id, as the
  map's bake does (`facilityIsBuilding` in `bake-map-buildings.mjs`).
- **A mapped way runs where the photo shows it.** Each path, track and road in the traced ground is moved, point by
  point, to the middle of the band it lies in, and eased back to its old line where it leaves.
- **Asphalt or gravel, one to a piece.** The traced ground is cut into pieces (each way's corridor, each yard between
  them), and each piece is drawn as one material from its own sunlit, bare pixels. Two tones closer than 25 grey
  levels are one material, gravel: Johannesberg's pieces run as a continuum from 86 to 166, and every piece is gravel,
  which matches the photo's pale tone.
- **A car park is the ground's own judgement.** A decided point names the yard cars park in, and the car park is that
  yard as traced; a decided ring (a row of bays along a road) takes every piece of the traced ground inside it, so a
  row that a tree's shade or the road's own corridor cuts in two is still one decision (the first blind look found the
  east track's upper bays with no car park). Detaljerad 3D parks
  its cars there by its own rule. The mapped car parks round the club are replaced only once the ground has said where
  its cars park: by decided car parks, or by a campus that draws the club's own (Ängsö). Round the club means more
  than half inside the zone of the club's buildings, practice ground and decisions, not the car parks' own 20 m: that
  reach holds every mapped car park, and it dropped two of Ängsö's a kilometre north of the clubhouse (15 December;
  Johannesberg's three are replaced either way). A car park on grass (Ängsö's motorhomes on the range's east lawn) is
  never replaced, nor read as a sample of bare ground: it is no hard ground for the trace to see.

What was tried and dropped:
- **Reading each parked car off the photo.** A row of cars and their shadows is one dark mass, and a white car is cut
  in three by its windscreens. Template matching found 117 cars, many of them in shadows and on terraces.
- **Measuring each roof's lean against the laser,** so that the roof a photo shows beside its footprint is left out.
  The photo's strongest edges by a house are its shadow's, so the lean found was the shadow's. A leaning roof that is
  traced is found by the looks and kept out by a `notHard` decision.
- **Letting the club's mapped ways choose the one material** (17 December). Bro Hof's first trace read its club as
  one material (tones 123 and 145, 22 apart) and so drew its asphalt car park and cart paths as gravel; a vote by the
  ways' mapped surfaces made them asphalt. The cause was the zone: the greenkeepers' pale gravel yard, whose buildings
  the campus record does not hold, lay outside it. Decided into the zone, the yard gives the photo its second tone
  (125 and 156): the castle's forecourt, the estate road and the yards read gravel, the car park and the cart paths
  asphalt. The vote then changed no ground and was taken out. A club read as one material is first a zone to check.

## The record and the models

The record is `geo_data/course-v2/<ground>/hard-ground/traced-hard-ground.json`. It holds the hard areas, the moved
and resurfaced ways and the car parks, in EPSG:3006 and in each layout's frame. It also holds the sheets (one 128 m
tile each, with a signature of what it shows) and the two looks. Judgement goes in `hard-ground-decisions.json`
beside it: `zone`, `notHard`, `warmHard` and `parking`, each with an id, the date and why.

`--apply --write` writes the looked record into each layout's builder model (`<build>/course-model.json`):
- the areas as hardstanding (`scenery.mappedFeatures`, `prov: 'hard-ground-trace'`);
- the decided car parks as its parking (`infra.parking`), in place of the mapped car parks round the club;
- the ways' moved lines and read surfaces.

What it replaces is kept in the model's `hardGroundTrace` stamp. Applying again, or after a new trace, therefore
starts from the builder's own ground, and the trace itself always reads the builder's ground
(`hard-ground-trace.node-test.mjs`). Both modes already draw all three: hardstanding by its material, a car park as
gravel or asphalt, and a way by `roadSurface`. Nothing in either player changed.

## The looks

As the rock's: the first look is mine, on `output/hard-ground-trace/<id>/sheets`. Each sheet shows the newest photo
with what is drawn (gravel yellow, asphalt blue, mapped ways red, moved ways cyan, car parks magenta, the zone white),
the same photo bare, and an older photo. The second look is the `ring-reviewer` agent on the blind sheets: the photo
with the hard ground in magenta, the ways in cyan and the car parks in yellow, beside the bare photo. Both sheets
outline in orange the hard ground the ground had mapped already, which the trace leaves alone: without it both blind
looks of 14 December doubted Johannesberg's mapped farmyards as missing. The blind sheet also draws, thin and orange, the mapped ways the trace
leaves where they are: without them the blind look of 15 December doubted Ängsö's mapped roads and tracks as missing. Its doubts bind:
answer each with a decision and a trace again, or with `--resolve` or `--fault`.

A sheet is signed by what its own tile holds: the traced pixels by material, and the ways and car parks clipped to it.
An area is one ring across many tiles, simplified whole, so when sheets were signed by their areas' rings a decision
at the farm moved the hotel's outline by a few centimetres and asked for a look at eleven sheets of fourteen. Signed by
the tile, the same decision asks for the farm's sheet alone (tried both ways on 14 December). The sheets stay in `output/`, which
is never staged: the photos are private.

## Johannesberg, 14 December

What a golfer sees round the clubhouse, the hotel, the manor and the farm, both layouts:

| | Before (the builder's) | Traced |
|---|---|---|
| Hard ground (yards, forecourts, terraces) | the 13 December review's farm yard; courtyards and the hotel's car park as grass | 19 areas, 16,605 m², all gravel |
| Car parks | 3 rectangles, 3,864 m², one over a lawn | 8, 2,846 m², on the gravel the cars stand on |
| Ways | as mapped, up to 3.7 m off the photo's | 17 of 62 moved onto the photo's (median 1.95 m): 13 service roads, 2 tracks, a path and a footway |

The ground's judgement (`hard-ground-decisions.json`): 18 `notHard` rings (leaning roofs, a lawn in shade, bales,
soil and sand heaps, stored pallets, a sports court, a verge, cars parked on grass), 3 `warmHard` rings (the long
barn's tan apron, the gravel walkway behind the driving range's bays, the footpath from the manor's courtyard to its
car park), and 6 car parks: five rings and one point. The manor's car park is a ring because the footpath and the
access road both join its yard.

Four blind looks. The first three found the east track's upper bays with no car park, the farm's roofs, bales and
heaps, the mapped farm yard, and the tan gravel the warmth test had left out. The fourth, at the three sheets the
rulings changed, found the manor's sheet right. Its doubts were answered by the laser: the hotel's pool terrace is
ground, level on a slope; a strip by a dark roof and a lobe between the manor's wings are open ground at the
courtyard's height; and a gap in a footpath lies under a crown, where the path's mapped way is drawn all the same.

Known faults (the doctor lists them):
- the 13 December review's farm yard, outlined in orange on the sheets, lies 3-5 m west of the photo's road south of
  the works and takes a wedge of rough; the trace leaves ground mapped hard already alone. Follow-up: let the traced
  hard ground stand in for that review's yards.
- the 15 m footpath from the hotel car park's bicycle rack is left as grass: the laser has crowns over half of it,
  and the rest is greener than the bare cut. A `warmHard` ring cannot help there (it waives the warmth test only),
  and no ruling paints ground the photo test cannot see.

The republish moved both packs, and with them the pin of the phone map's tree record
(`models/map-tree-placement/<slug>.json`). A record whose pin has moved is not used, so the map planted without
its omissions and seats, and the blind course review found a pine through the range shelter's roof (the laser's
return from that roof, which both modes keep out). The rebuild baked that record only on grounds with layer
decisions; it now bakes it on every ground that has one. Run the rebuild's whole `quality` step after an apply,
never a hand list of its commands: its gate (`check-course-quality.mjs --phase before-bake`) named every tree the
stale record let through.

## Ängsö, 15 December

What a golfer sees round the clubhouse, the range and the camping ground beside them:

| | Before (the builder's) | Traced |
|---|---|---|
| Hard ground (yards, paths, forecourts) | the campus model's own paving round the clubhouse, 8,344 m² in its six sites' rings, and around it the builder's mapped roads on grass | the campus's paving kept as it is, and 26 areas, 8,948 m², all gravel, round it: the paths round the clubhouse lawn and to the range, the yard at the clubhouse's north-east corner, the lane beside the north car park |
| Car parks | 5 mapped car parks: the two the campus paves itself, two from OpenStreetMap a kilometre north, and the motorhomes' grass car park on the range's east lawn | all five kept as they are: no car park round the club is traced, and the trace takes none out |
| Ways | as mapped | 13 of 67 moved onto the photo's; 4 roads redrawn as gravel |

The newest leaf-on photo is of 2019, so the trace reads that summer; the 2025 photo, on the sheets, shows what changed.
Five rules were put right on the way (all above): the campus model's `site` footprints were first taken as roofs; then,
traced as open ground, they gave the trace both clubhouse car parks, which the campus checks at load, so the whole campus
fell back (found by the full test run); then, taken whole as mapped ground, a site's frame (the south site's is 35,458 m²,
of which the campus paves 3,632) hid the roads and paths round the clubhouse lawn, which a blind look found. And the car
parks round the club were judged by a zone that held every mapped car park, so the two to the north were dropped, and
the motorhomes' grass car park was taken out and served as a sample of bare ground. The blind sheets also did not draw
the mapped ways the trace leaves where they are.

The ground's judgement: 7 `notHard` rings (caravans on the range lawn, by a shed and at the camping ground, a fence
along the south car park, the range building's dark roof and a slab beside it, and a strip where a building stands since
2019). No car-park decisions: the campus draws the club's car parks, and the two points first decided for them were
taken out.

Six blind looks: two at all 28 sheets of the first trace, one at the five its rulings changed, one at the 18 that changed
when the sites became the campus's, one at the eight that changed when only their paving did, and one at the 19 whose
edges moved when the grass car park stopped being a sample of bare ground. The doubts the rulings
did not settle were answered by the 2025 photo (the north car park, a materials yard in 2019, has marked bays now), by the
club's zone (the yards of private houses and the camping ground lie outside it), by the mapped ways the blind sheets had
not shown, and as known faults. Known faults: most of the course's cart paths are not mapped, so they stay rough; the
mapped footpath to the clubhouse's north-east corner and the camping ground's service track lie 8-15 m off the photo's.

A look that is shown only the sheets that changed keeps what was said of the others: their open doubts and the
answers to what could not be told there (`keepUnnamedSheets` in `ring-review.mjs`, for the rock's looks as well).
Before it, the fourth look dropped the third's two open doubts on the farm yard.

The republish moved both packs, and with them the pin of the phone map's tree record
(`models/map-tree-placement/<slug>.json`). A record whose pin has moved is not used, so the map planted without
its omissions and seats, and the blind course review found a pine through the range shelter's roof (the laser's
return from that roof, which both modes keep out). The rebuild baked that record only on grounds with layer
decisions; it now bakes it on every ground that has one. Run the rebuild's whole `quality` step after an apply,
never a hand list of its commands: its gate (`check-course-quality.mjs --phase before-bake`) named every tree the
stale record let through.
