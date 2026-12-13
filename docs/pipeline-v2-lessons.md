# What building the courses taught (pipeline v2)

The lessons behind [the pipeline](pipeline-v2.md), kept apart from it so that the path stays short. Read the review
first: it says where the time went and what is still heavier than it earns. Then the lessons, which are in the
order they were learnt; each names the ground that taught it.

## The review of 27 November 2026

After Bro Hof (24 November), Tjusta (26 November) and a night on which six sessions improved six grounds at
once, the owner asked what had been learnt, and for a pipeline that makes a course accurately without being more
than it needs to be. The nine sessions' transcripts were read for what was run, how often and for how long.

**Where the time went** (minutes that could be timed; work sent to the background is undercounted):

| What | Runs | Minutes | What it bought |
| --- | --- | --- | --- |
| `gh`: opening pull requests and waiting for their pipelines | 110 | 258 | nothing to cut: a pull request's checks take 4 minutes, the Cloudflare deploy on main 10 to 16 |
| The GPU pass and single bakes | 66 | 180 | every course baked again each time main moved under an engine change |
| The six stages | 18 | 87 | at Tjusta one stage, the automatic trees, is 34.5 of 35.1 minutes |
| Tracing | 71 | 80 | the loop that makes a course right |
| Pictures on the GPU and in the browser | 130 | 68 | every fault that was found late was found here |
| Ring sheets, and 11 blind looks by an agent | 46 | 33 | the looks, taken whole each time an outline moved |

**What found the faults.** The owner, playing and looking: five of that night's six tasks began with something
the owner had seen, told in a sentence, twice with a screenshot. Pictures. The card's lengths against the tees. A third and a fourth photo year. The terrain under
the decks. The blind second look, for decks and for what was built after the laser. The sand audit, for rings
drawn by hand. What found nothing is under "heavier than it earns" below.

**What was changed that day,** each with its test:

1. The six stages watch the modules they import (71 files, where they watched 1,038).
2. A look is kept ring by ring and photo by photo; a trace again asks for a look at the rings that moved, and the
   answers given to a second reviewer's doubts stay with their rings.
3. `course-rebuild.mjs` runs from the ground's card, so it serves the tracing loop of a new ground and the looks
   and follow-up steps of the eight grounds with their own builders; it pins the roof colours after a promotion.
   The second, unused plan of the same steps (`production.mjs --bake-promoted`) is gone.
4. The GPU pass takes a free port by itself.
5. A new ground's canopy rasters are bound to its finest tiles.

A second round the same day asked what a new club still costs. Tjusta took some fifteen hours of work: six on its
outlines and on teaching the tracer what its ground needed (tan sand, fairways from the holes' lines, a routing
from guide plates: learnt once), then registration, bakes and merging. Its session wrote 37 scripts outside the
repository, as Bro Hof's had; one of them pasted the card's rows into ten files by anchor strings. So:

6. `ground-card.mjs --apply` adds a ground's rows to every table it is missing from, at the table's end, and
   never changes one that is there.
7. `tools/course-rehearsal.mjs` is the rehearsal as one command, about two minutes, with the four things each
   session met again built in; a test holds its steps to the workflow files.
8. One layer builder for every ground (`packages/course-geo/mapping/build-layers.py`). Bro Hof's and Tjusta's
   were copies of 250 lines that had drifted apart; the one gives both grounds' three layer files byte for byte.
9. The first pictures name where to stand to see the practice ground, which no hole's view shows.

And, on the owner's word the same day, the two that needed an engine change and a bake of every course, done as
one change with one bake:

10. **Each course's prepared data answers to a source revision of its own** (`tools/course-source-revision.mjs`).
    It was one hash of 364 files for every course. Of those the player loads 219 for every course, some seventy
    only through one ground's own scenery module or terrain contract, and 98 never. A course's revision is the
    219, its ground's own, and its rows in the four tables that list the grounds. So a new ground changes no
    other course's revision, a colour changed in one ground's module bakes that ground, and a tree compiler
    bakes nothing. The build holds the reading to the bundler's own graph; on its first run that caught one
    ground's contract, which names its course as JSON does.
11. **The tree stage marks the crowns that became records in one pass a campaign**: Tjusta's stage, 27.1
    minutes, is 7.8 with the same bytes.

**What is still heavier than it earns.** Each of these is the owner's to decide, and none was done:

1. **The release review has never been passed, and cannot be.** Twelve grounds hold 168 release gates, all
   pending, and 1,764 verdicts by hole and category, all unknown; no ground has a set of timings. One of the 14
   gates is independent survey control, which will not exist. Its fingerprint of a candidate holds every file of
   the app on the eight grounds that were adopted, so any commit voids it. Both new grounds came in on the owner's recorded
   acceptance, which is read once, when the ground first merges. What is real is the walkthrough with its faults
   and the owner's word. Proposed: make those two the release, keep the checks of structure, sources and every
   byte, and retire the per-hole review records, the page that fills them and the half of `release.mjs` that
   reads them.
2. Done the same day: see 10 above. (A new ground, and any edit to one ground's scenery module, baked every course.)
3. **A ground's facts are still written twice.** The card now adds its rows to the tables, but a fact changed
   later is changed in both. Proposed: the build tools read the card, and the start menu's tables are generated
   from the cards into one file.
4. **Eight grounds have no one command.** A republish with an own builder is a chain typed by hand (a dozen steps
   at Veckefjärden). Proposed: each such ground's card lists its builder's commands, and `course-rebuild.mjs`
   runs them between `review` and `roofs`.
5. Done the same day: see 11 above. (The tree stage scanned its whole raster once for every tree: 9,184 records at
   Tjusta, each a pass over 268 million cells, 72% of the stage.)
6. **Tjusta's canopy** covers the 16 km ground. Rebuilt bound to the core at its tree sitting, its cache falls
   from 16 GB to 1, and what is left of its tree stage (the passes that go with the number of cells) should fall
   to about a sixteenth (not measured).
7. **Tools built ahead of their use:** the owner's review page (never opened by the owner, who reviews by playing)
   and `rounds-evidence.mjs` (run on made-up shots only). Keep the second only if the extract will be made.
8. **A new ground still copies some 500 lines of another ground's scripts.** After the layer builder these are
   left, each a copy with names changed: `acquire-water-breaklines.mjs` (100 lines, 31 differing, its clip box the
   ground's own core), `run-ortho-intake.mjs`, the build's `course.node-test.mjs` (150 lines) and the helpers at
   the head of `make-decisions.mjs` (a deck, a ring, an oval). Proposed: share each as the layer builder was
   shared, proving it on the grounds that have it.
9. **A new ground's frame is three modules of derived numbers** (its lattice, its rings, its runtime contract:
   85 lines) and four registry rows, all following from its centre and its names. Proposed: a scaffold that
   writes them, proved by writing Tjusta's and Bro Hof's again. They are engine code, so they come with the
   bake a new ground brings anyway, until item 2.
10. **A new ground starts from Bro Hof's tracing defaults and meets Tjusta's faults again.** The switches that
    cured them are opt-in. Proposed: a starting `trace-config.json` with them on, each with when to turn it off.
11. **The Cloudflare journeys have no runner on Windows.** Each session started the Worker by hand. Proposed: a
    Node runner beside the shell script, and a step in the rehearsal.
    Done for the full rounds on 13 December 2026 (`tools/check-release-rounds.mjs`, the rehearsal's `rounds`
    step); the short journeys are still the shell script.

## Lessons kept

- **The photo is the truth for outlines, the laser for heights.** Four bands at 0.16 m traced Bro Hof's greens to a
  0.64 m mean of the best independent outline. OSM is a seed, not a measurement.
- **Card lengths check the tees; they do not move them.** 152 of Bro Hof's 162 marks fall within 5 m of the card.
  The rest are written down.
- **A tiling cuts what crosses it.** Trace in 500 m windows with a 300 m margin; a shape that touches its margin
  is an error.
- **One sand or two is a measurement.** Read the raked sand's brightness in one exposure across both routings.
  A waste area is its own ground class, and must not also be drawn as a sheet over it.
- **The laser can be older than the ground,** and a lake's water is read before any bed is carved: on every ground
  since 5 December, not only one flown with full ponds (five grounds without the flag stood 44 of 50 ponds low in
  Detaljerad 3D, which the map's bake did not; see [the water in both modes](visual-water-modes-2026-12-05.md)).
- **A new ground has no baseline;** placed trees need the first generation as theirs.
- **Line endings are part of a checksum,** and published JSON is canonical (`v2-index.json` has no final newline).
- **A campus model starts from the laser:** roof breaks and cornices tabulated along the building's own axes,
  then a photograph for the order of the façade, and a list of what was estimated. A mapped footprint can lie a
  degree off its roof: fit a line through the ridge's own returns and read every level again in that frame. A
  dark roof returns little, and its shadow on a morning photo looks like a lean-to: the ground returns under it
  say which (Tjusta's barn).
- **Rewriting one catalogue row must keep its baked records** (`emit-manifest.mjs --only`).
- **A heredoc with an apostrophe breaks in Git Bash.** Write scripts as files.
- **A terrain model has many dates.** It is a mosaic, and its record's date is its newest patch. What tells the
  age of the ground under a hole is the ground itself: a deck that is not level, a bunker with no bowl.
- **A deck that is not level in the terrain is off its deck or newer than the terrain, and the heights alone cannot
  say which.** Castle 7's decks were first sorted as off their decks, because the terrain has level platforms
  beside them. Both photo years showed the hole had been rebuilt, bunkers and all: the platforms were the old
  decks. Look at both years, and at whether the hole's other features changed, before redrawing anything. Where
  a hole was not rebuilt and a deck is hidden under crowns, draw it as the laser platform.
- **Importing a tool runs it.** The gallery and poster tools start a browser at their top level, so a table in
  one is read from its text (`literalOf` in `ground-card.mjs`), never by importing the file.
- **A relative output path is the tool's to resolve.** Blender resolves one against the drive, pathlib against
  nothing: resolve `--out` before using it.
- **A sheet at 5 px a metre cannot see a green's collar.** Tjusta's greens passed two recorded looks while every
  one was 20 to 100% too large. Stretch the photo's contrast and look at each green alone; hold a spring photo
  beside the summer one.
- **Keep a verified interior training point when surveying a green.** Changing Tjusta's tees retrained its turf
  model and moved the 11th green's southeast edge by 1.3 m. June 2025 and May 2023 showed the rounded putting
  rim. A surveyed green can specify that rim as `ring` and retain the earlier inside point as `trainingSeed`.
  The tracer checks that the point is inside the ring and uses it to locate the training line. The photographed
  ring supplies the edge and the resulting green supplies the playing route.
- **Check the lip even when the centre reads as sand.** At Tjusta 7 the earlier northwest line reached 1.8 m
  into rough, although 97% of the inset bunker read as sand in June 2025. At 11 a tree shadow hid sand on the
  eastern shoulder. Brightness and vegetation readings one metre either side of the visible edge in June 2025
  and May 2023 separated both cases. Retain the extracted bunker identity when correcting its perimeter.
- **A model that has not settled looks like a model.** Tjusta's fairway fit printed plausible accuracies on every
  run and a different fairway each time a line moved. When an outline changes and its evidence did not, fit again
  from another sample before believing either.
- **With no club map, a guide's hole plates are the routing's witness.** They are drawings: registered on the photo
  they say which deck and which green, never where an edge lies, and a par 3's plate rarely registers.
- **A ground needs its land cover before its map.** Without `sidecars.landcover` everything past the 1 m core is
  forest by rule; the map's forest-picture test says so, and it is the only thing that does.
- **A gate that is wider than what it guards is paid for every day.** The six stages watched the whole app (1,038
  files) and run 68 modules, one of them the app's: a start-menu edit expired every stage. At Tjusta the stages
  were run ten times, and the tree stage alone takes 35 minutes there. They now watch what they import. Before widening a
  watch, a hash or a "look again", ask what it guards, and guard that.
- **A raster as large as the world is mostly nothing.** Tjusta's canopy was written over the 16 km ground, of which
  only the 4 km core is read: 16 GB for 1, and the same trees. `build-canopy.mjs` binds a new ground's rasters to
  its finest tiles. When a step takes ten times what it took on the last ground, find out why before the next run.
- **Sessions in parallel share one machine.** On 27 November six sessions worked on six grounds at once, each in
  its own worktree. The GPU pass served every checkout on port 8641, and its server check asked only whether
  something answered there. A second pass would have baked and booted the first one's build. A pass now takes a
  free port by itself. Whichever pull request with an engine change merges second bakes again on the merged
  main: that, and not the port, is what cost the night its hours.
- **A tool nobody runs is not the process.** In the six sessions after `course-rebuild.mjs` was written it was run
  4 times, and its steps by hand some 300 times: it could not start before a production profile existed, which is after the outlines,
  and it did not know the eight grounds with their own builders, where four of the five sessions worked. It now
  runs from the card. When a step is being typed by hand again and again, the tool is missing a case.
- **The practice ground is part of the course, and is looked at like one.** Tjusta's putting green came out with its
  collar, its chipping apron as a piece of the 1st fairway, its short-game area as rough and its tee line as a green
  strip, and no check saw any of it: the owner did, from the 1st tee. Draw each practice surface on the photo
  (`layer-decisions.json`), keep the fairway model out of the ones it is not (`fairwayExclude`), and give a range its
  tee line as a `range_bay_line`, which the compiler turns into the bays the engine and the phone map draw.
- **A new club is a change to the start menu.** Tjusta, the twelfth club, stayed in Bro Hof's group on the
  Sverigekarta a step longer than any club before it, and showed that opening a group lost the keyboard under
  reduced motion. Only the Cloudflare pipeline's journeys saw it, after the merge.
- **"None" in a decision note is a claim, and is looked for.** Tjusta's layer decisions said no hole had a bridge;
  the owner found the 7th's, a 2.4 m concrete deck over its drain on the 2019, 2023 and 2025 photos alike
  (6 December). Look at every place a mapped ditch or stream crosses a hole's line, in every photo year, before
  writing that there is none. Brightness does not do it for you: a scan for a deck bright across its channel found
  Tjusta's concrete one alone, and at that brightness none of Bro Hof's eight, which are mostly timber (two at a
  lower one, with gravel tracks over culverts beside them).
- **Check the result of the paint operation.** Bro Hof's published lake held 29 islands. Lätt 3D delivered 20
  to its white-water mask because an array index became the minimum size of each successive island. Executing
  the two canvas passes on the real pack found all nine lost cutouts. The same check catches water redrawn over
  Tjusta's concrete deck, a dropped gravel forecourt and filled grass islands in waste sand.
- **Look along the access lines as well as across the shot.** Two flights show a ninth Bro Hof deck on a path
  east of Stadium 13. A second tagged crossing near Castle 5 is under trees in June and in shadow in April.
  Keep that location and its uncertainty available for the next field visit. Comparing near-play trees at full
  quality separately from intentional low-quality stand thinning also exposed extra map trees on aprons and paths.
  Replaying both planters after omitting the exact rejected positions brought all three routings into agreement.
- **Count the features actually shown to each reviewer.** The default sheets omitted all 37
  Tjusta fairway pieces and 48 Bro Hof fairway and waste polygons. A targeted enlargement
  could show them, yet the record could certify a full look without one. Bring the traced
  inventory, rendered panels and both reviewers' counts together at stage 3. Record the
  dates and sheet identity. An old review without that evidence is due for a new look.
  Keep the earlier verdict as history and repeat the inspection only where proof is missing.
  The first full replay produced 106 Tjusta, 182 Stadium and 167 Castle panels for each
  look. The blind Tjusta reviewer questioned the patch beside the first tee but missed
  the measured indentation on the main fairway. A visual look and a measured boundary
  residual answer different questions.

- **Take mowing-edge measurements after the last crop, smooth and coordinate rounding.** On 6 December 2026 Tjusta’s
  accepted 1st, 7th and 14th fairways had inward bites of about 6, 14 and 7 m. The existing snap and ring review had
  admitted all three. Two photo years showed hole 1’s misplaced cut while three independent paved junctions had zero
  measurable east/north shift at 0.25 m sampling. Continuous photo transects with the fit held fixed brought those arcs
  inside 1.5 m and their adjacent controls within 1 m. On a previously unseen Stadium 4 arc the greatest residual
  fell from 7.56 to 0.80 m. Stadium 1 stayed within 0.64 m. On the separate held-out Tjusta 11 arc the frozen fit still
  missed by 4.04 m and blocked trace. The pre-split 17.90 ha outline showed the opposite error: at the same
  five hole 7 stations the old edge lay 4.40–10.56 m outside the cut, while the subsequent bite lay inside. Read a separate source arc before correcting it and retain that initial failure.
  Tjusta 18 also showed why the written ring matters: two protection-clipped segments first crossed at centimetre
  precision. The trace now keeps its prior ring in that case. Photo-station records, source hashes and reproducible
  measurements live beside each routing’s mapping. Castle retained all 20 fairways and ten waste-sand features; a separate blind Castle 1 control passed within 0.66 m.

- **Read the benchmark for the active round.** The doctor missed the suffixed
  benchmark files for Johannesberg R6 and Norrfällsviken R4. Johannesberg measured
  0.934 precision and 0.810 recall on 105 crowns and has a recorded exception.
  Norrfällsviken measured 0.938 for both on 112 crowns. Bro Hof measured
  0.784 and 0.807 on 166 crowns. Its production record preserves the owner's earlier
  publication decision. The doctor now uses the tree pipeline's own benchmark gate
  and separately reports that historical decision.
- **Keep a live boot and a round tour as distinct results.** Both modes booted on
  Tjusta while its round tour stopped at the putt prompt. Save the served build
  identity with each real run. A local visit, partial tour, or result from a
  previous build leaves the corresponding release finding open. The fleet
  diagnosis took 5.6 seconds for twelve grounds on 6 December. The release
  readiness check additionally verifies the selected routing's map and prepared bytes.

- Use the authored line of play when walking a simulated round. At Bro Hof Stadium,
  walking straight across a dogleg gave the wrong reference distance. At Tjusta,
  the last fix on hole 3 was only 13 m from the previous shot and the player's
  15 m club lock correctly kept the selected club. Space the shots along the
  routed hole and check the displayed club, selected wheel row and score after reload.
  Run an independent offline visit even when the round fails.
- A stationary GPS fix can expire during a nominal idle test. A recorded animation
  frame on the published map came from guidance expiry. Renew the same position,
  let pending map work settle, then count frames over the full 1.5 s idle period.
  Keep the zero-frame requirement and test expiry separately.
- Bind a reviewed crown generation to its actual candidate and benchmark. Bro Hof's
  historical publication decision still covers its original trees. A changed
  generation, including a reintroduced flagpole, needs its own matching evidence.

- **Read the photographs behind the labels.** A Tjusta image captioned as the clubhouse terrace shows an inside stair. A differently labelled official photo shows the deck and another shows the open range shelter. The old practice page's unrelated-looking image filename leads to the outdoor mats. Side-specific comparison caught glazing that disappeared into the shelter wall. Count individual mat stations using the orthophoto and keep the count distinct from an estimate of their spacing. Tjusta's fifteen measured locations are shared by both modes. Keep the fourth short-game target pending until a source locates it. [Facility stage](../tools/facility-pipeline/README.md)
- Tjusta’s fifteen mat centres agreed while their footprints differed. The shelter capture showed an end mat overhanging a four-metre strip, and the phone map painted axis-aligned squares. Compare the pad and the paving between adjacent stations on the aerial photo, including beyond the two terminal centres. Compare their height with a ground photograph. Both modes now use the same oriented footprints and Detailed 3D follows the terrain at each corner. [Dated controls and estimated dimensions](../geo_data/course-v2/tjusta/acquisition/outdoor-range-mats.json)
- A ground-level facade comparison hid the top of Tjusta’s distance board protruding through the single-pitch range roof. The elevated served view exposed it. Measure the photographed red-wall clearance at both ends of a sign, then probe each corner against the actual lower verge in the exported triangles. [Source photograph measurements](../geo_data/course-v2/tjusta/acquisition/range-facilities-2025-10.json)
- The two modes showed opposite sides of the same hall at Tjusta. The north side was photographed red and the south side was estimated grey. Fit the map to the actual Detailed eye and target, and check the recorded bearing and elevation. An open canopy, per-side cladding and a pitched roof need their original faces and ground datum when the footprint extrusion loses them. [Measured campus controls](../geo_data/course-v2/tjusta/acquisition/campus-map-parity.json)
- The public permit index returned both Tjusta and the neighbouring Kyssinge golf facilities under the same place name. An identified residential row required a second building for a distance and orientation check, five matching dormers on a dated aerial, and the farm's own photograph. Legal title and current occupancy remain separate questions. [Site plans and photographic evidence](../geo_data/course-v2/tjusta/acquisition/farm-yard-source-check.json)

- At Tjusta the sampled ground crossed 29% of the far covered bay under a common deck. Find the threshold on the original oblique photograph, and check both bay floors against the actual terrain triangles. The phone map drew a solid wall across both open bays and skipped the whole raised terrace by name. Check sightlines through an open building and the terrace floor, rail and stairs in the rendered geometry. [Campus evidence](../tjustabuild/facilities/README.md)
- A new range shelter left 23 extra tree positions on the phone map, even though no crown or exclusion footprint moved. The map uses a correction receipt pinned to the current campus as well as the pack and ground. Bake the map buildings before deriving the position corrections and running the quality check. The measured exclusions on 6 December were 21 apron positions, one fringe and one semi-rough position. [Rebuild ordering](../tools/course-rebuild.mjs)

- **Isolate the object behind a visual observation.** The Tjusta 13 blind sheet appeared to show two pines without needles from the approach. Removing each identified crown individually showed visible needles on both at the original 87.08 m and current 80 m distances. The apparent sparseness remains a visual question. The same procedure detected a deliberately missing crown on the Bro Hof control. On Tjusta 12 the undraped water renderer reproduced two long gaps. A third gap originally classified as dry proved to be open water in both dated flights. The corrected test measures the bend, both adjacent grass banks and a separate dry reach on 15. Use the fixed cameras and measured controls when reviewing new player output. [Measurements and reproduction](course-visual-review.md#measured-render-comparisons)

- Both Tjusta ring readers queried the order of the years when only the private
  manifest identified the dates. Label the actual image halves and store the
  separate comparison flight for the sand audit. April 2021 shows grass at six
  of the fourteen current bunkers, including both on 7 and both on 13. A normal
  rebuild must carry that comparison forward.

- Changing tee and green training reduced Tjusta's 37 fairway proposals to 34.
  The first proposal on hole 4 disappeared and the next inherited its number.
  Match the physical footprint before applying a retirement or a survey. On 17,
  the old rocky patch merged into a larger unsupported component. Record the
  absorption and check whether the receiving piece would still paint it as fairway.

- **Date the evidence at the disputed feature.** Tjusta's DTM tile contains a 2025 update, but the per-area source polygons put every square metre of six new bunkers in the April 2021 survey. The independent June 2025 stereo model is catalogued; reading its raster requires a separate product entitlement. Six cross-sections through the first fairway show gradual native and published heights under the lateral mapping fault. [Source lineage](../geo_data/course-v2/tjusta/acquisition/bunker-survey.json)
- **Score current crowns in a harvested stand.** Two logged Tjusta plots supplied 41 of the first tree detector's 52 extra crowns. A latest-photo filter removed 27 extras on the spent training windows without losing a match. On seven different holes it removed one extra and one true crown, reaching 90.8% precision and 72.5% recall. Both failed rounds stay available with dated images, disjoint reference windows, hashes and the exact gate. [Tree and height review](../geo_data/course-v2/tjusta/vegetation/review-2026-12-06/README.md)

### Browser release checks on 6 December 2026

By 21:34 Stockholm time, 46 Cloudflare pull-request jobs on the course pipeline and its dependent repairs (#237–254) had occupied runners for 13 h 17 min 37 s. Thirteen passed, 25 failed and eight were cancelled. Failed jobs used 7 h 15 min 22 s and cancelled jobs another 1 h 28 min 59 s. The browser journey step accounted for 10 h 34 min 24 s. Six other jobs were unfinished. These totals add overlapping job durations, exclude the other workflows and main deployments, and do not estimate human attention or billing. A receiving device returning to the lobby still blocks its release even when an independent run restores the saved hole and score. The run IDs, attempt numbers and UTC endpoints identify the records available at this cutoff. [GitHub runner measurements](pipeline-audit-2026-12-06-runners.csv)

### Cost of the Tjusta bridge rerun, 6 December 2026

The bridge repair spent 137 s baking map land for all grounds and 364 s on the two GPU galleries (271 s
detailed and 93 s map). Recomputing Tjusta's 27 shores, water and forest from the same published inputs with
`bake-map-land.mjs --ground tjusta --force` took 1.291 s. Running it again verified the inputs and existing
pictures in 0.208 s. The separate `--check` took 0.209 s. The generated catalogue and its 42 files across 12
grounds kept their checked-in bytes. The rebuild still runs the inexpensive club building bake.

On this candidate `gpu-pass.mjs --only tjusta --dry-run` gives the detailed gallery two Tjusta cameras and
the Puttom green control (3 of 17), and the map six Tjusta cameras and the same control (7 of 43). In the
archived bridge run the three selected detailed views accounted for 39.85 s between consecutive screenshots;
the seven map rows totalled 14.17 s to their recorded ready pictures. These are measurements from the earlier
full run. End-to-end GPU time for the new selection is pending its release run. A source change shared by all
courses still requires the full bake and galleries.

- **Measure the wet banks separately from the ditch cut.** Behind Tjusta’s twelfth green, the April 2021 profile gives 6.05 m of dark open water and June 2025 gives 4.72 m. One generic metre displaced the whole channel. Observations from four flights also preserve the seventh’s concrete deck and establish a dry head at the fifteenth. Surveyed break geometry resolves the two distant lakes while retaining their seven islands. Southern Fysingen sat beyond the authored cover and the map painted 2,920 of 2,942 open shore cells as forest. Check the dry banks and the whole rendered extent as well as the water interior. [Water source and painter comparisons](../geo_data/course-v2/tjusta/water/review-2026-12-06/README.md)


On Tjusta 10, 11 and 12 a fairway enclosed 92%, 100% and 99% of its own green. Drawing the green over it hid
most of the overlap, but the fairway still painted the rear collar. The two dated ring looks prompted a
three-flight comparison. Preserve a point on the genuine approach and exclude a point on the separately
mown rear strip in the trace and both rendered modes. Only three of Tjusta’s twenty fairway components
overlapped their own putting surface. The loader can also identify the source of the trees it actually
draws. Tjusta’s held-out sitting measured a candidate while all its published placements were still automatic.


The full laser mosaic covered 16,384 m at Tjusta. The 256 finest tiles occupy a 4,096 m square. Comparing all
16 original file hashes, every retained float and every discarded cell proved the cropped 1 GiB cache carries
the same spatial samples as the old 16 GiB cache. Generate that extent with the canopy builder’s
`--tight-grid` option. Preserve the crop receipt when replacing an older production cache.
[Measured core](../geo_data/course-v2/tjusta/vegetation/canopy-grid-2026-12-06.json)

On the tenth fairway, a rectangular review window introduced a 4.15 m straight join across the photographed
bank. The same operation introduced joins of 10.03 m on the eleventh and 3.99 m on the fourteenth.
Check the splice against the source boundary and join the two outlines where the photographed banks meet.
The later all-ring inspection found a 1.82 m right-angle step on fourteen and a 0.79 m step on one.
Both fell inside the original two-metre interpretation uncertainty. Use the fit-grid spacing to check
the join itself. Two observers may disagree on the position of a mowing edge while still seeing that
the edge runs continuously past the survey window. [Dated local observations](../tjustabuild/mapping/decisions.json)
The rebuilt outlines passed 106 dated stations on 29 arcs. On eleven, three independent June stations placed
the near collar within 0.70 m and a separate approach point remained 9.26 m inside. Future shared traces use
the continuous photo fit by default. Review requires dated controls when the route has playing fairways.

The canopy crop changed its private directory name. The sources stage found the files, while the vegetation
stage’s old directory-name filter missed the four CHM rasters and their four sidecars. The stage now reads
the directory from the same production profile that selects the rasters. Doctor reports a measured tree
benchmark below the threshold as failed, and reports a missing benchmark separately.

The original Tjusta source dossier said no club map or independent survey controls were available. The club
archive contained two identifiable overviews and Lantmäteriet had five suitable survey marks nearby.
Register the drawings with some greens held out. Compare the terrain with the surveyed monument, recording
its type and position uncertainty. For reference-course qualification the doctor now shows each outstanding
source gate and each unresolved facility fact, including the missing observation. An old release reason can
describe what was known at that sitting.

Tjusta’s original fairways on holes 10, 11 and 12 included observed rear collars while retaining the genuine approach.
Check those two surfaces separately, including the final polygons each mode draws. At Castle, one passing measured
arc accounted for one of twenty playing pieces. The stage must name the other nineteen. An unreadable edge needs a
dated source, an explanation of what obscured it and a next observation. Keep its uncertainty visible alongside the
count of measured arcs. [Fairway checks in the normal rebuild](pipeline-v2.md)

The southern edge of Tjusta’s fourteenth fairway was continuous on the May 2023 and July 2019 flights.
The June 2025 image had strong interior stripes. The rectangular limit of a partial observation
introduced a 1.82 m right-angle step at E669176 that passed its two-metre position tolerance.
The two fitted lines meet 9.3 m farther east. Check the join at the fit grid's resolution, keep
the other arcs, and retain the separate uncertainty in where the physical edge was mown.
[Real failing join and labelled Bro Hof control](../packages/course-geo/mapping/fairway_edge_fit_test.py)

- **Report the evidence needed for reference qualification.** Tjusta and Bro Hof had recorded release decisions while their current source manifests still required
independent survey controls. The map bake verified the number of campus parts without establishing who
operates each building. Reference qualification now reports those outstanding source and facility facts
alongside the candidate's actual draw checks and public evidence. Each source row carries the dated
manifest's exit condition. When a builder can fix a defect now, Doctor lists it ahead of an outside survey
or an owner decision. An unpublished ground keeps an explicit missing candidate in the report.

Two course rehearsals started 26 ms apart on 6 December and both selected `rh-1206T214432`. One reported an index lock. The surviving path resolved to a third commit. Rehearsals now reserve short paths atomically and record the actual Git commit and tree in the reserved checkout before and after the steps. Reference qualification rejects a successful receipt without those two observations. [Clean rehearsal](../tools/course-rehearsal.mjs)

### First pictures of the unprepared candidate, 6 December 2026

A dark winter patch can belong to a bank, a crown or an overlay. Replay the exact camera on the same device, suppress one draw group at a time and project the suspect pixels back to measured ground or geometry. On Tjusta this isolated the 13th's steep banks, one spruce's lower needles, a tactical guide and three unmeasured next-tee signs. A second low-detail phone approach separately verifies both the green and actual flag cloth. [Tjusta camera controls](courses/tjusta-walkthrough.md#what-the-player-and-the-camera-saw-on-6-december)

The newly promoted Tjusta pack `0a1c3f9a` correctly dropped its predecessor's GPU products. The former
quality step stopped before the first pictures on the missing detailed water preparation. On the same
source, the preliminary gate verifies the pack, course and ground bytes against the passed validation, lists
the pending product, and allows the first pictures. Ordinary quality remains red. The post-bake release
check independently rejects missing or stale products. On the previous served renderer, the real Stadium
and Castle both verified all four prepared product families. Removing only Stadium's existing water from
a copy of the catalogue blocked the preliminary and final checks. Independent Bro Hof crossing faults
still block first pictures. [Normal rebuild and verification commands](pipeline-v2.md)

The strict fairway gate used to accept a partial set of measured pieces as soon as one evidence file existed. On the other hand, Course Doctor asked for an ordinary repeat measurement on Tjusta 9 and 15 even though their dated source limits had already been recorded. Removing either the local measurement or its dated disposition now fails review and both export representations. The doctor identifies the missing source or the specific observation that could settle the edge.

The sixth-hole bunker appeared to cover a road in the first renders. On two dated flights the sand edge held and the travelled road lay farther north. Its old line painted 5.58 m² of sand. Remeasuring the road and its width left 4.16 m of grass. Check the neighbouring feature when a playing surface appears misaligned. [Two-flight road survey](../tjustabuild/mapping/reviewed-roads.json)

A bright gap at the bend on hole 12 had been recorded as dry. Projecting the sampled screen pixels back onto two dated infrared photographs showed water in all three places. The render check now follows water through that bend, checks the dry banks on either side, and samples the actual dry head of the ditch on hole 15. [Ground coordinates and screen measurements](../geo_data/course-v2/tjusta/water/review-2026-12-06/rendered-bend.json)

The full October drone frame settled which of three neighbouring strips were fairways. Two readers independently found the mowing stripes, rough island and diagonal track before seeing the proposed outlines. The foreground oval belongs to 7, the uphill landing to 15. The third strip follows the track. Register an oblique photo with landmarks and withhold whole objects when measuring its accuracy. Its local errors of 1.03–5.61 m support that identification. The upper-west edge on 9 remained hidden in both drone views. [Club photos, control points and withheld errors](../geo_data/course-v2/tjusta/acquisition/hole-15-drone-2025-10.json)

At Tjusta a 35 mm lift at the outdoor paving corners still left seven of 31 panels below the terrain inside their footprints. Reusing the Norrfällsviken range subdivision kept the measured width, removed the 38 mm worst penetration and left at least 14 mm clearance across the strip. Feed the same footprints to the grass renderer. [Original and corrected clearance regression](../apps/golf/src/map/map.test.mjs)

Before Tjusta’s first detailed water bake the quality checker identified the missing routing product, but the doctor showed only a count. Pass each original error through to the diagnostic. The later stage-8 fix gives validated missing products a producing action. [Doctor regression](../tools/course-tools.node-test.mjs)

When a drain looks discontinuous at playing height, project the suspect pixels back to the source grid and check independent dates. A mapped centreline can represent a vegetated bed, turf over a crossing or open water. The detailed and light views now read the same bank pairs for either observed water or damp ground. On Tjusta the original open channel by 12, the dry head by 15 and the photographed bridge on 7 remain separate controls. [Field observations and source measurements](../geo_data/course-v2/tjusta/water/review-2026-12-06/approach-drains.json)

At a sharp turn, individually plausible channel widths can still produce crossed banks. At Tjusta's fifth approach the 10 m and 12 m normals crossed inside the photographed bed. Four parallel sections remeasured across the bend preserve the surrounding 45 observations. Check the complete boundary and its interior transects when importing a bank survey. [Survey frames and dated widths](../geo_data/course-v2/tjusta/water/review-2026-12-06/approach-drains.json)

### 6 December 2026. A visual verdict and a retained placement decision

Tjusta's automatic staging path could produce correct review pictures while its final release skipped the measured placement decision. Advisory and mandatory admission now read the active held-out result for grounds with a formally retained gate. A changed or missing scored file blocks publication. A new qualifying round can clear the hold when the frozen detector, disjoint source windows, reviewed placements and released tree records agree. Bro Hof retains its generation-specific historical decision. Local preview remains available while a builder obtains current canopy evidence or evaluates a new method on fresh plots.

The final placements also undergo the original one-to-one crown match on that frozen sample. Reviewing out too many genuine trees can undo a detector's measured recall even when the candidate CSV and the served tiles agree byte for byte. The regression ships a 39-match, one-extra and one-miss trial, then removes 39 placements from both the table and the tiles. The original 97.5% precision and recall remain in its benchmark. The reduced course fails release with one match and 2.5% recall. This checks downstream changes against existing marks and does not create another independent trial.

The Worker deploy runs independently of the course-production workflow. Checking only the current push would miss an inadmissible course followed by an unrelated commit. The deploy now checks every retained ground against the course currently served before it applies migrations or uploads assets. An identical served population and physical course can stay online through a UI change. New deployments and changed courses need their own evidence. The deployed `course-placement-release.json` carries the retained decision dates and benchmark pins through later pushes and manual deployments.

The Tjusta range polygon covered 308.05 m² of an independently surveyed ditch. In the running detailed player, 38 of 143 centre points read as fairway. Fit the turf on several flights, then check it against the bank pairs before the compiler replaces a working model. The corrected range left all 141 interior centres vegetated in both renderers. The two end caps blend into rough. The same check permits a documented mown channel and both Bro Hof courses retain byte-identical models, cards and heightfields. [Source survey and six independent transects](../geo_data/course-v2/tjusta/acquisition/range-field-west-edge.json)

A shared visual change reopened qualification on all twelve grounds. For eight of them the initial instruction to take release pictures ended immediately at a missing production profile. The release check and Course Doctor now report the profile or dated photo pin that the camera needs before a GPU is reserved. The photographer uses the same prerequisite, and a ground with its sources ready still proceeds to the blind review.

A settled detailed gallery view can still be missing an asset. In the Tjusta and Bro Hof Stadium checks, the static server returned HTTP 404 for its own `GET /api/health`. Removing the published flag cloth from the Tjusta response produced another 404. The ordinary gallery drew 5,359,401 triangles and exited successfully. A separate native view confirmed the drawn fallback on Tjusta and the verified baked cloth on Bro Hof Stadium. Record the status, method and full URL and fail the view on that second response. Keep the screenshot for diagnosis. Both gallery commands use the same response check. An injected HTTP 500 reproduced the map failure. The former log filter accepted any matching URL suffix. The loopback health exception requires its actual 404 response. A remote health failure or a local 500 still fails the check. [Gallery regression](../tools/gpu-pass.node-test.mjs)

A fairway can look bumpy even when its height grid is sound. On Tjusta 1, all 198 cross-section heights matched the published ground after retracing. Three photographed stations exposed the inward notch, and three along the same edge protected the neighbouring curve. Measure horizontal edge error and local ground height separately before changing either source. [Trace and terrain comparison](courses/tjusta-walkthrough.md#before-and-after)

The 6 December fleet boot reported successful WebGPU and WebGL2 frames at HI and LO. The elapsed steps were 677 and 397 seconds. Its report recorded the course names and URLs but lacked the identity of the served player, pack and prepared products. The normal boot now captures those identities before and after the run. The reference Doctor also requires the exact clean rehearsal, its step logs and current generated documentation.

The Tjusta 15 release sheet drew blue through the first 24 m of a recorded agricultural ditch. Independent flights showed turf up to the headwall. Both field modes respected the crossing. The mapping review had coloured every stream alike and used the retained pond shapes before tracing. Preparing a source overlay now reads the finished pack's water, islands and measured banks. The photograph labels contextual drains separately, and a pixel test covers the wet and dry sections of a crossing.

A drainage bed and its exposed summer water can have different widths. Behind Tjusta 2, the bank-shadow pixels and the smooth grey-brown June floor were both dark in near infrared. Comparing blue minus red separated their visible edges. The 91 sections of the southern core span 0.91–2.17 m, and two alternate pairs of cutoffs moved the median width from 1.05 to 1.92 m. The 608 m upstream bed remains damp ground in both views. [Three-flight cross sections and cutoff sensitivity](../geo_data/course-v2/tjusta/water/review-2026-12-06/hole-02-northern-field.json)

At Tjusta the range shelter's lower bay cleared the native 1 m height field at 2× relief, yet the actual phone map cut through its floor. Its triangle grid was 2 m. The paired review now has an executable check of both measured floor planes against those drawn triangles at all four relief settings. In the same view Detailed filled a parking lot procedurally and the map left it empty. Both modes now use the same dated roof observations from the compiled lot. [Shelter measurements](../geo_data/course-v2/tjusta/acquisition/range-shelter-map-relief.json) [Parking survey](../geo_data/course-v2/tjusta/acquisition/range-parking-2025.json)

On the 13th at Tjusta, the native approach clipped 61% of the foreground pine's needles. Shifting the frame at the same camera position exposed the full crown and separated its dark foliage from the forest behind it. The original positive pixel count would also accept one isolated tuft. Check the horizontal and vertical spread of the stable needle pixels across the visible crown window as well as their area. All twenty measurements in five genuine captures passed with the existing pictures. The partial-crown regression fails. [Source and optical measurements](https://github.com/olovmelander/olovs-hemsida/blob/c61097df/geo_data/course-v2/tjusta/acquisition/hole-13-pine-coverage.json)

On Tjusta 1 and 14 the measured fit could pass its stations and still attach to the old outline with a short rectangular step beyond them. Inspect both ends of a partial fit on the dated photograph. Where the supported curves overlap, their join must fall within the working grid resolution. This removed three false turns while preserving the separately inspected diffuse cut on 10. [Measured joins](courses/tjusta-walkthrough.md#before-and-after)

A newly promoted Tjusta pack passed its source and pre-bake draw checks while Course Doctor still
sent the user back to its passing pre-bake check. Classify the absent or stale GPU result once,
using the same pack and ground evidence as the phased quality gate. Point to first pictures,
the applicable GPU pass and strict post-bake verification. Preserve independent geometry failures.
[Phased quality and Doctor regression](../tools/course-tools.node-test.mjs)

**6 December 2026, the putting green inside its collar.** Two November ring reviews missed the oversized green. The size check and subsequent fairway/collar stations did not directly test the putting boundary. On three western transects of Tjusta 3, the archived 427.416 m² polygon extends 0.63–0.67 m beyond points visibly on the collar. The corrected green passes the same dated pairs. Four independent stations on Bro Hof Stadium 3 also pass. The outline review and pack quality checks now measure the green itself. Tjusta 3's eastern crown shadow and the partially obscured arcs on 8, 10 and 13 remain in Doctor.

### Quantized map contours, 6 December 2026

A square on Tjusta 14 persisted across two fairway outlines and disappeared with the map contours switched off. The source 1 m Float32 grid (SHA-256 `1440dad3d3c6b2a322c16719e56f937399b40d3abd8cbbe101e53b593555aecb`) varies by 6 mm across nine posts. The centimetre tile gives them one height. The map now tests whether a contour enters a cell with four equal rendered heights at the marked level, including the line’s existing two-pixel fringe. A matching pair of heights on a slope still draws. The shader reads the existing tile only for potential contour pixels, without an extra texture or a change to the tile data. [WebGL2 positive and negative controls](../tools/check-map-contour.mjs)

With a 1024 × 720 map, 36 m distance, north up, tilt 0.025 radians and a 30° vertical field of view, the 744 × 260 crops begin at (140, 236). Inside the hole 14 crop at x 308–435, y 62–147, 535 pixels changed by more than five RGB levels above an immediate on/on repeat. The corrected image retains 29 disconnected edge pixels. Hole 1 at E669298 N6611616 retains all 1,346 measured contour pixels. Bro Hof Stadium hole 1 retains 3,349 pixels across the 3.38% fairway slope at E648794.5 N6598305.5 and 3,717 across the 4.67% slope at E648824.5 N6598341.5. Both grades are least-squares planes on 19 × 9 native posts, with residuals of 1.94 and 2.03 cm. The Bro Hof bunker and open-water crops also matched. With contours switched off, every crop matched within repeat noise. The 16 Detailed course source revisions remained identical. [Tjusta comparison](courses/tjusta-walkthrough.md)

The expanded Tjusta green survey froze 45 more stations before the vectors were opened. Independent June and May readings confirmed the wrong outer band on 7 and 10 and a local extension on 15. The corrected original endpoints preserve the adjacent boundary. On 2 and 16 the closer measurements were smaller than the uncertainty in distinguishing parallel mower passes. Their original coordinates and failures remain in the survey. A stable green-centre aiming point avoids rotating a distant fairway when its edge is corrected. [Dated green survey](../tjustabuild/mapping/green-edges.json)

In a second Bro Hof water view (E649009 N6598363.69) the camera faced the reflected sun. The previous and corrected 744 × 260 crops have identical bytes. Disabling only the sun-glint term changed 120,675 pixels by more than two RGB levels, including 79,361 by more than twenty. An independent replay on the final prepared player kept all 79,361 bright reflection pixels. [Final camera and negative control](../geo_data/course-v2/tjusta/acquisition/bro-hof-glint-0a28394b.json)

At Tjusta 9 the overhead phone map and the playing-height approach seemed to disagree about a patch of woodland. Projecting the actual 80 m sightline into the phone frame showed zero forest-mask opacity at all 81 sampled metre stations. The laser found 23.74 m canopy beside that corridor. Use the actual camera, the uploaded land mask and a dated off-line control before moving correctly placed trees. In the same phone review, browsing to hole 2 really did remove the selected tee’s card length and stroke index. Exercise both preview and active play against the competition card and keep direct distances to the green separately labelled. [Measured sightlines, scorecard and blind findings](courses/tjusta-walkthrough.md)

A phone map can apply two water treatments to the same bank. At Tjusta 13, five photographed sections about 3 m across appeared about 10 m wide because a decorative lake-edge stroke extended across the surveyed bank. The normal map painter now follows the recorded stream banks and keeps the shore treatment on ordinary lakes, including both Bro Hof routings. At Tjusta 7 the separate dark bank followed the terrain lighting. At 15 the visible interruption survived all four dated sources. Compare projected sections and adjoining real wet and dry controls before changing the source. [Same-camera game views](courses/images/tjusta-h13-map-bank-width.jpg) · [Source and screen measurements](../geo_data/course-v2/tjusta/water/review-2026-12-06/map-native-banks.json)

The same access road looked angular on the phone and curved in Detailed at Tjusta's clubhouse. Detailed fitted a curve through the way's surveyed vertices. The phone painted the straight chords and gave every road and parking area the same dark surface. At the machine hall the centrelines differed by over 2 m. Check the transport fit, width and material used by the final map painter against the detailed model. Tjusta's access and Bro Hof's tagged asphalt and gravel roads exercise the check, including the junctions where road branches meet.

A winter atlas can contain bare branches while the player draws solid crowns. At Tjusta’s clubhouse the birch and oak atlases contained zero leaf texels after the season switched. Yet the single-sample temporal camera drew 2,559 wood pixels in one patch, against 145 in a four-sample control. Compositing the filtered wood over opaque terrain reduced the temporal count to 233 and retained visible twigs. At Bro Hof Stadium hole 3 the same check reduced the broadleaf contribution from 14,929 pixels to 4,394. The winter capture inspects materials on the actual near and distant batches. See the [native comparison](courses/images/tjusta-winter-bare-branches.jpg).

**Compare a deployment with the course player already live.** On 6 December the visual change
in `1af5db18` failed admission on all twelve grounds. The next main push, `48e70499`, changed
the rehearsal tool. Its parent comparison selected zero grounds and the independent deployment
queued the same player. That deployment was stopped before publication. Comparing the identical
candidate with the last successful normal deployment revision `949a9d64` recovered all twelve missing verdicts.
Cloudflare now runs the ordinary course admission from the live revision before the browser
journeys, checks for a changed live revision before applying migrations, and verifies the new
revision along with the actual public assets. A pre-marker Worker uses the documented, admitted
December deployment as a conservative starting point. [Deployment workflow](../.github/workflows/cloudflare.yml)

On 7 December the live health endpoint explicitly returned a null revision. Cloudflare reported
deployment `4db85d99-1c56-4eaf-b942-ab7d76c29462` sending 100% of traffic to version
`5aec8c78-bb6e-4d5c-9dae-bc9b559153e4`. The local Wrangler upload receipt independently named
that version, and the public asset smoke matched the retained local build. Two uploads followed
the last admitted version. The deployment check recognizes this exact full-traffic deployment
and still compares all intervening changes from `949a9d64`. An unknown or split deployment with
a null marker stops publication. [Last admitted public smoke](https://github.com/olovmelander/olovs-hemsida/actions/runs/47709015261)

A rehearsal of Tjusta’s reference branch correctly stopped for a stale walkthrough and catalogue, but its receipt cited “unpublished gallery course”. A passing gallery test had deliberately printed that error. Use the runner’s final failure report and its last retry for the reason shown by Course Doctor. Keep the original step log and both attempts.

The shared road drawing fit initially lived beside material classification, which also feeds the forest and water raster recipes. A five-line drawing change then rejected all 12 map-land receipts. Keeping the fit with the runtime geometry restored every unaffected receipt. Only the changed Tjusta source pack required a new land row, and all 12 grounds passed their picture digest checks.

Running the pre-publication outline check on the Bro Hof records once omitted Stadium’s fourth-hole fairway entirely. Its northern boundary was 7.56 m from the dated cut. Tjusta’s pre-publication check also omitted all its measured fairway arcs. Course Doctor now evaluates each available routing at stage 3 and carries its measured errors and source limitations through registration.

On Tjusta’s eighth the crossing inventory correctly reported vegetation and the absence of a bridge. A one-metre stream still appeared across the photographed cut. The quality check now compares every dated channel survey with the published reach, the actual Detailed water strip and the map’s water and wetland polygons. It checks dry intervals and exposed water separately.

The hole 2 survey at Tjusta added a verified northern ditch window to the 2021, 2023 and 2025 orthophoto records. All three source checksums remained on the earlier files while production already pinned the new bytes. The clean rehearsal first exposed the drift. Doctor now names the failing source at stage 1, the inventory and production source steps both stop on a mismatch, and the explicit per-path recorder updates both source and artifact registrations. Bro Hof’s ground-ring evidence exercises a file registered both ways.

After Tjusta’s photo records were re-pinned, all 469 tile entries and the playing pack were identical. The ground manifest changed. Promotion carried four prepared product families for the earlier ground, and the first-picture gate stopped on stale water. A bounded manifest refresh now checks the identities used by the actual player. Both Bro Hof routes retain their products on a label change.

On 7 December the public server returned an explicitly null release revision. Both public course journeys completed, and all 27 checked resources remained identical across the session. The public HTML and all 183 asset modules matched an independent clean build of `81c54907`. The last successful normal deployment had published a different JavaScript entry. Record the observed asset identities and the missing Worker revision separately. An unknown live revision keeps the deployment gate closed.

### 7 December 2026 · Field boundaries can contain woodland

The Detailed approach to Tjusta 2 showed a bare ridge. Its sampled heights agreed with the 1 m terrain survey within 4 cm. The original OpenStreetMap farmland relation r401226 contains four islands. The compiler discarded all four, and the vegetation stage excluded seven measured canopy cells on the 4.75 ha wooded island. Preserve the interior rings from mapping through vegetation exclusions, the pack and both players. Compare the pack with the source at the normal quality gate. An overlapping road, building or separate field still excludes its own footprint.

The land-use check also compares the vegetation polygons marked `natural=wood`. The previous Tjusta pack filled the opening in r398629 and both Bro Hof packs filled openings in r5620921 and r21468342. The phone map projects each boundary of a field through the same map frame for its water and forest masks.

Restoring the 4.75 ha woodland at Tjusta 2 added 88 detected crowns. First-generation numbering reassigned 4,599 of 9,155 unchanged tree locations between two candidates. In the previous public registry comparison 8,545 of 9,146 unchanged locations had new IDs, which also changed drawn species, heading and variation. Machine updates now retain the immutable preceding registry independently of terrain control. Use the existing spatial ID matcher and verify the actual emitted records before assembly. Repeated inputs retain the same baseline.

The blind room contained the composite overview and full Detailed approach, while the 824 × 1830 phone panels remained in the photographer's directory. The northern ditch on Tjusta 2 and the apparent canopy barrier on 8 both required a native map view to investigate. The existing verified game and dated photo panels now accompany each overview under neutral names. The isolated folder retains only pictures, and each required verdict still belongs to the same photographed sheet.

Three clean rehearsals timed out in the same 15-second roof parity test. It read twelve grounds through different native map imports under a single deadline. On 7 December the install and fixtures succeeded; repeating the whole unit suite took 307 seconds across both attempts. The per-ground cases still read every measured roof, compare all three colour channels with Detailed and exercise the real map loader. Each failure now names the ground that exceeded its deadline. The coverage count and timeout are unchanged.

On 7 December the ninth-hole phone and source panels led the independent reviewer to a real pond 356.62 m from the nearest national water break. All 29 existing Tjusta water bodies had already been inventoried. Four flights showed a pond whose calibrated margin encloses 235.5 m². Checking only features that already have a source record cannot find omissions. Searching the actual playing corridors also identified three roofs with a water-like return. Compare candidates with measured building footprints, spring and summer photographs and the terrain before adding a source feature. Retain each matching source record through the normal water trace, both looks and both players. [Tjusta source check](../geo_data/course-v2/tjusta/acquisition/hole-06-storage-and-hole-09-pond.json)

GitHub built the hub journey in PR 249 against `0046e81c` while the review command read `f4e4323d`
from the event. In PR 243, the actual merge parent was `48e70499`, while the event still named
`949a9d64`. Each stale comparison attributed an intervening main change to the PR and reopened
course imagery. Replaying both immutable checkouts and PR 259 selected 12 grounds with the stale event
and zero with the tested first parent. The actual change on main (`1af5db18`) still selected all 12.
PR admission verifies the submitted head is the second parent, then compares with the first. Pushes
retain their full before-to-after range and a merge group retains its group base.
[PR 249 run](https://github.com/olovmelander/olovs-hemsida/actions/runs/47686191493),
[PR 243 run](https://github.com/olovmelander/olovs-hemsida/actions/runs/47710518829)
and [PR 259 run](https://github.com/olovmelander/olovs-hemsida/actions/runs/47710831081).

On 7 December the public server returned an explicitly null release revision. Both public course journeys completed, and all 27 checked resources remained identical across the session. The public HTML and all 183 asset modules matched an independent clean build of `81c54907`. The last successful normal deployment had published a different JavaScript entry. Record the observed asset identities and the missing Worker revision separately. An unknown live revision keeps the deployment gate closed. [Last successful normal deployment](https://github.com/olovmelander/olovs-hemsida/actions/runs/47709015261/job/146270714924).

**6 December 2026, the putting green inside its collar.** Two November ring reviews missed the oversized green. The size check and subsequent fairway/collar stations did not directly test the putting boundary. On three western transects of Tjusta 3, the archived 427.416 m² polygon extends 0.63–0.67 m beyond points visibly on the collar. The corrected green passes the same dated pairs. Four independent stations on Bro Hof Stadium 3 also pass. The outline review and pack quality checks now measure the green itself. Tjusta 3's eastern crown shadow and the partially obscured arcs on 8, 10 and 13 remain in Doctor.
An ordinary PowerShell status read interrupted the scoped-course rehearsal while it published its result. The process exited with Windows error EPERM, and the previous receipt still said the suite was running. The shared writer for rehearsals and GPU boots now retries a brief sharing conflict. A Windows test holds the actual file with Get-Content, first briefly and then through the retry limit. A permanent write error preserves the previous complete receipt and removes the temporary file.

A rehearsal of Tjusta’s reference branch correctly stopped for a stale walkthrough and catalogue, but its receipt cited “unpublished gallery course”. A passing gallery test had deliberately printed that error. Use the runner’s final failure report and its last retry for the reason shown by Course Doctor. Keep the original step log and both attempts.
Three clean rehearsals timed out in the same 15-second roof parity test. It read twelve grounds through different native map imports under a single deadline. On 7 December the install and fixtures succeeded; repeating the whole unit suite took 307 seconds across both attempts. The per-ground cases still read every measured roof, compare all three colour channels with Detailed and exercise the real map loader. Each failure now names the ground that exceeded its deadline. The coverage count and timeout are unchanged.

### 7 December 2026 · Manual production uploads and the live revision

At 00:00:07 UTC Cloudflare routed all production traffic to Worker version `5aec8c78-bb6e-4d5c-9dae-bc9b559153e4`. Its version metadata has no `COURSE_RELEASE_SHA` binding. The local Wrangler upload log records the same version and the primary checkout's game build directory. That checkout's reflog was on `81c54907425256af5ed7df5981c60d4de8f3faba`; the public HTML and all 183 frontend modules independently matched that build. GitHub run [47719436067](https://github.com/olovmelander/olovs-hemsida/actions/runs/47719436067) was still checking out the repository during the upload and later stopped before deployment. An operator could reproduce the omitted binding and checks through the repository's old package command. Route both package commands through the normal hosted release and keep a missing production marker visible until the serving deployment is reconciled.

An ordinary PowerShell status read interrupted the scoped-course rehearsal while it published its result. The process exited with Windows error EPERM, and the previous receipt still said the suite was running. The shared writer for rehearsals and GPU boots now retries a brief sharing conflict. A Windows test holds the actual file with Get-Content, first briefly and then through the retry limit. A permanent write error preserves the previous complete receipt and removes the temporary file.

A targeted trace of the newly photographed hole 9 pond at Tjusta held one proposed water body. The job still listed all 30, and the previous record held the other 29. An intercepted run of the original recording command would have replaced those 29 bodies and their reviews. Recording now requires a full trace covering each current body. The 24 traced and 20 untraced bodies at Bro Hof exercise the same check.

The full 29-body Tjusta trace had no seed near the pond beside hole 9. Four flights showed water about 357 m from the nearest registered shore. Across 899,546 m² of play corridors the calibrated search recovered a 42 m² persistent core and three agricultural roof components. The 30-body trace includes the 235.5 m² pond and has only roof components left. Both Bro Hof routings had complete two-flight coverage across 1,922,315 m². Withholding known Castle 9 and Stadium 5 pond footprints made both appear, and restoring them cleared each signal. A lower-confidence review of 38 Tjusta components also found existing channel and bank water among the tree and building shadows. The strict survey measures persistent open-water evidence; small or seasonally covered pools still depend on source review.

The reviewer saw a dark feature beside Tjusta’s third green. Four photos, eight raw laser cells above two metres, and the filmed putting sequence identify a 5.83 m evergreen whose shadow falls onto the green. The current automatic placement missed it. The locked replacement detector locates it within 0.62 m. Keep this identified tree as a positive control for future updates and the open green as a negative. On Bro Hof the same check finds the planted car-park tree and excludes two photographed lamp posts. A landmark check cannot add a crown to the unseen benchmark.

A full R4 field run on Bro Hof Stadium recorded one extra frame after phone rotation. The identical tool and candidate passed all 195 steps on a fresh run. The separate diagnostic observed zero extra frames with a fresh GPS fix, one as an old fix expired, and zero after expiry. Keep both receipts. On the public Tjusta Worker a 14-check hardware smoke passed while the full tour stopped at the hidden saved-rounds back button. A boot smoke cannot establish that the saved-round journey works. [Local field circuits](../course-workflows/tjusta/local-worker-field-review-r4.json)

Tjusta’s thirteenth showed three water carries on the yellow tee. Two adjacent published stream records overlap by 1.06 mm along the dogleg. The phone now shows 79–92 m, then 106–112 m, preserving the 14.62 m of dry ground between those passages. On any hole, check the selected tee’s played route against the actual banks. A straight line to the green can miss a crossing on the dogleg. The two Bro Hof routings kept the same water readings on all 162 tee approaches.

One hosted Course Doctor run reported a map-building mismatch for Bro Hof’s castle and pavilion. Repeating the comparison in that run produced different results. Both buildings matched locally on Node 24.20.0 and 24.22.3. The draw check now identifies the differing fields and separately reports a building with no drawable faces at the terrain heights. Moving the Tjusta clubhouse by 10 m changes its feet and source mesh. Removing its height samples produces the terrain diagnosis.

The original Tjusta vegetation stage found the photographed third-green crown within 0.79 m, then classified the single-cell core as a stand. Its radius was 0.564 m and its boundary prominence was zero. The same decision appears in the complete 66,263-candidate stage output and two independent crops of the source raster. Check measured landmarks against the completed vegetation registry before passing the stage. A recorded crown and a planted tree are different observations. The same controls retain the planted Bro Hof tree and keep both measured lamp-post positions clear.

Tjusta’s third-green evergreen shows why vegetation must check a photographed landmark as part of the production stage. The ordinary rebuild stopped there after mapping and before the next GPU bake. Separate source repairs can still be measured while a course is held. On hole 15 independent wet-side and dry-side controls established where to stop rendering a ditch. At the farm, loading the repaired facility file and map building payload in the actual players exposed a stale compiled map catalogue in the first preview. Record the two response hashes alongside the photographed detail. [Source repairs and release decision](courses/tjusta-walkthrough.md#december-7-release-decision) · [Player responses](../geo_data/course-v2/tjusta/acquisition/campus-source-review-829e0e15.json)

A second scope test substituted the actual earlier 734,132-byte Tjusta pack for the released
734,237-byte pack while requesting a Stadium pass. Comparing only the base's pack and terrain to
its own receipt missed Tjusta. The pass now obtains each routing's pack, terrain and surroundings
from the current catalogue and compares the resulting identity with the original prepared receipt.
The corrected plan includes both Stadium and Tjusta. An unchanged Castle remains outside the bakes.

A settled detailed gallery view can still be missing an asset. In the Tjusta and Bro Hof Stadium checks, the static server returned HTTP 404 for its own `GET /api/health`. Removing the published flag cloth from the Tjusta response produced another 404. The ordinary gallery drew 5,359,401 triangles and exited successfully. A separate native view confirmed the drawn fallback on Tjusta and the verified baked cloth on Bro Hof Stadium. Record the status, method and full URL and fail the view on that second response. Keep the screenshot for diagnosis. Both gallery commands use the same response check. An injected HTTP 500 reproduced the map failure. The former log filter accepted any matching URL suffix. The loopback health exception requires its actual 404 response. A remote health failure or a local 500 still fails the check. [Gallery regression](../tools/gpu-pass.node-test.mjs)

Trace a missed crown back to the stage that lost it before adjusting the detector. Tjusta’s original points can represent at most 81 of 109 marked trees, even with a perfect assignment to the scored sample. A multiscale search of the existing canopy produced possible centres for all 109. Photographic inspection and three-dimensional return profiles still admitted neighbouring crowns as duplicates. Keep the official one-to-one score and measure whether the next method selects distinct centres and rejects extras. A ceiling calculated with reference coordinates is only a way to locate the bottleneck. [Tjusta measurements](../geo_data/course-v2/tjusta/vegetation/review-2026-12-06/crown-selection-diagnosis.json)

A distinct tree can disappear twice. Tjusta’s northeast tree on hole 1 had a real machine candidate classified as a stand. The third-green tree also had a candidate, but the detailed player later discarded its recovered record. Search the stand inventory against the half-metre laser, corroborate isolated crowns on dated imagery, and check both native planters against tree and open-ground controls. Of 94 near-play suggestions, 38 already had a drawn tree within four metres. The remaining 56 still need photographic identification. Freeze both players’ placements before scoring a new reference round. [Native checks and queue](../geo_data/course-v2/tjusta/vegetation/review-2026-12-06/isolated-crown-player-check.json)

A fairway can contain a tree that matters to the shot. Tjusta’s ordinary detector found all three crowns on holes 1 and 2, then the fairway filter removed them. Search these exclusions before requesting new data. Four dated aerials show the crowns, and the hole guides corroborate their locations and counts. Keep the ordinary mowing rule for all other detections and check the actual drawing code in both players. The many-tree benchmark has a separate job. On eight previously scored plots, adding a pretrained RGB detector recovered zero additional marked trees and introduced one extra. [Fairway checks and detector results](../geo_data/course-v2/tjusta/vegetation/review-2026-12-06/fairway-crown-player-check.json)

Test corrupted baked products against the revision that produced the fixture. On Tjusta’s source follow-up, a stale Ängsö tint stopped three tests before they exercised their intended vista, scatter and water assertions. An intact recorded bake should pass a fixture control, changing the expected engine revision should reject it, and each corrupted product should fail at its own check. The release command independently computes the current source revisions. [Prepared startup tests](../tools/check-prepared-startup.test.mjs)


A split can look plausible in two aerial views and still place two trees on one reference crown. On Tjusta, three splits produced three extra trees, while four merges removed two extras and kept the same 204 matches on the 230 development crowns. Audit the uncertainty on both sides of a canopy boundary. Importing the finer detector also dropped four previously verified landmarks until the candidate builder reserved their IDs and the compiler restored their survey records. [Player comparisons](../geo_data/course-v2/tjusta/vegetation/review-2026-12-06/crown-group-development.json)

A dense patch can lose its shape twice. Subtracting every detector crown from the laser canopy left too little for the stand on Tjusta 9. Thinning its representatives again at low detail opened a larger gap. Preserve measured individual footprints and place representatives from the remaining reviewed cover. On Tjusta 10, a photographed timber pile contained zero trunks while two neighbouring crowns projected over the entire opening. Record both observations so a reviewer can decide whether to correct the crown shapes. [Tjusta pilot and player views](courses/tjusta-walkthrough.md#dense-woodland-on-holes-9-through-11)

On Tjusta, moving every development tree to its highest laser return reduced matches from 204 to 192. Two dated optical peaks also pointed to a candidate already held beside a logging track. Show the actual photo footprints before assigning a tree. On hole 10 an exposed timber stack had a misplaced trunk in both players. A separate narrow stack appeared fully covered on a 1 m grid and 97.22% covered at 0.25 m. Finer sampling helps diagnose the geometry. Native cameras show how far the branches actually extend. [Tjusta measurements and player views](courses/tjusta-walkthrough.md#timber-stacks-and-surviving-trees)

An individually confirmed tree can survive the detector and still disappear at the green surround. Check its position in both players. For the forest behind a hole, one polygon and a playing view can settle hundreds of placements together. Tjusta 9 retained the course-facing fringe and brought upper-canopy height within 0.87 m of the laser. [Tjusta 9 and 11](courses/tjusta-walkthrough.md#individual-trees-beside-play)

Tjusta's two restored singles drew correctly, but their review rows still carried the detector's estimated radii. Record the measured dimensions when confirming a single, so the review table and the compiled tree agree before the independent release check.

On logged ground, an older laser can place a tree where the newer photo shows a timber stack. A broad photo sample can pick up a surviving neighbour. At Tjusta's southern stack the removed crown had 39 upper laser cells over spring vegetation and only two over summer vegetation four years later. A neighbouring crown still overhangs the opening. Bro Hof's car-park tree was leafless in the older flight and green in the later one. Read the dated shapes before deciding what stands there. [Native player views and measurements](courses/tjusta-walkthrough.md#trees-on-the-logged-ground)

The first ten near-play locations prepared at Tjusta exposed two old crowns on logged ground outside the test plots. At eight other locations, shadows, touching crowns or the photo alignment left the tree count uncertain. Keeping that reading with the exact source and player evidence saves a second inspection on an unchanged build. Preparing ten locations from the existing inputs took 33 seconds at Tjusta and 50 seconds at Bro Hof. Capturing twenty optional game views took another 29 seconds on the first Tjusta comparison. Human review time was not timed separately. [Method and field results](courses/tjusta-walkthrough.md#near-play-trees-on-holes-3-and-11)

List the remaining errors before changing the detector. At Tjusta, one map of the 14 extra and seven missed trees beside play took 19 minutes to read. It gave two source-backed corrections, and showed that two extras were made by the counting: one by the 90 m line and one by the pairing order. A low share of summer foliage is weak evidence of a felled tree where the photo is registered by interpolation. Three trees that matched their marks read 0% to 5% there. A split held where the leafless photo showed a trunk shadow from each laser top. The detector had already proposed that split, but Course Doctor's near-tree review lists only possible removals and joins. [The 21 readings](courses/tjusta-walkthrough.md#every-extra-and-missed-tree-beside-play)

Draw a dense wood by rule and judge it as a wood. On Tjusta a person's outline of one wood took a sitting; the rule draws all 63 of the ground's woods in 23 seconds and lands a median 1.0 m from that hand-drawn edge. Fix the rule on ground whose state a person named, never on a tree count: counting the shadow between crowns as canopy was the only photo test that separated standing forest from logged ground, and tried on tree scores earlier the same day two other values had looked as good. Where the laser is older than the logging, say so on the map and stop counting: 10.6 ha of Tjusta carries trees no free source can confirm. A rule nobody read by eye does not use up ground, but only while its settings are stated and pinned before the fresh plots are marked, which is what admission checks. [The rule, its evidence and the counts](../geo_data/course-v2/tjusta/vegetation/review-2026-12-06/woods-rule-development.json)

Score a development candidate on the plots nothing was chosen on as well. For a day Tjusta's candidate was reported on its 14 development plots alone, where single trees outside the woods read 88.4% precision and 92.8% recall, and the work went into precision. The detector had been searched on those plots and every screen since judged on them. The eight plots round r2 had held out were spent and on disk, and scoring them took one command: 89.7% and 70.9%. The weak side was recall, in broadleaf trees in groups and on edges that an April laser sees as bare branches, and round r2's own record had said so. A spent held-out plot is still the only ground a setting was not fitted to. [Both sets, by kind of tree](courses/tjusta-walkthrough.md#the-woods-rule-in-the-pipeline-7-december)

Ask the newest photo about each tree's own crown before trusting it beside play. A wide photo disc passes a felled tree on its neighbours' foliage and passes over a standing tree in their shade. At Tjusta 24 drawn trees within 30 m of play had gone since the 2021 scan, 13 along one thinned fairway edge and one where a tee was built, and a 12 m pine in front of the 10th tee had never been placed. Three measurements a tree (the top of its own laser crown in the photo, the shadow it used to cast, a wide disc with neither) chose 91 of 721 drawn trees in a minute and held every one of the 24. They also chose 24 trees that stand and three that stand dead, so the measurements only chose the sheets: two readers a sheet, blind to the game and to each other, decided, and none of 41 controls the screen had passed was called gone. Do not turn such a screen into a rule. The same day it was tried where it seemed safest, on the ground logged since the scan (hold a tree whose crown top has left the photo), and tested on 50 randomly chosen trees before it was adopted: of the trees it would have dropped that two readers could settle, four were gone and eight stood, and it was taken out again. Fifty sheets cost two readers a quarter of an hour; ask them before a rule decides, not after. Check for an existing review path before adding one: the pine went in through the crown-fit recoveries the pipeline already had, after a new path written for it would have renumbered six reviewed trees and was stopped by their pinned ids. [The top-loss review](tree-placement-workflow.md#trees-beside-play-that-left-the-newest-photo)

A held-out round costs an hour when two blind readers read it, so run it early and expect to run it again. Tjusta's round r3 was kept sealed for five days as if it could be opened only once in the ground's life; opened, it took 25 minutes of reading. It did not pass: 10 of 14 canopy outlines where 13 are needed, and two scored single trees where 30 are. Half of that was the round's own rule, not the drawing. Two of the four failed outlines failed only on a reference height taken from every 1 m cell, against a drawing measured by its tree tops. All six drawn trees counted as extras stood where the readers had drawn canopy that the old laser could not outline. And squares cannot count single trees on a course where trees stand in groups. Each was visible on the spent plots beforehand (the height gap was already written down for one of them) and was registered again anyway. Before sealing a rule, score the spent plots with it and read every failure as a question about the rule first. Rehearsing the mechanics with made-up readings caught three plumbing faults and none of these, because made-up readings have no real canopy in them. The two closed woods that failed on edge are the drawing's: the woods rule thins a closed wood to 84 to 88% cover. [A fresh round read by two blind readers](tree-placement-workflow.md#a-fresh-round-read-by-two-blind-readers)

When a gate cannot be measured, measure what the golfer sees and count by reason before reading. The same afternoon the single trees beside play were sampled tree by tree: 80 drawn trees by seed and all 178 held ones, two blind readers a sheet. 95.4% of the drawn trees stand and 98.2% of the standing ones are drawn, on a ground whose release round had found two trees to score. The held crowns were not alike. Those held on a crown-disc photo conflict were standing trees two times in three and those on a played surface ten in eleven; the four other reasons together 5 in 106, and they were 106 of the 149 held crowns the readers could settle. Counting the held crowns by reason first would have left most of those sheets unread and pointed straight at the logged ground, where the same reason held 45 standing trees, nearly all along one hole. Ten standing trees held on the driving range were no tree fault at all: the range outline crosses a knoll and a wood edge. A cluster of good trees refused by one surface is a question about the surface. [Check the trees beside play one by one](tree-placement-workflow.md#check-the-trees-beside-play-one-by-one)

One tree check a ground, in place of rounds of squares (owner, 13 December 2026). The tree-by-tree reading above became a stage of the tree pipeline (`--stage review --only tree-check`) and the standard release measure: 80 drawn trees beside play by seed and every undecided not-drawn crown, two blind readers a batch, 90% on both questions, the agreed verdicts entered, one reading and one repeat, then the owner. It added one record (`tree-check.json`) and no new gate beside the old one: a passing check releases where the squares did not pass, and an owner's recorded decision still outranks it. See [the tree check](tree-placement-workflow.md#the-tree-check).

Measure speed against what is published, on the holes with the most trees. Tjusta's speed was first measured against a like-for-like stage with the same dense woods, on open holes, and read 4 to 8 ms a frame. The first pictures after the merge read 20 to 26 ms on the wooded holes, against 8 to 12 ms for the published course: the woods' fill, two thirds of the corridor's trees, was drawn as the heaviest model. It cost an hour to find and fix before the bake, and it would have cost a second full bake after it. [The wood's fill](tree-fill-tier-2026-12-13.md) has the rule and the numbers.

Play the full rounds on a real GPU, here, and give GitHub one. On 13 December 2026 Tjusta's pull request spent four runs of GitHub's browser job, about fifty minutes each, on failures that were not the course: thirteen rounds picked where one ground's map had changed (a rule edit had restamped nine grounds' records), a fixed 250 ms wait that a frame on a software renderer outlasts, a 1.2 s hold that the page took 2.5 s to answer inside, and the fix's ten-second expiry falling inside an interval that a slow flight had pushed late. Each passed on this machine's GPU in two minutes. A check whose failures are the test machine's slowness teaches nothing about the course and costs an hour a time. Every selected round is now played here first (`tools/check-release-rounds.mjs`, the rehearsal's `rounds` step: its own Worker on a free port, the built player, the real renderer), and GitHub plays the first routing of each changed ground, three at most. When a round fails on GitHub and passes here, look for a wait measured in milliseconds before looking at the course.

A rule that asks every course for a review on every shared change reviews none of them. From 6 December 2026 the live site took no release: each change to shared code marked all twelve grounds as visually changed, eight of them have no production profile, and the debt grew with every merge. Read by reason on 13 December, eleven of the twelve were marked only through what they share: the code, their prepared pictures baked again by it, a stamp on their map record. One course had changed itself (Tjusta), and one had a module of its own edited (Norrfällsviken's range). The owner's decision that day: a course changed itself is reviewed itself, and a shared change is reviewed on reference courses (`VISUAL_REFERENCE_GROUNDS`). When a gate is red for everything, sort its reasons before doing its work twelve times. And count what the new rule costs before naming its list: three reference courses were proposed, two of them had lost their dated photos from the machine, so the list began with the one ground that could be reviewed that day and grows by one each time a course passes its first review.

A colour verdict decides how a thing looks, never whether it is there. The orthophoto's land-cover record had already lost that argument over water (5 December); on 13 December it lost it over fields. The planters treated a mapped field as open land and Lätt 3D painted it as a field, but the detailed ground's colour refused the crop wherever a 12 m cell read as trees, and a June crop reads as trees: 45% of Tjusta's field land, a quarter or more at four other grounds. The rule went into one module both modes read (`field-ground.mjs`), and its test runs it on every published course's own fields and land cover, so a new ground is held to it by the ordinary suite rather than by a step someone must remember. When a fault turns up on one course, measure it on all of them before writing the fix: the survey took a minute and showed the rule, not Tjusta, was wrong. [The farm fields](visual-fields-2026-12-13.md)
