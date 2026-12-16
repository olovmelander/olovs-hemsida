# Light in the hollows

Phase 4 of the Detaljerad 3D review. The previous build is `5d38c630` from [the winter pass](visual-winter-relief-2026-12-16.md).

Look at the low branches on the left of Tjusta 13. In cloud shade, the nearest pine used to read mainly as an orange trunk against a dark wall. The green still needs a quiet background. The aim was to see which boughs belong to which tree and keep the sunlit part of the fairway brighter than the shaded approach.

![Tjusta 13 above the green, Tjusta 9 from the tee and the opening at Johannesberg 1. Previous lighting on the left and new lighting on the right.](graphics/lowland-light-2026-12-16/comparisons.jpg)

## What caused the lost detail

On the previous build I repeated nine views with each of six controls. In a 159 × 82 px patch of pine above the fork on 13, mean display luma was 46.4. Removing crown depth raised it to 51.2. Removing contact shade gave 52.7. Turning off shadow tint, ground relief or valley mist changed it by less than 0.1. Removing cloud shade raised it to 80.3 and doubled the spread of tones from 14.1 to 28.7. The cloud was doing most of the work.

A crown loses directional light as a cloud comes across, then the whole painted colour dims too. The ground keeps its hemisphere fill. Simply removing the cloud also took the cut from 77.8 to 110.9. I kept its footprint, speed and direct shadow on the ground.

## Two changes to compare

- `skyreturn=0` restores the old shade. The upper half of the hemisphere now takes some scattered light in the existing sky colour where a cloud crosses the sun. Upward slopes take more of it than vertical trunks. The same light reaches the lake body. A scalar on the existing per-vertex cloud sample gives corresponding light to the mesh and impostor crowns, sprigs and cloth. The cast-shadow map and the water sparkle keep their existing rules.
- `hollowair=0` removes the new daylight layer. The analytic mist calculation already measures how much of a sightline lies over low ground. A much thinner, taller layer uses that integral to ease the contrast on the next ridge. At Tjusta 9 the ridge patch gains 7.3 display levels, and the same contribution at the close spruce is just 0.24.

Use `?skyreturn=0&hollowair=0` for the whole before. The first experiment let too much fill into the low evening light and softened nearby trees. The final version eases in with solar elevation under broken cloud. Of the fixed presets only Dag gets it. Nu follows its actual sun. The other nine presets, including the cloudless summer day, retain their authored response. The phone path and `lights=before` keep the previous shading.

## Matched captures

At 1920 × 1080 on the RTX 5080 Laptop GPU I matched camera, field of view, backend, quality, light and weather. Captures used `det=1`, a settled tile queue and additional frames. The 34 main pairs span seven layouts. Upsala 4 adds the ten presets and four dated Nu cases, including sun at 53.57° under 40% cloud cover. A further 21 pairs cover WebGL2 high and both low modes. The local gallery at `tools/goldens/gfx/phase4/index.html` includes seven diagnostic, isolated and trial pairs as well.

The table uses the same fixed patches in all four renders. Coordinates are x, y, width and height from top left. Luma is 0.2126 R + 0.7152 G + 0.0722 B on 8-bit display values. These patches describe the picture and include some background.

| View and patch | Previous | Sky only | Air only | Both |
| --- | ---: | ---: | ---: | ---: |
| 13 pine mean, 122 267 159 82 | 46.48 | 61.16 | 47.49 | 62.00 |
| 13 pine standard deviation | 14.01 | 19.92 | 14.04 | 19.86 |
| 13 close spruce mean, 675 272 660 450 | 16.31 | 21.36 | 16.55 | 21.57 |
| 13 close spruce under 16 | 53.86% | 30.97% | 52.74% | 29.93% |
| 9 ridge mean, 512 393 136 18 | 125.78 | 125.82 | 133.10 | 133.28 |

The visibility control hides just one pine's needles and compares the change with a repeat. On the current approach the west crown changes 8.29% of its window, up from 6.20%, and the east 3.49%, up from 2.42%. On the longer recorded approach the same figures rise from 3.79% to 5.77% and 1.79% to 2.78%. Against the sky the lighter needles lose some silhouette contrast. The branching rhythm still repeats conspicuously. That is a model issue.

On Veckefjärden 14 the mean absolute luma gap between four flag samples and the grass nine pixels to either side rose from 9.49 to 17.49 in daylight. At sunset it was 18.91 and 18.98. This is a small, moving target, so the numbers are indicative. Even with the switches off, repeated captures of the original 34 views have mean absolute channel differences up to 0.78. No pair in the main set increased the clipped share at the precision recorded.

## Review and checks

The ditch behind Tjusta 12 retained 372 of 372, 215 of 215 and 31 of 31 wet columns. Both grass strips stayed dry and all 19 crossing samples at 15 stayed dry. The 67-sheet blind review raised ten doubts and five questions. [Controls and projections](../geo_data/course-v2/tjusta/acquisition/blind-look-2026-12-16-light.json) show the optional contour lines, the range wires, the surveyed southern pole, the snow-covered silo cap, the steep bank and where both lakes fall in the cameras. The [yard measurements](../geo_data/course-v2/tjusta/acquisition/campus-r4-yard-range-line.json) register the same rise in both modes. The map shows twice the vertical relief. The historical data limits on the ladder and practice flag positions still apply.

The 64 startup cases, all 17 standard gallery views, prepared water, workflow checks, lint, 2,653 golf tests and 31 local mapping and Blender checks passed. The first map run saw HTTP 503 at Open-Meteo on the Lidingö club card. The unchanged map suite passed on retry with live requests.

## Movement

Four matched pairs of live 6.5 m traverses show the two approaches at Tjusta 13, the ridge at 9 and the evening flag at Veckefjärden 14. A fifth holds a low-quality camera still with reduced motion. The tile queue stayed clear at the sampled frames. No abrupt crown swap stood out, though motion in the foreground on the ridge is more conspicuous.

In the central 52% of the lower third on that traverse, the median frame-to-frame absolute change in luma rose from 5.49 to 7.98. Horizontal contrast between adjacent pixels rose from 4.12 to 5.89. The median of the per-frame ratios moved from 1.33 to 1.35. Wind, panning and unequal recording cadence all contribute. This does not rule out fine shimmer. At rest the corresponding temporal change was 0.05 in both clips.

One overhead still had 157 more calls than its pair. I repeated 190 live frames on each build. Both produced 187 frames at 259 draws and 39,867,236 triangles, and three periodic shadow refreshes at 416 draws and 79,024,151 triangles. The stills had caught different frames of the 60-frame shadow cycle.

## Frame times

I took 540 rendered intervals per uncapped run, in two opposite interleaved orders, after the GPU idle check. The table gives medians of the eight run results for each view, split four per side. The WebGL2 and low rows repeat the Tjusta cameras. Touch is a separate emulated run on the same laptop with the phone path active. Physical phone performance is unverified.

Across the four adjacent comparisons, the median change for Tjusta 13 was +0.05 ms, for the ridge +0.10 ms and for the spruce −0.10 ms. The high WebGL2 ridge still has long frames. Its 95th percentile rose by 7.95 ms. The two inactive lake controls and both touch tests also came out slower, even with an identical shader graph on each side on the phone path.

A separate 20-run check with WebGPU timestamps gave frame medians of 3.55 → 3.55 ms at sunset and 4.70 → 4.65 ms in mist. Tjusta 13 went from 6.70 to 7.15 ms. The corresponding GPU medians were 1.147 → 1.213 ms, 0.655 → 0.623 ms and 0.590 → 0.623 ms. Most cameras yielded only three or four timestamp samples per run. These figures are too sparse to resolve small costs. The extra multiply and add on lit surfaces still run with a zero uniform on inactive desktop presets. A small desktop cost and occasional longer frames remain possible.

| Camera | Median ms | 95th percentile ms |
| --- | ---: | ---: |
| Touch low 13 green dag | 1.45 → 1.60 | 2.10 → 2.40 |
| Touch high 13 green dag | 3.55 → 3.85 | 4.95 → 5.30 |
| Tjusta 13 green dag | 6.65 → 6.75 | 7.40 → 7.50 |
| Tjusta 9 fritt dag | 13.00 → 13.15 | 14.10 → 14.30 |
| Tjusta 13 tree0 dag | 6.85 → 6.80 | 8.05 → 7.65 |
| Veckefjärden 14 green kvall | 3.40 → 3.80 | 4.45 → 4.80 |
| Veckefjärden 13 tee dis | 5.95 → 6.40 | 7.55 → 7.95 |
| WebGL2 13 green dag | 17.50 → 17.55 | 29.55 → 28.55 |
| WebGL2 9 fritt dag | 31.00 → 31.35 | 39.90 → 47.85 |
| Low 13 green dag | 5.70 → 5.70 | 7.70 → 7.90 |
| Low 9 fritt dag | 12.40 → 12.40 | 19.50 → 19.80 |

[Individual timing runs and camera positions](graphics/lowland-light-2026-12-16/runs.json)

The full bake refreshed all 16 layouts. All 13 prepared water packages decode to the previous bytes. Only their identity changed. The tint, scatter and distant scenery retained their files. No render pass, texture sample, geometry, placement or course artwork was added or changed.
