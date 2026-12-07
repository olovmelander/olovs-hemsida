# Tjusta Gård's authored buildings

One Blender model for the course: the clubhouse barn with its cross wing, annex and canopy, the terrace on posts
beside it, the farm's two machine halls, the round silo and separate tall column east of the machine hall, and the range's tee shelter. The app takes it whole or not at all
([campus-facilities.mjs](../../apps/golf/src/engine/scenery/campus-facilities.mjs)); until it has been
checked, and with `?buildingGeometry=source`, the house kit draws the mapped footprints instead.

```sh
blender --background --factory-startup --python tjustabuild/facilities/build_campus.py -- --out tjustabuild/cache/facilities
blender --background --factory-startup --python tools/facility-pipeline/preview-facility-glb.py -- \
  --manifest tjustabuild/cache/facilities/facilities-v1.json --out tjustabuild/cache/facilities/preview
node tools/facility-pipeline/publish-facility-glb.mjs --from tjustabuild/cache/facilities
node tools/facility-pipeline/validate-facility-glb.mjs --manifest apps/golf/public/models/tjusta/facilities-v1.json
pnpm exec vitest run apps/golf/src/engine/scenery/tjusta.test.mjs
```

The build needs the acquired 1 m terrain (`packages/course-geo/toolchain/.cache/acquisition/tjusta-ground-rings`),
because walls, posts and the stair stand on the ground under them. It uses Blender's data API only, in its own
scene. Five texture-free facilities use 2,240 triangles, 151 kB and 29 materials.
The brightest sign mark has linear luminance 0.793, below the validation ceiling of 0.82. The mesh helper is the
facility pipeline's own ([campus_mesh.py](../../tools/facility-pipeline/campus_mesh.py)), first used here.

## How the levels were read

The dense laser returns round each building are fetched into the private cache and summarised in
`geo_data/course-v2/tjusta/acquisition/microterrain-summary.json` (targets in
`tjustabuild/reference/microterrain-targets.json`):

```sh
node --env-file=.env packages/course-geo/intake/acquire-microterrain-laser.mjs --ground tjusta \
  --discovery geo_data/course-v2/tjusta/acquisition/d2-discovery.json --targets tjustabuild/reference/microterrain-targets.json \
  --summary-out geo_data/course-v2/tjusta/acquisition/microterrain-summary.json --cache-dir tjustabuild/cache/microterrain
node tools/facility-pipeline/measure-building.mjs --points tjustabuild/cache/microterrain/clubhouse-barn.points.json \
  --context tjustabuild/mapping/context.geojson --building w48232863
```

`measure-building.mjs` lays the returns on the mapped footprint's axes. The footprints here are drawn about a
degree off their roofs, so each building's frame was then turned onto a line fitted through its own ridge
returns (the barn's: 22 returns over 56 m, 0.11 m off the line), and every level read again in that frame.
The roofs are dark and return little: the levels come from the ridges, the eaves and the gambrel's break, never
from a roof's face. The summary is not yet in the ground's source manifest: adding it there changes the manifest
the published generation was accepted on, so it joins at the next generation.

## What is measured and what is not

| Part | Measured (Laserdata Skog 2021-04-17, RH 2000) | From the photographs | Estimated |
| --- | --- | --- | --- |
| The barn (`w48232863`) | Ridge 33.69 over 56 m; eaves 26.55, 16.1 m apart; the gambrel's break 30.9, 2.55 m in from the eave. Ground 19.2 north, 20.6 east, 21.2 south. | The north front: the low door, the two round vents, the concrete dock, corner boards and bargeboards. | The east wall's two doors; the south gable. |
| Its cross wing | Ridge 30.08, 5.7 m in from its north wall; eaves 25.55 both sides; the west gable 15.2 m and the east gable 18 m from the barn's ridge. | The west wing's three windows above and two below, its door under a small roof with the round sign; the east wing's wide grey double door and the dark band under its eave. | The east gable's doorway; every wall toward the yard. |
| The annex on the south gable | Ridge 25.35, eaves 23.5; 5.1 m long, 8.6 m wide. | | Its door. |
| The canopy on the west wall | A flat roof at 24.15, 9.6 m long. | | Its depth (3.6 m) and its four posts. |
| The terrace | The deck's floor 22.26 and its rail 23.32, 15 m long and 3.5 m deep before the building; the building behind it: ridge 26.58, eaves 23.86. | A timber deck on posts with carts under it, a slatted rail, the low black-roofed building behind, a stair at the west end. | The posts' spacing, the stair's steps, the two noticeboards under the deck. |
| The machine hall (`w48232860`) | Ridge 31.54 and both eaves 26.09, each a line through the returns; 62.6 m long, 22.4 m wide. | The 8 April 2025 view from the 9th green shows red vertical cladding below the dark south eave and across the east gable. Two grey sliding leaves flank an open dark entrance. The white bale stacks and adjoining farmyard match the June orthophoto. | Board spacing, dimensions of the east entrance, north doors and west gable. |
| The cross hall (`w189730445`) | Ridge 30.2 and east eave 22.9. | The original October range photograph shows the red north cross-gable, a broad grey sectional door and a pale eave band above the red long wall. The tall stakes across the door stand on a separate wheeled timber trailer. | The main eaves at 26.0, door dimensions and remaining walls. |
| The range shelter (`w293867832`) | High roof edge 21.7, ground 17.3. | Two open bays with a stepped concrete floor, white lining, four ceiling fittings, a straight gutter, two knee braces, red ends and translucent rear panes. The mat-side end has a green service door and a white board with eight coloured distance marks. | Low roof edge, bay depth and board dimensions. |

Photographs used for reference only, never as textures or published assets: the club's own pictures of the
clubhouse, the 18th across the pond, the entrance side and the range shelter, kept in the private
`tjustabuild/cache/club-sources`.

Not modelled here: the long red-tiled stable (`w48232864`), the row house (`w48232870`), the farmhouse and the
smaller houses west of the yard. The house kit draws those from their footprints and measured roof colours.

The current source inventory and per-side verdicts are in `inventory.json` and `photo-review.json`. The two-bay shelter's field-side photograph was taken on 28 October 2025. It shows a light soffit, timber rails and translucent panels. Their widths are estimated. The club's practice-area photo shows an outdoor mat row on pads; the 2025 orthophoto resolves fifteen outdoor mats. The club describes four short-game circles beyond the putting area; only three are located in the dated imagery.

Four bright objects and their shadows occur in the range field in July 2019 and April 2021. Three of the four sites have smaller dark marks in May 2023 and June 2025. The June outlines cover about 1.6 × 1.3, 0.6 × 0.6 and 0.6 × 0.5 m, including any shadow. The field layer keeps their dark footprints. The second site's current disposition, equipment shape, height, markings and nets are unknown. This field inventory is separate from the mown circles on the short-game area.

The 8 April 2025 round shows bare upright poles and a picnic table behind the outdoor mats at 01:03. Shadows rotate between the May 2023 and June 2025 flights. Their axes intersect at three footings along the east gravel edge. Terrain-corrected shadow lengths give estimated heights of 5.5, 6 and 5.5 m from south to north. The detailed and lightweight courses use those same three positions. The table lacks a unique match in the June image. The dated frames, shadow lengths and uncertainties are recorded in [the acquisition receipt](../../geo_data/course-v2/tjusta/acquisition/on-course-footage.json).

To rebuild the private hall comparison from the published round, download video format 136 to the private cache and extract the original 720p frame. Check the source and frame SHA-256 values against the acquisition receipt and facility inventory before running the normal stage.

```sh
yt-dlp -f 136 -o tjustabuild/cache/club-sources/tjusta-h9-round.mp4 'https://www.youtube.com/watch?v=urEq4xGfWoE'
ffmpeg -ss 1005 -i tjustabuild/cache/club-sources/tjusta-h9-round.mp4 -an -vframes 1 -q:v 2 -threads 1 tjustabuild/cache/club-sources/machine-hall-h9-2025-04-08.jpg
node tools/facility-pipeline/facility-stage.mjs --ground tjusta --prepare
```

The 28 October 2025 photograph locates the fixed range diagram and the cross hall in the same frame. Both Tjusta buildings carry these photographed sides into Lätt 3D. A separate inclined target with a through-hole stands on the grass in front of the bays. Terrain intersections from the camera fit place its October footing near E669069/N6611548, with a broader search corridor in the source receipt. June 2025, May 2023 and April 2021 show mown grass there. The dated photo does not reveal a span of netting. [Original club photograph](https://tjustagolf.se/wp-content/uploads/2025/10/P1492702.jpg) [Registration and source hashes](../../geo_data/course-v2/tjusta/acquisition/range-facilities-2025-10.json)

To replay the two October comparisons, download the native `P1492702.jpg` to the private cache and verify the source digest in the inventory. Use Pillow to crop the two inventory `nativeCrop` rectangles, with origin at the top left, and save RGB PNGs to the corresponding `file` paths. The normal facilities stage checks the byte hashes before rendering.

## What the first build got wrong

- The cross wing's roofs were first run 2.2 m into the barn, and their eaves stuck out across the barn's north
  front. They now start at the barn's wall and climb its lower slope in two valleys.
- The range shelter's dividing wall was a box and stood through the roof's low side. It follows the slope now.
- The white north-end distance board previously pierced the sloping roof. Its rear upper corner stood 0.386 m above the lower black verge and 0.186 m above the roof surface. The dated original has red cladding above both corners. The modelled board spans 18.31–20.32 m RH2000 and clears the lower verge by 0.254 and 0.776 m. The mesh checks probe both corners independently. [Native photo readings and levels](../../geo_data/course-v2/tjusta/acquisition/range-facilities-2025-10.json)

- The first model inferred blue-black walls from an oblique roof edge. The filmed round shows red cladding on two faces. The detailed model adds the visible east entrance and the lightweight model inherits the red wall colour. The CPU camera compares the same two facades with the original and updated model. [Hole 9 at 16:45](https://www.youtube.com/watch?v=urEq4xGfWoE&t=1005s) [Comparison receipts](photo-review.json)

The served shelter originally showed grass cutting through the southern bay. At 0.1 m intervals, 1,008 of 3,510 points on the detailed terrain rose above the former common floor. The native October oblique shows a concrete step between the two levels at the central post. The estimated lower north threshold stands at 17.79 m RH2000 and the higher south threshold at 18.23 m. The 1 m mesh reaches 17.67 and 17.87 m respectively. The nearby field rises in front of the steps. Both October views also show a continuous gutter, a return downpipe, two diagonal knee braces and four underside fittings. The rear frame now stays below the roof. Lätt 3D carries the shelter’s small indexed source mesh, including its open bays and the hole through the southern rear doorway. The published record includes the datum and one colour per triangle. [Native source observations and terrain measurements](../../geo_data/course-v2/tjusta/acquisition/range-facilities-2025-10.json)

The open-structure map bake also retains the raised clubhouse terrace. The previous map bake discarded the complete terrace by name. Its deck, open undercroft, posts, rail and west stair use the same source triangles as the detailed view. The 3 July 2025 club photograph shows the deck against the low barn wing and open space underneath. The April 2021 survey resolves the floor at 22.26 m and railing at 23.32 m RH2000. Post spacing and individual steps are estimated.


The light map now uses the original faces and fixed RH2000 reference for each Tjusta campus part. The former extrusion reduced each hall to one dominant wall tint, concealed the clubhouse canopy and placed walls relative to sampled terrain corners. Geometry checks sample the grey hall's red north side and estimated grey south side, opposite roof normals on the terrace and machine hall, the range board and all four canopy posts. Paired release pictures use the same eye direction in the two course frames. [Ground profiles, source limitations and measured roof pitches](../../geo_data/course-v2/tjusta/acquisition/campus-map-parity.json)

Sigtuna's 1992 stable plans, 2006 dwelling drawings, the farm's public rental photo and five dormers on the June 2025 orthophoto identify the residential row southwest of the clubhouse. It remains a mapped footprint. The other seven yard footprints retain an unresolved use. [Archive, image numbers and spatial checks](../../geo_data/course-v2/tjusta/acquisition/farm-yard-source-check.json)

The red farm silo and separate mast appear east of the machine hall in the film of the 8 April 2025 round, at 16:45. Three 17 April 2021 returns place the silo cap at 33.69 to 33.85 m RH 2000. A separate return places the mast top at 36.51 m. Four orthophotos show the cap and rotating shadows. The tall forms share no footprint with the gravel-textured rise 16.6 m west of the silo. Items stored on that rise conceal the bare surface and its exact edge. Width, cap rise, mast rail spacing and legal ownership remain qualified in the survey. [Survey, film and elevation measurements](../../geo_data/course-v2/tjusta/acquisition/farm-silo-and-yard-height.json)

The full CPU comparison retains the source photo and rendered panel in 8-bit RGB. In the April frame the median sunlit silo patch was 196/88/83. The corresponding render measured 194/89/85. The darker side remains lighter in the model. The same-image round trip and the two earlier unusable camera views are recorded in the [campus player comparison](../../geo_data/course-v2/tjusta/acquisition/farm-silo-player.json).
