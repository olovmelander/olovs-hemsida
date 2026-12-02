# Smoother, deeper trees (2 December 2026)

The owner's request, in two messages: "I want them more detailed, more smooth, better designed, and really make the
trees visually stunning", and "we can increase the budget for the trees and also be smart with the LOD to really
improve the looks and implementation of the trees overall." It follows [the martall and the five woodland
species](visual-martall-2026-11-30.md), which went live on 1 December.

The work was begun by another agent, which stopped before it had looked at any of it. This page records what it
left, what an audit of that found, and what was built on it.

![A tree off the course from 22 m: a billboard before, a model now](graphics/trees-2026-12-02/near-the-eye.jpg)
![An oak before and with the sun through its crown](graphics/trees-2026-12-02/crown-sun-oak.jpg)

## What was left, and what the audit found

In about forty minutes the first session:

- raised the catalogues' budgets from 6,500 and 2,552 triangles a tree to **12,000 (Hero) and 3,000 (Full)**;
- rewrote `woodland_trees.py` and `scots_pine.py` whole and edited `martall.py`, for rounder wood (collars at every
  fork, more rings and sides) and cambered six-vertex leaf cards;
- re-rendered the sprig atlases at more samples, and the bark colour at 1024 px;
- set anisotropic filtering on the tree textures (8 on bark, 4 on leaves);
- changed the crown's lighting (a wider sun wrap), and
- added a new level-of-detail rule: a corridor tree drawn as Full below 120 projected pixels.

It built and packed the models, saw 107 tree tests pass, and stopped. It had not rendered one tree, opened the game,
measured a frame or run a shadow proof. So everything was looked at before anything was kept: every form in a
Blender studio beside the live one (`studio_dump.mjs`, `studio_render.py`), and the same trees on the same cameras
in the game, live build against new.

| What it left | Seen | Decision |
| --- | --- | --- |
| The models at 12,000 / 3,000 | The same designs, denser and smoother; the oak fuller and more gnarled; the martall's nine forms keep their habits | Kept |
| The inland pine's limbs | Every bough a zig-zag: a deep knee and a sideways jog at each control point, forks at sharp elbows | Fixed (below) |
| The oak's boughs | Half a metre through, level at two metres above the ground, each a blade ending in a thorn. Missed in the first audit, and found by the owner (below) | Fixed (below) |
| The crown lighting | No visible difference on matched pictures, and every light's look would have had to be checked again | Reverted to the live lighting |
| The Hero-to-Full band at 120 px | At Ängsö's first tee 171 Hero trees became 56, and 115 trees were drawn with a quarter of the triangles they have today | Removed (below) |
| Bark at 1024 px, anisotropy | Sharper bark at a trunk; no cost measured | Kept, the leaves' at high quality only: a phone keeps the filter it was measured with |

## What "not smooth" was

Three things, found by looking at the live trees at the screen's own resolution.

**Leaf edges in steps.** A sprig card is a few metres across and its atlas cell 512 texels, so a leaf seen from
close is magnified. The atlas's alpha was coverage (1 inside a leaf, 0 outside, one texel of ramp), and the 0.5
contour of a bilinear filter over such an alpha follows the texel grid: a staircase.

**Crowns without depth.** A crown is an unlit material that takes its light from each card's normal and a baked
openness. Nothing in it knows where the sun is relative to the rest of the crown, so a bough under another bough was
as bright as the one above it, and the far side of a crown as bright as the near. The same models in Blender, under
a real sun, are all light and shade.

**Billboards at arm's length.** A tree more than 300 m from every hole line is always an impostor. Since 27
November the camera walks and flies anywhere, and from 22 m such a tree was a 128 px picture magnified into blocks,
with a grey smear for a trunk.

## Leaf outlines as a distance field

`tools/blender-tree-study/realistic/leaf-contour.mjs`, called from `pack_sprigs.mjs`, so every species' atlas takes
it (the four woodland species, the inland pine and the martall).

The alpha is rewritten as the signed distance to the render's own 0.5 contour: 0.5 on it, 0 and 1 at four texels
either side (Green, "Improved Alpha-Tested Magnification for Vector Textures and Special Effects", 2007). The
filter then interpolates a field that is linear across the edge, and its 0.5 contour is a smooth curve at any
magnification. The contour does not move: on the oak's atlas the cut covers 378,822 texels against 378,571.

- The side of the contour is read from the coverage magnified four times, the distance is an exact Euclidean
  transform, and each of the atlas's four cells is a UV island of its own.
- The colour bleed and the leaf mean are taken from the render's alpha, before the field replaces it.
- Nothing at run time changes. The alpha test, the MSAA coverage cut, the shadow's cut at mip 0 and the phones'
  512 px atlas (`woodland_atlas_mip.mjs`, which ranks alpha and keeps the cut's area) all read 0.5 as they did.
- `pack_sprigs.mjs --coverage` packs the before.

![The oak atlas magnified eight times and cut at 0.5: coverage on the left, the distance field on the right](graphics/trees-2026-12-02/leaf-outline.png)

## The sun through a crown

`apps/golf/src/engine/crown-depth.mjs` (`CROWN_SUN`, `bakeCrownSun`), read in `ghibli-foliage-material.mjs`
(`crownSunShare`, `crownSunToward`). `?crownsun=0` is the before.

The crown-depth bake already sweeps each crown's leaf density from 14 directions to say how much sky a vertex sees.
The same sweeps say how much light reaches a vertex **from each direction**, so each vertex now also keeps a fit of
them,

    transmittance toward d  ~=  a + up * d.y + out * (heading . d.xz)

where `heading` is the vertex normal's level direction: how much light it stands in on average, how much more from
above than below, and how much more from the side its normal names. The three terms are orthogonal over the 14
directions, so each is a plain projection. The crown material reads the fit toward the sun, per vertex. A bough in
the crown's own shadow keeps 22% of the sun and is lit by the sky; a bough in the sun gains 16%, so a crown keeps
about the brightness it had and its colours need no retuning.

Three things had to be right for it to work.

- **Each tree's yaw.** The fit turns with the tree because three turns the normal with the instance, and the
  sun's height needs no turning at all. A first version fitted along the whole normal: a pine's pad is lit from above
  whatever way its cards face, and it came out in shade.
- **One optical depth a crown.** The cards are a drawing of the leaves, not their area. A 12,000-triangle crown has
  four times the card area of its 3,000-triangle tier, and both far more than leaves: with the depth bake's own
  extinction the median vertex stood in 10% of the light and most of every crown counted as shade. The sun's sweeps
  scale the extinction until a ray straight down through the crown meets `CROWN_SUN.depth` (2.2) on average, so Hero,
  Full and any later budget shade themselves alike.
- **No room.** Under the temporal AA an instanced crown already binds all eight vertex buffers WebGPU allows
  (position, normal, UV, colour, the instance's matrix and last frame's, fade, tint): a ninth failed every crown's
  pipeline. The fit shares the UVs' buffer. Its share then took a fifteenth vertex output, the project's limit, so
  it rides in the noise's varying, and a crown is back at 14.

**Impostors** carry the same term: their baked normal with the crown's mean fit (weighted to its open vertices).
Across the hand-over, measured as the pixels that change when a tee view's distant trees are drawn as meshes
instead of impostors, the mean difference is the same with the term as without it (27.6 against 27.4 of 255 at
Ängsö in daylight, 21.7 against 23.4 in the evening, 20.3 against 20.4 at Tjusta).

![Ängsö's first hole in daylight and in the evening, before and after](graphics/trees-2026-12-02/crown-sun-course.jpg)

## Detail: place sets the least, nearness may raise it

`nearTreeShares` in `engine/distant-hero-review.mjs`, applied in `updateTreeTiers`. `?neartree=0` is the before, and
the geographic opt-out (`?distanthero=0`) turns it off too.

The owner's rule stands: a tree's detail goes by where it stands. The corridor is Hero, the band round it Full, the
land beyond impostors, and a corridor tree goes to its impostor below 48 px. One thing is added. A tree taller than
**13% of the view** (140 px at 1080p, more than its impostor's own 128 px picture holds) is drawn as the Full model,
and one that fills **two fifths of the view** as Hero, whatever its zone. The thresholds are shares of the view's
height and not pixels: nearness is an angle, and in pixels a 4K screen would raise trees at twice the distance. It uses the 48 px rule's 10%
hysteresis, six-frame dwell and crossfade, and only the cells within reach of the tallest tree's threshold measure
their outer trees at all.

From a tee, a green or a flight along a hole no tree off the corridor is that near (a 15 m tree at the band's inner
edge, 90 m from the line, stands 19% of the view tall, and a 25 m one 300 m off 10%), so those views switch nothing, as before; `tree-flight.test.mjs`
still holds the geographic flight to no switch at all.

**The band that was removed.** The first session's rule drew a corridor tree as Full below 120 px. It was measured
on the RTX 5080, uncapped, interleaved (A the live build, B the new models with the band off, C with it on):

| View | Hero / Full trees: A, B | with the band (C) | Tree triangles A / B / C | GPU ms A / B / C |
| --- | --- | --- | --- | --- |
| Ängsö 1, tee | 171 / 76 | 56 / 191 | 1.17 M / 2.25 M / 1.23 M | about 4.7 / 4.9 / 4.7 |
| Ängsö 3, green | 186 / 89 | 29 / 246 | 1.34 M / 2.54 M / 1.15 M | about 7.0 / 7.5 / 6.5 |
| Ängsö, 68 m overhead | 736 / 123 | 107 / 752 | 4.52 M / 9.07 M / 3.52 M | about 7.6 / 7.8 / 7.0 |

The band bought well under a millisecond and paid for it with the thing asked for: at the first tee two trees in
three that are Hero today would have been drawn with 3,000 triangles instead of 6,500. It also made every flight
along a hole a run of Hero-to-Full crossfades, which is the ladder the owner's rule forbids. Twice the Hero
triangles without it cost less than the run-to-run spread on this card. (The timings were taken while other
captures used the GPU, so they are rough; the counts are exact.)

## An airy crown's shadow from far off

`IMPOSTOR_FAR_SHADOW` in `engine/tree-impostor.mjs`.

An impostor's shadow is its baked coverage cut at 0.5. Where one shadow texel spans metres of a crown, as in the
sun's widest boxes when the camera is far out, the filtered coverage sits near the crown's mean, and for a crown
of fine sprays that mean is under the cut. The new crowns' finer cards made it worse: the proof's `thin` rows read
the alder's impostor at 0.59 of its fine-texel shadow (0.73 on the live model) and two martall forms at 0.44 and
0.53. Between 1.0 and 2.2 m a shadow texel the realistic impostors' cut now eases down by 0.09. Under a metre,
which is every box the mesh-against-impostor gate reads, nothing changes.

## The models

All built by `woodland_trees.py`, `scots_pine.py` and `martall.py` as before, in `blender --background
--factory-startup`, and packed by their packers, which now hold every form to the catalogue's budget.

- **Wood**: one continuous tube a stem with a flared, buttressed foot; collars where a limb leaves it
  (`collar_radii`); limbs as Catmull-Rom curves resampled evenly (`smooth_curve`); more sides and rings on Hero.
- **Cards**: six vertices with a camber, so a card seen edge-on is a curved surface and not a line.
- **The inland pine's boughs** are one long sweep now: out of the stem, a shallow sag, level or up at the pad, and a
  branch leaves its bough along the bough before it turns to its own heading.
- The martall keeps its nine forms in their habits' boxes (`scots-pine-assets.test.mjs`).

### The oak's boughs

The first audit looked at every tree whole, with its leaves on, and at its leaves from 6 m. It did not look at the
wood from under the crown, which is where a golfer stands. The owner did, and sent a picture of a grey blade and a
spike across the sky.

![The view the owner sent, before and after](graphics/trees-2026-12-02/oak-boughs.jpg)

The rewrite had let the oak's lowest boughs leave the stem at 60% of its height and sag: away from the stem its
lowest wood stood at 2.3 to 2.9 m, where the live oak's stood at 4.8 to 6.1 m. Each bough was half a metre through
at a flared foot and ran its girth down almost straight to a needle point (`collar_radii`), with a sideways jog of
a metre at each control point: a blade, a zig-zag and a thorn. A first look by numbers found no stretched triangle
in the wood and called it perspective. It was the model.

- `limb_radii`: a limb keeps its girth along its first half, gives it up toward its end and ends blunt inside its
  leaves; its foot swells a little into the stem.
- The boughs leave the top of the stem, climb out of it and level into their leaves, in one sweep. The lowest wood
  away from the stem is at 3.9 to 4.5 m.
- A side limb leaves its bough along the bough before it turns, as the pine's do.
- The stem is a fifth slimmer, and runs into its leader without a step.

`realistic-trees.test.mjs` now holds every oak, alder and birch to no wood below 3.3 m more than 1.5 m from its
stem, on both drawn tiers, and `studio_render.py --wood --under` draws any tree's wood alone from under its crown.
The other species' wood was looked at the same way: the pine's and the martall's are smoother than the live ones,
and the birch's, the alder's and the spruce's are as they were.

| | Live | Now |
| --- | --- | --- |
| Hero triangles a tree | 4,480 to 6,500 | 11,200 to 11,960 |
| Full triangles a tree | 1,542 to 2,552 | 2,840 to 2,940 |

![The oak's three forms: live above, now below](graphics/trees-2026-12-02/studio-ek.jpg)
![The inland pine's three forms: live above, now below](graphics/trees-2026-12-02/studio-tall.jpg)

## Checks

On the working tree, 2 December, RTX 5080.

- `node tools/lint-app.mjs`, the build and `packages/course-v2/check-app-build.mjs` pass.
- `vitest run apps/golf`: 2,398 of 2,398 tests in 266 files. The whole Vitest suite: three failures, all in
  `tools/check-prepared-startup.test.mjs` and all the stale bake, which the full `tools/gpu-pass.mjs` that follows
  this change puts right (the engine changed, so every course's prepared data is baked again). The Node tests pass.
- `tools/check-gpu-clean-boot.mjs`: 16 of 16 clean boots (Ängsö, Tjusta, Visby, Norrfällsviken; WebGPU and
  WebGL2; high and low quality), at most 14 vertex outputs.
- New tests: the sun's fit on a ball of cards and on every realistic crown, both tiers, both catalogues
  (`crown-depth.test.mjs`); the near-the-eye rule on both backends and two screen heights, with its before, the
  geographic opt-out, a forced tier and low quality's one model (`distant-hero-review.test.mjs`).
- The map's trees are re-baked for both catalogues (`tools/bake-map-trees.mjs`), and both catalogues carry a new
  revision (`realistic-v2-2026-12-02`, `realistic-visby-2026-12-02`): the first session had changed them under
  the old name.
- Walking Ängsö's first hole, the tiers switch 213 times on the live build and 213 on this one (the 48 px rule's
  own switches); the removed band made it 268.

### The shadow proof

`tools/check-tree-shadows.mjs --backend webgpu`, every species and form (24), desktop (`--map-size 2048`) and phone
(`--low --tier full --map-size 1024`): 48 runs.

| | High sun, finest box: impostor against mesh (gate 0.80) | Widest boxes: impostor's kept shadow (gate 0.75) |
| --- | ---: | ---: |
| Spruce | 0.88 | 0.85 |
| Inland pine | 0.87 | 0.94 |
| Silver birch | 0.85 | 0.89 |
| Alder | 0.94 | 0.84 |
| Oak | 0.92 | 0.93 |
| Martall (nine forms) | 0.87 | 0.79 (one phone row 0.71) |

The lowest of each species' forms. The high-sun gate, which the live birch and one martall form missed at 0.78 to
0.79, passes on every form. Before the eased cut the alder's widest boxes read 0.59 and the martall's 0.44.

25 of the 48 runs pass every gate outright. The harness still misreads rows on this machine (a reading of zero, a
negative crossfade share, two identical low numbers: the live models' own proofs of 1 December show the same on
every run), and those rows move between two passes. Four rows stay under a gate and are real:

- martall form 5 under the lowest sun (4.6 degrees), 850 m box: 0.73 against 0.75;
- the MESH's own shadow in the widest box on martall forms 7 and 8: 0.59 and 0.74 against 0.75. A tree is a mesh
  only within some 380 m of the eye, and that box is drawn from much further out, so it is seldom seen;
- the pine's phone tier, form 1, 1,150 m box: 0.735 against 0.75.

### What it costs

Uncapped, interleaved, live build against this one, while other captures were using the GPU: the counts are exact
and the times rough.

| View | Tree triangles, live | now | GPU ms, live | now |
| --- | ---: | ---: | ---: | ---: |
| Ängsö 1, tee | 1.17 M | 2.25 M | about 4.7 | about 4.9 |
| Ängsö 3, green | 1.34 M | 2.54 M | about 7.0 | about 7.5 |
| Ängsö, 68 m overhead | 4.52 M | 9.07 M | about 7.6 | about 7.8 |
| Tjusta 12, tee | 1.57 M | 2.73 M | about 4.1 | about 4.4 |
| Ängsö 1, tee, low quality | 0.39 M | 0.52 M | about 2.4 | about 2.7 |
| Tjusta 12, tee, low quality | 0.52 M | 0.68 M | about 2.0 | about 2.8 |

Downloads: a high-quality visit fetches about 344 kB a Hero model where it fetched about 194 kB, fifteen of them;
a phone about 102 kB a Full model where it fetched about 82 kB. The bark colour maps are 1024 px.

## Open

- **A crown's neighbours.** The sun through a crown is the crown's own shadow. A tree standing in another tree's
  shadow, or a cloud's, is still told by the sun's shadow map only on the ground under it. Reading that map per
  vertex is the next step, and needs a way to compare depth in the vertex stage on both backends.
- **A phone's frame.** Low quality draws 3,000 triangles a tree where it drew 2,552, measured only on the desktop
  card.
- **2,048 px leaf atlases** at high quality would sharpen a leaf's inside (veins, shading) as the distance field has
  its outline, at four times the texture memory.

## Rebuild

    blender -b --factory-startup -P tools/blender-tree-study/realistic/woodland_sprigs.py -- <sprigs>
    node tools/blender-tree-study/realistic/pack_woodland_sprigs.mjs <sprigs>
    blender -b --factory-startup -P tools/blender-tree-study/realistic/woodland_trees.py -- <trees>
    node tools/blender-tree-study/realistic/pack_woodland_trees.mjs <trees>
    blender -b --factory-startup -P tools/blender-tree-study/realistic/martall_sprigs.py -- <pine> inland
    blender -b --factory-startup -P tools/blender-tree-study/realistic/scots_pine.py -- <pine>
    node tools/blender-tree-study/realistic/pack_scots_pine.mjs <pine>
    blender -b --factory-startup -P tools/blender-tree-study/realistic/martall_sprigs.py -- <martall>
    blender -b --factory-startup -P tools/blender-tree-study/realistic/martall.py -- <martall>
    node tools/blender-tree-study/realistic/pack_martall.mjs <martall>

Then remove the files under `apps/golf/public/models/trees/realistic-v2` that nothing names, bake the map's trees
(`tools/bake-map-trees.mjs` against a dev server), and look:

    node tools/blender-tree-study/realistic/studio_dump.mjs . <dump>
    blender -b --factory-startup -P tools/blender-tree-study/realistic/studio_render.py -- <dump> <pictures> gran,tall,björk,al,ek,martall
