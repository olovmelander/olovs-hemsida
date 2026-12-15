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
builder emits its packs after the apply (Johannesberg: `emit-pack.mjs` for each layout).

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
- **Never on ground mapped as something else:** buildings, played surfaces, the range, water and ditches, sand, the
  traced rock, hard ground already mapped (Johannesberg's reviewed yards), and the ground's `notHard` decisions.
- **A car is hard ground, and so is the ground up to a wall.** Holes the size of a car are filled. A forecourt runs to
  its wall.
- **Only round the club.** The zone is the club's buildings grown by 60 m, the practice ground by 30 m and the mapped
  car parks by 20 m. From there each mapped way is followed out along its own band for 150 m, so a path does not stop
  at the zone's edge; a farmyard beyond it is not traced.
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
  its cars there by its own rule. The mapped car parks in the zone are replaced only when the ground has decided its
  own.

What was tried and dropped:
- **Reading each parked car off the photo.** A row of cars and their shadows is one dark mass, and a white car is cut
  in three by its windscreens. Template matching found 117 cars, many of them in shadows and on terraces.
- **Measuring each roof's lean against the laser,** so that the roof a photo shows beside its footprint is left out.
  The photo's strongest edges by a house are its shadow's, so the lean found was the shadow's. A leaning roof that is
  traced is found by the looks and kept out by a `notHard` decision.

## The record and the models

The record is `geo_data/course-v2/<ground>/hard-ground/traced-hard-ground.json`. It holds the hard areas, the moved
and resurfaced ways and the car parks, in EPSG:3006 and in each layout's frame. It also holds the sheets (one 128 m
tile each, with a signature of what it shows) and the two looks. Judgement goes in `hard-ground-decisions.json`
beside it: `zone`, `notHard`, `warmHard` and `parking`, each with an id, the date and why.

`--apply --write` writes the looked record into each layout's builder model (`<build>/course-model.json`):
- the areas as hardstanding (`scenery.mappedFeatures`, `prov: 'hard-ground-trace'`);
- the decided car parks as its parking (`infra.parking`), in place of the mapped car parks in the zone;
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
looks of 14 December doubted Johannesberg's mapped farmyards as missing. Its doubts bind:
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
