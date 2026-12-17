# Sand and worn edges

The sand phase of the Detaljerad 3D review, against `855c64f7` (the release through Phase 5). The [handover](handoff-2026-12-16-detaljerad-3d.md) named it as the next subject. Woodland floor and trunks are not part of it.

At Johannesberg 1, stand beside the fairway bunker. The rake's teeth ran as one sheet of corduroy from lip to lip, and two families of grooves crossed for a metre and a half inside the lip. The sand is now raked in runs, and the lip is the first thing you read. On Bro Hof Stadium 18 the tarmac path was one dark shape; it now carries two faint worn lines. Puttom's gravel road has packed lines and looser shoulders. A traced stone at Tjusta 3 stands on a mossy foot.

![The same crops with the three switches off and on: the Johannesberg bunker in daylight and evening light, Bro Hof's tarmac path, Puttom's gravel road and a traced stone at Tjusta](graphics/sand-worn-2026-12-17/comparisons.jpg)

## Comparisons

| Before | Where to look | What changes |
| --- | --- | --- |
| `rakerun=0` | Johannesberg 1, the fairway bunker, from beside it and from 35 m back | One pass of the rake round the lip, then passes across the bowl, each on its own heading, with smooth sand between. Quieter teeth. |
| `wearband=0` | Bro Hof Stadium 18's path, Puttom 5's gravel road | Two packed lines a stride in from the edges, loose crown and shoulders, patches a few metres long. |
| `stonefoot=0` | Tjusta 3, the stone on the mound left of the hole | Earth and moss climb the stone's foot raggedly, measured in metres. In the wet lights the foot stays wetter. |

Set `q=hi&qualitylock=1&det=1&aa=traa` for repeated photographs. Append `&rakerun=0&wearband=0&stonefoot=0` for the whole earlier look. Each switch works alone, and all three leave prepared tint valid. Both desktop quality levels and both backends take the change. A phone builds the earlier graph, also when it asks for high quality.

## What changed in the drawing

Everything comes from samples the ground already takes. No texture, pass, geometry or draw was added. The code is in `apps/golf/src/engine/worn-ground.mjs`.

**The rake.** A pass is one width of the rake's head, 0.58 m, the lanes the playing-height materials already drew. Each pass has its own heading (within four degrees of its neighbours), its own start and its own strength. The rim pass lies 0.08 to 0.7 m in from the lip and the bowl's passes begin at 0.68 m, so the two families no longer cross. The teeth's tone fell from 0.062 to 0.042 and their tilt of the light from 0.24 to 0.16. They fade before a tooth is two pixels wide (0.45 to 1.6 radians of phase a pixel; it was 0.65 to 2.5).

**The wear bands.** On paths, gravel, dirt and tarmac the ground reads the distance in from the way's edge. A packed line rises between 0.22 and 0.46 m in. The crown and the shoulders are looser, a little darker, and take the near clumps as their stones. The packing comes and goes with the broad and metre-scale blotches. Tarmac is near black, so a multiplied tone would not show: its lines take an 11% share of a pale grit colour instead. The earlier flat lift of a path's middle is replaced by this.

**The stone's foot.** A stone was darkened over a share of its own height, so a two-metre boulder had a 60 cm band and a small stone a ruled line. Each traced stone now carries its height as an instance attribute, and the foot is 0.26 m of earth and moss with a ragged upper edge, under a light contact shade. The scattered cover stones keep their earlier shading.

## What the controls showed

All figures are from 1920 × 1080 stills on the RTX 5080 Laptop GPU, high quality on WebGPU unless stated, with the camera, light and settled terrain matched.

Groove contrast is the root mean square of the luminance's second difference down the screen (three pixels either side), in a 600 × 200 px window inside the bowl at (200, 800).

| Johannesberg 1 bunker | Before | After |
| --- | ---: | ---: |
| Daylight | 5.69 | 3.92 |
| Evening | 7.69 | 5.35 |
| Daylight, WebGL2 | 5.70 | 3.96 |
| Daylight, low quality | 4.97 | 3.24 |

The whole-frame change is the mean absolute difference per 8-bit channel between the switches off and on. The repeat column is the same page photographed again ten frames later, which is what temporal anti-aliasing and the grass leave between two identical captures.

| View | Change | Repeat |
| --- | ---: | ---: |
| Johannesberg 1 bunker, daylight | 1.80 | 0.87 |
| The same from 35 m back | 0.76 | 1.38 |
| The same in evening light | 1.87 | 0.60 |
| The same in winter | 0.30 | 0.28 |
| Johannesberg 1 grown-in path | 1.11 | 0.95 |
| Bro Hof Stadium 18 tarmac path | 2.82 | 0.79 |
| Bro Hof Stadium 18 roadside | 2.09 | 0.90 |
| Puttom 5 path | 0.29 | 1.31 |
| Puttom 5 gravel road | 2.60 | 1.15 |
| Tjusta 3 stone, daylight | 0.61 | 0.69 |
| Tjusta 3 stone, storm | 0.09 | 0.52 |

In winter the snow lies over the sand and the change is inside the repeat. The stone covers a small part of its frame, so its whole-frame figure is inside the repeat too: at low quality, where captures repeat exactly, the stone's change is 0.03. With the switches off, four views compared with the actual parent build differ by 0.48 to 0.93, the same size as the repeat.

WebGL2 at high quality changes by 1.32 (bunker), 2.60 (tarmac), 2.10 (gravel) and 0.49 (stone). Low quality changes by 1.17, 2.31, 2.06 and 0.03 on both backends.

## What I tried and dropped

- The first wear bands gave tarmac a 30% share of grit. The path turned grey and blotchy, with dark patches like puddles. The share is 11% and the patches are gentle.
- A way's middle is the ridge of its distance field, and that ridge ripples with the field's texels. With a steep edge at the crown, a straight path showed a ladder of dark rectangles into the distance. The fall of the packed line and the start of the crown are now gentle (0.62 to 1.5 m and 0.7 to 2.2 m), which a test holds.
- The first stone foot was dark earth under a heavy shade and read as a waterline. It is lighter, and mostly moss.
- The teeth at 0.034 tone looked blurred from a standing player's height. They are 0.042.

## Checks and limits

- A sideways walk of 2.4 m in 10 cm steps, twice a side, measured how much a window on each surface changes from one step to the next (mean absolute luminance, deterministic clock). The bunker is calmer: its median step changed 10.05 → 8.38 and 10.08 → 8.42, its largest 11.2 → 10.2. The tarmac path has more to show and moved 5.48 → 5.76 and 5.53 → 5.77; the gravel road 11.99 → 12.19 and 11.98 → 12.10. No step stood out on either side, so no pass seam or patch pops as the eye moves. [The steps](graphics/sand-worn-2026-12-17/walk.json)
- The stone's lump still overhangs its own foot on the downhill side, and that dark gap is its shape. A foot cannot close it. Placement and geometry were not touched.
- A narrow path (under about 1.5 m) has one worn line down its middle, since both edges' lines meet there.
- Tarmac keeps its near-black colour. The grade was not changed.
- No 4K comparison and no filmed clips were made for this phase. Phones keep the earlier graph and their speed is unverified, as before.
- All 1,755 engine tests pass, with the new `worn-ground.test.mjs`. `rock-stones.test.mjs` now expects the stone material's `foot` option.

## The blind review

The reference course, Tjusta, was drawn again on this build (67 sheets) and looked at by the isolated reviewer, which knows nothing of the change. It doubted six sheets and could not tell on five. None of the eleven comes from this change, and each is a place an earlier look had already raised and measured:

- The pale ring right of the 3rd green is a measured boulder on a rock patch. It now stands on the mossy foot; the picture round it differs from the capture admitted on 16 December by 0.8 levels.
- The dark streak in the snow by the grey hall is the shaded face of a surveyed bank, unchanged (0.4 levels). The worn-way bands do not show through snow.
- The ditch on the 8th in two pieces, the heap in the yard by the silo, the range shelter's stepped floor, the store heap by the 6th, the summer-dry turf on the 10th, the level 17th green and the tee's shot-guide line are as the earlier records found them.
- The foreground pines in winter read as bare beside the spruces, but carry no less snow by count (9.3% of crown pixels against 5.8% and 7.0%). They stand in the sun with bright needles beside dark spruces.

One limit is newly written down: the dark, unmown ground south-east of the 17th tee is drawn as ordinary rough, the class it plays as. No outline holds it, so its darker look is not drawn. [The measurements](../geo_data/course-v2/tjusta/acquisition/blind-look-2026-12-17-sand.json)

With those answers the review is admitted.

## Performance

Uncapped frame intervals on the RTX 5080 Laptop GPU, 540 intervals a run, no deterministic clock, quality locked. The four high-quality WebGPU views each ran ABBA and BAAB (eight runs); WebGL2 ran BAAB and low quality ABBA. The GPU read 0% busy at the start. Values are the medians of the per-side runs, before → after. Draw calls and triangles were identical on both sides of every view.

| Camera | Median ms | 95th percentile ms |
| --- | ---: | ---: |
| Johannesberg 1 bunker | 4.20 → 4.20 | 5.10 → 5.10 |
| Bro Hof Stadium 18 path | 6.10 → 6.10 | 7.80 → 7.90 |
| Puttom 5 gravel road | 5.80 → 5.90 | 7.60 → 7.50 |
| Tjusta 3 stone | 9.30 → 9.30 | 10.50 → 10.70 |
| WebGL2 Johannesberg 1 bunker | 6.20 → 6.20 | 7.10 → 7.20 |
| Low Johannesberg 1 bunker | 1.30 → 1.20 | 4.50 → 4.70 |

No cost is measurable. The single-run medians ranged over 0.1 to 0.2 ms within each side. [Individual timing runs](graphics/sand-worn-2026-12-17/runs.json)

## The bake

The full bake refreshed the source revision on all 16 routings. The 13 prepared water packages have new identities; after decompression their fields and their metadata apart from identity match the previous files byte for byte. Tint, vista and scatter kept their files. Prepared water, all 64 startup cases (both backends, both quality levels), the 17 standard gallery views and the map suite passed on the hardware GPU.
