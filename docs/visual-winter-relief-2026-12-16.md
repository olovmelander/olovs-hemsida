# Reading the course through snow

Phase 3 of the Detaljerad 3D review, against `b45b2478` from [the turf pass](visual-turf-light-2026-12-16.md).

At Puttom 5, look for the left edge of the green and the bunker beside it where the long pine shadows cross the approach. At Ängsö 3, follow the ice between the two red stakes on the right. All three are easier to place by their relative shade.

![Matched winter views of Puttom 5, the Ängsö 3 approach and the frozen bank. The left column uses all three before switches.](graphics/winter-relief-2026-12-16/comparisons.jpg)

## Comparisons

| Before | Where to look | What changes |
| --- | --- | --- |
| `snowpack=0` | Ängsö 3, near the green and above its collar | The density of the snow over shorter grass. |
| `snowrim=0` | Puttom 5, left bunker, from the approach and inside the bowl | Blue shade just inside the sheltered lip. |
| `iceedge=0` | Ängsö 3, by the hazard stakes | Wind-scoured patches of ice beside the bank. |

Set `q=hi&qualitylock=1&det=1&aa=traa&ljus=vinter` for repeated photographs. Append `&snowpack=0&snowrim=0&iceedge=0` to return to the whole previous finish. All three options leave prepared tint valid. Both desktop quality levels support the new response. On a phone the player builds the previous shader, even with high quality requested. As elsewhere in the player, `det=1` disables device detection. Use live touch emulation separately.

## What the controls showed

Photograph Puttom 5 from the green camera at 1920 × 1080. For each patch take the median R, G and B separately, then weight those display values by 0.2126, 0.7152 and 0.0722. Each patch is 12 × 14 px from its upper left corner. The two gaps are the absolute differences between (792,539) and (828,539), and between (680,620) and (718,620). These are local samples for this camera. They say little about the legibility of a different approach.

| Light and treatment | Collar to green | Rough to bunker |
| --- | ---: | ---: |
| Winter on the previous build | 0.50 | 4.93 |
| Same winter light, previous build, gloss disabled | 0.21 | 4.86 |
| Same winter light, previous build, snow disabled | 13.83 | 102.53 |
| Winter, all three switches off on this build | 0.85 | 4.93 |
| Winter, this build | 10.63 | 9.35 |
| Nu, 15 January, before | 0.28 | 1.93 |
| Nu, 15 January, after | 10.78 | 7.21 |
| Daylight, before | 19.33 | 118.49 |
| Daylight, after | 19.33 | 118.39 |

The old snow ramp based on gloss already reaches nearly the same value on the fringe and green. Switching off gloss alone did little. Switching off snow under the same sun restored the cut. In a bunker the old finish covered 92% of the ground colour where snow holds, including most of the shade used to suggest the bowl.

The new response uses the existing filtered cut weights, with loose snow just inside the green and less compaction where the broad drifts lie. The bunker borrows the existing sun-facing lip and distance field. The coolest point sits slightly inside the lip to suggest a roll. The ice uses the existing shore distance and the same scours as the open middle of the lake. Only the snow and ice colours change. The ground slope still governs where snow holds, the original uniform still determines how much falls and the sea stays open.

An earlier pass kept nearly the same density across the green and took the deepest blue all the way to the bunker edge. The first green gave a larger local gap at Puttom (12.56), but the aerial view at Ängsö looked like a cut-out. The softer version keeps some of the drift across the green and leaves more light at the rim.

## Checks and limits

On the RTX 5080 Laptop GPU the still set contains 22 matched desktop high WebGPU pairs on six courses, 12 light and weather pairs at Upsala 4, and 6 pairs on each of high WebGL2, low WebGPU and low WebGL2. The cameras, targets, field of view, light, snow state and settled terrain matched on all 52. The January control used Nu at 2026-01-15T10:00:00Z, weather code 71, snow depth 0.11 m. Low quality retained the cut at Puttom 5 on both backends. In winter its collar gap changed from 0.43 to 10.71. The carry is still hard to judge from Bro Hof Stadium 17, especially against the sky. Visby’s open water is unchanged.

With the switches off, the 22 comparisons against the actual parent build had a maximum whole-image mean absolute difference of 0.91 per 8-bit channel. Repeated temporal frames differ at fine edges. At Upsala on this build the largest difference outside snowy conditions was 0.50. Individual pixels can differ by much more. In the fixed Tjusta render cases all 372 tested columns of the ditch were wet. Both Tjusta phone images matched the previous captures byte for byte.

Three 6.5 m live traverses covered the Puttom green and bunker and Ängsö shore. The ice and shade stayed on their edges. Both shore clips logged one interval with terrain loading at about 1.9 s. The maximum tile counts were three before and one after. No jump was apparent across those frames. On a stationary low-quality camera with reduced motion, median absolute adjacent-frame change in the lower third of the encoded clips was 0.03 display levels on both sides. These independent captures cannot establish identical animation timing.

The 67-sheet blind look at Tjusta raised three doubts and five questions. The [paired controls](../geo_data/course-v2/tjusta/acquisition/blind-look-2026-12-16-winter.json) place the pond at 11 outside the approach and the target bunker outside the portrait view. The dotted lines follow Höjdkurvor. The field at 2 has the existing green crop treatment. Photographs establish a separate farm mast and only the upper part of its ladder. The lower endpoint remains a source gap recorded on all three affected sheets. No course asset was changed.

## Performance

The table shows uncapped player frame intervals on the RTX 5080 Laptop GPU. Each of the 11 views had interleaved ABBA and BAAB runs with 540 frame intervals apiece, no deterministic clock and a locked quality level. Values are the medians of the four per-side measurements in those two batches, before → after. The camera, median draw count and median triangle count matched within each adjacent pair. The two Puttom touch rows are 844 × 390 coarse-pointer emulation on this computer. They confirm that the original shader path is selected. Physical phone performance is unverified.

The idle check refused several starts. Each accepted batch began at 10% GPU utilisation, the permitted ceiling. Normal timings were noisy. At Puttom the WebGPU high daylight approach medians rose by 1.00 ms while the four paired differences were +0.2, −0.3, −0.1 and +2.8 ms. A separate ABBA check with render timestamps enabled on Puttom 5 gave 0.557 → 0.623 ms in daylight, 0.721 → 0.590 ms on the winter approach and 0.721 → 0.721 ms over the cup. These timestamp samples varied in number from 5 to 116 per run and cover a different interval from frame time. Batch 3 is included separately in the raw measurements. This does not establish a speedup or rule out a modest cost. The high WebGL2 runs were particularly uneven on both sides. The low WebGPU winter approach held its median while its 95th percentile increased.

| Camera | Median ms | 95th percentile ms |
| --- | ---: | ---: |
| Touch low 5 green vinter | 3.40 → 3.35 | 6.45 → 5.70 |
| Touch high 5 green vinter | 5.50 → 5.55 | 8.15 → 8.90 |
| Puttom 5 green vinter | 7.30 → 7.85 | 11.25 → 10.85 |
| Puttom 5 putt vinter | 5.05 → 5.55 | 7.60 → 8.25 |
| Puttom 5 green dag | 8.20 → 9.20 | 12.20 → 12.10 |
| Ängsö 3 water vinter | 8.00 → 7.70 | 11.20 → 11.15 |
| Ängsö 1 tee vinter | 7.55 → 7.20 | 11.50 → 10.20 |
| WebGL2 5 green vinter | 17.35 → 16.65 | 39.30 → 38.15 |
| WebGL2 5 green dag | 26.15 → 21.30 | 61.10 → 38.70 |
| Low 5 green vinter | 2.95 → 2.95 | 4.95 → 6.20 |
| Low 5 green dag | 4.70 → 4.20 | 8.75 → 6.95 |

[Individual timing runs and camera positions](graphics/winter-relief-2026-12-16/runs.json)

The full bake refreshed the source revision on all 16 routes. The 13 prepared water packages have new identities. After decompression, their data and their metadata apart from identity match the previous versions byte for byte. Tint, vista and scatter retained their existing files. The change adds no texture fetch, pass or geometry. All colour sources are already in the game.
