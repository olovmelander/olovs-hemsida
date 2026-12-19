# Banvy development guidance

## Start here

For every new course or upgrade, read the
[course production workflow](docs/course-production-workflow.md). Use its shared
initializer, staged adapters, source and per-hole reviews, and release checks.
A new ground, and any improvement of a published one, follows [pipeline v2](docs/pipeline-v2.md):
stages that each end at a gate, the ground's own judgement in decision files, a look at
every traced ring that is recorded (`ring-review.mjs`), the first pictures before any bake,
and a rehearsal of CI in a clean worktree before the pull request. Each ground has a
walkthrough (`node tools/course-walkthrough.mjs --ground <id>`): its numbers are generated,
its known faults are written by hand, and a test fails when it is stale. Start an upgrade
there. Bro Hof was the first ground built this way on 24 November. [Bro Hof walkthrough](docs/courses/bro-hof-walkthrough.md)
Tjusta followed on 26 November. The club's 18-hole map and a current competition scorecard
with both tee lengths and all stroke indexes were recovered on 6 December. [Tjusta source records](tjustabuild/reference/club-archive-2026-12-06.json)
Since 25 November the steps are tools
in the repository: `tools/course-rebuild.mjs --ground <id>` runs them in their one order
(`--dry-run` lists them), a ground's hand-chosen facts live in its card
(`course-workflows/<id>/ground.json`, held to every table by `ground-card.mjs --check`), a
second reviewer looks at the rings blind (`.claude/agents/ring-reviewer.md`; its doubts bind),
`deck-ground.mjs` measures the terrain under every tee deck and bunker, `audit-sand.py` reads
the photo round every hole against the model's sand (and, with an older photo, says which
bunkers were built since: together the ground's age, hole by hole), `tools/rounds-evidence.mjs`
reads where golfers really tee off and putt from an extract only the owner may make. The
blind reviewer's verdict decides visual admission (the owner's decision of 27 November).
A retained tree-placement gate also applies at final release. Every hole is drawn in both modes (`tools/course-review-pictures.mjs`), looked at blind by
`.claude/agents/course-reviewer.md` run as its own Claude outside the repository
(`tools/course-review-run.mjs`: no CLAUDE.md or memory reaches it; its doubts bind), recorded and admitted by
`packages/course-workflow/visual-review.mjs`; never write an acceptance in the owner's name. Since
13 December a course is reviewed itself when it changed itself, and a change to what every course
shares is reviewed on the reference grounds (`VISUAL_REFERENCE_GROUNDS` in `check-new.mjs`: Tjusta
alone to begin with; a ground joins when it passes its first blind review), not on all twelve; see
[which grounds a change sends for review](docs/course-visual-review.md).
The owner's own page (`tools/course-review-page.mjs`) stays theirs to use. Begin a sitting with `node tools/course-doctor.mjs --ground
<id>` (every record of the ground, sorted into broken, to do, the owner's and known), or hand
the work to `.claude/agents/course-builder.md`. For a tracing update, use
`node tools/course-doctor.mjs --ground <id> --ready outlines`. Use `--ready reference`
to see the first blocking stage and the supporting evidence for each finding. Never import a gallery or poster tool to read
its table: importing one starts a browser. Since the review of 27 November
([what building the courses taught](docs/pipeline-v2-lessons.md): where the time of nine
sessions went, and what is still heavier than it earns) a look is kept ring by ring and photo by
photo, so a new trace asks for a look at the rings that moved and at no others
(`ring-review.mjs --build <build>` names them); the six stages watch only the modules they
import, so an app edit expires none; `course-rebuild.mjs` runs from a ground's card, before it
has a production profile and on a ground with its own builder; and `gpu-pass.mjs` takes a free
port by itself. Before adding a gate, a record or a tool to the pipeline, read that review.
The catalogue currently has 16 layouts on 12 grounds using the common 469-tile
terrain/ring contract. Historical course builders are evidence, not templates
for new courses.

The dated development notebook is preserved in
[docs/archive/claude-history-2026-09.md](docs/archive/claude-history-2026-09.md).
Consult the relevant course chapter before changing accepted geometry or
placement. Its old renderer defaults and working practices do not override
this guide or the current production workflow.

## Supported player

- The only player presentation is **v2 terrain + Ghibli styling**, on WebGPU and
  WebGL2. Preserve high/low quality, lighting, seasons and accessibility.
- Missing or unverified v2 terrain reports a boot error. Do not restore a GPK1
  terrain fallback or a style switch. Historical visual flags resolve to the
  supported setup; saved realistic preferences are ignored.
- GPK1 still transports routing, card, placement and compatibility height data.
  Reviewed adapters, class/pair surface representations and diagnostic fixtures
  remain dependencies. Do not remove them merely because their names say legacy.
- Player trees use Hero at high quality and the same catalogue's lighter Full
  model at low quality, which every phone uses (owner request, 24 September),
  plus Impostors. Both are fitted to the same height and radius. At high
  quality band A (90 m from a hole line) draws Hero and band B (to 300 m) Full,
  in the Hero's materials (`TREE_BANDS`, `?treebands=0`). The owner's rule is that
  detail goes by where a tree stands, never by how far the camera is, so never
  add a distance ladder: tree meshes are the frame's largest cost, and a tier by
  place keeps every tree still in flight (`tree-flight.test.mjs` holds it).
  Place sets the least a tree is drawn with. Since 2 December nearness may raise
  it and nothing else may (the camera walks anywhere now, and a tree off the
  corridor seen from 20 m was a billboard magnified into blocks): a tree taller
  than 13% of the view (140 px at 1080p, where its impostor's picture runs out)
  is drawn as Full, and above 39% as Hero, whatever its zone (`nearTreeShares`,
  `?neartree=0`). They are shares of the view's height, never pixels: in pixels
  a 4K screen raises trees at twice the distance. No tee, green or hole flight
  brings a tree off the corridor that near, so those views still switch nothing. A
  Hero-to-Full band by pixels inside the corridor was tried the same day and
  removed: it drew two thirds of a tee view's Hero trees as Full.
  Since 13 December a wood's fill is never Hero by its place: a reviewed stand's
  representatives (`canopyFill`, the many trees that draw a wood to its measured
  cover; only Tjusta has them) draw as band B's Full model inside band A too,
  and a tree measured one by one keeps Hero (`standFillBands`,
  `?fillbands=before`). As Hero they doubled a wooded hole's frame. It is place
  and what the tree is, fixed for the visit; see
  [the wood's fill](docs/tree-fill-tier-2026-12-13.md).
  The catalogue is the realistic one (owner request, 4 November; `?treeset=v1`
  is the painted before), and Visby has its own of each, for its coastal pine.
  Low quality
  leaves out its relief, the leaf normals and bark maps (`?treerelief=1`).
  The drawn tier also bakes the impostors and answers the facility
  clearance test; `?treemesh=hero|full` compares the two. Geographic zones
  select the base tier; zone A/B mesh trees use their own baked impostors below
  the owner-approved 48 px projected whole-tree threshold (4 November;
  `?distanthero=24` is the before), with hysteresis,
  dwell and crossfade. Outer-zone trees remain impostors. `?distanthero=0`
  restores geographic-only detail; `16` retains the measured comparison
  threshold. Lite and alternative catalogues belong to isolated studies.
- Measured tree types (owner request, 8 November). A v2 object chunk that
  requires `object-registry-tree-attributes-v1` carries, on every tree record:
  - `subtype`: conifer, broadleaf or null;
  - `typeConfidence`;
  - `play`: `near` (within 90 m of a hole line or practice area) or `woodland`.

  A typed record draws a species of its own type (`speciesForType` in
  `v2-vegetation.mjs`), and an untyped record keeps today's rule. A broadleaf
  call needs a clearly leafless April crown: shaded conifers read as broadleaf
  otherwise (owner species check, 8 November). A chunk that also requires
  `object-registry-tree-species-v1` may carry a measured `species` (pine or
  spruce), drawn as that species; it is written only from a pine/spruce rule
  that passed on held-out conifers, which Johannesberg's did not (round 3), so
  no ground carries it yet. Low quality
  thins `woodland` records by id at the stand keep share
  (`keepWoodlandRecord`, 0.55). `near` records are always drawn. Johannesberg's
  inner frontier is the first such generation; see
  [its review](geo_data/course-v2/johannesberg/vegetation/review-2026-11-08/README.md)
  and [the tree placement workflow](docs/tree-placement-workflow.md). Norrfällsviken's
  is the second (9 November): the first to pass the 90% held-out gate, from a leaf-on
  June 2025 scan; see
  [its review](geo_data/course-v2/norrfallsviken/vegetation/review-2026-11-09/README.md).
- Terrain detail is the same on every device and backend (owner request,
  24 September): native tile grids and a 128-tile budget. The playable course
  -- every hole's tiles, within 80-90 m of each tee-to-green line, and the
  tiles containing them -- refines until it is within one screen pixel of the
  finer surface; ground off the course stops at three (`?offcourse=1` applies
  the course rule everywhere). The pixel is the device's own, up to two per CSS
  pixel as on a high-quality desktop, not the low-quality canvas's. Low quality
  changes only streaming concurrency, caching and a grow-as-needed tile
  texture. `?terrainStride=2` is a comparison, not a phone default. See
  [terrain render optimization](docs/v2-terrain-render-optimization.md).
- Study shader/tree entry points live in `apps/golf/src/studies`. Keep them out
  of the player import graph. Refined/foliage study assets remain available
  locally and are omitted from production builds.
- three.js is r187 (0.187.0). Its PMREMs are mip-mapped cube targets: the
  lighting environment bakes each preset into the displayed cube in place
  (`lighting-environment.mjs`); never copy one PMREM into another, which keeps
  the old preset on five faces and every rough mip (`check-lighting-reuse.mjs`
  gates against a fresh bake). The bare chooser route hides the player HUD
  (`body.hub`), and the menu's shortcut list renders from
  `keyboard-shortcuts.mjs`: add a key there, with its test. r187 also turns a
  polygon offset round itself under reversed depth, on both backends: give an
  offset as for ordinary depth, negative toward the eye. `DEPTH_SIGN` (September)
  now pushes a triangle away on WebGPU; it buried the green grid's beads until
  7 December (`ui/green-beads.mjs`, `?greengrid=before`), and its other users are
  not yet checked. See [the r187 upgrade](docs/three-r187-upgrade-2026-11-02.md).
- The mouse and the keyboard move through the detailed course by
  `ui/camera-navigation.mjs` (owner request, 27 November), bound from `entry.js`
  once the course is up. It is outside the hashed folders and reaches the course
  only through `window.V3D`: grow it there, never in `main.js`.
  - A left drag turns the world round the ground under the cursor (far ground and
    the sky turn the eye in place), a right drag moves the ground, a middle drag
    looks round, the wheel zooms toward the cursor, `W` `A` `S` `D` walk, `Q` and
    `E` sink and rise, Shift is three times the pace.
  - Touch, the tweens, the flights and Spela keep the stock orbit controls. A
    gesture is announced as the controls' own `start`, which is what stops a
    tween or a flight.
  - The ground clamp is still the only thing that lifts the camera. Navigation
    never steers the eye under standing height, and a movement begun near the
    ground rides it by one share taken where it begins. Do not read that share
    per frame: the clamp's lift ledger is then left owed.
  - Its held keys are listed in `NAVIGATION_ROWS` there, not in
    `keyboard-shortcuts.mjs`. Tune the feel in `NAVIGATION`, and measure it with
    `tools/check-camera-navigation.mjs`, which makes every gesture twice on one
    page, new and stock.
  - `?nav=before` is the stock controls (it boots without the prepared tint, as
    `?spela=1` does); `BANVY_NAV.setEnabled(false)` is the same on a running page.

  See [moving through the course](docs/camera-navigation-2026-11-27.md).
- The bare route is the start menu (`hub.js`, 7 November): Detaljerad 3D, Lätt 3D,
  Spela, Statistik and Inställningar as cards, with the course list for a mode at `#3d`,
  `#karta` or `#spela`, `#statistik` and `#installningar`. A launch says its mode in the URL
  (`settings-store.mjs launchUrl`). Settings reach the detailed course only as
  the URL grammar or storage keys it already reads, never by editing `main.js`.
  Statistik counts the map's own records (`stats-model.mjs`). Both modes use the
  posters from `tools/make-posters.mjs`, which also writes each course's
  `backdrop.webp` and `thumb.webp`. Run `tools/check-chooser-ui.mjs` after any change
  there. Since 25 November the start menu leads with the clubs: every club up to
  twelve, and past that the golfer's own plus a search (`lobby-model.mjs`); run
  `tools/check-lobby-scale.mjs` with it. See
  [the start menu](docs/start-menu.md). A course card opens the course's own page
  (`course-sheet.js`): tee, start hole, handicap or light, then the round; the map
  begins it at `runda=1`. The detailed course's drawer (`menu.js`) is three tabs that
  click the panel's own buttons; keep its `open` class and API, which `main.js`
  reads. See the UI audits of [8 November](docs/ui-audit-2026-11-08.md) and
  [18 November](docs/ui-audit-2026-11-18.md).
- Spela (`?spela=1`, 8 November) plays the detailed course as a game, and Återupplev
  (`?aterupplev=<round>`) replays a round the map recorded. Both live in
  `apps/golf/src/play`, outside the hashed folders: `main.js` hands them one handle at
  its end and calls their `update`, and they own the camera while a game is on. Grow the
  game there, never in `main.js`. Played rounds keep their own key
  (`banvy-play-rounds-v1`) and never reach the map's records or the club statistics.
  Every build publishes the golfer models for it (loaded only when a game starts,
  never precached). Its tour-game layer (tempo, a game controller, shot types and
  shaping, the lie %, the green's read, sound, replay and flyover) is in its own
  modules there. The physics records what a listener hears (`events`), and the sound
  plays those, so a new ground reaction needs an event as well. It takes the other
  modes' best without touching `main.js`:
  - the lights through `window.V3D` (`chooseLight`, `nu()`, `winter()`), which set
    the day's conditions (`conditions.mjs`: wet, firm or snowy turf, the air's
    temperature, gusts);
  - the course guide, the hole map (`hole-map.mjs`), the rangefinder's green and
    hazards, and a tapped target;
  - the map's handicap rules (`map/map-score.mjs`);
  - a free view on the course's own orbit controls (`ownsCamera` false).

  Its screen is a broadcast layout in the course's language (`play-hud.mjs`). See
  [Spela and Återupplev](docs/play-mode.md).
- Lätt 3D's caddie stands in Detaljerad 3D too (owner request, 7 December), outside the
  hashed folders: `ui/detailed-caddie-tools.mjs` (the slope legend, the height profile,
  the hazards ahead, the distance rings) and its green card (`ui/detailed-green-card.mjs`).
  The card shows Bak, Mitt and Fram from Kikaren's own `V3D.rangefinder()`, the wind turned
  to the view, and Greenvy. While it shows, Kikaren's green row stands down. Spela takes
  the same hazards and profile. See
  [Lätt 3D's caddie in the other modes](docs/latt-features-detailed-2026-12-07.md).
- All seven historical public HTML URLs redirect to the app with their course
  and supported view settings. Vite generates these redirects. Root HTML sources
  remain course-pack validation inputs; never copy them over the built redirects.
  See [legacy URL compatibility](docs/legacy-url-compatibility.md).

See [v2 + Ghibli scope](docs/v2-ghibli-only.md),
[tree flight stability](docs/tree-flight-stability.md) and
[repository cleanup](docs/repository-cleanup.md) for the decisions and evidence.

## The map mode

Phones open a plain course link as a light 3D map for a real round (owner request,
4 November; `shell/map-default.mjs`, and `karta=0` is the detailed course there).
`?bana=<slug>&karta=1` opens it anywhere. It is a separate small program in
`apps/golf/src/map` with no three.js. It reads the same 1 m tiles and plants the same
trees as the simulator, takes its nine lights from the same presets, and draws the
trees as the player's own impostors, so rerun
`tools/bake-map-trees.mjs` when a tree catalogue changes. Trees stand twelve times the
camera's distance, at most 12 km, 9 km from Min vy (owner request, 8 November), and past
the 1 m tiles it plants a far wood from its forest picture, drawn from the measured trees
(`map-far-forest.mjs`, off houses and roads); `?treereach=before` and `?farforest=0` are
the befores. The tree budget is four times what it was by quality step, and a thinned
tile's trees stand larger so a wood keeps its cover; houses stand at every zoom, raised
on the finest ground in memory (owner request, 27 November; `?treebudget=before`,
`?treethin=0`). Each club's own buildings (its facility GLBs, authored meshes and stated
houses) stand in for the footprints under them, simpler, from
`tools/bake-map-buildings.mjs` (`map-club-buildings.mjs`; `?clubhouses=0`): rerun it when
a club's buildings are republished. Its houses take the detailed course's measured roofs
and walls' foot from the same records (`map-roof-colours.mjs`, restating the house kit's
and building paint's rules, held equal by `map-roof-colours.test.mjs`), and far crowns
settle toward their wood (`?roofs=palette`, `?wallfoot=0`, `?treecalm=0`). A lake's shallows are
read off one shore field for the whole ground (`map-paint.mjs` `shoreField`), never off a tile's own
mask, which drew straight seams across the lakes (`?watertone=before`). The sun's glint is a field
of sharp sparkles at every zoom (owner, 6 December: "it looks much better"): never widen or calm its
lobe, even where a blind review reads the sparkles as static. Never import
a scenery module into the map (`engine/scenery/*.js` brings three.js; its `.json`
records are data), and keep its work out of the folders the source revision
hashes. Wider than a phone (760 px), its hole bar, dock and sheets keep to one centred
640 px column. Run `tools/check-map-field.mjs` on more than one course. Nothing that is supposed to be
on the ground may be left off the map (owner request, 4 November): a new feature in a pack
needs painting too, and `MAP_KNOWS` (`map-course.mjs`) holds every published pack to it: a
mapped kind or list the map does not know fails `map.test.mjs`. The map's water and forest beyond the outlines are one picture each per
ground, and its lakes reach their ground's shores from the same bake (`map-shores.mjs`);
rerun `tools/bake-map-land.mjs` when terrain, stands or a pack are republished or
`water-reach.mjs`/`water-plate-level.mjs` change (`map-shores.test.mjs` says so), and paint
no outline whose inside the ground does not bear out (Norrfällsviken's sea ring). The
land cover's WATER class is a colour verdict: never paint from it. See
[the map mode](docs/course-map-mode.md).

## Course data and sources

- Use one approved coordinate/height frame per physical ground. Multiple
  routings share that ground. Never copy another course's datum offset or approval.
- Preserve source dates, licences, checksums, uncertainty and independent
  controls. A higher resolution or plausible screenshot is not survey evidence.
- Keep accepted tee/green/bunker/water geometry and tree placements tied to their
  source records. Read the ground's dossier and checks before editing them.
- Rebuilds must update content-addressed assets and their references coherently,
  including GPK1 compatibility hashes. Use the workflow's staging and receipts;
  do not hand-edit derived hashes, weaken a gate or invent a passing report.
- A waste area is its own ground class (`SURFACE.WASTE`, 17: tan, unraked, played as
  hard sand), never SHORE or SAND. A revetment is a `bulkhead` of the kind the photo
  shows (timber, stone or boulders), and a campus is a Blender model built from the
  laser's levels, loaded whole by `scenery/campus-facilities.mjs`. A hole guide's plate
  is a drawing: it names things, and never places them.
- Every lake's level and reach is read off the ground as published, never off ground the boot
  carved first (5 December): on a ring graph the 1 m window carves no bed (`worldCarvesWater`,
  `v2-graph-frontier.mjs`) and the world carves each at its measured level, so Detaljerad 3D
  stands every lake where Lätt 3D's bake does. `check-prepared-water.mjs` (in the GPU pass)
  fails when the two modes stand a lake beside play more than 2 cm apart (a far lake 10 cm) or
  only one reaches it (`waterModesDisagree`); `?waterbed=frontier` is the before. See
  [the water in both modes](docs/visual-water-modes-2026-12-05.md).
- Every water body under a ground's photos is traced from the photos and the laser
  (`tools/water-trace.mjs`, owner request, 5 December), whatever builder made the ground:
  each photo year calibrated on the laser's own water and land, the bank and the water's
  height from the laser, mapped dry rings kept unless the evidence agrees against them, and a
  lake its builder cut into pieces traced as one body. The record
  (`geo_data/course-v2/<ground>/water/traced-water.json`) is looked at and blind-reviewed as
  rings are (the `ring-reviewer` agent; its doubts bind), and judgement goes in
  `water-decisions.json`, never into a result. Every pack takes it in `compile-pack.mjs`
  (`traced-water.mjs`), and `water-trace.node-test.mjs` fails when a pack does not draw it.
  The rebuild's `water` step runs it. See [the water tracing](docs/water-tracing-2026-12-05.md).
- The rock beside play is traced from the photos and the laser (`tools/rock-trace.mjs`, owner request,
  13-14 December: "Rock with boulders"), as the water is, whatever builder made the ground:
  - beside play: within 110 m of a hole line or the practice ground;
  - bare rock by the strict photo test, in every leaf-on year, and not green, tan or dark in the spring photo
    (a meadow in a drought summer is as bare as rock; ground dug since the spring photo was green or shaded);
  - lichen rock by the newest summer and the leaf-off spring together, and only where the laser's ground stands up
    out of the ground round it (colour alone took gravel lots, courts and building shade);
  - a slab only where it is rock as a whole: mottled as granite is, and grey in the spring photo (gravel yards are
    even; bales are white, logs brown; a slab standing up in the laser, not shaped as a way, may be white), and
    the more mottled where it lies flat in the laser;
  - never a ditch's channel, nor a flat slab along it (its bank: the spoil of its cleaning);
  - a long, narrow slab is a way only where it lies flat (a granite ridge stands; tested on shape alone the
    tracer dropped most of Johannesberg's outcrops), and nothing is rock under a crown (the laser's highest
    return 2.5 m over its ground: shade, a crown or slash) nor in a small gap in a wood (crowns over 60% within
    10 m): only rock in the open is traced, since nobody can tell or see the rest;
  - never on ground mapped as something else, nor within 2 m of a building, nor on the ground's own `notRock`
    decisions (`rock/rock-decisions.json`: a yard's stacks or a burn heap the looks found; judgement goes there);
  - stones measured from the photos and the laser, and in every rock area beside play a floor of one per 12 m²
    placed by rule (`source: 'rule'`).

  The record (`geo_data/course-v2/<ground>/rock/traced-rock.json`) is looked at and blind-reviewed as rings are
  (the `ring-reviewer` agent; its doubts bind). Bro Hof's is not published (17 December): with one dry leaf-on summer
  and a spring photo taken mid-construction, the blind look doubted 69 of its 106 sheets. Every pack takes it in `compile-pack.mjs` (`traced-rock.mjs`): its
  areas as the vegetation's rock and its stones as `rock.stones`, appended last, so a pack it does not name is
  compiled byte for byte as before. Both modes stand the stones from `engine/rock-stones.mjs` (Detaljerad 3D's
  instances in `rock-stones-mesh.mjs`, Lätt 3D's faces in its houses' batch; `rock-stones.test.mjs` holds them
  equal; `?rockstones=0`). The rebuild's `rock` step runs it. See [the rock tracing](docs/rock-tracing-2026-12-14.md).
- The hard ground round the club (its yards, car parks, terraces and the ways through them) is traced from the
  newest leaf-on photo and the laser (`tools/hard-ground-trace.mjs`, owner request, 14 December: "the ground around
  the clubhouse and parkinglots look quite off"), whatever builder made the ground:
  - only round the club: its buildings, practice ground and car parks, and 150 m along each mapped way from there;
  - bare by the ground's own turf and ways, read apart in shade; not warm (soil, sand, heaps), but a gravel road in its
    own band is hard whatever its colour, as is tan gravel or paving the looks found (`warmHard`); open to the sky by
    the laser; never on ground mapped as something else;
  - mapped ways moved onto the photo's; each yard and corridor one material, asphalt or gravel, by its own sunlit tone;
  - car parks are decisions (`parking` in `hard-ground/hard-ground-decisions.json`, a point in the yard or a ring), as
    are a leaning roof or a lawn the photo misleads on (`notHard`): reading each parked car or each roof's lean off the
    photo was tried and failed.

  The record (`geo_data/course-v2/<ground>/hard-ground/traced-hard-ground.json`) is looked at and blind-reviewed as
  rings are (the `ring-reviewer` agent; its doubts bind), then written into each builder model (`--apply --write`:
  hardstanding, parking and ways, with a stamp that takes it out again), where both modes already draw it. The
  rebuild's `hard-ground` step runs it, before the stages. See [the hard-ground tracing](docs/hard-ground-tracing-2026-12-14.md).
- No club model lays its own flat plate over the ground (owner, 15 December: "I dont want the flat dark grey plate
  overlay on any of my courses"). A car park's, yard's, apron's or terrace's sheet in a Blender campus is taken out by
  its ground's loader, and the course's own ground paints that outline as hard ground, in both modes; raised things
  (plinths, decks, mats, courts) stay. `tools/ground-plates.mjs` finds every flat piece lying on the ground in a
  published club model, and `ground-plates.node-test.mjs` holds each to `tools/ground-plates.json`: hidden (the
  loader's hide takes it, and every layout's pack paints at least 90% of it), kept with a reason, or owed with the step
  that takes it out. A new campus fails there until its pieces are declared. The phone map leaves a hidden piece out of
  the club's building too (`bake-map-buildings.mjs` `hiddenPlates`), and the release pictures measure a building
  without it (`visual-candidate.mjs`). A "plinth" wider than its house is a terrace's
  sheet: Bro Hof's halfway courtyard was kept as a base until its blind look saw the ground through it (17 December).
- `tools/gpu-pass.mjs` bakes
  prepared data and runs the GPU checks in one sitting (`--only <slugs>` for some courses);
  take pictures before it. Since 27 November each course's prepared data answers to its own
  source revision (`tools/course-source-revision.mjs`): an edit to engine code every course
  runs means baking every course again, an edit to one ground's own modules (its scenery
  module and what only it imports, its `v2-<ground>-config.mjs`) that ground, a new ground
  itself, and code no player loads (the tree compilers) nothing. The build stops if the
  bundle takes a module that no course's revision holds.
- A mapped field (farmland or farmyard) is a field in both modes (owner request, 13 December;
  `engine/field-ground.mjs`). The land cover's colour verdict chooses only its crop, green or pale,
  never whether the field is there: a June crop reads as trees, as 45% of Tjusta's field land did,
  and Detaljerad 3D drew it as rough. Within 48 m of a hole's line a field is the course's rough, the
  strip Lätt 3D strokes (`PLAYED_OVER_FIELD`). Trees in a field are the measured ones; the planters
  already plant none by rule. `field-ground.test.mjs` runs the rule on every published course's
  fields and land cover, so a new ground is held to it without a step. Where an outline no longer
  holds a field, correct the outline, never the colour rule. `?fields=before` is the before. See
  [the farm fields](docs/visual-fields-2026-12-13.md).
- Imagery used for tracing is not automatically licensed for redistribution.
  Preserve the source register's restrictions and keep private caches private.
- Place a ground's trees with the tree pipeline (`tools/tree-pipeline.mjs`,
  configured in `course-workflows/<ground>/trees.json`) and its agent
  (`.claude/agents/tree-placement.md`); see
  [the tree placement workflow](docs/tree-placement-workflow.md). A ground's trees are
  released on the tree check (owner, 13 December 2026; `--stage review --only tree-check`):
  80 drawn trees beside play by seed and every undecided not-drawn laser crown, on coded
  sheets read blind by two `tree-reader` agents a batch, passing at 90% on both questions
  (`TREE_CHECK_GATE` in `gate.mjs`), one reading and one repeat, then the owner. Species is measured
  there too (its "Species" section): Naturvårdsverket's NMD2023 species map, kept in git
  for every ground, and Lantmäteriet's photo-matched surface model, both allowed by the
  owner on 25 November 2026; Skogsstyrelsen data is still never used. Dense forest is drawn
  by rule and judged as forest, by its cover, height and edge, never tree by tree, and ground
  logged since the laser scan is marked uncertain and not counted (owner, 7 December 2026;
  `--stage woods`, the rule in the ground's `trees.json`). Fix that rule on ground whose state
  a person named, never on a tree score. Single trees outside dense forest are still traced
  and counted one by one, at the unchanged 90%.
  Tree work uses free sources only. Each ground rebuild checks free Sentinel-2 L2A for possible woodland change since its newest
  dated Lantmäteriet photo. Use repeated signals to prioritise a look near play. The laser and
  dated course evidence determine any edits to trees, woodland outlines or scoring masks.
  Record the decision separately after inspecting both game views from the hole.

## Rendering and performance verification

- Code tests and a successful build establish behavior, not appearance. Inspect
  visual changes on the owner's GPU. SwiftShader is useful for isolated shader
  and browser checks, but full courses have rendered black in this container.
- Use `BANVY_GPU=1` for the existing real-device harnesses. Compare the same
  backend, quality, viewport, lighting and `det=1` pin. Before screenshots, wait
  for terrain `loadingTiles === 0` and two more frames; `shot.mjs --seq` alone
  does not guarantee this.
- Use interleaved A/B frame timing. Another browser on the same GPU can distort
  results. Keep phone checks separate; an emulator does not establish phone FPS.
- Preserve explicit dirty-range buffer uploads, on-demand shadow updates and
  instanced furniture. Do not mark manually managed attributes DynamicDrawUsage
  without checking the pinned Three implementation and measuring upload traffic.
- Load times (see [the first batch](docs/load-times-2026-11-04.md)): the opening's
  shadow and post pipelines are built in parallel by a frame behind the cover
  (`warm-pipelines.mjs`, `?warmframe=0`), and the trees start downloading as the
  terrain stage begins (`?treehoist=0`). The realistic catalogues' meshes are
  `KHR_mesh_quantization` (`tree-glb.mjs`). An edit to engine code every course runs turns
  every course's prepared data off until the next bake (a ground's own module, that
  ground's), so compare boots on one build, in both orders,
  and put a new before switch on `preparedTintAllowed`'s display-only list.
- Banvy's one site is Cloudflare (`banvy.olovmelander.workers.dev`, owner, 27 November):
  a Worker with static assets, sign-in and sync. GitHub Pages is retired: it serves no
  app, only a page under every old `/olovs-hemsida/` address that sends the visitor to
  the same place on Cloudflare with their own data in the URL fragment, and a last
  `sw.js` that clears an installed old app (`tools/pages-moved-site.mjs`,
  `shell/pages-move.mjs`; received by `shell/move-in.mjs`, offered once in
  Inställningar; `tools/check-pages-move.mjs` plays it end to end). Never publish
  the app there again. See [GitHub Pages retired](docs/pages-retired.md).
  Cloudflare obeys `_headers`, so a year's `immutable` belongs only on a URL that
  changes with its bytes, and it answers `/name.html` with a 307 to `/name`: a page,
  a redirect or a service-worker rule that knows one spelling must know both. Pull
  requests run the Cloudflare release journeys without deploying, with one full
  round on the phone map for each changed ground; play every selected round here
  first, on the real GPU (`node tools/check-release-rounds.mjs`, the rehearsal's
  `rounds` step: GitHub's software renderer has failed rounds on its own
  slowness); main deploys
  after them and checks the bookmarks and policy pages on the public site
  (`check-legacy-links.mjs --url`). A merge that changed no file since its pull
  request's passed run deploys without playing the journeys again (the run keeps
  an artifact named for the tree and the courses' base commit:
  `tools/release-journeys-evidence.mjs`); the checks on the live site still run.
- Use the existing camera clamp; do not add a second clamp or snap to terrain.
  Preserve snapped shadow bounds and the renderer's reversed-depth conventions.
  See [the tree LOD measurements](docs/tree-lod-plan.md) for the failure cases.
- Tree shadows must survive zooming out and turning: impostors cast sun-facing
  shadows, crowns cut theirs at the foliage atlas's full resolution, the shadow
  box grows past 1150 m as that box scaled, and out-of-view cells whose shadows
  reach the view keep their trees as impostors. Keep mesh and impostor shadows
  in agreement with `tools/check-tree-shadows.mjs`; see
  [tree shadows when zooming out](docs/tree-shadows-zoom.md).
- Cut every cutout through the MSAA samples (`msaa-coverage.mjs`): the mesh
  crowns' leaf cards as the impostors. A hard alpha test keeps or drops whole
  pixels, which MSAA does not smooth, so every crown's gaps and edges sparkled
  against the sky as the camera moved. The crowns' cut is centred on 0.5
  (`centredCoverageCut`) so a crown keeps its area, keeps the blend that leaves
  an opaque backdrop opaque (`coverOpaqueBackdrop`), and leaves the shadow
  pass its own cut. `?crowncoverage=0` is the before. See
  [the sparkling crowns](docs/tree-sparkle-2026-09-28.md).
- The sky draws after the opaque world (render order 0.5). Keep opaque world
  objects at order 0 and writing depth, and overlays at 1 and up;
  `sky-draw-order.test.mjs` checks every order in `main.js`. In instanced
  materials, three applies the instance matrix before `positionNode` and the
  fragment read `positionLocal`: use `positionGeometry` for a height up the
  template. Upload packed data textures directly, never through a 2D canvas.
  See [the visual fixes of 24 September](docs/visual-fixes-2026-09-24.md).
- Lighting is tuned per preset in `painted-world-palette.mjs`: shadows keep a
  sky-coloured share of the sun (the light's shadow node, so every receiver
  agrees), the haze and the sky's horizon band share the sun glow's lobe, and
  crowns bake their depth into vertex colours at load and glow at the edge
  against a low sun. Keep per-pixel work off crowns (reckon per vertex), and
  keep impostors in agreement with the meshes (`IMPOSTOR_BACK_EDGE`, and the
  bake's vertex colours). See [the lighting batch](docs/visual-lighting-2026-09-25.md).
- Sommar (`?ljus=sommar`) is the cloudless summer day, a ninth light beside
  Dag. A sky has no clouds only at cloud density 0 (coverage 0 alone still
  paints some), and a light without a `cloudShadow` casts none. Keep every
  other light's values when tuning it (`check-isolated.mjs` compares them with
  main's). See [the summer day](docs/visual-summer-2026-09-25.md).
- Vinter (`?ljus=vinter`) and Nu (`?ljus=nu`) join the nine (owner request,
  6 November). Winter is drawn from one uniform (`paintedSnow`, `snow.mjs`):
  - snow on the ground's finish, the conifers' crown tops (meshes and
    impostors alike), roofs and lakes, never the sea;
  - the broadleaves' crowns are not drawn, and their impostors are re-baked in
    place from the wood (`bakeImpostorAtlas` `into`/`bare`) at a frame after the
    boot, never inside a compile;
  - the grass, tussocks, bushes and lake life hide under it.

  Nu (`light-now.mjs`, pure) chooses one of the ten lights from the real sun
  (`solar.mjs`, shared with the map), the season and Open-Meteo's weather now.
  The weather is never read under `det=1` or webdriver. `?klocka=` and
  `V3D.setNuClock`/`setNuWeather` fix the moment and the sky. `?snow=0` is the
  before. The map keeps its own Vinter. See
  [the winter and Nu](docs/visual-winter-2026-11-06.md).
- A light may lay a glaze on the land (`glaze` in `painted-world-palette.mjs`):
  the aerial perspective's fog step gives a share of every fogged colour to the
  glaze's tint at its own brightness, and gives way over bright colours, so lamps
  keep theirs. The storm brings its gale into the visible air (`lightWind` in
  `one-wind.mjs`), never into the Kikaren's live reading. Keep the blue hour's
  sky brighter than its land. `?lights=before` is each audited light as it was.
  See [the nine lights](docs/visual-lights-2026-09-25.md).
- Trees take slow stand-scale colour washes from position (`stand-tint.mjs`),
  near and far. The ground finish reads each surface's `SHADE` gloss, and draws
  bunker lips and path edges from the exact class fields. The ground tint's
  alpha carries baked relief (`ground-relief.mjs`: horizon occlusion, crests,
  wood edges, 128 = open); its RGB is the ground's colour and stays unchanged
  unless the colour rules change. See [the landscape batch](docs/visual-landscape-2026-09-25.md).
- One air carries the wind (`one-wind.mjs`): the plants' sway, the sky's cloud
  drift and the cloud shadows follow the flags' target wind; reduced motion
  holds them still, while the flags keep answering the wind. Cloud shadows
  (`cloud-shadow.mjs`) take the sun away through its colour and its shadow node,
  keeping the sky-lit tint (sun x mix(tint, 1, shadow x cloud)); painted crowns
  and impostors take the same per-vertex share (`sunlit`) and dim as open ground
  does. Valley mist is part of the haze, per vertex (`aerial-perspective.mjs`).
  See [the air batch](docs/visual-air-2026-09-25.md).
- The water's colour lives in `water-shading.mjs` (its sheets' passes, depth
  and masks in `main.js`). The sun's road is its dabs at every distance
  (`water-road.mjs`), in the sun's colour, brightened toward grazing by
  Schlick's reflectance (never dimmed) and cut by the clouds' shadows only
  under a high sun. Do not trade the far dabs for a smooth glow again: past
  800 m they are steady, and the glow read as a smear. (That expectation in
  `nordic-water.mjs` is the `?waterroad=0` before; keep its `slopeSpread` in
  step with `water-normal-texture.mjs`.) Looked down on, the glint is a field of
  sparkles from the detail texture's glint mask, never one lit sheet: the dabs'
  window is wider than the ripples' tilt, so from above every pixel in it lit and
  lay on a lake as a milky blotch (`water-road.mjs` `glintAbove`, 30 November;
  `?glintabove=0`). Along the water, the road is untouched. The reflection takes the sky's own sun
  glow, mirrored more inside its lobe, and a lake's dark far-shore band, read
  off a calmer surface; sea sheets are drawn as open sea, without it. From
  above the body shows the ripples' relief, ruffled in a gusty patch and glassy
  in a calm one, and keeps in a cloud's shade the share level ground keeps
  (`water-above.mjs`, reckoned from the ground's own lights; keep it in step if
  they change). With the clouds' shadows drawn out along a low sun's light the
  body takes that shade at every angle; with round ones (`?cloudstretch=0`) only
  as the eye looks down, since round shadows seen along the water are bars. The
  road keeps its rule under long shadows too. Do not darken the calm
  patches from above; they read as more cloud shadows. The ripples, foam and
  calm/gusty patches drift with the one wind. See [the water batch](docs/visual-water-2026-09-25.md),
  [the water road pass](docs/visual-water-road-2026-09-25.md) and
  [the water from above](docs/visual-water-above-2026-09-25.md).
- The water ends where the ground rises out of it (owner request, 7 November;
  `water-reach.mjs`). Each lake is read off its uncarved ground at boot: its
  sheet's outline runs under the bank so the terrain draws the waterline, the
  sheet fades in over its first 2.5 m from that bank (`WATER_SHORE_FADE`), the
  strip the ring left dry is carved as water, and the near tint darkens the bank
  by height. The ring stays the hazard and every other reader's water; a reach
  never rises above the laser's own surface plus 8 cm, never floods water another
  sheet draws, and never lowers a bank. Since 5 December the traced outline bounds the
  drawn water (owner report: water on Upsala's and Veckefjärden's fairways and woods, a
  tail on Ängsö 15): it runs past the ring by at most the ring's own precision (a quarter
  of its local segment, 2-12 m: `band` in `WATER_REACH`) and never onto ground mapped dry
  (`waterDryGround`: played surfaces, scenery, car parks, buildings and ways), and where
  that cuts low ground the sheet ends on the cut, between the lattice's nodes. The level's
  fit still reads 32 m round, unbounded. Far lakes grow one mask cell under their
  banks, and Visby's coast one 32 m cell, masked by height. Puttom's lakes stand
  at the laser's surface plus the measured-water 6 cm (`LASER_PLATE_COURSES`).
  Since 8 November one rule stands every lake, pond and waterhole (`water-level.mjs`
  `shoreLevel`, the boot and the map's bake alike): the shore at which the water over
  the laser's ground covers its traced outline best, never below the laser's surface,
  a large flat measured lake within 10 cm of it, an outline that misses its basin at
  its own ground. Ditches and streams take water in their cut channels
  (`stream-water.mjs`; Tortuna's stay centrelines), at most half their mapped width
  plus 0.5 m from the line (`?ditchwidth=before`), and across a dry stretch of up to 12 m
  between two wet ones where its channel is still cut half the rule's depth and nothing
  crosses it (`bridgeMetres`, 15 December: Ängsö's creeks read as pools in a row;
  `?ditchgaps=1`). A level flat the laser found is no
  lake where most of it lies on mapped farmland, in both modes (`mappedFields`,
  `?fieldflats=0`; see [the water in both modes](docs/visual-water-modes-2026-12-05.md)),
  nor where most of it lies on the pack's mapped wetland (`mappedWetlands`, `?wetflats=0`,
  15 December: Mälaren's shore meadows at Ängsö were drawn as lakes with their alders in them).
  `tools/audit-water-levels.mjs`
  measures every course on the CPU. `?waterlevel=before` and `?ditches=0`; see
  [one way to stand the water](docs/visual-water-levels-2026-11-08.md).
  `?waterreach=0`, `?shorefade=0`, `?shoredamp=0` and `?waterlevel=before` are the
  befores. See [the water's shores](docs/visual-water-shores-2026-11-07.md).
  On a measured-only ground (Visby, Lidingö, Tortuna) the sheet stands just high enough
  over its level to cover the ground inside the outline that the game calls water
  (`measuredSheetLift` in `water-render-policy.mjs`, 6-30 cm, 5 December;
  `?measuredsheet=0`); keep display-only water rules out of `water-level.mjs`, whose
  rules the map's bake hashes. See [the water in both modes](docs/visual-water-modes-2026-12-05.md).
  Inside Visby's mapped window the sea has its own shore field (`coastal-water.mjs` `SEA_SHORE`,
  27 November): the laser's sea plate is masked past a 4.5 m strip, so the water's reflection finds no
  ground under the sheet (it drew 32 m squares), and the sheet fades in over 3 m from the mapped shore
  over a damp bank instead of cutting the laser's 1 m step as a sawtooth. `?seashore=0` is the before;
  see [the sea's own shore](docs/visual-sea-shore-2026-11-27.md).
- Where lakes meet (17 December, owner report from Bro Hof's 15th): a lake's dry bank never covers another lake's
  water (`?reachoverlap=0`), a strip of up to 16 m between two flats at a height between their levels is that lake
  (laser strips read one lake a few centimetres apart; `?flatseams=0`), a lake too large for its reach keeps its ring
  at its shore for its bed as for its sheet (`?coarseshore=0`), and a lake's straight cut at the window is not its
  shore (`?clippedshore=0`). See [where lakes meet](docs/visual-water-meeting-2026-12-17.md).
- The glow's threshold is per preset (`glow.mjs`). A low sun's sits just above
  its broad sky, cloud and haze paint (`skyPaintCeiling`), so none of that
  glows. Toward the sun the clouds' thick centres shine past it in the sun
  glow's colour (`painted-sky.mjs`, `skyCloudGlow`), only where there is a glow
  (high quality, before any runtime drop). When a preset's sky colours change,
  keep its threshold above that paint and re-solve its shine (`glow.test.mjs`
  holds both). See [the glow batch](docs/visual-glow-2026-09-25.md).
- The painted sky lights its clouds by the sun (`painted-sky.mjs` `sunLit`, at
  each light's `skyCloudSun` share): tops and sunward flanks take the lit paint,
  bases and far flanks the light's `skyCloudBase`, and toward the sun a lining
  lies inside each cloud's edge. Near the sun they keep their lit paint, so the
  glow's shine still crosses its threshold, and no cloud is ever brighter than
  its lit paint. A low sun draws the clouds' shadows out along its light
  (`cloud-shadow.mjs` `stretch`, 3.5 times at golden hour) over each light's
  own cover. The pattern takes the air's drift in its own frame and wraps it
  there, so the air must not wrap a stretched drift (`period` is Infinity;
  `one-wind.mjs` leaves an unbounded period unwrapped, since 0 x Infinity is NaN).
  Keep the tests' CPU reading of the pattern in step with the shader's.
  `?cloudlight=0` and `?cloudstretch=0` are the befores. See [the clouds batch](docs/visual-clouds-2026-09-26.md).
- The ground's class edges are measured across each edge
  (`ground-material-core.mjs`): the width is `fwidth` of each class's own field,
  never wider than the whole footprint nor `EDGE_REACH_METRES` (3 m, inside the
  fields' 4 m reach). So no class lends its colour to ground past its field's
  reach, and the contact line, bank, rake, lip and path edges fade by the same
  pixel. The mowing passes fade out before their lateral byte's 31.75 m. Hard
  ground (paths, roads, gravel, soil, rock, mud) stands at 0 mm under the
  contact line and takes no turf finish. The ground cover (`ground-cover.mjs`):
  - blades are lit by `seenBladeNormal()`, their tilt up and their facing turned
    to the seen side, so keep their normals on the front face;
  - every cover population receives shadows;
  - colours read the detail texture at `COVER_TUNED_SHARE` and take the rough's
    grass strength and autumn;
  - stones and bushes sit on the lowest ground under their rim;
  - reeds stand at the first lake's level by any water, as before, and also
    where the ground lies at a lake's or pond's own level beside it
    (`reedWaterAt`); that rule moves plantings, so change it only with a re-bake.
    No reed stands in sand: bunkers, open sand and waste areas (`?reedsand=0`), nor on a
    mapped field, which lies at its water's level only because it is ploughed to the bank
    (`?reedfields=0`; a mapped bed keeps its reeds).

  `?groundedges=0`, `?stripereach=0`, `?hardground=0`, `?coverlight=0`,
  `?covershadow=0`, `?covercolour=0` and `?coverseat=0` are drawn befores;
  `?reedlakes=0` plants live. See [the ground batch](docs/visual-ground-2026-09-26.md).
- The ground reads the detail texture four times a pixel: the class-SDF ground's
  shared taps (`ground-material-core.mjs`) serve the range's wobble, a pass's
  wander, the clumps and the finish's three blotches (`paintedGround` takes
  them as `taps`). Add a detail read to one of those taps' channels before
  adding a tap. Every class but the rough's paint takes the clumps at its
  `SHADE` bump (a fairway about 2.5%), and mown turf 2.5 times the broad blotch,
  centred on its channel's mean (`DETAIL_BROAD_MEAN`), so its tone holds.
  - Tees are scarred where the near clumps crest highest.
  - The ground 1-4 m round greens and tees (the mow-ring field) is worn paler
    in patches where the clumps are thinnest.
  - Sheltered ground (the baked relief) lies damp at each light's
    `GROUND_WETNESS` (storm 1, mist 0.6).
  - Rock, soil and mud mottle in soft blotches (the far tap about
    `DETAIL_CLUMP_MEAN`), and their drawn edges fray with the clumps; the
    ball's lie keeps the mapped line. Keep speckle off bare ground: the
    clumps' 0.4 m half read as noise.

  `?turfgrain=0`, `?groundwear=0` and `?bareground=0` are drawn befores. See
  [the turf batch](docs/visual-turf-2026-09-26.md).
- The grass round the ball (`near-grass.mjs`) grows blades round the eye in
  every low view, in one instanced draw of nested rings; each ring thins to a
  quarter at its edge, where the next ring's density takes over. What grows,
  and how tall, comes from the ground's exact class fields (a little over each
  cut; nothing on greens, sand, paths, hard ground, the forest floor, the shore
  or water, with `wetAt`'s 0.3 m margin). A blade takes its root's colour
  through the ground's own functions and terms (`groundClassColour`,
  `groundTintColour`, `applyGroundRelief`, the clumps, grain, damp, blotches
  and gloss): keep them in step when the ground's colour rules change. Its
  ground grid round the eye wraps toroidally; keep its indices exact (integer
  division, a remainder brought back into range), since a float floor left a
  two-metre strip bare every 94 m. It fades out at 330 blade lengths, hides
  above 40 m and sways on the one wind. `?neargrass=0` is the drawn before.
  See [the grass round the ball](docs/visual-near-grass-2026-09-26.md).
- Walls darken at their foot where they meet the ground (`building-paint.mjs`):
  each vertex carries the visible ground's height under it (`aGround`, stamped
  at load), and the shader scales the material's own colour, walls only. The
  batch takes the full foot, and its gable and hip slopes a baked ridge (cut
  where the band begins, the gable ends at the same points). The Blender models
  take a lighter, lower foot through `groundModel`, which keeps their colours,
  leaves self-painting materials alone and gives shared geometry its own copy.
  Stamp a new building mesh the same way. See [the buildings batch](docs/visual-buildings-2026-09-25.md).
- Every course's houses, in their own extract (a surroundings record's `inner` box,
  else the whole pack), are drawn with the house kit (`house-kit.mjs`, owner request,
  8 November; Johannesberg since 9 November).
  Each footprint gets a shell in the batch: a plinth, a thick roof with eaves,
  barge boards and gutters, and a cross gable on an L. The Blender-modelled
  parts are instanced on its walls (`tools/blender-props/house_kit.py`, published
  by `publish-house-kit.mjs`; one draw per part and channel; tint and ground per
  instance, never an instance colour, which would tint the snow).
  - Roofs take Lantmäteriet's orthophoto colour
    (`geobuild/facilities/roof-colours.py`, CC BY 4.0, eased by `roofAlbedo`),
    tied to each footprint by `ringCheck`. The player imports only the compact
    `[index, ringCheck, colour]` file; the review record lives in
    `geobuild/facilities/roof-colours/`.
  - Walls keep the palette: an orthophoto cannot see them.
  - Within `PARTS_REACH` (800 m of a hole line, as the trees' bands measure)
    a house takes every part as modelled; further out, and on every house at low
    quality, its windows and doors are the kit's flat plates (`FAR_PART`). Never a
    distance ladder. A porch or canopy gives way to a measured trunk in its strip
    (`clearOfTrees`).
  - A course opts in with `houseKit` and `roofColours` on its scenery module
    (`roof-colours.py --course <slug>`: the pack's own frame, the ground's flights
    from its discovery records, one registration shift per course).
  - A pack that calls every building `house` (`genericHouseTag`) is typed by
    size, shape (a barn is deep) and land use.
  - A mapped-only ground (Upsala) takes no porch, balcony, chimney or canopy
    (`MAPPED_ONLY_LEAVES`); a church keeps the batch's drawing.
  - Where the kit guesses wrong, a course states the building
    (`houseKitBuildings` by id: type, storeys, colours, wings traced off the
    orthophoto, an entrance, verandas) and it is drawn from its wings as a display
    revision; Norrfällsviken's hotel is the first.
  - A block of flats stands among blocks of flats (owner report, 8 November: none
    near Veckefjärden): unless tagged as flats, a residential footprint is a block
    only with another would-be block within `BLOCK_COMPANY` (90 m). A wall jog
    under `HOUSE_KIT.jog` (2.4 m) is straightened so the house keeps a pitched roof.
  - `?houses=before`, `?roofs=palette` and `?houseparts=all` are the befores.

  See [the houses](docs/visual-houses-2026-11-08.md).

- Three techniques come from serenity-blocks (same three/TSL stack): the sun's
  shadow is read through a fixed grid of compares (`sun-shadow.mjs`, nine taps
  high, four low, spaced to the Vogel disc's second moment), since three's
  noise-turned PCF leaves grain without TAA; the haze's depth is per channel
  (`aerial-perspective.mjs` `SPECTRAL_HAZE`, red 0.7, green 1, blue 1.45), green
  as tuned, offsets per vertex, mist grey, and the water's far shore takes the
  same haze; and pollen and down drift on the one air round the eye
  (`air-motes.mjs`, render order 3, held still under reduced motion, each
  light's air in `AIR_MOTES.presets`); and god rays through the trees
  (`god-rays.mjs`, three's GodraysNode on the scene pass's depth and the sun's
  shadow map, high quality only): forward scatter from each pixel's own ray,
  cut past 45-85% of the shadow box's half-width to the sun's glow, each light's
  strength in `GOD_RAYS.presets` (none in storm, mist, blue hour, and then not
  run), joined to the output only once the shadow map exists. `?shadowgrid=0`,
  `?hazespectrum=0` and `?godrays=0` are the befores. The motes are off since
  3 November (owner request: no particles); `?airmotes=1` draws them. In TSL never multiply a node by a JavaScript
  number with `*` (it compiles to `NaN` and blanks the WebGPU frame); prove a
  new shader in an isolated scene on both backends. See
  [the serenity ports](docs/visual-serenity-ports-2026-11-02.md).

- On the owner's RTX 5080 (2–3 November; see [the night on the RTX 5080](docs/visual-night-2026-11-02.md)):
  - **One compileAsync at a time.** r187 keeps a call's progress in the
    renderer's one `_precompilationState`. The opening scene compiles in a
    single call (`prepare-opening-gpu.mjs`); two calls in flight broke every
    WebGPU boot.
  - **Vertex outputs ≤ 15.** WebGPU allows 16, so pack varyings into `vec4`s
    (the impostor's frames and UVs, the blades' wind sheen in their blotch
    varying). `tools/check-gpu-clean-boot.mjs` boots every course on both
    backends (`--quality hi|lo`) and fails on any console error or a vertex
    stage over 15.
  - **WebGL2 compile and disposal.** `webgl-compile-guard.mjs` keeps a
    pipeline destroyed mid-compile from hanging `compileAsync`. A grown-out
    terrain batch is disposed `RETIRE_TICKS` later, never at once.
  - **Frame cap.** At most 60 renders a second (`frame-pacer.mjs`, the menu's
    Bildfrekvens). `?fps=0` lifts it, `det=1` stays uncapped and timing tools
    pass `fps=0`.
  - **The painted canopy** (`ghibli-foliage-material.mjs` `CANOPY`,
    `crown-puffs.mjs`), on the painted catalogues only (`?treeset=v1`):
    - banded crown tones whose edges, never the colour, move with openness,
      clumps and tree;
    - puff normals baked at load, which the impostor bake inherits;
    - `softLift` keeps the overcast lights' crowns dark.
    The bands are reckoned per pixel on meshes from per-vertex noise: per
    vertex, a few hero pine and spruce vertices came out unbounded toward a
    low sun and the glow drew them as green orbs in the trees (3 November).
    `?canopy=0`, `?puffs=0` and `?canopybands=vertex` are the befores.
  - **Painted props** come from rebuildable `tools/blender-props/*.py` scripts
    run through the Blender MCP. Each is a hash-named GLB in `models/props/`
    with its JSON record, loaded by `loadPaintedProp` with the authored
    buildings' checks and drawn as two instanced meshes with a tinted body.
    `?props=0` is the boxes. Swans (`swans.mjs`) glide closed-form loops
    planned from the water outlines, inset off the shore and over open water;
    they cast no shadow, since the sun's map is redrawn on demand.
  - **More befores:** `?sandbowl=0`, `?windsheen=0`, `?waterbank=0`,
    `?cirrus=0`, `?birds=0`, `?butterflies=0`, `?leafflutter=0`,
    `?covershapes=0`, `?teemarkers=before`, `?labelcap=0`, `?camarc=0`,
    `?leaves=0`, `?rain=0`, `?swans=0`, `?herons=0`, `?lilies=0`,
    `?estateflags=0` (a campus's flagpole flags as the still rectangles, not
    the pins' cloth; `standing-flags.mjs`, 19 December) and
    `?lakemist=0` (the lakes' own sheets, merged, as three mist layers at
    order 7). The meadow flowers are off since 3 November (owner: they do not
    fit the environments); `?flowers=1` draws them.
  - **Contact shadows** (`contact-ao.mjs`): three's GTAO on the scene pass's
    depth (r187 reads the reversed buffer; normals rebuilt from depth), at half
    resolution, box-blurred, and only past a contact threshold so flat walls
    and lawns stay clean. Joined to the colour before the bloom and the god
    rays add theirs; high quality only. `?ao=0` is the before.
    `?tonecurve=filmic` is an opt-in A/B.
  - **The tour turf** (3 November, owner request: grass like EA Sports PGA
    Tour 2K25; see [the tour turf](docs/visual-turf-tour-2026-11-03.md)):
    `turf-detail.mjs` makes a seeded, tileable blade, pebble and grain texture
    at load; `turf-look.mjs` lays each class's channel over its colour, the
    mown blades along each hole's mowing, and bumps the terrain normal by it,
    faded by the pixel's footprint. Stripes are stronger and swap with where
    you stand. One per-class tour grade (`TURF_LOOK.grade`) is taken by both
    the ground and the blades round the ball: keep them in step. The rough's
    blades are finer and denser at high quality, and tussocks are clumps of
    fine blades. `?turf=painted` is the whole before.
  - **The rough's grass** (3 November, owner request: dense, no triangles,
    no noise; after research into AAA grass, chiefly Ghost of Tsushima's GDC
    2021 talk): the blades round the ball are curved, tapered strips grown in
    Voronoi clumps (`NEAR_GRASS_TOUR`: per-clump height, lean, dryness and
    tone, blades pulled toward the clump), turned toward the eye when seen
    edge-on, rounded across their width, and wider in each outer ring (fewer
    but wider, so none is sub-pixel). The grain's screen-derivative bump is off
    (`?turfbump=1`; it was 6x the ground's aliasing). The Blender grass cards
    and shell mat (`grass-cards.mjs`, `grass-shells.mjs`) are kept behind
    `?grasscards=1` and `?grassmat=1`: both alias (alpha cut), and cards read
    as crosses from above. Measure aliasing as 1080p against a 4K render scaled
    down (`tools/goldens/gfx/alias.mjs`, local).
  - **Temporal AA** (`temporal-aa.mjs`, 3 November): three's TRAANode in place
    of the scene pass's MSAA at high quality, then AMD's RCAS sharpen
    (`SharpenNode`, `?sharpen=0..2`). The velocity MRT is the WORLD-STATIC one
    (each pixel's world position through this and the last frame's
    unjittered view-projection), since three's own reads the raw geometry
    position and is wrong for everything placed in a shader (terrain tiles,
    grass rings, impostors); objects moved by their matrices (the swans) take
    three's `velocity` through their `mrtNode`. Update the matrices once a
    frame before the pipeline (`renderActivePipeline`). Low quality, phones
    and `det=1` keep MSAA; `?aa=traa` forces it, `?aa=msaa` is the before.
    It needs MSAA off (three), and a per-material velocity output can push a
    fragment stage past 16 inputs (the first trial crashed the blades): keep
    the velocity in the MRT, not in the materials.
  - **Water from above** (3 November): ring terrain tiles are quantised from
    their own lowest height, which over a lake is the water surface, so the
    bed carve must re-base a tile below its floor (`carveDecodedTerrainTile`,
    used by the ring path now as by the fixed frontier) or the bed stays a hand
    under the sheet and the lake reads as brown silt from above. The CPU
    sampler is rebuilt after carving.
  - **Water that mirrors its shores** (3 November; see [the water
    reflections](docs/visual-water-reflections-2026-11-03.md)): the water's own
    material marches its reflected ray through a copy of the opaque world's
    depth and reads the trees, banks and hills it finds
    (`water-reflection.mjs`). The copy is gated to the scene pass's
    single-sample target, so it runs only with the temporal AA; MSAA, `det=1`
    and the runtime drop keep the before. What it finds replaces the painted
    sky's reflection by its weight, under 40% of the sky's sun glow, and the
    sun's road is still added last. The copy splits the scene's render pass, so
    `V3D.gpuTime` under-reads with it on: time it by frame intervals.
    `?waterreflect=0` is the before.
  - **Realistic trees** (3 November, the default since the 4th; `?treeset=v1`
    is the painted before; see [the
    realistic trees](docs/visual-trees-realistic-2026-11-03.md)): the five
    species grown in Blender (`tools/blender-tree-study/realistic/`, its own
    scene `BanvyTreesV2`, data API only), three variants a species, crowns of
    leaf clusters (puffs of sprig cards; the spruce's sprays laid along its
    branches), every variant fitted to the painted template's height and
    radius, at about the painted hero budget. The crowns read the atlas's own
    leaf colours without the painted bands, and the impostor bake cuts their
    mask at mip 0, as the mesh shadow does, in 128 px frames. Rebuild the meshes
    by running `realistic_trees.py` through the MCP, then `pack_catalogue.mjs`.
    The sprigs are modelled in 3D and rendered on the CPU (`sprig_atlas.py`,
    `pack_sprigs.mjs`) into colour and normal/light-through atlases, and the
    crowns light each leaf by its own normal (`leafNormal`, a screen-derivative
    frame; `?leafnormals=0`), and the bark the same way (`bark_atlas.py`,
    `pack_bark.mjs`, UVs on the trunks, `barkSurface`; `?bark=0`). The tree
    harnesses take `--treeset v1` for the before. The two catalogues plant the
    same trees, so `treeset` is display-only for the prepared data.
    - **Visby's coastal pine is the martall** (owner request, 30 November: "the
      martall is iconic on Visby"): `martall.py`, `martall_sprigs.py` and
      `pack_martall.mjs`, drawn from the coastal entry of
      `data/scots-pine-assets.mjs` (outside the hashed folders, so no bake).
      Three habits after the club's photographs 465 and 567 and the owner's
      references (wind-leaning, many-stemmed, serpentine): snaking trunks,
      elbowed level limbs bare and orange on their inner half, grey dead twigs,
      and dense needle pads in tiers. They keep the September boxes, seeds and
      `tall` palette (the darker palette was declined then), each crown's six
      faces and each tier's triangles (`scots-pine-assets.test.mjs`).
      `realistic-visby.json` (`kust`, `pack_coastal.mjs`) stays the catalogue
      the placements and `?treeArt=0` read; `pack_scots_pine.mjs` packs the
      inland pine only. Visby's measured pines are drawn at about 0.45 of the
      box's width to height, so judge a change in the player, not in Blender.
      Each habit also grows as two more trees (`RECIPES`, owner request the
      same day): the library's coastal list holds nine forms, the further ones
      naming the `habit` whose box, placement and fallback they share, and
      `loadGhibliTrees` draws a library's further forms of any species.
      `?martallforms=3` is the before. Its proof is
      `check-tree-shadows --course visby --species 1 --woodland` (species 0 is
      the spruce), each `--variant` 0-8; rerun
      `bake-map-trees.mjs --only visby` after it. See
      [the martall](docs/visual-martall-2026-11-30.md). The tree builds need
      no open scene: they run in `blender --background --factory-startup`.
    - **The woodland trees and all-species CC0 PBR barks** (owner request,
      30 November–1 December): all five player species (`tall`/martall, `gran`,
      `bjork`, `ek`, `al`) share CC0 1.0 photogrammetry PBR barks
      (`bark_pbr.py`, `publish_bark.mjs`, provenance in
      `docs/graphics/visby-martall-2026-11-30/sources.json`): Poly Haven
      `pine_bark` (`tall`), ambientCG `Bark014` (`gran`), TextureCan `Wood 0027`
      + ambientCG `Bark004` dark foot (`bjork`; `barkSurface` `footMask`,
      `BARK_FOOT`; any species may carry `bark.foot`), Poly Haven
      `bark_willow_02` (`ek`), and ambientCG `Bark002` (`al`), with root-flare
      UV scaling fixed and 4-lobe root buttresses. The inland pine
      (`scots_pine.py`) pairs organic multi-leader orange upper boles and blunt
      dead snags with two-role `martall_sprigs.py <work> inland` needle cushions
      (separate tufts on 1.85 m cards mip into round leaves). The silver birch
      (`weeping_birch`, `woodland_trees.py`) has seamless arched white limbs,
      double-serrated ovate-deltoid 2-role foliage cards (`woodland_sprigs.py`),
      the catalogue's ceiling (`BIRCH_TRIS`, then 6,500 and 2,552) spent on leaves,
      and fresh green `REALISTIC_FOLIAGE.bjork`. Norway spruce (`spruce`) adds
      its own 2-role bottle-brush + weeping sprig atlas in `woodland-sprigs.mjs`
      (with 512 px `lowAtlas`) across three Nordic forms (forest skirt,
      clear-bole with dead stubs, weeping *slokgran*). Pasture oak (`oak`) and
      black alder (`alder`) add dedicated wave-lobed oak rosette and notched
      alder sprig atlases, continuous Catmull-Rom limbs, riparian multi-stem
      alder forms, harmonized `REALISTIC_FOLIAGE` palettes, and tuned
      `REALISTIC_BARK.reliefBy`.
    - **Smoother, deeper trees** (owner request, 2 December; see
      [the trees of 2 December](docs/visual-trees-2026-12-02.md)):
      - **Budgets.** Hero 12,000 and Full 3,000 triangles a tree (the
        catalogues' `budgets`; they were 6,500 and 2,552), spent on rounder
        wood (collars, more rings and sides) and on cambered six-vertex cards.
        The packers hold every form to the budget; the pine tests hold each
        tier to its form's own count and Full under half of Hero.
      - **Leaf outlines are a distance field** (`leaf-contour.mjs`, in
        `pack_sprigs.mjs`, so every species' atlas): the alpha is the signed
        distance to the render's own 0.5 contour, 4 texels either side. The cut
        keeps its area, and stays a smooth curve however close a leaf is seen;
        as coverage it stepped along the texel grid. `--coverage` packs the
        before. Bleed and the leaf mean are taken from the render's alpha,
        before the field replaces it.
      - **The sun through a crown** (`crown-depth.mjs` `CROWN_SUN`,
        `bakeCrownSun`; `?crownsun=0`): crowns are unlit materials, so a bough
        under another bough was as bright as the one above it. The crown-depth
        sweeps also fit, per vertex, the light reaching it from each side
        (`aCrownSun`: mean, what the sun's height adds, what its reach along the
        normal's level heading adds); the crown reads it toward the sun per
        vertex, shades what stands in the crown's own shadow and gives the lit
        boughs what the shaded ones lose. The extinction is scaled to one optical
        depth a crown (`CROWN_SUN.depth`), or a 12,000-triangle crown reads as
        solid. Impostors carry the crown's mean fit with their baked normal
        (`CROWN_SUN_FITS` in `main.js`), so the hand-over is as close as before.
        The fit shares the UVs' vertex buffer: under the temporal AA an instanced
        crown already binds all eight WebGPU allows. Its share rides to the pixel
        in the noise's varying; a crown stands at 14 of 15 vertex outputs.
      - **An airy crown's far shadow** (`IMPOSTOR_FAR_SHADOW` in
        `tree-impostor.mjs`): past a metre a shadow texel the realistic
        impostors' shadow cut eases down by 0.09, or the finer cards' crowns
        (the alder, the martall) kept as little as 0.44 of their shadow in the
        sun's widest boxes. Under a metre, every box the mesh-against-impostor
        gate reads, it is as it was.
      - **A look at every form.** `studio_dump.mjs` and `studio_render.py`
        (beside the tree builders) draw every form of a checkout's trees in a
        row, for a build and for its before. They show shapes; judge the look in
        the player, on matched cameras.
      - **Look at the wood from under the crown** (`studio_render.py --wood
        --under`). The rewritten oak passed every whole-tree picture with boughs
        half a metre through running level at two metres, each a blade ending in
        a thorn; the owner found it standing under the tree. A limb takes
        `limb_radii` (girth held, a blunt end in the leaves), never a straight
        taper to a point, and no broadleaf carries wood below 3.3 m more than
        1.5 m from its stem (`realistic-trees.test.mjs`).
    - **The spruce's crest** (`crest` in `realistic_trees.py`, 4 November): the
      stem narrows to a point, the top limbs sweep up, the sprays shrink toward
      the tip and upright shoots stand round the leader. Ended at a third of its
      width the stem stood above the foliage as a sawn-off pole.
  - **Trees culled on the GPU, `?treecull=gpu`** (3 November; opt-in until
    measured; see [the GPU tree cull](docs/tree-gpu-cull-2026-11-03.md)):
    - A compute pass per hero tier frustum-culls each drawn tree into a copy
      drawn by indirect draws (`tree-gpu-cull.mjs`).
    - The tier's own meshes draw the shadows, on a layer only the sun's shadow
      camera sees.
    - Its instance buffers are storage buffers, and keep their class when the
      tier grows.
  - **The grass grown on the GPU** (3 November; see [the GPU
    grass](docs/visual-gpu-grass-2026-11-03.md)):
    - On WebGPU at high quality, a compute pass grows the blades on nested
      world-anchored rings round the eye, culls them, colours them from the
      ground's own functions and appends the survivors by an atomic counter.
    - Two indirect draws (Bézier strips, four and two segments) draw them
      (`gpu-grass.mjs`), with the rough real out to about 60 m.
    - A compute dispatch has no camera: pass the eye in a uniform, never
      `cameraPosition`.
    - The rings (`near-grass.mjs`) stay unchanged for WebGL2, low quality and
      phones. `?grass=rings` is the before; `?grassmown=0` drops the short
      mown blades, the main source of flicker.
    - About 0.2 ms against the rings' 1 ms.
  - **Power lines** (3 November): towers are a Blender-built lattice pylon
    (`tools/blender-props/pylon.py`, `PYLON_ASSET`, its three phases on its
    insulators), crossarms turned square to the line, wires and lift cables
    as ribbons of their real width faded by coverage below a pixel
    (`wires.mjs`). Course lines run to the far ring, not a fixed box.
    `?power=before` and `?wires=lines` are the befores. Blender scripts must
    build in their own scene with the data API: the shared file holds other
    work, and `clear()` in `parked_car.py` deletes every mesh in it.
  - **Draped surfaces at a distance** (3 November): roads, paths, tracks,
    lots and ballast (`nudged()` in `main.js`) move their DEPTH, never their
    pixels, toward the eye by the terrain's error allowance there
    (`drape-depth.mjs`: 6 px of height, by how steeply the eye looks down,
    beyond 60-200 m, at most 6% of the distance), through `vertexNode`, so
    lighting, shadows, fog and the TAA's reprojection keep the true position.
    Without it the coarser far terrain buried the roads. `?drape=before`.
  - **Graphics review on the GPU.** Use `tools/gfx-gallery.mjs` (1080p,
    vsync-locked, GPU ms from timestamp queries; `--lights`, `--compare`).
  - **LF line endings.** This checkout sets `core.autocrlf=false` so the
    working tree is LF, as the source-text tests and the source revision
    hash expect.

## Build and focused checks

Use Node 22+ and the locked dependencies. Run commands from the repository root:

```sh
pnpm install --frozen-lockfile
pnpm --filter @banvy/golf build
node tools/lint-app.mjs
pnpm exec vitest run apps/golf
node packages/course-v2/check-app-build.mjs
pnpm check:course-workflow
```

Run `pnpm test` for the complete Vitest and Node suite, plus the relevant course,
source or browser checks for the change. Link/deployment changes use
`tools/check-legacy-links.mjs`, `tools/check-links.mjs` and
`tools/check-basepath.mjs`; these cover different boundaries.

Keep useful source records and review evidence. Reproducible builds and local
reports belong in their ignored output directories. Do not rewrite repository
history as part of ordinary cleanup. In a shared checkout, inspect existing
changes and stage only paths belonging to your task.
