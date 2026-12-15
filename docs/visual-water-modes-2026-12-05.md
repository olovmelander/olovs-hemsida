# The water in both modes, 5 December

**Owner report, 5 December**, with three phone pictures of Ängsö's 15th: "Why does the
water often look better aligned in Lätt 3D map mode than in Detailed 3D mode? In Lätt 3D,
the water usually sits accurately inside the ponds, trenches, and lakes, whereas in Detailed
3D mode it often feels off. [...] Please audit this issue and come up with a solution to fix
it and improve the pipeline."

In Detaljerad 3D, the 15th's pond was a stepped blue patch in half of a brown basin. On the
map it filled the basin to its banks.

Before switch: `?waterbed=frontier`. Like every switch that changes the prepared water's
inputs, it turns the prepared data off.

## Why the modes differed

Both modes stand a lake by one rule (`water-level.mjs` `shoreLevel`, since 8 November) and
flood it to its shore by one reach (`water-reach.mjs`). They read that rule off different
ground.

- **The map's bake** (`tools/map-shores-bake.mjs`) reads the published 1 m tiles as they
  are.
- **Detaljerad 3D**, on every ground whose published graph has rings, loaded the 1 m course
  window first. As it decoded each tile, it carved every lake bed in it at the pack's old
  level (`v2-graph-frontier.mjs`, `buildFrontierWaterBedField`). Only then did `main.js`
  measure each lake's level and reach, through `worldHeightAt`, which reads the window.

So the boot measured a basin it had just dug out. The shore fit floods the ground from the
outline's inside and keeps the level that covers the outline best. Over a lowered basin it
found that level lower. The reach never rises above the laser's surface plus 8 cm, and over
the carved floor it covered a smaller patch, stepped along its 1.5 m lattice. The world then
carved each bed again at the lowered level, and drew the sheet there.

Bro Hof, Tjusta and Johannesberg had already met this. On 24 November Bro Hof's ponds stood
up to 0.75 m low, and each of the three was given a flag, `deferWaterBedToWorld`. The flag
skipped the early carve where a ground was "flown with its ponds full". A ground without the
flag still carried the fault, and no check measured it.

## What it was

Each lake was compared exactly (same ring) between the boot's reaches (`?waterAudit=1`) and
the map's baked shores. These counts are for the five grounds without the flag:

| Ground | Lakes beside play | Apart before | How far | After |
| --- | --- | --- | --- | --- |
| Ängsö | 8 | 8 | 0.11-0.32 m low | all within 2 cm |
| Norrfällsviken | 9 | 7 | 0.05-0.41 m low | all within 2 cm |
| Upsala | 14 | 13 | 0.11-1.28 m low | all within 2 cm |
| Veckefjärden | 10 | 7 | 0.05-0.83 m low | all within 2 cm |
| Ribbingsfors | 9 | 9 | 0.05-0.19 m low | all within 2 cm |

That is 44 of 50 lakes beside play. Every gap ran the same way: Detaljerad 3D's water stood
lower than the map's.

- Ängsö's 15th stood at 14.80 m against 15.12 m. Its water reached 68 m² past its outline
  against the map's 333 m².
- Upsala's 3rd and Veckefjärden's 6th were not drawn at all.
- Puttom's lakes stand at the laser's plate and were already right.
- On the three flagged grounds, all 34 lakes beside play already agreed.

After the change, all 86 lakes beside play on nine grounds agree to the centimetre. The 76 far
lakes agree within 9 cm. The boot reads a far lake off the 2 m rings; the bake reads the
finest tile there is, and nobody stands close enough to see the difference.

The ditches and streams were not affected. The early carve never took a stream: they stand in
their cut channels (`stream-water.mjs`), as before.

## The rule now

One rule for every ground, with no flag. When the published graph has rings
(`graphCoversHorizon`, now in `v2-graph-frontier.mjs`), the world becomes the terrain and
carves every bed. The 1 m window then carves none (`worldCarvesWater`), and the boot reads every
level and reach off the ground as published, which is what the map reads. A ground without rings
still carves its window at load, as before, because nothing else would carve it.

`deferWaterBedToWorld` is gone from Bro Hof, Tjusta and Johannesberg. A new ground needs nothing.

## The check

`waterModesDisagree` (`tools/map-shores-bake.mjs`) sets each layout's boot reaches against the
map's baked lakes, matching them exactly by ring. It names every lake whose levels are too far
apart, and every lake only one mode reaches.

- Lakes beside play, on the 1.5 m lattice, may be at most 2 cm apart. Both modes read the
  same 1 m ground there.
- Far lakes, on the 5 m lattice, may be at most 10 cm apart.

`tools/check-prepared-water.mjs` runs it for every course in the GPU pass (stage 8) and fails on
any disagreement. The same mistake now fails a release, where before only a picture could show
it. `map-shores.test.mjs` holds the rule to `main.js`'s text and the comparison to its cases.

The traced water's first GPU pass (evening of 5 December) found two lakes the check named, and
neither called for a wider tolerance:

- **Tjusta's lake stood 3 cm apart (map 15.87 m, Detaljerad 3D 15.84 m).** Both modes read the
  same ground, inside and round the ring, to the millimetre. The laser's heights there are whole
  centimetres, and the shore fit tried levels a centimetre apart, so the lake's flat ground stood
  exactly on a level tried. Whether those nodes counted as covered was then decided by the last
  float bit, and the map's decoder and the boot's read the same 15.77 m a millionth apart. A
  millionth either way moved the shore 2.5 cm. The fit now counts its spill and its levels in whole
  millimetres (`fitShoreLevel`, `water-reach.mjs`), and rounds the level from the shore's
  millimetres, which can lie exactly half a centimetre from two levels. The same ground then gives
  the same level in both modes. `water-level.test.mjs` reads a centimetre ground with noise of a
  millionth and of 0.3 mm. That test fails on the fit as it was.
- **Upsala's far pond piece on Mellanbanan was "reached in Detaljerad 3D only".** The piece (the
  24th's, 75 m², 494 m from Mellanbanan's play) is read there on the 5 m lattice, and its ground
  stands above its level everywhere: its reach wets no node. The map bakes no shore for such a
  reach (`shoreMasks` is null), and the boot draws its sheet under its own ground, so neither mode
  shows water there. The boot now reports whether a reach wets any ground (`wets` in
  `__WATER_BAKE__.reaches`), and a reach that wets none is owed no lake on the map. One that wets
  some still is.

## The water past its outline

**Owner report, the same day**, once both modes agreed: "the pond is not perfectly shaped in
the lätt 3d map either [...] in uppsla and other courses they leak water onto the fairways and
places where there sould be no water". With pictures, it covered three places:

- Upsala's 3rd: water on the fairway;
- Veckefjärden's 6th: a crescent of water in the wood and over the path west of the pond;
- Ängsö's 15th: a tail up the swale east of the pond ("not sure this little tail should be
  here").

The modes now drew the same water, so the fault was in the reach they share.

### Why it leaked

The reach floods from the outline's inside over any ground below the level plus 8 cm, out to
32 m (`reachMetres`). That reading is right for the level's fit, which has to see the whole
basin to know which shore the outline means. It was wrong for the drawn sheet. Three kinds of
ground lie below a pond's level beside it, and the sheet went into each of them:

- flat play beside a pond (a fairway a few centimetres above the water is inside 8 cm);
- a ditch or swale draining it (the 15th's tail);
- the next hollow over a low saddle (the 6th's crescent was a second pond's worth of water,
  3,242 m² past a 6,039 m² outline).

On the 87 lakes beside play there was 5.7 ha of drawn water past the outlines. Of that, 3.3 ha
lay more than 4 m out, and 0.38 ha lay on ground mapped as fairway, green, tee, bunker, path,
track, road, parking or a building. 33 lakes reached more than 12 m past their outline.

### The rule now

The traced outline bounds the drawn water (`water-reach.mjs`, the boot and the map's bake
alike):

- **The band.** The sheet may run past the outline only by the outline's own precision: a
  quarter of the nearest segment's length, from 2 m to 12 m (`WATER_REACH` `band*`). A ring
  traced in 4 m steps may be 1 m off; one sketched in 40 m steps, 10 m.
- **The ground mapped dry.** No water on a fairway, green, tee pad (inferred pads too),
  bunker, mapped grass or feature, range, parking lot or building, nor within a path's, a
  track's or a road's half-width of its line (`waterDryGround`, read off the model the boot
  has, before the shores and mown edges are smoothed).
- **The cut.** Where the band or the dry ground cuts across ground below the level, the sheet
  ends on the cut, interpolated between the lattice's nodes, so it ends in a smooth line
  rather than in 1.5 m steps. Toward a bank it ends where the cut or the ground's level line
  comes first. The sheet tucks under a bank only where no low, dry node beside it would show
  the tuck.
- **The fit is unchanged.** The level is still fitted over the unbounded 32 m reach, so no
  level moved.

After the change, the 87 lakes beside play draw 2.3 ha past their outlines, 0.27 ha of it more
than 4 m out. None is on mapped dry ground, and none reaches more than 12 m. What is left is
the bank strip where the laser's ground really lies below the water's level just outside the
traced edge. The far lakes went from 37.7 to 21.0 ha past their outlines; on their 5 m lattice
a cell is already a band's width.

| Place | Past the outline before | After |
| --- | --- | --- |
| Ängsö 15th | 333 m², to 31.6 m (the tail) | 110 m², to 1.9 m |
| Upsala 3rd | 992 m², 324 m² on the fairway | 650 m², to 4.4 m, none on it |
| Upsala 13th | 1,546 m², 155 m² fairway, 171 m² track | 365 m², to 2.9 m |
| Veckefjärden 6th | 3,242 m², to 31.8 m (the crescent) | 113 m², to 1.2 m |
| Veckefjärden 9th | 1,391 m² from a 270 m² ring, 369 m² fairway | 52 m², to 1.8 m |

Every reach reports three new figures, which the player shows in `V3D.waterReaches()`:

- `keptOffSquareMetres`: what the band and the dry ground withheld;
- `cutShare`: how much of the sheet's edge ends on a cut rather than on a bank;
- `insideDryShare`: how much of the outline's inside stands above the level.

`water-reach.test.mjs` holds the three places as small cases: a fairway beside a pond, a ditch
draining one, and a saddle into the next hollow. It also holds that a sketched outline's water
still reaches its shore at the vertices, and that the fit is unchanged. The map's rule hash now
covers `tee-pads.mjs` and `surface-features.mjs`, which the dry ground reads.

### What it does not change

An outline that misses its basin is still drawn partly empty, in both modes, because the inside
it encloses stands above the level:

- Bro Hof's 7th: 89% of the inside dry;
- Upsala's 4th: 80% (the creek drawn as a pond, a known fault);
- Bro Hof's 18th and 9th: 45%;
- Upsala's 12th: 36%.

Filling them would mean carving ground the laser shows dry. Whether the outline or the laser
is right there is a look at the photo, not a rule.

## A measured ground's sheet

Visby, Lidingö and Tortuna are measured-only grounds. Their water is neither reached nor
carved. Each body is its traced outline, standing at its pack's level over the laser's ground,
uncarved. The sheet stood a fixed 6 cm (`MEASURED_WATER_CLEARANCE_METRES`) over that level.
Ground inside the outline more than 6 cm over the level then hid the water the photos see
there, along the 1 m steps of the agency's flattened plate. Tortuna's pond by the 1st showed a
notch and a stair-stepped margin, 5-20 cm over the plate, drawn dry. The map drew the whole
outline, and the game already called that ground water: inside the outline and under the
level plus 0.3 m is `vatten` to main.js's lie.

Since the evening of 5 December the sheet stands just high enough to cover that ground
(`measuredSheetLift` in `water-render-policy.mjs`, `MEASURED_SHEET`):

- it covers 98% of the inside the game calls water, with 2 cm to spare;
- it rises in whole centimetres;
- it never stands under the 6 cm it stood at, nor over the game's own 0.3 m.

The level, the hazard and the ground are unchanged, and the water still ends on the outline.
Ground the game does not call water, such as a mound or a reed bed the laser took for ground,
stays above the sheet. Islands are left out. The swans, herons and lilies read the drawn level
(`drawnWaterLevel`). The rule is drawn only, so `?measuredsheet=0` is on
`preparedTintAllowed`'s list. It lives with the draw passes, not in `water-level.mjs`, whose
rules the map's bake hashes.

On the 97 bodies:

- 34 keep their 6 cm and the rest stand 7-27 cm over their levels;
- the water drawn dry inside the outlines (ground under the game's 0.3 m) falls from
  6,223 m² to 1,325 m² at Visby, from 1,651 m² to 266 m² at Tortuna and from 382 m² to 218 m²
  at Lidingö.

What remains is the 2% each body leaves above the sheet.

## Flooded fields and wide drains (6 December)

Tjusta's first review sheets showed two faults that are not in the outlines.

- **Lakes on farmland.** A clay field that was flooded, or just level, on the day
  the laser flew is as level as a lake. The flat-water finder (`detectFlatWater`
  in `v2-flat-water.mjs`) drew such fields as lakes beside Tjusta's 3rd and 12th.
  A flat is now refused when more than half of its cells that no traced water
  covers lie on land the pack maps as farmland (`FIELD_SHARE_MAXIMUM`,
  `mappedFields`). The cells a traced ring covers do not count, because a field's
  ring may run over a pond's edge. The rule is shared: the player reads the pack's
  `infra.landuse`, and the map's bake reads every layout's landuse and the far
  surroundings, so both modes refuse the same flats. Refused flats are listed in
  the prepared water's `refusedOnField`. `?fieldflats=0` is the before.
- **Drains as wide as their trough.** The laser's 1 m ground reads a 1 m drain
  as a trough 6 m across at its floor, and the water in the channel
  (`stream-water.mjs`) filled all of it. A drain's water now reaches at most half
  its mapped width plus 0.5 m from its line (`STREAM_WATER.widthReachMetres`).
  `?ditchwidth=before` is the before.

## Lakes on shore meadows (15 December)

Ängsö's blind looks saw lakes with stepped shores and alders standing in them east of the
5th, 6th and 7th. They were four flats on Mälaren's shore meadows and alder carr, 6 to 14 cm
above the lake and level for 0.5 to 3 ha. Mälaren's traced outline, read off the photos and
the laser, leaves them out, but the flat-water finder draws a flat no ring covers as a lake.

A flat is now refused also when more than half of its uncovered cells lie on the pack's mapped
wetland (`veg.wetland`: marsh, reed beds, a builder's not-water rings; `WETLAND_SHARE_MAXIMUM`,
`mappedWetlands`), by the same count as the farmland rule. Wetland is waterlogged ground, not
open water. Both modes read the pack's wetland (surroundings carry none), and refused flats are
listed in the prepared water's `refusedOnWetland`. `?wetflats=0` is the before.

Measured on every ground the same day, the rule refuses seven flats at Ängsö (four beside
play), two at Upsala beside its traced pond (outside the pond's outline, at its level) and nine
level mires 1 to 2.4 km out at Ribbingsfors. It keeps every other flat, and no lake a pack maps.

## Creeks across short shallow stretches (15 December)

Ängsö's second blind look saw its creeks as pools in a row, and from above as dashes: in front
of the 9th green, along the 10th, 12th, 13th and 18th. A channel takes water where its banks stand
0.25 m over its floor (`STREAM_WATER.minimumCutMetres`), and the laser's 1 m ground reads a narrow
creek shallower than that in places: 0.19 to 0.22 m for 8 m and 4 m in front of the 9th green.
Since 6 December one such sample between two wet ones was joined to them (behind Tjusta's 12th
green). Now a dry stretch of up to 12 m is (`bridgeMetres`, six samples), where every sample is
still cut half the rule's depth (0.125 m), none is a crossing (a floor jumping 0.3 m out of its
neighbours) and none is a lake's water. A longer stretch stays dry, and so does one cut less than
that, which is a pipe at grade under a path or a fairway, or a filled ditch.

Measured on every course on 15 December (`readChannel` on the published ground), most of the dry
gaps between two wet runs that keep a channel are 4 to 12 m. The rule draws 1 to 5% more water and
joins the runs: Ängsö 4,774 m in 39 runs to 4,828 m in 32, Tjusta 8,411 m in 68 to 8,571 m in 61,
Upsala 12,368 m in 133 to 13,066 m in 86, Bro Hof 7,376 m in 126 to 7,704 m in 102. Ängsö's 15
gaps left are crossings, channels cut under 0.125 m, and one stretch of 30 m. `?ditchgaps=1` is
the before, the lone sample alone. The rule is shared: every course is baked again, and Tjusta,
the reference ground, looked at.

## For a ground, new or upgraded

- Nothing to set. The water is stood from the published ground in both modes.
- Water past its outline is bounded by the outline's own precision. A pond drawn larger than
  its outline in both modes is a coarse outline: retrace it, don't widen the band.
- `insideDryShare` above a third names an outline that misses its basin.
- When a pond looks wrong in one mode only, run the GPU pass's `prepared-water` step. It names
  the lake, both levels and which mode reaches it.
- When a pond looks wrong in both modes, the level rule or the outline is at fault, not the
  modes. Use `tools/audit-water-levels.mjs` and the pond's own lines (`tools/water-line.mjs`).
