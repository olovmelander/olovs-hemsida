# Lätt 3D's caddie in Detaljerad 3D and Spela (7 December 2026)

The owner asked for what Lätt 3D does best in the two other modes: the "sweet spot" plan from an
Antigravity conversation, all three phases. The same evening came two more requests. The first was
that the green grid's moving beads be readable without zooming in ("the grid looks good, it is only
the visibility of the beads we need to fix"). The second was Lätt 3D's green card in Detaljerad 3D
("I also miss something like this").

Everything here reaches the course through `window.V3D` and the page's own elements, outside the
hashed folders. The exceptions are the beads and the aim card, which `main.js` draws.

## Detaljerad 3D

Detaljerad 3D gets the following, from `ui/detailed-caddie-tools.mjs`, loaded by `entry.js` after
`main.js`. Its handle is `window.BANVY_CADDIE_TOOLS`.

- **The slope legend** sits over the camera bar while Greengrid is on. It shows the green's mean
  and steepest slope in Swedish decimals.
  - main.js still appends its own "Greenlutning" line to `#facts` on every build.
  - The tools take that line out again and hand its numbers to the legend.
- **The hole's height profile** sits in the hole guide (`ui/elevation-profile.mjs`).
- **The hazards ahead** are listed in the rail under "Hinder · tryck för att mäta"
  (`ui/course-hazards.mjs`, the map's own rules).
  - A tap measures to the hazard with Kikaren's numbers and the bag's club, and draws the arc
    and a ring.
  - A second tap clears it.
- **Avståndscirklar** draws 100, 150 and 200 m arcs ahead of the player. They are off until turned
  on, and the choice is kept in `banvy-det-rings-v1`.
- **The green card** (`ui/detailed-green-card.mjs`), as Lätt 3D's, sits in the top right corner.
  - **Numbers:** BAK, MITT and FRAM. "Spelas X m" is added when the shot plays 2 m or more off.
  - **Wind:** the arrow turns with the view: `viewBearingDeg` reads the camera's world matrix,
    so a level view and a plan view both work.
  - **Origin:** "från tee", "från bollen", the GPS accuracy, or "på greenen".
  - **Greenvy:** clicks `#gridBtn`. The button then reads Tillbaka, which turns the grid off and
    returns to the view the player came from.
  - **Source:** its numbers are `V3D.rangefinder()`'s, the same as Kikaren's. It takes a fresh
    reading every 400 ms beat (about 0.04 ms each), so it follows Kikaren's weather the moment it
    arrives.
  - **Placement:** beside the rail while the rail is open; on a phone under the hole bar, and
    lower while GPS is on.
  - **One set of numbers:** while it shows, `body.det-green-card-on` hides Kikaren's own green row
    (`#kikGreen`).
- **The aim card in the world** ("Sikta här", `strategyLabel` in main.js) is opaque. At 0.76 a
  dark crown behind it read as a patch inside it. It is not drawn below 2% of the view's height
  (`STRATEGY_LABEL_LEAST`): from above it was a smudge, and the HUD's own chip says the same.

## Spela

`play/` takes the same parts:

- the hazards ahead, a tap aiming there;
- a compact height profile under the distances in Målvy, Översikt and Ovanifrån, saying the
  card's own "Spelas som";
- Ovanifrån (`play-camera.mjs` `topDown`, `engine/top-view.mjs`'s frame);
- the shot-by-shot breakdown and the share card's record (`play-rules.mjs` `playShotBreakdown`,
  `playRoundToCardRecord`). The share card's record is never written to the map's keys.

## The beads, and the r187 depth offset

Both modes draw the green grid's beads with `ui/green-beads.mjs`. The pure rules are in
`ui/green-bead-rules.mjs`, with no three.js; `map.test.mjs` holds the map's own pulses to them.

**What was wrong.** The beads were nearly invisible on WebGPU and fine on WebGL2.
- three r187 turns a polygon offset round itself under reversed depth, on both backends
  (`WebGPUPipelineUtils`, `WebGLState.setPolygonOffset`).
- main.js's `DEPTH_SIGN` (+1 under reversed depth, from September) turned it round again.
- So the beads were pushed into the green.
- The beads now pull toward the eye on every backend. The other users of `DEPTH_SIGN` are listed
  in CLAUDE.md and are not yet checked.

**How a bead looks now.**
- **Size:**
  - It is at least 0.46% of the view's height across, a share of the view, never pixels.
  - It is three or more times as long as it is wide.
  - It is capped by its grid cell.
- **Run:** it holds its size over most of its run, rests on the ground with its foot 3 cm up,
  and leans with the slope.
- **Colour:** its slope's full colour, as in the legend, with a soft rim.
- **Flat ground:** it is smaller and quieter, so the breaks stand out.

`?greengrid=before` is the old bead in both modes. `greengrid` is on `preparedTintAllowed`'s
display-only list. The map's pulses (`map-gl.mjs`) are unchanged.

## Checks

- **Tests:** `detailed-caddie-tools.test.mjs`, `detailed-green-card.test.mjs`,
  `green-beads.test.mjs`, `course-hazards.test.mjs`, `elevation-profile.test.mjs`,
  `green-slope-legend.test.mjs`, `play-rules.test.mjs` and `map.test.mjs`.
- **`tools/check-caddie-ui.mjs`:**
  - It measures the green card as the phone's green stack where it shows.
  - It holds that the distances stand once on the screen.
  - Its gate "the kikaren sheet rests … above the quick actions" fails on main as on this branch.
    It measures `#mobileHudBar`, which the camera bar replaced and which now has zero size.
- **Not fixed:** on a first visit, the drag hint over the camera bar can lie across the tee's
  distance chip in the green view. It fades after six seconds and shows once a browser.
