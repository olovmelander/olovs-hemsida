# Branches in Swedish woodland

Phase 5 of the Detaljerad 3D review. The previous build is `b520be56` from [the daylight pass](visual-lowland-light-2026-12-16.md).

Look to the left of the green at Tjusta 13. Two orange forks used to have nearly identical rows of branches, even with daylight reaching the needles. By the lake at Puttom 1, the birch had a beautiful white stem and dark foot. From underneath, sprays of identical length radiated from a few round centres. In autumn above Ängsö 7, bright trees were scattered quite evenly over the hillside.

![The low fork, sun through a hanging spray and autumn across the course](graphics/woodland-branches-2026-12-16/comparisons.jpg)

The reference for the west pine is [Anna Brismar’s photograph for Joggaren](https://media.joggaren.se/media/2022/11/Joggaren_7-Anna-Brismar-1024x768.jpg). Look at the open fork and the weight carried on the long side branch. For the birch I used [Roel Meijer’s fine twigs in the Saxifraga gallery, image 42](https://www.freenatureimages.eu/Plants/Flora%20A-B/Betula%20pendula%2C%20Silver%20Birch/index.html) and the [Swedish Forest Agency’s comparison of the two birches on page 8](https://skogsstyrelsen.se/globalassets/mer-om-skog/skogsskotselserien/skogsskotselserien-9-skotsel-av-bjork-al-och-asp.pdf#page=8). The photographs informed the shapes only. The game has three shared templates for vårtbjörk (*Betula pendula*). Two have the long drooping habit often called [hängbjörk](https://stud.epsilon.slu.se/12713/1/blixt_e_171020.pdf#page=14). The third has the more upright habit. [Fjällbjörk](https://www.skogen.se/glossary/fjallbjork/) is a relative of glasbjörk with a characteristically twisted stem. There is no separate fjällbjörk asset in this library.

## What changed

**Inland pine** · `pineboughs=0`

The second pine form grows beside the 13th at Tjusta. The six low branches started at 354°, 172°, 353°, 171°, 360° and 193°. Multiplying the golden angle by 1.35 put them almost exactly across from one another. Each form now has a different arrangement of lengths, rises and directions. The three seeds, tops, orange bark, dead stubs, six faces of the crown envelope and the measured positions remain. Visby’s martall keeps its own models and sprigs.

As a check, take the length of the mean of the unit vectors at twice each lower branch’s heading. Opposite directions then count together. A value of 1 means every branch is on one axis. Measured on the Blender skeletons, the values for the three pines fell from 0.846, 0.965 and 0.843 to 0.019, 0.199 and 0.158. The deciding views were from the 13th green, at the fork and from under the crown.

**Hanging birch shoots** · `birchveil=0`

The measured 14.5 m tree at Puttom is the third form. Its white limbs rise. Each fine shoot had its elbow halfway down a three-point path. The only sample on the upright tree was at 0.35, before the turn. Now a hanging spray starts beyond the elbow at a varying depth. The stouter shoots arch out first and hang to unequal lengths. The branches on each side share some of that variation. The two more weeping forms keep their skirts.

**Birch leaf artwork** · `birchsprigs=0`

In Blender the leaves on the short shoots now gather in small groups. The gaps, leaf angles and lengths vary. The two hanging sprays carry their longest side shoots on opposite sides. The double-serrated shape, folded surfaces, distance-field edge and coverage-preserving low tier remain. At the 0.5 cut, the two hanging cells together contain 84,374 covered texels against 118,539 before. The whole tree can still hide more sky because the lower branches now reach further down. Together the colour, normal and small maps went from 1,392,176 to 1,218,968 bytes. They are original procedural renders of the project’s own geometry in `woodland_sprigs.py`. No external texture was added. Existing CC0 bark credits remain in [the source record](graphics/visby-martall-2026-11-30/sources.json).

![The two hanging sprays in the asset and in the player](graphics/woodland-branches-2026-12-16/leaf-comparison.jpg)

**Autumn colour** · `autumnstands=0`

The summer colours already follow broad patches of warm and lush growth. The autumn palette used a separate seed for each tree. The same patches now bias when a tree turns and which family of autumn colours it takes. Individual seeds still count. Meshes and distant pictures use the same calculation. The colours themselves come from the existing species palettes.

For each deciduous tree in the player records, take neighbours of the same species 6 to 18 m away. Count each pair once. Group trees by their species’ two autumn colour breaks, with a fourth group below the 0.085 turning midpoint. These are estimates of colour grouping from the coordinates and the shader formula. Pixels also depend on light and occlusion.

| Course | Pairs | Same group before | Same group after |
| --- | ---: | ---: | ---: |
| Puttom | 13,095 | 41.01% | 57.54% |
| Ängsö | 42,991 | 38.70% | 54.67% |
| Tjusta | 82,290 | 40.00% | 54.35% |

The change holds together at two scales. At Ängsö the red group occupies 16.95% of the sample against 16.43% previously. From the tee, the birch at the right takes a more orange colour. Above the valley, neighbouring crowns along the fairway turn gold together.

## Comparisons

Use `?pineboughs=0&birchveil=0&birchsprigs=0&autumnstands=0` for the previous detailed view. The phone path keeps its previous meshes, leaves and shader on both quality settings. For the map use `?mapwoodland=0`. The two map catalogues were rendered in a separate output directory. I replaced only the shared inland pine and birch frames. Together the new colour and normal images cost another 32,628 bytes on the inland map and 21,118 bytes in the Visby catalogue. The phone keeps the earlier map images. The same selection feeds offline packs.

I checked the actual files requested on the Puttom approach under touch emulation with high WebGPU and low WebGL2. Both loaded all six earlier pine and birch models for their tier and the earlier birch artwork. The maps of Tjusta, Puttom and Visby also requested the earlier images on touch and the new ones on desktop. Forcing the comparison on desktop restored the previous images there too.

## Rebuilding the trees

![The three inland pines with and without needles, and the three silver birches](graphics/woodland-branches-2026-12-16/second-studio.jpg)

The builders live in `tools/blender-tree-study/realistic`. In a clean checkout use a fresh working directory for the intermediates. Each build ran in an isolated factory-startup process through Blender MCP. The artist’s open scene was untouched. The baseline and revised builds each reproduced all 30 geometry files byte for byte with Blender 5.3.0. Leaf and map renders can vary by hardware. Pine uses 11,400 and 2,880 triangles in the two tiers. Birch uses 11,960 and 2,940. No tier gained triangles.

```powershell
$trees = 'tools/blender-tree-study/realistic'
$work = 'output/woodland-art'
blender --background --factory-startup --python-exit-code 1 -P "$trees/scots_pine.py" -- $work
blender --background --factory-startup --python-exit-code 1 -P "$trees/woodland_trees.py" -- $work
blender --background --factory-startup --python-exit-code 1 -P "$trees/woodland_sprigs.py" -- $work björk
node "$trees/pack_scots_pine.mjs" $work --meshes-only
node "$trees/pack_woodland_trees.mjs" $work
node "$trees/pack_woodland_sprigs.mjs" $work --keys björk
```

For the previous models run the corresponding builders at `b520be56`. The earlier content-addressed binaries remain in the project for comparisons and phones. The map bake uses `BANVY_GPU=1` and `node tools/bake-map-trees.mjs --url http://127.0.0.1:18767/ --only realistic,visby` with the development server running on that port. The baker preserves the comparison records on subsequent builds.

## Trials and shadow checks

The first pine had a much longer arm. The mesh kept only 71.0% of its fine shadow at 9.4° sun in the 2,200 m box with a 2,048 px map. The minimum is 75%. Shortening the reach and opening space above that limb brought the worst pine result back to 76.5%. There is little margin.

Two failures needed separate diagnoses.

* **Repeated shadow frames.** On repeated runs with the same trees, different shadows would disappear. In Three’s `ShadowNode` a camera only updates its shadow once per renderer frame. I logged 1,398 readbacks with the previous models and found 22 repeated frame numbers. All 20 failed measurements included such a repeat in the pair or its reference. Waiting for the next animation frame gave zero repeats and zero failures across a further 1,398 captures. The study also throws if the frame is ever reused. All coverage, fade and colour thresholds remain.
* **A seventeenth WebGPU input.** An early shader failed to compile. The earlier build also exceeded the limit in the separate `foliagenoise=pixel` comparison. Its generated shader carried the local position as three numbers and the share of sun as another input. They now travel together. The first attempt to send autumn colours from the vertex stage introduced one or two different pixels on some summer oaks and birches. After enabling the new seasonal path in the study too, the zero-difference check caught it. The final code keeps summer pigment separate and uses the existing tint and seed. Both the standard and pixel-noise shaders stayed at 15 user inputs plus the facing flag on the Puttom run.

[Branch directions, colour samples and shadow measurements](graphics/woodland-branches-2026-12-16/canopy.json)

The final shadow proof used `tools/check-tree-shadows.mjs --ref b520be56 --woodland --species 0,1,2,3,4` on WebGPU and WebGL2 for variants 0, 1 and 2, Hero at 2048 and Full with `--low` at 1024. It passed 480 mesh-to-impostor comparisons, 600 shadow retention measurements, 300 exact summer colour checks and 96 fades. The lowest high-sun overlap was 0.809 on birch. This colour test compares the two shaders drawing the same geometry with summer uniforms. The comparisons in the player also cover the change in models.

## Matched views and review

The local gallery contains 117 comparisons. There are 44 high-quality player views on eight courses, 13 lighting and weather cases, another 21 WebGL2 and low-quality pairs, 37 controls that separate the effects and two early trials. I compared the previous build with all four detailed switches off on this one. The 44 original cameras matched. The largest mean absolute colour difference was 1.61 levels out of 255. In six repeat controls the same before switches against themselves reached 1.80. Animated frames do vary.

At Puttom 1 the edge breaks into smaller groups of leaves. Looking up from directly below the lowest branch, some leaves still read as flat fans. They are easiest to see on low quality. In winter, when there are no leaves, the bare birch still has too few fine twigs. At Norrfällsviken 1 I prefer the earlier gap of sky at the lower fork in the evening, even though the pine has a better silhouette from most angles.

In the 67-sheet blind review there were three doubts and ten questions. [Projection, image and visibility controls](../geo_data/course-v2/tjusta/acquisition/blind-look-2026-12-16-woodland.json) locate the rock beside the third green and the upright range pole. The first tee stripe goes away when the shot guide is off. Hiding the visible trees leaves the centre of the dark bank by the clubhouse intact, even under snow. The silo cap is a thin pale ellipse. The dotted chipping lines follow the map contours. The [two shelter floors](../geo_data/course-v2/tjusta/acquisition/range-shelter-map-relief.json) are level and stepped. At the eighth hole [four dated observations](../geo_data/course-v2/tjusta/water/review-2026-12-06/hole-08-crossing.json) support the grassed break between open ditch sections. The [photographs of the separate mast](../geo_data/course-v2/tjusta/acquisition/farm-silo-and-yard-height.json) still leave the ladder’s lower end unknown. Those four views have a recorded request for better evidence. The review was admitted without a change to any of those features.

## Motion

The gallery pairs six live moves and a stationary low-quality view with reduced motion. Five moves cover 6.5 m. The sixth backs out from the Puttom birch by 35 m. Across the 14 clips there were 2,494 recorded frames. The tile queue was empty at every camera sample. I looked for sudden changes of silhouette, bright flecks at the leaf edges and gaps opening between tiers. I did not see a clear new jump. The foliage still sparkles when seen from underneath against a bright sky.

For each consecutive pair of decoded frames, I averaged the absolute change in luma over the upper two thirds of the screen. The table gives the median of those changes in 8-bit levels. This includes wind, the camera move and compression. The capture cadence also varies. The west pine has 162 frames before and 179 after. A lower number alone cannot establish smoother motion.

| Move | Before | After |
| --- | ---: | ---: |
| Along the west pine | 3.22 | 2.97 |
| Above the green | 1.94 | 2.01 |
| Under the pine | 4.86 | 4.70 |
| Birch fringe | 15.08 | 14.37 |
| Pull back from the birch | 9.10 | 9.48 |
| Above Ängsö | 0.89 | 0.87 |
| At rest | 0.00 | 0.01 |

The pullback had the largest increase. Its 95th percentile went from 12.62 to 13.24 levels. The high-contrast gaps between branches are particularly visible in that clip.

One elevated autumn still at Tjusta 9 showed 159 fewer draws after the change. A second check recorded 190 live frames for each setting. Both produced 187 ordinary frames with 265 draws and 40,527,430 triangles and three shadow refreshes with 424 draws and 79,694,357 triangles. The two stills caught different points in that cycle.

## Frame times

On the GeForce RTX 5080 Laptop GPU I measured 104 interleaved runs. Each run used 540 uncapped frame intervals after terrain settlement and warm-up. The four detailed switches select the earlier look on the same build. Both orders were used on every desktop camera. Quality was locked, with normal animation and no deterministic picture mode. The table gives the median of each side’s run medians and the median of its 95th percentiles. Batch 5 in the data file is a separate timestamp check, excluded from this table.

Unless marked, these are high-quality WebGPU views at 1920 × 1080. Low and touch also use WebGPU. Touch is a separate emulated 844 × 390 viewport. At Tjusta the green camera looks towards the green. At Puttom `tree2` faces the upright birch. `hill250` looks over Ängsö. The lighting keys `dag` and `host` stand for daylight and autumn.

| Camera | Median ms | 95th percentile ms |
| --- | ---: | ---: |
| Touch low Tjusta 13 green dag | 1.40 → 1.45 | 2.35 → 2.15 |
| Touch high Puttom 1 tree2 host | 2.35 → 2.40 | 3.15 → 3.25 |
| Tjusta 13 green dag | 6.50 → 6.70 | 7.50 → 8.25 |
| Tjusta 13 west dag | 8.35 → 8.70 | 9.50 → 10.35 |
| Puttom 1 fringe host | 2.30 → 2.15 | 3.35 → 3.40 |
| Puttom 1 tree2 dag | 3.45 → 3.45 | 4.40 → 4.10 |
| Ängsö 7 hill250 host | 5.30 → 5.30 | 6.35 → 6.50 |
| Ängsö 7 tee host | 4.05 → 4.10 | 5.35 → 5.90 |
| WebGL2 Tjusta 13 green dag | 17.80 → 17.60 | 32.70 → 32.70 |
| WebGL2 Puttom 1 tree2 host | 6.60 → 7.15 | 8.20 → 8.45 |
| Low Tjusta 13 green dag | 5.50 → 5.45 | 7.85 → 8.75 |
| Low Puttom 1 tree2 host | 1.50 → 1.50 | 2.55 → 3.00 |

[Individual timing runs and camera positions](graphics/woodland-branches-2026-12-16/runs.json)

The slowest view remains Tjusta 13 on high WebGL2. Even before this change it was over a 16.67 ms frame budget. At Puttom on high WebGL2, the first four adjacent before/after pairs showed a median increase of 0.90 ms. I repeated both orders there. The next four pairs split evenly and their median change was zero. Across all eight pairs the median change was +0.25 ms. Taking the two sides separately as in the table gives +0.55 ms. This view may cost more. The spread between runs is substantial.

The low-quality Tjusta view has a 0.90 ms longer 95th percentile even though its median fell slightly. The median draw and triangle counts matched within every timing pair. No render pass, texture lookup or tier was added. Autumn grouping adds shader arithmetic, and the changed silhouettes may change how many pixels are shaded. These measurements do not separate those costs.

Both touch cases still vary by 0.05 ms despite the same asset selection and shader. There was no physical phone available. The touch timings establish neither a gain nor a guarantee of unchanged speed on a handset.

I repeated the two pine views in eight additional runs with timestamp queries. The green camera gave 6.80 → 6.60 ms between frames and the west pine gave 8.35 → 8.35 ms. The GPU readings cover only part of the render because reflections split the pass. There were just two to four readings per run. I used frame intervals for the comparison.

## Verification

The full bake refreshed all 16 layouts. All 13 prepared water packages have the same decoded fields. Only their identity changed. The tint, scatter and distant scenery retained their files. Tree positions and placement envelopes, course-specific artwork, terrain, water levels, outlines and play are unchanged.

Prepared water, all 64 startup cases across both renderers and qualities, 17 standard gallery views and the map suite passed on the real GPU. The walkthroughs, catalogue checks, workflow validation, lint, 2,657 golf tests and 31 local mapping and Blender checks passed.
