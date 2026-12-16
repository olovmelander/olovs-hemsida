# Short grass in Swedish light

Phase 2 of the Detaljerad 3D review, against `2105e2ce`.

The most useful pair at Johannesberg 1 is the daylight fairway seen from both ends of a 40 m walk. Look at the shoulder before the bend. The cut should turn as you look back. A hollow should still read as a hollow. In the rough alongside it, look between the nearest tufts. The dark roots made the brighter floor visible in angular channels.

![Johannesberg 1 before and after. The fairway below the rise, contact at the tee and the rough beside the water.](graphics/turf-light-2026-12-16/comparisons.jpg)

## Comparisons

Start at high quality on desktop. Append one parameter to return just that part to its earlier appearance. The four switches together give the original picture. Each is a draw setting and leaves the prepared tint valid.

| Before | Where to look | What changes |
| --- | --- | --- |
| `nap=0` | Johannesberg 1 in daylight, Tjusta 9 from the tee, Bro Hof Stadium 18 from above | Directional light across the short cut. |
| `cutwear=0` | At the tee markers and beside a putt | The additional variation within a pass. |
| `tuftblend=0` | At eye level over the rough near the pond on Johannesberg 1 | The reach and width of outer stems. |
| `liecontact=0` | In Spela at address on Johannesberg 1 and Puttom 1 | Small areas of shade beneath the ball and shoes. |

Set `q=hi&qualitylock=1&det=1&aa=traa` for repeated photographs. Match the camera position, target, field of view, light and weather. Wait for the terrain, trees and grass to settle. A live player still has an animation clock. For a posed comparison skip the flyover and hold the player at the same time in the address animation. Keep a separate live swing as a check on the lifting heel.

## How it works

The ground and both blade paths share a per-cut response. The rolled green gets 43% of the fairway response. The existing snow amount suppresses it. The ground takes the terrain normal before the fine material and rake tilts. The light on each shoulder follows the sun, with a cooler reflection on the backs of blades where the sky is open. The signed exposure comes from the same tint alpha used by the existing ground relief. As the ground footprint of a pixel grows from 12 to 75 mm the reflection broadens. Two existing filtered detail samples carry the variation down to the blade root. The blade keeps its own normal and lighting.

The first trial put too much contrast into metre-scale patches. They competed with the mowing at ordinary eye height. The finer mixture leaves the long lines clearer. In the rough, turning each blade without increasing its reach left open channels. Giving every outer stem a strong bend formed curved ridges. Now the longer stems reach further than their shorter neighbours and the additional bend fades out between 5 and 12 m. The existing growth fields, roots, lengths, ring membership and blade budgets stay fixed.

In Spela the ground measures the distance to the ball and two short segments inside the soles. The endpoints follow each rendered foot, including a mirrored stance. Distance in three dimensions fades the shade as an object lifts. No depth pass, receiving plane or change to the swing is involved. A few lit blades can still cross the shade. The playing camera's near plane can clip the ground in very low diagnostic shots. Use the normal address to judge a round.

Low quality, phone devices and the original painted style retain the previous shader graph. There is no new texture, asset, material swatch, course edit or change to survey data.

## What the camera and timer saw

The comparison used a GeForce RTX 5080 Laptop GPU. In normal daylight on Johannesberg 1 the bottom third of the fairway view averaged 129.9 → 127.2 in display luma out of 255. In the 60 cm diagnostic view it was 120.2 → 106.6. Looking down into the roots is noticeably darker. The rough stayed at 82.7 → 82.5. Some gaps remain between clumps. The low sun still casts its warm band across the tee.

The gallery alias probe compared 1080p with a box-filtered 3840 × 2160 render, from 45% of the image height down. Mean absolute differences in 8-bit channel values were 1.54 → 1.54 at the tee, 1.05 → 1.13 on the fairway, 2.99 → 3.02 in the rough and 1.15 → 1.10 on the putt. In eight pairs of stationary frames with reduced motion, differences in the bottom quarter averaged 0.30 → 0.33 on the fairway, 0.87 → 0.87 in the rough and 0.30 → 0.26 on the putt. The added detail has a small cost in stability. A 6.5 m lateral camera move across each of the fairway and rough kept all terrain tiles loaded.

For timing, use `BANVY_GPU=1`, the idle check from `tools/timing-mode.mjs`, uncapped frames, `q=hi&qualitylock=1&fps=0` and no deterministic mode. At 1920 × 1080 the first four interleaved runs sampled 360 rendered intervals per view and then took separate WebGPU timestamps. Four more in reverse order sampled 540 intervals each with timestamp queries off. For WebGL2 and isolated effects there were four runs of 540. The table shows medians of the run medians and of the individual 95th percentiles. All times are milliseconds, before → after.

The [108 runs](graphics/turf-light-2026-12-16/runs.json) include camera positions, the order of variants and 51,840 rendered intervals in total. The separate render timer returned just 250 samples, distributed unevenly across the first batch. Use the frame intervals to judge the cost in play.

| View | Median | 95th percentile |
| --- | ---: | ---: |
| Johannesberg 1, summer tee | 5.00 → 4.95 | 6.30 → 6.60 |
| Johannesberg 1, daylight fairway | 5.45 → 5.35 | 6.30 → 6.50 |
| Johannesberg 1, rough | 6.20 → 6.20 | 7.40 → 7.35 |
| Johannesberg 1, putt | 5.60 → 5.65 | 7.05 → 6.90 |
| Johannesberg 1, Spela at address | 5.60 → 5.40 | 8.05 → 7.55 |
| Tjusta 1, evening tee | 5.50 → 5.75 | 7.10 → 7.15 |
| Tjusta 9, daylight tee | 14.95 → 14.85 | 24.10 → 24.00 |
| Tjusta 9, elevated | 20.35 → 19.70 | 22.60 → 21.45 |
| Tjusta 13, approach | 10.90 → 10.05 | 13.00 → 11.50 |
| Johannesberg 1, WebGL2 tee | 7.50 → 7.70 | 10.60 → 9.70 |
| Johannesberg 1, WebGL2 fairway | 8.30 → 8.55 | 9.55 → 10.00 |
| Johannesberg 1, WebGL2 rough | 8.75 → 9.00 | 9.95 → 10.50 |

One WebGPU rough run after the change reached a 12.3 ms median and 28.8 ms at the 95th percentile. It is included above. The spike did not recur in the reverse run. The isolated tuft comparison measured 5.90 → 6.05 ms. The WebGL2 increase and occasional long frames above Tjusta warrant watching. The laptop varied between runs, so the apparent gains elsewhere are uncertain.

The touch-device control ran at 844 × 390 in Chromium on the same laptop with a coarse pointer, no hover, four runs per view and quality. Low medians were 1.65 → 1.60 ms at the tee and 1.60 → 1.60 in the rough. Forced high measured 3.10 → 3.20 and 3.20 → 3.25. Both sides select the original code path. Physical phone performance remains unverified.

The full water, tint and vista bake refreshed the catalogue. Inflating the 13 water packages and comparing with main gave identical fields and metadata after excluding the renderer identity. The other three routings keep their existing water path. Tint, vista and scatter payloads retained their hashes.

The matched captures covered nine courses, the ten fixed lights, four recorded Nu conditions, high and low quality, WebGPU and WebGL2. Tjusta's independent review covered all 67 sheets. The [evidence](../geo_data/course-v2/tjusta/acquisition/blind-look-2026-12-16-turf.json) includes the map control with Höjdkurvor switched on, off and back on. Two practice greens still lack surveyed cup positions. The review establishes course fidelity. How quickly players read a lie remains unmeasured.
