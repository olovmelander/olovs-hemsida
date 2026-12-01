# Upsala facility models, revision of 1 December 2026

The same twelve Blender-authored facility groups as in September, on the same 19 municipal
building parts, replacing the same 13 source buildings on both Stora banan and Mellanbanan.
The reviewed inputs are unchanged and stay where they were reviewed: the plan, the 2021 laser
roof planes and the visible roof facets in [models-2026-09-10](../models-2026-09-10/README.md).
What changed is how [build_models.py](../build_models.py) draws them, now closer to the
club's photographs.

![The clubhouse from the terrace side, independent Cycles render](preview.jpg)

## What changed

- **The clubhouse's frame.** The photographs show white panel walls in a blue-grey frame: corner
  boards, posts between the bays, a belt at eave height across every gable, and in each gable
  apex a small pointed window under two crossed boards. All four are drawn now, on the wings'
  gables as on the raised one.
- **Roof edges.** Fascia boards and gutters on every eave, barge boards on every rake. Ridges,
  hips and valleys no longer get a dark line: an edge with roof beyond it is not an edge. Slivers
  of a lower roof showing past a higher one (a laser hull's 0.6 m margin) take no trim.
- **Tile.** Terracotta (#C47B4B, from the photographs; September's #B78257 read brown) laid in
  courses at a tile's 0.34 m gauge, each a 35 mm step so a low sun draws them. The parking barn
  keeps its own salmon-red tile, and the dark metal roofs have standing seams down the slope.
- **Openings.** Windows in casings with a sill, a mullion down a wide one and a transom across a
  tall one; the terrace wall is glazed doors between posts.
- **No roof through a roof.** A fitted lower roof that lies inside a higher one and shows less
  than 3 m² of itself is not drawn, and the roof above it is drawn whole from its own planes.
  This takes out the practice building's lean-to (B06-lean-to-3, a laser hull's approximate
  plane): it rose a few decimetres through the main roof as a red wedge (owner report, 1 December).
  The build report lists every roof the rule hides (`hiddenLowerRoofs`); it is the only one. Window heads no longer rise past a
  low wall's top.
- **The clubhouse's details.** Downpipes, the clock on the terrace gable, the gabled entrance
  canopy on the parking-side gable (photo of August 2025), the porch on the south wing's gable
  (2021 and 2026 photographs), the vent housing and a chimney on the north wing (2026 drone).
- **The red buildings** take white trim, as Swedish red buildings have it, and their battens now
  stop at an opening and go on above and below it. A plain band that hid the battens under every
  overhang (a roof edge closed by a wall standing in front of the real one) is drawn only where no
  wall stands under the roof edge. Corner boards stand only at real corners, never at a jog of
  under 0.8 m in a surveyed outline, and stop at the lowest eave beside them.
- **B03 is a hexagonal pavilion.** Its municipal outline is a hexagon measured by total station,
  the 2025 orthophoto shows a pyramid roof of salmon-red tile, and the 2021 laser's 15 roof returns
  lie at 37.30-37.96 m RH 2000 within a metre of its centre. September drew a gabled box with a
  dark metal roof. Walls stand on the measured hexagon under a 0.45 m overhang, apex at 38.0 m.
- **The terrace pavilion** is new: the small white building with a dark metal gable, a lean-to
  awning toward the terrace and a steel flue. September left it out for want of an outline; it is
  traced off the 2025 orthophoto here, in [pavilion-trace.json](pavilion-trace.json), and drawn as
  part of the clubhouse asset (it replaces no source building).

The range roof stays dark: the 2021 photo that read it light grey is older than the 2025
orthophoto, which shows it dark.

## Evidence

The club's photographs were fetched again on 1 December 2026 from the addresses in
[the September manifest](../reference-2026-09-10/web-photo-manifest.json) (byte counts and so
hashes unchanged): `june2026-drone`, `clubhouse-museum`, `clubhouse-end-gable`,
`terrace-original`, `restaurant2026-photo` and `practice-building-2026` carry the facade
decisions above. They stay reference only: no pixel of them is in a texture. Colours are median
samples of these photographs, judged by eye for exposure. The orthophoto crops come from
Lantmäteriet's 2025-06-14 flight (Ortofoto Nedladdning © Lantmäteriet, CC BY 4.0), cut from the
private cache of the Upsala pipeline-v2 sitting.

What is still interpretation: window spacing and sizes, the chimney's and vent housing's
positions, B03's walls and openings (only its roof is seen), the terrace pavilion's height and
openings, and every service building's facade, as in September.

## Numbers and checks

- 29,577 authored triangles (September: 39,479; the frames, battens and courses are cheaper shapes);
  the runtime JSON is 1.25 MB. Per asset in [model-build-report.json](model-build-report.json).
- **Closed skins.** [check_closed_skins.py](../check_closed_skins.py) shoots rays from outside at
  points each building encloses; [closed-skins.json](closed-skins.json) records 214,169 rays and none
  getting in. It found, and the build now closes:
  - the raised gable's south-east side above the south wing, 1.4 m left open since September because
    a 5 cm closure strip in the laser roof data counted as closing it (owner report, 1 December);
  - a 2.5 cm slit under roof edges: the tiles lie 25 mm over their measured plane, so walls closing
    up to a roof now go 28 mm over it (`ROOF_LIFT`);
  - steps between roofs that the measured roof outlines missed, where a visible piece of roof runs
    past its own outline (the junction over the north wing) or two buildings' roofs meet (the
    veranda under the terrace wing): every step in the visible roof surface now takes a wall
    (`roof_steps`), and the veranda's walls rise to whichever roof is over them;
  - tile treads that stood past a low-pitched roof (they now end on their own roof's next height
    line, and a roof under 15 % pitch takes no courses), and slits along the terrace dormers' sides;
  - closing bands that came off with the battens' fix where the wall beneath does not reach the roof
    (the parking barn's and the red service building's).
- `upsala-architecture.test.mjs` and `upsala-authored-assets.test.mjs` pass: the package validates,
  and every asset renders against both routings' published packs and terrain.
- On the RTX 5080 (WebGPU, high quality, det=1) the built app emits all 12 assets with no failure
  on both sides of seven fixed views, before (the live site) and after (this build). The pictures are
  local (`tools/goldens/upsala-buildings/`, ignored).
- Lätt 3D's copy is baked again from this mesh (`tools/bake-map-buildings.mjs`), and the ground's
  doctor reports the map buildings current.
- The September browser checker (`check-authored-runtime.mjs`) was not re-run: half its scenarios
  boot GPK1 terrain (`v2=0`), which the player no longer supports. Its report stays with the
  September export it describes.

## Rebuild

With the Blender MCP running in Blender 5.3 (the build writes only its own scene and its asset
library; your open file is left alone):

```powershell
# In the connected Blender (execute_blender_code): runpy.run_path('<repo>/upsalabuild/facilities/build_models.py', run_name='__main__')
& 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe' --background upsalabuild/facilities/models-2026-12-01/upsala-facilities.blend --python upsalabuild/facilities/export_and_review_models.py
& 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe' --background upsalabuild/facilities/models-2026-12-01/upsala-facilities.blend --python upsalabuild/facilities/check_closed_skins.py
node tools/bake-map-buildings.mjs
```

The export must start from a fresh build: it saves the library as a normal `.blend` with its review
collection, which a second export refuses. Review renders go to the ignored
`upsalabuild/cache/models-2026-12-01/review-renders/`. The mesh is Upsala's own data file, so its
prepared data is baked again with `tools/gpu-pass.mjs --only upsala,upsala-mellanbanan`.
