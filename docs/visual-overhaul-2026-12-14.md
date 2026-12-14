# The graphics overhaul of 14 December

A pass over both modes' look, begun in another assistant's session (Gemini in Antigravity) and finished,
reviewed and released from Claude Code the same night, when that session ran out of room mid-release.

## What changed

Detaljerad 3D:

- **Lights and grade.** The painted lights take deeper shade (`painted-world-palette.mjs`), and the output's
  grade (`output-dither.mjs` `broadcastGrade`) is a gentle S-curve with midtone vibrance and a corner vignette
  of at most 3%.
- **Ground.** A darker, richer turf palette (`PAINTED_GROUND`), and finer turf, road, gravel and rock finishes
  (`ground-material-core.mjs`, `turf-look.mjs`, `road-material.mjs`, `course-surface-materials.mjs`). The
  playing-height surface materials, a pilot on two courses before, are on for every course (`?playerArt=0` is
  the before).
- **Grass.** The blades round the ball and the GPU grass (`near-grass.mjs`, `gpu-grass.mjs`) and the cover
  (`ground-cover.mjs`): bushes darker at their foot, reeds graded from stalk to plume.
- **Water.** Sunlit shallow-water caustics from the existing wave taps (`water-shading.mjs`, no extra reads).
- **Trees.** New Scots pine models (`scots_pine.py`, `pack_scots_pine.mjs`, `scots-pine-assets.mjs`) and
  woodland tiers (`woodland-tree-tiers.mjs`). Crown colours are retuned, light passes through the crowns more
  strongly, and the bark has more relief, a root-flare shade and a mossy foot (`ghibli-foliage-material.mjs`).
  Impostors are sharper and deeper (`tree-impostor.mjs`).
- **Stones, buildings, furniture.** A granite material for the cover's stones and the traced rock's stones
  (`createNordicGraniteMaterial` in `rock-stones-mesh.mjs`). Wall and roof surfaces on the house batch
  (`applyBuildingSurface`, high quality only), and glossier tee markers.

Lätt 3D (`apps/golf/src/map`):

- **More trees zoomed out.** The tree budget is split three ways (`shareTrees` options in `map-lod.mjs`):
  single-frame crowns stay dense far out, blended near crowns fade smoothly (no cliff at 400 m), and shadows
  keep a budget of their own, so they no longer pop as the view pans or zooms.
- **Better trees and lights.** The crowns take depth, backlight and sheen (`map-gl.mjs`). The lights carry a
  `night` and `wet` share (`map-light.mjs`), so the ground and buildings darken in rain and windows glow at
  the blue hour. `?mapgfx=before` is the before.

## What was not kept

Two of the session's changes failed Tjusta's measured render cases (`packages/course-workflow/render-cases.mjs`)
and are back as released:

- **Stronger contact shadows** (`contact-ao.mjs`: radius 1.0, contact 0.19-0.62, strength 0.60). They darkened
  the hole 13 pines into the wood behind them.
- **Whiter clouds** (`daylight-clouds.mjs`: shade 0.60, lining 0.62). A bright cloud's reflection lay grey in
  hole 12's ditch and broke the photographed reach: 366 of 372 columns wet, with a dry run of 5.

## The sway under det=1

`one-wind.mjs` swayed every plant on three's live clock, also under `det=1`, whose purpose is to pin every
clock. The measured cases compare a frame with its repeat to find noise, so the trees' swing read as noise
round the crowns. The same build measured the west pine on hole 13 at 1.2% on one run and 4.4% on the next,
depending only on how fast the machine was. Under `det=1` the sway now uses main.js's pinned clock
(`pinSwayClock`), and outside `det=1` nothing changes. With it, the cases pass with all of the new colours: the
pines from the shot at 4.0%, 6.1%, 1.9% and 2.5% (2%, 2%, 0.5% and 0.5% needed), the overhead pine at 1.6%, and
the ditch at 372 of 372.

If a crown-share case fails after a change to the look, measure the noise between a frame and its repeat
before changing any colour. Two runs of one build must agree before the result is read.
