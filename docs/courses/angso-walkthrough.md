# Ängsö Golfklubb: walkthrough

Ängsö Golfklubb's eighteen lies on the peninsula north of Ängsö in Mälaren, east of Västerås: Åke Hultström's course
of 1985, among oaks, ponds and brooks, with five tees on every hole. It was built in September 2026 with its own builder
from Lantmäteriet's April 2025 photo ([the orthophoto alignment](angso-orthophoto-alignment.md),
[the tee alignment](angso-tee-alignment.md), [the course atlas](angso-course-atlas.md)), and on 27 November 2026 it was
brought under the looks of [pipeline v2](../pipeline-v2.md): its outlines exported for the ring sheets, four photo years,
the laser under every deck, a blind second look, and a decision file for every tee colour.

<!-- generated:summary -->
## What is there

|  | Ängsö |
| --- | --- |
| Holes and par | 18, par 72 |
| Tees on the card | Vit 6,289 m, Gul 5,850 m, Blå 5,200 m, Röd 4,521 m, Ora 3,597 m |
| Greens, tee decks, fairways, bunkers | 18, 52, 18, 33 |
| Waste areas | none |
| Tee marks against the card | 90 marks, median 0.1 m, 75 within 5 m, worst 19.9 m (hole 14, Vit) |
| Outlines looked at ring by ring | 2026-12-14: 144 rings, 0 redrawn |
| A second, blind look at them | 2026-12-14: 7 doubts, 4 stand, 3 kept as faults; 5 it could not judge |
| Tee decks on level ground in the terrain | 40 of 52 measured |
| Posters, prepared data, scorecard | 5, 4 of 4, yes |

- **Ground:** 469 terrain tiles (terrain a mosaic of flights from 2020-02-24 to 2021-04-10, photo 2025-04-24, laser 2021-03-20), 17 lakes and ponds, 17 creeks and ditches, 0 bridges. Generation `0327367adaf0`.
- **The ground's age:** where the course is newer than the terrain under it, by what was measured. Tee decks only: Ängsö 1 (1), Ängsö 2 (1), Ängsö 6 (1), Ängsö 7 (2), Ängsö 8 (2), Ängsö 11 (1), Ängsö 13 (1), Ängsö 14 (1), Ängsö 15 (1), Ängsö 18 (1). A deck that is not level is newer than the terrain or off its deck; both photo years say which.
- **Sand:** the 2025-04-24 photo was read round every hole against the model's 33 bunkers and waste areas: 3 of them hold little sand or have sand outside their line, and 69 areas of bright sand are not in the model, 69 of those on nothing the map holds. Each has a verdict; 0 are kept as a fault.
- **Trees:** published trees are automatic. Candidate review (review-2026-12-14). Ground 0327367adaf0 has 14,991 tree records (0 reviewed individual placements) and 83,630 potential stand trees before played-surface rejection and display thinning. r1, 127 unseen crowns, precision 0.959, recall 0.740. The 90% gate is **missed**. Released on the tree check of 2026-12-15; 1,598 doubtful trees held back. [Review](../../geo_data/course-v2/angso/vegetation/review-2026-12-14/README.md).
- **Buildings:** 142 mapped, 131 with a roof colour measured on the photo; an authored campus of 19 parts (B01, B03, B04, B04a, S06, B05, B06, B07, B08, B09, B10, B11, B12, B13, S07, S01, S02, S04, S05), 84,539 triangles.
- **Quality gate:** 0 errors, 1 warnings (`tools/check-course-quality.mjs`); each is on its hole below. Not tied to a hole: facilities-v1: triangle count 84539 exceeds advisory budget 80000.
- **Release:** blind review blocked (capture belongs to another served candidate, renderer or view specification).
- **Release policy:** policy `advisory`, frame `pending-control-approval`, open: `canonical-origin`, `authoritative-assets`, `legacy-imagery-rights`.
- **Faults the second look and the sand audit found, kept until they can be put right:**
  - `angso-mark-08-1`: Hole 8's Vit stands under the conifer canopy north of deck 1 on all four photo years: September's unresolved virtual point, which draws no tee marker. Read the laser for a level platform at its card length (deck-ground.mjs --around), or the rounds (tools/rounds-evidence.mjs), whose extract is the owner's.
  - `angso-mark-08-2`: Hole 8's Gul stands under the conifer canopy north of deck 1 on all four photo years: September's unresolved virtual point, which draws no tee marker. Read the laser for a level platform at its card length (deck-ground.mjs --around), or the rounds (tools/rounds-evidence.mjs), whose extract is the owner's.
  - `angso-mark-09-1`: Hole 9's Vit (143 m) lies behind the reviewed deck, which ends at 137 m: September's unresolved virtual point, which draws no tee marker. Read the laser for a level platform at its card length (deck-ground.mjs --around), or the rounds (tools/rounds-evidence.mjs), whose extract is the owner's.
<!-- /generated:summary -->

## What is known not to be right

- **Holes 5 and 14 read long against the card, every colour alike.** On 5 each tee is 11 to 16 m longer than its card,
  on 14 15 to 20 m. The decks stand in the card's order on all four photo years and each holds its colour, so the tees
  are not what is long: the drawn hole lines are. Hole 14's turns its dogleg square (177 m south, then two bends) where
  the club's measured line cuts the corner, and hole 5's runs five legs round its dogleg. Their marks were left as
  September placed them (`kept` in `angsobuild/mapping/tee-decisions.json`). What would fix it: redraw the two lines
  along the line a player takes, then let the decisions stand each colour at its card length.
- **Three colours still have no deck.** Hole 8's Vit and Gul stand under the conifer canopy north of deck 1 on all four
  photo years, and hole 9's Vit (143 m) lies behind the reviewed deck, which ends at 137 m. They stay September's
  unresolved virtual points and draw no tee markers. What would fix it: read the laser for a level platform at their
  card lengths (`deck-ground.mjs --around`), or the rounds (`tools/rounds-evidence.mjs`), whose extract is the owner's.
- **Twelve tee decks are not level in the terrain** (`deck-ground.json`, 40 of 52 level; Bro Hof's decks mostly slope
  under 2%):
  - newer than the terrain: hole 1's Vit (deck 1, the new back tee, 4.4%, built on ground felled after the laser of
    2021-03-20);
  - unsorted: 02-1 (Vit/Gul, 3.1%), 06-1 (Röd, 9.9%), 07-2 (Gul, 15.6%), 07-3 (Vit, 5.8%), 08-1 (no colour, 6.6%), 08-2
    (Blå, 3.9%), 11-3 (Vit, 2.5%), 13-3 (Vit, 2.1%), 14-2 (Blå, 5.8%), 15-2 (Gul/Blå, 2%), 18-1 (Vit, 12.6%). 07-2 lies
    under crowns that the second look could not see through.

  Ängsö's decks keep the measured ground (`preserveTerrain`), so a ring that takes in a bank is drawn as a tilted tee.
  What would fix it: read each deck's level platform off the laser (`deck-ground.mjs --platform`) and redraw its ring
  in `angsobuild/mapping/surface-redraws.json`, as 12-1, 18-4, 03-2 and 06-3 were on 15 December, where the photos
  show the deck on it; reshape the ground under a deck that is newer than the terrain, which is a new ground generation
  and a bake.
- **Six marks stand at the end of a deck too short for their card:** hole 1 Blå +9.6 m (the south end of the long strip),
  6 Röd +6.3 m, 13 Vit -5.2 m, 9 Blå +5.0 m, 8 Blå +4.8 m and 6 Blå +4.5 m. Each deck is the one the photos and the card
  agree on; the club's marker is somewhere on it.
- **Every tee position is a representative one.** A colour stands where its card length falls on its deck, or on the
  fairway for the 16 orange tees and hole 10's red; nobody has seen where the club sets its markers on a given day.
- **The old builder's source check cannot be run again as it was.** `combine-orthophoto-review.mjs` checks the 19 pinned
  photo windows by the checksum of their TIFF files. Fetched again on 27 November with the pinned plan, every window's
  pixels match September's (all 19 RGB previews are byte for byte the pinned `rgbSha256`), and every TIFF differs, because
  the GDAL that writes them is newer. The tee decisions are applied after the review for that reason, and never through
  the combiner. The September tee evidence (`angsobuild/cache/tee-placement`) is not on this machine either.
- **The boar fence right of holes 6 and 16 is barely staked.** Its white stakes were placed at the woodland edge of a
  tree-cover raster (`build-marking.mjs`), and that edge runs across both holes' play: in Spela 209 of 2,386 good shots
  onto the 6th's own fairway or green and 248 of 1,114 on the 16th were out of bounds (`tools/out-of-bounds-shots.mjs`,
  which came to the quality gate from Veckefjärden on 27 November). `reconcile.mjs` now takes out the fewest white
  segments that leave no good shot out: 64 of 334, 40 of the 6th's fence and all 24 of the 16th's right fence. Every
  other white run stands, the white-and-black stakes between the 5th and 6th among them. What would fix it: trace the
  fence itself from the photo (it shows as a line through the wood) and draw its stakes there.
- **Most of the cart paths are not mapped, so they are drawn as rough.** The builder's map has 7 paths, 44 tracks and 16
  roads, and few of the course's gravel cart paths are among them. The hard-ground trace draws only the club's own
  ground and the mapped ways it follows out, so the cart paths beside holes far from the clubhouse stay rough (the blind
  look of 15 December found four: past a green, beside a fairway in two places, and toward a forward tee); one past a
  green inside the club's zone is drawn in four gravel pieces where it is open. What would fix it: trace the unmapped
  cart paths beside play, from the photos and the laser, as the hard ground is traced. Where a traced way reaches the
  end of the club's 150 m it ends in the rough (left of the 18th green, the second look). The 9th's path, which the
  blind look of 15 December saw as a stub ending in the rough at both ends, is drawn whole since then: its line is read
  off the 2023 and 2025 spring photos, 2 m wide, from beside the upper tee past the green to the curving path west of
  it (`sat-shapes.json` `scenery.paths`, the builder's first traced path), and the club's zone reaches it
  (`hole-9-path` in the hard-ground decisions). Its small timber footbridge over the stream above the green is not
  drawn: the mapped stream does not reach it.
- **Four small hard-ground misdraws, all minor:** the mapped footpath from the north to the clubhouse ends at its
  north-east corner, about 15 m from where the photo's path meets the building, and the camping ground's service track
  w519173720 is mapped about 8 m north of the red gravel road it serves, and a 15 m wedge stands where an unmapped field
  track north of the range meets the club's zone. The campus model's own path by the practice green runs about 10 m
  past the photo's bend onto grass (the blind look of 15 December saw it; the trace leaves the campus's paving alone). The yards of private houses and the camping
  ground beyond the club's zone are left as the builder drew them, by rule.
- **Dark dormers, open gables and a car park's edge in Detaljerad 3D** (the blind look of 15 December): the annex's small
  dormers had their fronts and gables in the dark cladding, so in shade they read as holes in the roof, and the large car
  park's draped surface stood above the ground at its west edge as a dark skirt. Fixed on 15 December, with the owner's
  approval to re-pin the campus models' terrain on Lantmäteriet's re-issue of tile 660_60 (14 September 2026;
  `acquisition/terrain-window-reissue-2026-09-14.json`, for the campus models only): every dormer's front and gable is
  the facade's red and its roof carries the main roofs' tile rolls (`model_clubhouse.py` `dormer()`), the car park's
  edge by the terrace is filled to the ground (`S01 | car park edge by the terrace`; since the campus's draped ground
  is no longer drawn, below, the edge went with it), and the courtyard canopies' roofs
  take the clubhouse's tile rolls and courses (`roof_plane`). The next look (the third of 15 December) still read the
  small dormers' side cheeks, in the photographs' dark timber, as black holes under their roofs on the annex and the
  restaurant (b04, b04a, b05, b06): the cheeks are the facade's red too since then (campus v8), dark only in the shade of
  their own eaves. It clears at Ängsö's next blind look.
- **Dark columns among the far trees** on the 1st and right of the range (the blind look of 15 December): dark brown
  shapes about twice a trunk's width, 60 to 150 m out; and the second look found the same far band behind the 11th green
  drawn as pale, washed-out crowns. Both were the impostors' bark: since the graphics overhaul the far trees' baked
  pictures took each trunk's own vertex colours, which for the realistic trees hold dark wood and white flecks, where
  the mesh draws the bark's measured mean. Fixed by 15049ef6 (`tree-impostor.mjs` bakes the measured mean again). On the
  1st's approach with every tree forced to its picture, the trees' mean difference from the full meshes fell from 9.2
  to 8.0 grey levels; behind the 11th green the pale pixels fell from 10.4 to 3.3 in 10,000, the meshes' own 3.1. It
  clears at Ängsö's next blind look.
- **The creeks showed as pools and, from above, as dashes in Detaljerad 3D** (the second blind look of 15 December: in
  front of the 9th green, along the 10th, 12th, 13th and 18th): every course drew a channel's water only where its cut
  reaches 0.25 m, and Ängsö's creeks are cut 0.19-0.22 m in places. Fixed on 15 December by a shared rule
  (`stream-water.mjs` `bridgeMetres`, `?ditchgaps=1` the before): a dry stretch of up to 12 m between two wet ones is
  water where its channel is still cut half the depth and nothing crosses it. Ängsö's creeks are drawn for 4,828 m in 32
  runs (4,774 m in 39 before); the 15 gaps left are crossings, channels cut under 0.125 m and one 30 m stretch. It
  clears at Ängsö's next blind look.
- **Water over the shore wood west of the 5th:** Mälaren's bay is drawn past its shore onto the shore plain where the
  alders stand, with the far sheet's blocky edge (the second blind look of 15 December). The bay's traced shore keeps
  out of the trees on its sheets (the blind look of the water, 15 December); the water past it is the far sheet's.
  The wet meadow south-east of the 7th, a level flat the laser found and the boot drew as a pond with its trees standing
  in it, is fixed by a shared rule on 15 December: a flat that lies mostly on a mapped wetland is no lake, in both modes
  (`mappedWetlands` in `v2-flat-water.mjs`, `?wetflats=0` the before).
- **In Vinter the fairways' mowing stripes show through the snow** (shared): the mown passes tilt the ground's lighting
  normal, and under winter's low sun that lights the snow in stripes (`?mow=0` takes them away; measured on the 1st).
  Fixed by f8daefc8 (`snowHidesLay` in `snow.mjs`): where the snow lies, a pass or a rake tilts no light. On the 1st's
  winter view the mowing's whole effect fell from 1.18 to 0.35 grey levels a pixel against `?mow=0`, and what is left
  lies in the swaying crowns, not on the snow. It clears at Ängsö's next blind look.
- **On the phone map, trees beside the long shelter and the range shelter reached over their roofs** (the third blind
  look of 15 December): the map's tree record left out only trees whose trunk stands inside a building. Fixed on 15
  December: the record replays Ängsö's whole campus rule (`ownCampusTreeRule` in `course-tree-draw-proof.mjs`, each
  building's roof and floor from its model, each species' crown base), and leaves out 80 trees where it left out 74.
  It clears at Ängsö's next blind look.
- **The kiosk's deck and the restaurant's railed terrace were missing on the phone map** (B08's deck, the third blind
  look of 15 December). The deck is not B08's: it is the kiosk terrace S05, and with the restaurant's terrace S06 it is a
  site piece, which the map leaves to its ground layers. Fixed on 15 December: the two raised terraces are drawn from
  their own faces in both modes (`RAISED_SITE` in `render-export-models.py`); the car parks, yards and range strip stay
  ground. It clears at Ängsö's next blind look.
- **The two modes painted two different car parks by the clubhouse** (the third blind look of 15 December, b01): the
  detailed course draws the campus model's car parks (S01, S02), traced on Lantmäteriet's 2025 photo, in place of the
  course's own, which were four-corner outlines off September's z18 tiles; the phone map painted those, so between the
  lots and along the road the one showed gravel and the other lawn. Fixed on 15 December: the course's two car parks
  take the campus model's observed outlines (`sat-shapes.json` `scenery.parking`), so both modes draw one car park.
  Their west edges ran 2-4 m onto the road's grass verge (the hard-ground blind look of 15 December); read again on the
  2023 and 2025 photos on a 5 m grid, they were moved onto the gravel's own edge (`outline-revisions.json` beside the
  campus model's inputs, applied in `prepare-model-inputs.py`; campus v11). It clears at Ängsö's next blind look.
- **A dark grey sheet over the car parks and gravel in Detaljerad 3D** (the owner, 15 December: "Why do we even have an
  overlay?"): the campus model of September carried its own gravel and paving, draped 12 cm over the ground, from
  before the course's own ground drew the car parks; Lantmäteriet's 2025 photo puts that gravel at 1.44-1.54 times the
  lawn's brightness, and the sheets drew it at 1.1-1.3. Fixed on 15 December: Detaljerad 3D no longer draws the
  campus's draped ground (`hideAngsoDrapedGround` in `angso-ground-materials.mjs`), and the course's own ground draws
  the car parks, the service yard and the range strip there, as on every other course and as the phone map always did.
  The range's paved mat strip (S04, 252 m²) was the one site the ground did not paint (0.3% of it was covered): it is
  painted as gravel since (`PAVED_SITES` in `reconcile.mjs`; there is no paver class), and a test fails when a site
  whose drape is hidden is not painted by the ground (`angso-ground-materials.test.mjs`). The campers' pads, the grass
  insets on the gravel strip and the range's mats are the campus model's own pieces, laid 1-9 cm over its 12 cm gravel
  sheet, so they stand as low slabs 13-21 cm over the ground (`model_facilities.py`); nobody has noticed them yet.
  The raised terraces (the kiosk's S05, the restaurant's S06) stay, the terrace deck in one colour in both modes. The
  same rebuild (campus v10) closed the red triangle at the far corner of the glazed wing's flat roof (the south-west
  return's wall cap stood 2.4 cm through its roof) and the open triangles under the glazed wing's, the return's and the
  annex lean-to's single-pitch roofs (`roof_infill` in `model_clubhouse.py`; the blind look of 15 December, s06 and b01).
- **One gable face by the courtyard canopies drew black in shade** (earlier looks): the third look of 15 December placed
  it where a small dormer's dark cheek meets the restaurant's roof (b05); the cheeks are red since then.
- **Dark wedges across the rough between the 2nd, the 3rd and the 5th from above** (the fourth blind look of 15
  December, h01-h03): the builder clips a farmland ring that reaches the lake or its reeds to them, and its tracer kept
  one edge per cell corner, so where two cells met only at a corner it lost its way and closed the ring with a straight
  chord. Farmland w520133398 drew 5.6 ha of field over the rough between the 2nd and the 3rd on one 484 m chord, and the
  farm-field rule showed it as field past 48-56 m from the holes' lines. The same fault cut chords of up to 1.7 km
  through the reed belts and 336 m² off Mälaren's eastern ring. Fixed on 15 December: the tracer takes a right turn at
  such a corner (`traceShore` in `laser-water.mjs`), so the field follows the map's outline less the lake (5.4 ha) and the
  belts follow the shore. The bands that remain north-east of the 3rd and between the 2nd and the 5th are real fields,
  and the long dark band the fifth look saw left of the 1st is a cloud's shadow over the pale field between the 2nd, 3rd
  and 5th (gone with `?cloudshadows=0`; its straight edges are the field's and a hedge row's).
- **A stepped field edge beside the 2nd on the phone map** (the fifth blind look, h02): the same re-trace ran on the
  lake's 4 m cells, so the whole field came out as a staircase, its straight edges far from any water too (95% of its
  edges on the grid). Fixed on 15 December: a field is re-traced on a 1 m grid whose cell edges include the lake's
  (`build-laser-water.mjs`), so its own edges are the map's straight outline and only the cut along the reed belt keeps
  the 4 m cells, where the belt's own ring runs.
- **Grass through the cart shelter's floor** (the sixth blind look, b07): the detailed course grows blades round the
  eye from the ground's class, and the open sheds' slabs (B05, B06, B07 and B12) stood on rough, so blades came up
  through the concrete (gone with `?neargrass=0`). Fixed on 15 December: their footprints are hard ground under the
  slab (`OPEN_FLOORS` in `reconcile.mjs`), where no blade grows, in both modes; the seventh look saw the floor clean.
- **The creek short of the 7th's green stops at the fairway's edges:** right, not a fault. The laser's channel is
  0.44-0.80 m deep either side and 0.07-0.13 m across the fairway's 48 m; the creek runs piped under the fairway.
- **The review cannot see B11 or B05** (every look): the site camera stands at one fixed bearing from each building, so
  for the shed under the birches (B11) it stands inside the crown, and for the courtyard's canopy (B05) on its roof.
  Both are drawn as modelled. Next: let the site camera turn round its subject to a view clear of crowns and the club's
  other buildings (`course-review-pictures.mjs`), for every course.
- **On the phone map, the motorhome lot stands empty** (the fourth blind look, b07): the detailed course stands
  motorhomes on a lot marked for them, every second bay, by a rule in `main.js`; the map draws only cars observed one by
  one, and has no motorhome rule. Puttom's ställplats is the same. Next: restate the rule for the map's parked vehicles,
  held equal to the detailed one by a test.
- **On the phone map, the campus's benches, bins and charging posts are missing** (the fourth blind look, b09): they
  are parts of the site records S01 and S02, which also hold the draped ground the map leaves to its own layers. Next:
  build the raised pieces as records of their own, flagged for the map (`RAISED_SITE` in `render-export-models.py`).
  The hard-edged rectangle beside each building on the map is its sun shadow, cast from its footprint, as on every course.
- **Two objects at the service hall (B13) that only the phone map draws** (the fourth and fifth blind looks): a dark
  peaked shape behind the east gable, drawn by the club-building layer (gone with `?clubhouses=0`), and a grey mound on
  the service yard north of the hall (S07), which stays without the club buildings and is no rock, no footprint and no
  club piece. Next: draw B13's map record alone, and the map's trees and vehicles on the yard, then correct that
  layer.
- **One rock outline may not be rock:** 36 m² on a reddish-brown mound in a grazed meadow (rock sheet t605312_6605952),
  perhaps a heather-covered knoll or a clearance cairn.
- **The trees are automatic,** the campus model is about 87,000 triangles against an advisory 80,000, and the release is advisory
  with its frame pending control approval and the legacy imagery's rights open.

## Worth looking at

- **Hole 1 from Vit and from Gul** ([Vit](https://banvy.olovmelander.workers.dev/?bana=angso&hal=1&vy=tee&tee=1),
  [Gul](https://banvy.olovmelander.workers.dev/?bana=angso&hal=1&vy=tee&tee=2)): the owner's report. Vit stands on
  the new back deck in the felled ground at 386 m; Gul and Blå share the long strip east of the path.
- **Hole 10 from Blå and from Röd** (`tee=3`, `tee=4`): Blå on the small deck 90 m up the hole, which carried Röd
  until tonight; Röd on the fairway at 386 m.
- **Holes 13, 17 and 18 from Ora** (`tee=5`): the orange tees moved 20 to 34 m forward to their card lengths.
- **Holes 5 and 14:** the lines that read long, and the most likely place for the next fault.
- **Decks 12-1, 18-4, 03-2 and 06-3,** redrawn on their laser platforms on 15 December, and the eleven unsorted decks
  above: a tee drawn on a bank shows as a tilted tee.
- **The practice ground by the clubhouse:** the practice green and its two bunkers, new on 15 December, and the
  car parks and forecourt round the clubhouse, drawn by the course's own ground since 15 December, and the traced
  paths and roads round them.
- **The 9th's brook in front of the green** (approach view): the brooks and ditches traced off the laser follow one
  smooth line since 15 December; the brook's water was drawn as angular slabs along a line that zigzagged across its
  trough. Its two shallow stretches (8 m and 4 m) are drawn as water since the creeks' rule of 15 December (see the
  creeks above), so it should read as one brook.
- **The club in Lätt 3D:** the club's buildings drawn from the models' own faces with every part (open carports and
  shelters on posts, the dormers with their fronts and windows, the stair's railings, the hall's pitched roof), and the
  car parks and the service yard painted from the course's own ground, as Detaljerad 3D draws them, the two raised
  terraces from their own faces, and no tree
  trunk inside a club building (its own tree record, baked since 15 December from the detailed course's planter: 74
  trees it leaves out, 9 of them in the shelters, carports and sheds).
- **The ponds left of the 4th green and left of the 17th** (new on 15 December): the club's guide says of the 4th "Två
  dammar vaktar vänster om green", and the near-play water survey found the three as standing water on the 2021, 2023
  and 2025 photos. The 4th's two were dropped by the builder because their map rings lay in rings the laser refused,
  and the 17th's had no source; all three are traced from the photos and the laser now (360, 272 and 530 m²), with
  their red stakes, which stand round every pond's traced shore since the same day.
- **The greens:** all 18 sit on the putting surface inside the collar on both spring photos (2023, 2025), September's
  hand tracing at its best.

<!-- generated:holes -->
## Hole by hole

"Card" is the worst distance between a tee's mark and its card length. "To look at" lists what the checks flag;
an empty cell is no promise that the hole is right.

### Ängsö

| Hole | Name | Par | Index | Back tee | Decks | Bunkers | Beside it | Card | To look at | Open |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Lätt öppning | 4 | 10 | 386 m | 3 | 4 | creek | 9.6 m | Blå tee +9.6 m against the card; Vit deck not on level ground in the terrain (4.4% slope, 0.22 m off a plane) | [tee](https://banvy.olovmelander.workers.dev/?bana=angso&hal=1&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=angso&hal=1&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=angso&hal=1&karta=1) |
| 2 | Fint golfhål | 4 | 6 | 348 m | 3 | 2 | water, creek | 0.2 m | Vit/Gul deck not on level ground in the terrain (3.1% slope, 0.13 m off a plane) | [tee](https://banvy.olovmelander.workers.dev/?bana=angso&hal=2&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=angso&hal=2&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=angso&hal=2&karta=1) |
| 3 | Två klubbor i motvind | 3 | 8 | 179 m | 2 | 1 | water | 0.2 m |  | [tee](https://banvy.olovmelander.workers.dev/?bana=angso&hal=3&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=angso&hal=3&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=angso&hal=3&karta=1) |
| 4 | Vattnet vid green | 4 | 2 | 337 m | 2 | 1 | water, creek | 0.1 m |  | [tee](https://banvy.olovmelander.workers.dev/?bana=angso&hal=4&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=angso&hal=4&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=angso&hal=4&karta=1) |
| 5 | Det röda huset | 5 | 18 | 493 m | 3 | 0 |  | 16.4 m | Röd tee +16.4 m against the card | [tee](https://banvy.olovmelander.workers.dev/?bana=angso&hal=5&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=angso&hal=5&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=angso&hal=5&karta=1) |
| 6 | Dammen i kröken | 4 | 16 | 337 m | 3 | 3 | water | 6.3 m | Röd tee +6.3 m against the card; Röd deck not on level ground in the terrain (9.9% slope, 0.11 m off a plane) | [tee](https://banvy.olovmelander.workers.dev/?bana=angso&hal=6&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=angso&hal=6&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=angso&hal=6&karta=1) |
| 7 | Banans längsta | 5 | 4 | 545 m | 4 | 2 | creek | 3.6 m | Gul deck not on level ground in the terrain (15.6% slope); Vit deck not on level ground in the terrain (5.8% slope) | [tee](https://banvy.olovmelander.workers.dev/?bana=angso&hal=7&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=angso&hal=7&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=angso&hal=7&karta=1) |
| 8 | Rakt fram | 4 | 14 | 344 m | 3 | 1 | creek | 9.7 m | Vit tee +9.7 m against the card; unused deck not on level ground in the terrain (6.6% slope); Blå deck not on level ground in the terrain (3.9% slope) | [tee](https://banvy.olovmelander.workers.dev/?bana=angso&hal=8&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=angso&hal=8&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=angso&hal=8&karta=1) |
| 9 | Vinden ovanför träden | 3 | 12 | 143 m | 2 | 2 | creek | 5.0 m |  | [tee](https://banvy.olovmelander.workers.dev/?bana=angso&hal=9&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=angso&hal=9&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=angso&hal=9&karta=1) |
| 10 | Index 1 | 5 | 1 | 527 m | 2 | 1 | creek | 0.2 m |  | [tee](https://banvy.olovmelander.workers.dev/?bana=angso&hal=10&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=angso&hal=10&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=angso&hal=10&karta=1) |
| 11 | Sex bunkrar | 4 | 17 | 340 m | 3 | 6 |  | 1.7 m | Vit deck not on level ground in the terrain (2.5% slope, 0.13 m off a plane) | [tee](https://banvy.olovmelander.workers.dev/?bana=angso&hal=11&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=angso&hal=11&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=angso&hal=11&karta=1) |
| 12 | En klubba längre | 3 | 9 | 169 m | 2 | 1 | creek | 0.1 m |  | [tee](https://banvy.olovmelander.workers.dev/?bana=angso&hal=12&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=angso&hal=12&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=angso&hal=12&karta=1) |
| 13 | Längsta par 4 | 4 | 5 | 426 m | 3 | 3 | creek | 5.2 m | Vit tee -5.2 m against the card; Vit deck not on level ground in the terrain (2.1% slope, 0.12 m off a plane) | [tee](https://banvy.olovmelander.workers.dev/?bana=angso&hal=13&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=angso&hal=13&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=angso&hal=13&karta=1) |
| 14 | Vänstra greenhalvan | 4 | 11 | 350 m | 3 | 1 |  | 19.9 m | Vit tee +19.9 m against the card; Blå deck not on level ground in the terrain (5.8% slope) | [tee](https://banvy.olovmelander.workers.dev/?bana=angso&hal=14&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=angso&hal=14&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=angso&hal=14&karta=1) |
| 15 | Över vattnet | 3 | 7 | 172 m | 3 | 1 | water | 0.0 m | Gul/Blå deck not on level ground in the terrain (2% slope, 0.11 m off a plane) | [tee](https://banvy.olovmelander.workers.dev/?bana=angso&hal=15&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=angso&hal=15&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=angso&hal=15&karta=1) |
| 16 | Rakt fram från tee | 4 | 13 | 338 m | 3 | 2 | water | 1.0 m |  | [tee](https://banvy.olovmelander.workers.dev/?bana=angso&hal=16&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=angso&hal=16&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=angso&hal=16&karta=1) |
| 17 | Vatten hela vänstersidan | 4 | 3 | 358 m | 4 | 1 | water, creek | 2.6 m |  | [tee](https://banvy.olovmelander.workers.dev/?bana=angso&hal=17&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=angso&hal=17&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=angso&hal=17&karta=1) |
| 18 | Över enen | 5 | 15 | 497 m | 4 | 1 | water, creek | 0.8 m | Vit deck not on level ground in the terrain (12.6% slope, 0.14 m off a plane) | [tee](https://banvy.olovmelander.workers.dev/?bana=angso&hal=18&vy=tee) · [green](https://banvy.olovmelander.workers.dev/?bana=angso&hal=18&vy=green) · [map](https://banvy.olovmelander.workers.dev/?bana=angso&hal=18&karta=1) |
<!-- /generated:holes -->

## How each fault was found

| Fault | Found by | Stage | Held now by |
| --- | --- | --- | --- |
| Hole 1's Vit and Gul stood on the path where the old guide drew them, on no deck; the hole was lengthened between the 2021 and 2023 photos | the owner ("some tees feel a bit off, for example on the 1 hole"), then the card measure and four photo years | 3 | `tee-decisions.json`, its test (`tee-decisions.node-test.mjs`) and the card column above |
| Hole 10's Röd stood on Blå's deck (53 m from its card); Blå had no deck; Ora was 84 m from its card | the card measure (`remaining()`, as the tracer measures) | 3 | the card column above |
| 42 of 90 marks more than 5 m from their card length, most at a deck's centre or a schematic's fairway point | the card measure | 3 | the card column above (75 of 90 within 5 m now; the rest are listed) |
| Holes 5 and 14 long by the same amount for every colour | the card measure, then the photos | 3 | this page; not fixed |
| 15 tee decks not level in the terrain, two of them rings taking in a bank | `deck-ground.mjs` on the laser, then both photo years and the blind second look | 3 | `deck-ground.json` and its test; 12-1, 18-4, 03-2 and 06-3 redrawn on the laser's level platform (`deck-ground.mjs --platform`, `surface-redraws.json`, 15 December), so 40 of 52 are level |
| Eleven forward decks rebuilt in 2019 and two decks on hole 1 built after the laser | the 2019 summer photo beside the 2025 one (the second look found the eleven unprompted) | 3 | `ring-review.json` (each answered) |
| White stakes of the boar fence across holes 6 and 16: good shots onto their own ground called out of bounds in Spela | `out-of-bounds-shots.mjs` in the quality gate, merged from main the same night | 5 | the quality gate; `reconcile.mjs` refuses a model in which a good shot is out |
| No practice green or bunker in the model, though both stand on every photo year | `audit-sand.py` with Ängsö's measured sand | 3 | the practice green and its two bunkers drawn from the photos in `surface-redraws.json` (15 December); `sand-audit.json` records `sand-006` and `sand-068` as drawn |
| Bunker 01-2 missed the sand on its south-west face, and 06-2's north edge ran 1-1.5 m past it | the sand audit and the 2023 and 2025 photos | 3 | `surface-redraws.json`; a blind look at both (no doubt) |
| The rock beside play was only what the builder had mapped; traced, it first took a broadleaf wood's bare crowns on the May 2023 photo as rock | `rock-trace.mjs` and its looks | 3 | the tracer reads lichen rock from the newest leaf-on photo (`trace-rock.py`) |
| The hard-ground trace first kept the campus model's car-park sites out as roofs, then traced them as open ground and replaced the two car parks the campus draws and checks, so the whole campus fell back; it also dropped two car parks a kilometre north and the motorhomes' grass car park on the range's east lawn | the full test run (`angso-facilities.test.mjs`) and the trace's list of replaced car parks | 3 | a facility `site` is hard ground mapped already and its car parks are the facility's; a car park is replaced only inside the club's own zone, and never on grass (`hard-ground-trace.node-test.mjs`, `trace-hard-ground.py`) |
| The sand audit named all 33 bunkers with Bro Hof's white-sand bands | the audit's own count, then the sand measured on the 2025 photo | 3 | `sand` in `trace-config.json` |
| The catalogue row lost its startup and prepared records when the pack changed | the walkthrough's summary (prepared data 0 of 4) | 5 | `build-startup-packs.mjs` and the bakes; `check-prepared-startup.mjs` |
| The map's land and the measured roofs were tied to the old pack | `map-shores.test.mjs` and `house-kit.test.mjs` | 5 | those tests |
| Every pond beside play up to 0.32 m low in Detaljerad 3D (the 15th's a stepped patch in half its basin) while the map filled it: the boot read its levels off ground it had carved first | the owner's phone pictures of the 15th in both modes (5 December) | 8 | the frontier carves no bed under a world (`worldCarvesWater`) and `check-prepared-water.mjs` sets every lake against the map's bake; see [the water in both modes](../visual-water-modes-2026-12-05.md) |
| The 15th's pond, once level, grew a tail up a swale east of its outline, 31.6 m past it at its tip, in both modes | the owner ("not sure this little tail should be here") | 8 | the outline bounds the water (`water-reach.mjs` `band`, `waterDryGround`) and its ditch test |

## Decisions

- **27 November 2026:** the owner asked for Ängsö to be improved with pipeline v2 ("some tees feel a bit off, for example
  on the 1 hole"), and for the night's work to go on without questions. Everything below was decided by the agent on
  the evidence named, and is the owner's to overturn.
- **The tee rule** (`make-tee-decisions.mjs`): a colour's deck comes from the evidence (September's review, or the card
  with four photo years and the laser where they disagree), its place on the deck from the card, measured as the shared
  tracer measures; a tee with no deck stands on the fairway at its card length. Decks never move.
- **Kept as September placed them:** holes 5 and 14 (their lines are long), hole 8's Vit and Gul and hole 9's Vit.
- **Still the owner's:** whether hole 1's Blå belongs at the south end of the long strip (9.6 m short of its card) or on
  ground that is not a deck; whether hole 8's Blå is the small deck 2 (the card) or deck 1 (September's reading of the
  schematic); the lines of holes 5 and 14; the fifteen decks.

<!-- generated:checks -->
## Checking it yourself

```sh
node tools/check-course-quality.mjs --ground angso          # terrain, card, tees, water, campus (CPU)
node tools/course-walkthrough.mjs --ground angso --check    # this page against the records
node tools/course-walkthrough.mjs --ground angso --pictures # the first pictures to take, as commands

pnpm --filter @banvy/golf build
node tools/serve.mjs apps/golf/dist 8641                      # then open http://127.0.0.1:8641/?bana=angso&hal=1
BANVY_GPU=1 node tools/gfx-gallery.mjs --base http://127.0.0.1:8641 --label look --adhoc angso:1:tee:dag,angso:18:green:kvall
BANVY_GPU=1 node tools/gpu-pass.mjs --only angso --from boot-hi
```

The GPU and browser lines are the owner's to start (in PowerShell: `$env:BANVY_GPU=1` first).
<!-- /generated:checks -->

## Befores

- **September's tees:** remove `angsobuild/mapping/tee-decisions.json` and run the chain in
  [the orthophoto alignment](angso-orthophoto-alignment.md) from `node angsobuild/reconcile.mjs`: the model goes back
  to the review of 9 September byte for byte (checked on 27 November before any change).
- **The pack before:** `apps/golf/public/courses/angso/pack.bin` sha256 `778f8b2933599fbf…` (481,863 bytes) is in git at main `35df3651`; its
  course manifest and routing chunk stay beside the new ones until `promote.mjs --ground angso --prune`.
- **The ground** is unchanged: generation `0327367adaf0`, the same terrain, trees and campus.
