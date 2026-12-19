# Bro Hof's authored campus

One Blender model for both courses: the castle, its terrace and forecourt, the forecourt's four timber houses, the
avenue's gate, the round pavilion and the two halfway houses, and the grounds' furniture: the flagpoles, the terrace's parasols, the practice
greens' flags and the range's kit. The app takes it whole or not at all
([campus-facilities.mjs](../../apps/golf/src/engine/scenery/campus-facilities.mjs)); until it has been
checked, and with `?buildingGeometry=source`, the house kit draws the mapped footprints instead.

```sh
blender --background --factory-startup --python brohofbuild/facilities/build_campus.py -- --out brohofbuild/cache/facilities
node tools/facility-pipeline/publish-facility-glb.mjs --from brohofbuild/cache/facilities
node tools/facility-pipeline/validate-facility-glb.mjs --manifest apps/golf/public/models/bro-hof/facilities-v1.json
pnpm exec vitest run apps/golf/src/engine/scenery/campus-facilities.test.mjs
```

The build needs the acquired 1 m terrain (`packages/course-geo/toolchain/.cache/acquisition/bro-hof-ground-rings`),
because hedges, garden walls and the gate stand on the ground under them. It uses Blender's data API only,
in its own scene, and no textures: 26 facilities, 41,772 triangles, 2.4 MB, 39 plain materials (the brightest,
the white boards, at 0.73 linear luminance, under the glow's 0.86).

Since 19 December the evidence step runs through the facility stage: `facility-stage.mjs --ground bro-hof --prepare`
builds the candidate and renders every photographed side beside its photograph on the CPU, a named reviewer records a
verdict on each sheet, and `--from brohofbuild/cache/facilities --review <record> --publish` copies the record to
`photo-review.json` and publishes.

The card names this builder and its `inventory.json`. Both routings consume the same thirty outdoor mat locations. The count is from 2021 ball piles and the strip's endpoints appear in two orthophotos. Individual positions are estimated along that measured strip. The entrance-side CPU comparisons and their limits are recorded in `photo-review.json`.

## What is measured and what is not

| Part | Measured | Estimated |
| --- | --- | --- |
| Castle (`w319035128`) | Plan: OSM footprint. Levels: Laserdata Skog 2020-11-06 (courtyard 13.7, cornice 24.3, mansard break 27.9, ridge 29.0, chimneys 30.3, wings 19.5, dome 38.9 m RH 2000; the bell's profile metre by metre). North façade's order: photograph. | The south façade repeats the north's rhythm; the spire above 38.9 m is scaled from the photograph; wing ends. |
| Terrace | Floor 15.1, lawn 11.3, side rooms 14.6 m, stair position (laser); plan (2025 orthophoto). | Balustrade, the side rooms' glazing. |
| Forecourt | Fountain, the clipped ring with its four bays, hedge lines (2025 orthophoto). | Hedge heights (0.85 and 1.05 m, against the entrance photograph). |
| Avenue gate | Pier and wall positions (2025 orthophoto); order of piers, walls and ironwork (photograph). | Heights, scaled on the opening. The leaves stand closed. The club's crest is left out. |
| Pavilion | Plate and dome radius (2025 orthophoto). Built after the laser; height from its shadow. | Columns. |
| Forecourt houses (19 Dec: `w370846847`, `w370846866`, `w377215765`, `w370846850`) | Plans (OSM); eaves at the overhang, ridges, pediments, the east wing's box dormer and chimney tops (laser); the ground round each (1 m terrain). Order: the club's drone photograph of 21 July 2020, its 2010 photograph of the east wing's court side, and the owner's autumn photograph: single-storey board-and-batten houses, black standing-seam hipped roofs, pediments with round windows over the wings' court doors, hip-end dormers, the east wing's box dormer and stair, the outer houses' glazed doors and steps. The houses stand on the edge of the forecourt's plateau, each floor level with its high side and its plinth running down to the ground on the low side: 0.6 m beside its floor, the laser's ground lies 1.1-2.1 m under the north house's floor along its west side and 1.6-1.8 m under the east house's at its east end (the east wing's east side 0.7-1.2 m, the west wing's under 0.5 m), so their plinths stand that tall there and their foot follows the ground. The drone photograph shows the east house's pale plinth standing taller at its low end. On the phone map, whose relief is exaggerated, a club building's buried foot follows the ground the same way (`map-club-buildings.mjs`), so there the plinth stands taller still. | The sides no photograph shows (each wing's ends, the north house's east side); window bars and lamps. Their use is unresolved. |
| Stadium halfway house (`w1235353673`, 19 Dec) | Roof corners (OSM, 5.04 m); floor 6.55 through the glass, the roof's plane 10.67 - 0.20 d (5 cm rms) and the lantern's top 11.66 (laser); terrace and garden (2025 orthophoto). Order: the club's drone photograph of 21 July 2020: on each side four glazed doors of two by five lights, two fanlights of radiating bars, white posts and frieze; seamed roof, downpipe, flue, glazed lantern with a globe and a weathervane. The garden's borders are hedges, brown and leafless in the April 2021 orthophoto, flowering in the photograph. | The north and east sides repeat the photographed ones; the overhang (0.55 m); the hedges' heights (0.85 and 0.55 m). |
| Castle halfway house (`ortho-halfway-house-castle`) | Plan, ridge, terrace, hedges (2025 orthophoto). Not in OSM, not in the laser. | Heights, windows and doors. |

| Flagpoles (27 Nov; cloth 19 Dec) | Eight, one part each (`flagpole-a` to `-h`): position and height (8.7-9.4 m) from the laser, which the tree pipeline took for thin conifers (`tree-bro-hof-014041`, `014308`, `014011`, `014115`, `014034`, `014528`, `014012`, `014116`); each stands where the 2025 orthophoto has a pole's shadow with a flag, on open lawn. Each part clears no-tree ground 1.2 m round its pole, so no tree is drawn there; since tree round r1b the eight records are decided not-tree as well. A Swedish flag by the path, white on the rest (the club's aerial photograph). Each pole carries its hoist, fly and design (`flagHoist`, `flagFly`, `flagDesign`), and Detaljerad 3D flies the pins' own cloth there, scaled to the fly and slowed by the same factor, so it hangs as a pin's flag does in the same wind (`engine/standing-flags.mjs`; `?estateflags=0` is the still rectangles, which stay in the model as stand-ins and are hidden under the cloth). | Flag sizes (a quarter of the pole); the club's crest is not drawn. |
| Terrace parasols | Six, their centres, size and turn (2025 orthophoto). | Height, the tables under them. |
| Practice greens' flags | The greens as the course model traces them: five putting greens (three short flags each), the putting course (its 18 numbered flags, club page) and the short-game area's four greens (two full pins each). | Every cup: no photo resolves one, so they are spread along each green; the putting course's numbers are not drawn. |
| Range mat line | The artificial-turf strip's ends (2021 and 2025 orthophotos), a ball pile at every bay (counted on the 2021 photo: 30 at 3 m), the ball dispenser's place (2025). | The dispenser's form, the bags. |
| Range grass tee | The line the golfers stand along on the 2025 photo. | The rope and stakes. |
| Range targets | The five traced target surfaces (course model). The greens with bunkers on the field's east side are the short-game area's, flagged with the practice greens. | The flags' colours; the boards' figures are metres from the middle of the mat line, rounded to 5 m, not the club's. |

Every flag stands out to the east, before the prevailing westerly. The boards' figures are Blender's built-in font,
converted to triangles. The build reads the 1 m terrain from `BROHOF_TERRAIN` when that is set (a worktree has no
acquisition cache of its own).

Photographs used for reference only, never as textures or published assets: *Bro Hof Slott Entre.jpg* and
three others from Wikimedia Commons (CC BY-SA 4.0), the club's own photographs (`web-2026-12-19`) and the owner's
(`owner-2026-12-19`), kept in the private `brohofbuild/cache/club-sources`.

Not modelled here: the long red-tiled building (`w370846851`), the range shelter (`w370846846`) and
`w1235353685`. The house kit draws those from their footprints and measured roof colours.
