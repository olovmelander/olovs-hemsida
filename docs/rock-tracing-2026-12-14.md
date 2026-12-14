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
- **Lichen rock**, most of an outcrop and never as bright as a path, is read from two seasons together: bare and
  lit in the newest summer photo, grey and not green in the leaf-off spring photo (dormant grass is tan there; turf
  has greened; rock has done neither), neither in shade nor far brighter than the rough. Colour alone took an
  unmapped gravel lot, a fenced court, a dirt pile and lawns in a building's shade round Johannesberg's manor, so
  lichen rock must also **stand up out of the ground**: the laser's ground model there lies 0.3 m above itself
  opened by a 16 m square (a glacier-scoured outcrop, a boulder or a clearance cairn).
- **A slab is rock as a whole.** A gravel lot or yard, a court or a farm yard's stacks are as bright and grey as a
  slab, so every slab must be mottled across as granite is with its cracks and lichen (the spread of the summer
  photo's brightness over 1.1 m: granite 0.07-0.14, a gravel yard 0.02-0.035, grass 0.04), and grey in the spring
  photo over 40% of itself (granite 54-96%; Tjusta's white silage bales 7-23%, its brown logs low). A slab that lies
  flat in the laser must be the more mottled (0.075; a fenced court 0.06): the big flush slabs above Johannesberg's
  11th green lie as flat as a lot. `slabs.json` beside the sheets lists every slab judged, with its measures and why.
- **The ground's judgement** is `geo_data/course-v2/<ground>/rock/rock-decisions.json`: `notRock` rings in
  EPSG:3006 (an id, `decidedOn`, `why`), ground the trace may not take, kept with the look that asked for it. Man-made
  clutter (a farm yard's machinery rows and log piles, a burn heap) can pass every test; where no map marks the yard
  the looks do, here. Judgement goes in the decisions, never into a result.
- **Never on ground mapped as something else** (bridges and piers among it), and never within 2 m of a building.
- **A way lies flat.** An unmapped gravel way is long and thin, and a slab of that shape is dropped only where it
  lies flat in the laser (stands up over less than a quarter of itself). A glacier-scoured granite ridge is as long
  and as narrow, and stands: tested on shape alone, 6,100 m² of Johannesberg's outcrops beside play were dropped as
  ways (55% of what was kept), and the blind look named them as misses on 13 of its 41 doubted sheets.
- **Never under a crown.** Rock is seen from above only where the laser's highest return over the square metre
  stands less than 2.5 m over its ground (`rock-trace-laser.mjs` writes both). Under a crown the photo's grey is
  shade, a crown's own or a felled stand's slash, and the blind looks could tell none of it.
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
whose rock or stones change asks for a look again; the others keep theirs.

## Johannesberg, the first ground

RESULTS
