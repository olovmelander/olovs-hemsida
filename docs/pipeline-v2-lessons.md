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

- **Read the photographs behind the labels.** A Tjusta image captioned as the clubhouse terrace shows an inside stair. A differently labelled official photo shows the deck and another shows the open range shelter. The old practice page's unrelated-looking image filename leads to the outdoor mats. Side-specific comparison caught glazing that disappeared into the shelter wall. Count individual mat stations using the orthophoto and keep the count distinct from an estimate of their spacing. Tjusta's fifteen measured locations are shared by both modes. Keep the fourth short-game target pending until a source locates it. [Facility stage](../tools/facility-pipeline/README.md)

- **Isolate the object behind a visual observation.** The Tjusta 13 blind sheet appeared to show two pines without needles from the approach. Removing each identified crown individually showed visible needles on both at the original 87.08 m and current 80 m distances. The apparent sparseness remains a visual question. The same procedure detected a deliberately missing crown on the Bro Hof control. On Tjusta 12 the undraped water renderer reproduced two long gaps and left a real dry land interval intact. Use the fixed cameras and measured controls when reviewing new player output. [Measurements and reproduction](course-visual-review.md#measured-render-comparisons)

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

On the 13th at Tjusta, the native approach clipped 61% of the foreground pine's needles. Shifting the frame at the same camera position exposed the full crown and separated its dark foliage from the forest behind it. The original positive pixel count would also accept one isolated tuft. Check the horizontal and vertical spread of the stable needle pixels across the visible crown window as well as their area. All twenty measurements in five genuine captures passed with the existing pictures. The partial-crown regression fails. [Source and optical measurements](https://github.com/olovmelander/olovs-hemsida/blob/c61097df/geo_data/course-v2/tjusta/acquisition/hole-13-pine-coverage.json)

The Tjusta 15 release sheet drew blue through the first 24 m of a recorded agricultural ditch. Independent flights showed turf up to the headwall. Both field modes respected the crossing. The mapping review had coloured every stream alike and used the retained pond shapes before tracing. Preparing a source overlay now reads the finished pack's water, islands and measured banks. The photograph labels contextual drains separately, and a pixel test covers the wet and dry sections of a crossing.

Tjusta’s thirteenth showed three water carries on the yellow tee. Two adjacent published stream records overlap by 1.06 mm along the dogleg. The phone now shows 79–92 m, then 106–112 m, preserving the 14.62 m of dry ground between those passages. On any hole, check the selected tee’s played route against the actual banks. A straight line to the green can miss a crossing on the dogleg. The two Bro Hof routings kept the same water readings on all 162 tee approaches.

Two course rehearsals started 26 ms apart on 6 December and both selected `rh-1206T214432`. One reported an index lock. The surviving path resolved to a third commit. Rehearsals now reserve short paths atomically and record the actual Git commit and tree in the reserved checkout before and after the steps. Reference qualification rejects a successful receipt without those two observations. [Clean rehearsal](../tools/course-rehearsal.mjs)

### First pictures of the unprepared candidate, 6 December 2026

The newly promoted Tjusta pack `0a1c3f9a` correctly dropped its predecessor's GPU products. The former
quality step stopped before the first pictures on the missing detailed water preparation. On the same
source, the preliminary gate verifies the pack, course and ground bytes against the passed validation, lists
the pending product, and allows the first pictures. Ordinary quality remains red. The post-bake release
check independently rejects missing or stale products. On the previous served renderer, the real Stadium
and Castle both verified all four prepared product families. Removing only Stadium's existing water from
a copy of the catalogue blocked the preliminary and final checks. Independent Bro Hof crossing faults
still block first pictures. [Normal rebuild and verification commands](pipeline-v2.md)

Before the first detailed water bake at Tjusta, the quality checker identified the missing routing product, but the doctor showed only a count. Pass each original error through to the diagnostic. The later stage-8 fix gives validated missing products a producing action. [Doctor regression](../tools/course-tools.node-test.mjs)

A shared visual change reopened qualification on all twelve grounds. For eight of them the initial instruction to take release pictures ended immediately at a missing production profile. The release check and Course Doctor now report the profile or dated photo pin that the camera needs before a GPU is reserved. The photographer uses the same prerequisite, and a ground with its sources ready still proceeds to the blind review.

The 6 December fleet boot reported successful WebGPU and WebGL2 frames at HI and LO. The elapsed steps were 677 and 397 seconds. Its report recorded the course names and URLs but lacked the identity of the served player, pack and prepared products. The normal boot now captures those identities before and after the run. The reference Doctor also requires the exact clean rehearsal, its step logs and current generated documentation.

A newly promoted Tjusta pack passed its source and pre-bake draw checks while Course Doctor still
sent the user back to its passing pre-bake check. Classify the absent or stale GPU result once,
using the same pack and ground evidence as the phased quality gate. Point to first pictures,
the applicable GPU pass and strict post-bake verification. Preserve independent geometry failures.
[Phased quality and Doctor regression](../tools/course-tools.node-test.mjs)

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

The hole 2 survey at Tjusta added a verified northern ditch window to the 2021, 2023 and 2025 orthophoto records. All three source checksums remained on the earlier files while production already pinned the new bytes. The clean rehearsal first exposed the drift. Doctor now names the failing source at stage 1, the inventory and production source steps both stop on a mismatch, and the explicit per-path recorder updates both source and artifact registrations. Bro Hof’s ground-ring evidence exercises a file registered both ways.

Running the pre-publication outline check on the Bro Hof records once omitted Stadium’s fourth-hole fairway entirely. Its northern boundary was 7.56 m from the dated cut. Tjusta’s pre-publication check also omitted all its measured fairway arcs. Course Doctor now evaluates each available routing at stage 3 and carries its measured errors and source limitations through registration.

After Tjusta’s photo records were re-pinned, all 469 tile entries and the playing pack were identical. The ground manifest changed. Promotion carried four prepared product families for the earlier ground, and the first-picture gate stopped on stale water. A bounded manifest refresh now checks the identities used by the actual player. Both Bro Hof routes retain their products on a label change.

A rehearsal of Tjusta’s reference branch correctly stopped for a stale walkthrough and catalogue, but its receipt cited “unpublished gallery course”. A passing gallery test had deliberately printed that error. Use the runner’s final failure report and its last retry for the reason shown by Course Doctor. Keep the original step log and both attempts.
Three clean rehearsals timed out in the same 15-second roof parity test. It read twelve grounds through different native map imports under a single deadline. On 7 December the install and fixtures succeeded; repeating the whole unit suite took 307 seconds across both attempts. The per-ground cases still read every measured roof, compare all three colour channels with Detailed and exercise the real map loader. Each failure now names the ground that exceeded its deadline. The coverage count and timeout are unchanged.

Restoring the 4.75 ha woodland at Tjusta 2 added 88 detected crowns. First-generation numbering reassigned 4,599 of 9,155 unchanged tree locations between two candidates. In the previous public registry comparison 8,545 of 9,146 unchanged locations had new IDs, which also changed drawn species, heading and variation. Machine updates now retain the immutable preceding registry independently of terrain control. Use the existing spatial ID matcher and verify the actual emitted records before assembly. Repeated inputs retain the same baseline.

### 7 December 2026 · Manual production uploads and the live revision

At 00:00:07 UTC Cloudflare routed all production traffic to Worker version `5aec8c78-bb6e-4d5c-9dae-bc9b559153e4`. Its version metadata has no `COURSE_RELEASE_SHA` binding. The local Wrangler upload log records the same version and the primary checkout's game build directory. That checkout's reflog was on `81c54907425256af5ed7df5981c60d4de8f3faba`; the public HTML and all 183 frontend modules independently matched that build. GitHub run [47719436067](https://github.com/olovmelander/olovs-hemsida/actions/runs/47719436067) was still checking out the repository during the upload and later stopped before deployment. An operator could reproduce the omitted binding and checks through the repository's old package command. Route both package commands through the normal hosted release and keep a missing production marker visible until the serving deployment is reconciled.

The blind room contained the composite overview and full Detailed approach, while the 824 × 1830 phone panels remained in the photographer's directory. The northern ditch on Tjusta 2 and the apparent canopy barrier on 8 both required a native map view to investigate. The existing verified game and dated photo panels now accompany each overview under neutral names. The isolated folder retains only pictures, and each required verdict still belongs to the same photographed sheet.

A targeted trace of the newly photographed hole 9 pond at Tjusta held one proposed water body. The job still listed all 30, and the previous record held the other 29. An intercepted run of the original recording command would have replaced those 29 bodies and their reviews. Recording now requires a full trace covering each current body. The 24 traced and 20 untraced bodies at Bro Hof exercise the same check.

The full 29-body Tjusta trace had no seed near the pond beside hole 9. Four flights showed water about 357 m from the nearest registered shore. Across 899,546 m² of play corridors the calibrated search recovered a 42 m² persistent core and three agricultural roof components. The 30-body trace includes the 235.5 m² pond and has only roof components left. Both Bro Hof routings had complete two-flight coverage across 1,922,315 m². Withholding known Castle 9 and Stadium 5 pond footprints made both appear, and restoring them cleared each signal. A lower-confidence review of 38 Tjusta components also found existing channel and bank water among the tree and building shadows. The strict survey measures persistent open-water evidence; small or seasonally covered pools still depend on source review.

Four orthophotos, eight half-metre canopy-height cells above two metres, and the filmed putting sequence identify a 5.83 m evergreen just east of Tjusta’s third green. The automatic reference candidate missed it. The locked replacement detector locates it within 0.62 m. Bro Hof supplies an independent control: its checked object tiles contain the planted car-park tree and leave both photographed lamp posts clear. These landmarks preserve known identities across updates. Their results leave the held-out detector score unchanged.

The original Tjusta vegetation stage found the photographed third-green crown within 0.79 m, then classified the single-cell core as a stand. Its radius was 0.564 m and its boundary prominence was zero. The same decision appears in the complete 66,263-candidate stage output and two independent crops of the source raster. Check measured landmarks against the completed vegetation registry before passing the stage. A recorded crown and a planted tree are different observations. The same controls retain the planted Bro Hof tree and keep both measured lamp-post positions clear.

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

A second scope test substituted the actual earlier 734,132-byte Tjusta pack for the released
734,237-byte pack while requesting a Stadium pass. Comparing only the base's pack and terrain to
its own receipt missed Tjusta. The pass now obtains each routing's pack, terrain and surroundings
from the current catalogue and compares the resulting identity with the original prepared receipt.
The corrected plan includes both Stadium and Tjusta. An unchanged Castle remains outside the bakes.

A settled detailed gallery view can still be missing an asset. In the Tjusta and Bro Hof Stadium checks, the static server returned HTTP 404 for its own `GET /api/health`. Removing the published flag cloth from the Tjusta response produced another 404. The ordinary gallery drew 5,359,401 triangles and exited successfully. A separate native view confirmed the drawn fallback on Tjusta and the verified baked cloth on Bro Hof Stadium. Record the status, method and full URL and fail the view on that second response. Keep the screenshot for diagnosis. Both gallery commands use the same response check. An injected HTTP 500 reproduced the map failure. The former log filter accepted any matching URL suffix. The loopback health exception requires its actual 404 response. A remote health failure or a local 500 still fails the check. [Gallery regression](../tools/gpu-pass.node-test.mjs)
