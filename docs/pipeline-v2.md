# A golf course, start to finish (pipeline v2)

How a course is built or improved here: the order of the work, the tool for each step, and the gate each step
has to pass before the next one starts. The [course production workflow](course-production-workflow.md) says
what a course must prove; this says how to get there without finding the faults last.

It was first written from Bro Hof Slott (two 18-hole routings on one new ground, November 2026), which went from
mapping to live in one evening, and found five real faults late, all of them by looking at a picture. The
process below exists so that the next course finds them at the stage that made them. Nothing in it is specific
to one course: a new ground needs its own configuration and decision files, and no new compiler, tracer or
loader.

- **Starting any sitting:** `node tools/course-doctor.mjs --ground <ground>` reads every record of the ground and
  sorts what it finds: broken, to do, the owner's, known faults, holding. Without `--ground` it lists every ground
  in a line each, and `--machine` says whether this machine can run each part of the pipeline today.
  `--private` lists the private source data each ground was built from, which only the machine that fetched it
  holds: that is the list to back up.
- **Building a new ground:** follow the stages in order.
- **Improving a published ground:** start at [its walkthrough](#the-walkthrough), then use
  [the upgrade table](#improving-a-published-course).

## The short path

All of it for a new ground, a line a stage. Everything further down says what a line does and why its gate is there.

```sh
node tools/course-doctor.mjs --machine                          # 0    can this machine trace, look and build today?
#  write the card (course-workflows/<ground>/ground.json), fetch the sources, set the frame       1, 2
node tools/course-rebuild.mjs --ground <ground> --to review     # 3    trace, measure decks and sand, draw the rings that need a look
#  look; record; the blind sheets to the second reviewer; answer its doubts; fix a decision and run the line again
node packages/course-workflow/ground-card.mjs --ground <ground> --apply   # 5  its rows into the ten tables that name a ground
node tools/course-rebuild.mjs --ground <ground> --from layers   # 4, 5 model, six stages, promote, roofs, quality gate, map, walkthrough
node tools/course-walkthrough.mjs --ground <ground> --pictures  # 6    the first pictures, before any bake
BANVY_GPU=1 node tools/gpu-pass.mjs [--only <slugs>]            # 8    one bake
node tools/course-rehearsal.mjs --ground <ground>               # 8    what CI runs, in a clean worktree of the commit
#  the pull request, the four pipelines on main, the live site                                    9
```

An upgrade is the same with `--from <step>`: change the one decision, and run from the step that reads it. The
loop of stage 3 (a decision, a trace, a look) is where a course is made right, and it is short on purpose: a look
is kept ring by ring, so a trace again asks for a look at the rings that moved and at no others.

## The rules

1. **Measured before drawn, and judgement kept as data.** Outlines come from the photo, heights from the laser,
   lengths from the card. What a person decided lives in a decision file with its reason, so a tool can be run
   again. A wrong outline is fixed by changing a decision and tracing again, never by editing a result.
2. **Every stage ends at a gate.** A gate is a check that fails, or a look that is recorded. A score nobody
   reads is not a gate: the tracer scored thirteen wrong tee decks low, and the number sat in a report.
3. **Pictures come early.** The photo under every ring after tracing; the first pictures of the course before
   any bake; the phone map before merging. A fault found by a picture becomes a check before the work goes on.
4. **One bake, and only of what changed.** Each course's prepared data answers to a source revision of its own
   (`tools/course-source-revision.mjs`, 27 November 2026). An edit to engine code every course runs turns off every
   course's prepared data until all are baked again. An edit to one ground's own modules (its scenery module and
   what only it imports, its terrain contract) turns off that ground's. A new ground bakes itself. Code no player
   loads (the tree compilers, the ground specs) bakes nothing. Finish the edits, look, then bake once, with
   `gpu-pass.mjs --only <slugs>` when the change was a ground's own.
   The command compares each routing's current pack, terrain, surroundings and engine revision with its preparation at the branch's merge
   base (`--base-ref` defaults to `origin/main`). A shared engine change therefore covers every affected course,
   even after the current candidate has been baked. Each scoped gallery includes the affected views and one
   control from another ground. A shared map-code change runs the full map gallery. To see the exact camera
   IDs before drawing, run `node tools/gfx-gallery.mjs --course <slugs> --list` and the same with `map-gallery.mjs`.
   After promotion, the rebuild's `quality` step uses `check-course-quality.mjs --ground <id> --phase before-bake`.
   Every source and draw error blocks the first pictures. An absent detailed-water preparation is pending only
   when a passed validation identifies the exact promoted pack and ground, and their identity differs from
   the released catalogue. The report names each pending routing and keeps its full-quality result red.
   Course Doctor assigns a validated missing bake to stage 8. Its next command draws the first pictures.
   The following commands run the affected GPU pass and verify its exact products with `--phase after-bake`.
   A changed or unverified source remains a source-stage finding.
   Draw the first pictures, run the GPU pass, and review the resulting candidate. The rebuild's `verdict` step
   runs `--phase after-bake` against the published assets before admitting the visual verdict. Each selected
   routing must have its exact pack, startup, water (or verified unsupported receipt), tints, vista and scatter.
5. **What CI runs, run first, in a clean checkout.** This machine has private caches CI does not, so a check
   that passes here can still fail there.
6. **Say what is not right.** A course is accepted on its walkthrough, whose numbers are generated and whose
   list of known faults is written by hand. An empty list is not believable.
7. **One GPU pass at a time on the machine.** The owner lifted the quiet rule on 26 November 2026: CPU and GPU may
   run at full speed, and a GPU sitting needs no asking first. What remains is the order and the neighbours:
   pictures before the bake, one bake when the engine edits are finished, and never two passes at once (each
   takes a port of its own, but they share one GPU, and a second one distorts the first one's boots).
8. **The owner's eye is a source.** Five of the six tasks of the night of 27 November began with a fault the
   owner had seen while playing or looking, told in a sentence and twice with a screenshot: good shots ruled out
   of bounds, a tee that felt off, squares in the water, rough where the range's apron is. Find the place
   (`V3D.setView`, a top-down picture, the before switches), put the fault in the walkthrough's table with how
   it was found, fix it at the stage that made it, and add the check that would have found it. That loop is
   the acceptance that happens.

## The sittings

Bro Hof was done in one evening against a shutdown at 03:00. The trees were cut short, missed their gate and
used up their unseen sample. Plan a ground as four sittings instead:

| Sitting | Stages | Machine | Ends when |
| --- | --- | --- | --- |
| 1. Sources and outlines | 0 to 3 | CPU | every ring has been looked at and the look is recorded |
| 2. A first course | 4 to 6 | CPU, then a short GPU look | the first pictures are clean, with automatic trees |
| 3. Trees | 7 | CPU, half a day or more | the benchmark is scored, and the owner has decided if it missed |
| Release of a ground with a retained placement gate | 7, 9 | CPU, during admission | The active benchmark and publication authority must agree. The served individual tree positions must match the reviewed table and meet the decision's precision and recall against the frozen evaluation windows. Local staging can still produce pictures. Before migrations and Worker deployment, `node tools/check-worker-tree-admission.mjs` compares the built assets with the live course, its serving indexes and previously deployed placement decisions. |
| 4. Release | 8 and 9 | one GPU sitting | four green pipelines and a look at the live site |

Sitting 3 can come after a first release: a ground is complete with automatic trees, and placed trees are an
upgrade. Never start the tree pipeline with a deadline in the same sitting.

## The stages

Commands run from the repository root. `PX` is
`pixi run --manifest-path packages/course-geo/toolchain/pixi.toml --frozen`; Python steps add `-e mapping`.

Stages 3 to 5 and the CPU half of stage 8 are one command, which runs the steps below in their one order, stops
at the ring review until the look is recorded, and starts nothing on the GPU:

```sh
node tools/course-rebuild.mjs --ground <ground> --dry-run            # the steps and their commands
node tools/course-rebuild.mjs --ground <ground> [--from <step>] [--to <step>] [--compare <leaf-off photo>]
```

A ground has the steps it has files for. A new one traces from its card alone (`--to review`), long before it has
a production profile; an older one with its own builder has the looks at its exported outlines and the steps
that follow a republished pack (`roofs`, the quality gate, the map's pictures, the walkthrough), with its own
builder's commands between them, which its walkthrough lists.

### 0. Preflight

- The tools run: `node tools/course-doctor.mjs --machine` (Node 22 or later; the Python libraries the looking
  tools need, and separately the ones the tracer needs; Blender).
- `node packages/course-workflow/cli.mjs check` passes, and `git status` is clean on a new branch.
- The raw caches named in the ground's handover are on disk. They are never downloaded twice.
- The ground's card is written: `course-workflows/<ground>/ground.json` holds every fact a person chooses for the
  ground (club, place, tees and their colours, search words, poster holes, gallery views), once. Every published
  ground has one.
  `node packages/course-workflow/ground-card.mjs --ground <ground>` then lists every table the ground is missing
  from, and `--apply` adds its rows to them at stage 5 (`--rows` prints them).

**Gate:** every line above. If a tool fails to load for a reason that is the machine's, stop and tell the owner.
Do not work round a security control. On 25 November 2026 Windows Smart App Control began refusing conda-forge's
NumPy and SciPy extension modules, which stopped the tracer. The owner chose to try the official PyPI builds of
the same versions, which it accepts, so on Windows the mapping environment now takes its Python libraries from
PyPI (`packages/course-geo/toolchain/README.md`); the tracer reproduced the published outlines byte for byte.
The first import after a fresh install can be refused once while the verdict arrives: run it again.

### 1. Sources

Club pages and card, OpenStreetMap, orthophoto windows, laser. Take **two photo years**: the newest leaf-on
photo for tracing, and a leaf-off one, which shows tee decks under crowns and anything rebuilt between the two.

| Do | Tool |
| --- | --- |
| Club sources, card, OSM, photo windows, dense laser by the buildings | `packages/course-geo/intake/*` |
| Check the card’s sums, stroke indexes and tee lengths against a second source | `packages/course-geo/intake/verify-scorecard.mjs --card <card> --compare <independent-card>`. A dated, handicap-qualifying GIT tournament can establish the course used in competition. Record the event, course, tees and per-hole values. [Tjusta example](../tjustabuild/reference/club-scorecard-git-2026.json) |
| Write the dossier and the source manifest | `docs/courses/<ground>-source-research.md`, `geo_data/course-v2/<ground>/source-manifest.json` |

**Gate:** `node packages/course-geo/check-manifests.mjs` passes; the card's totals agree with its holes; every
source has a date, a licence and a checksum; club and guide images are marked reference only.

### 2. Ground

One frame per physical ground, and the standard 469-tile terrain.

| Do | Tool |
| --- | --- |
| Frame, ring spec, terrain rings | `packages/course-v2/<ground>-ground-{graph,rings}.mjs`, `ground-rings-registry.mjs` |

**Gate:** 469 tiles, edge difference 0, laser against terrain median 0.00 m. Write down the date of the laser
and of the photo: where the ground was rebuilt between them (a filled pond, a new tee, a building site), the
terrain is the older truth and the walkthrough has to say so. A terrain model is a mosaic of flights: the one
date in its source record is its newest patch (Bro Hof's said June 2025; the ground under Castle 7 and 18 was
flown in 2020-21). The walkthrough prints the flights' range from the discovery record; believe that.

### 3. Outlines

Greens, tees, fairways, bunkers and waste areas are traced from decisions. Each routing has a `decisions.json`
(hole lines, tee decks by name, a seed per green, any ring a reviewer drew); the ground has `sand-decisions.json`
and `layer-decisions.json` (practice areas, walls, bridges, plates, cart rows). Each entry says why.

If dated imagery distinguishes vegetated drainage from open water, register the surveyed bank controls and private native rasters under `channelBedSurvey` in the routing's `mapping/course-input.json`. The compile step remeasures the registered sections before consuming the rings. A shifted section, stale flight or missing raster stops the rebuild. The two views use the same source footprint and observed surface. [Tjusta's wet, vegetated and dry controls](../geo_data/course-v2/tjusta/water/review-2026-12-06/README.md)

If a reviewed bank crosses another bank or transect, compile reports the reach and the two segment indices. Inspect the native flights at the bend. Where the source way turns too sharply for perpendicular sections, register local `photoTransects` with their station index, origin and unit normal. Remeasure with `verify_channel_beds.py --config <course-input.json> --write`, check the sections on either side, then rerun compile.

On a ground with the shared layer builder, record water crossings in the adjacent `crossing-review.json`. Run
`node packages/course-geo/mapping/crossing-review.mjs --config <build>/mapping/trace-config.json`.
It intersects mapped channels with each routing and with roads, paths and cart paths inside the trace box.
Each intersection needs a dated photographic disposition and reason. Record confirmed spans away from those
lines in the same inventory, with an independent location, ID, width and material where observable. A hidden
crossing stays unresolved. Recheck after a change of flight, channel or access geometry. The layers step runs
this gate before starting the private image or terrain work.

The published quality gate compares source geometry with the detailed CPU draw inputs and the map's actual
colour and material-mask calls. Its per-routing `drawProof` groups ground features by their nearest hole line
and preserves authored hole ownership. New packs carry the source IDs of water pieces and bunkers. Older packs
are joined to the current source model by the complete geometry. Island cutouts are checked even on islands
too small for a terrain or map-raster sample. The prepared boot's water levels are compared with the map's
shore levels within 0.02 m near play and 0.10 m farther away. The GLB is simplified in memory and compared with
the published replacement footprints and raised map masses. Full-detail tree positions, heights and species are
checked within 90 m of the lines of play, with a separate count of low-quality stand and woodland thinning.
The report names changed tree IDs or stand tile/positions, the hole, and the exclusion seen in the detailed view.
Before the quality check, `node tools/bake-map-tree-placement.mjs --ground <id>` derives the map's omissions at
the exact candidate coordinates rejected by the detailed atlas, apron or campus. Each routing's small record in
`apps/golf/public/models/map-tree-placement/` is bound to the pack, ground, mowing, landcover and club sources.
Run with `--check` to compare the record with a fresh calculation. Any republished pack moves its pin, and the map
then plants with no omission or seat at all, so the rebuild's `quality` step bakes it again on every ground that has
one, whichever builder made the ground (Johannesberg's hard-ground republish of 14 December left it stale and the
map stood a pine through the range shelter's roof; run the whole step, never a hand list). Missing detailed trees or changed species
and heights need a planter fix. The bake stops and names them. A tree standing in a club building's footprint is
omitted wherever the building stands, near play or not (13 December: Johannesberg's roof returns at its barns,
off every line of play, stood on the map only). The comparison runs on a ground with reviewed crossings, a
landmark survey or tree plots; a ground with none (an own-builder ground) gets its record once it records a
landmark. And a correction a ground's scenery module makes at boot from its own review is invisible to the map:
carry the review in the course model, so both modes read it from the pack (Johannesberg's ground-surface review,
`johannesbergbuild/mapping/apply-ground-surface-review.mjs`).
The later image review covers seasonal appearance, glint, far canopy and the camera's actual LOD.
The doctor reports the photographed crossings at stage 4 with `--ready crossings`. Its `--ready map` and
`--ready release` views also report the draw inputs by routing at stage 5. A hidden or missing span names the
source record and the command to run after correcting it.

| Do | Tool |
| --- | --- |
| Where no club map gives the routing: put a guide's hole plates on the photo and read each plate's tee and flag in SWEREF 99 TM | `$PX -e mapping python packages/course-geo/mapping/register-guide-plates.py --config <build>/mapping/trace-config.json --plates '<dir>/h{hole:02d}.webp' --out <build>/mapping/guide-plates.json` |
| Check that the decision files can be traced (every card tee has a deck, every OSM id exists, nothing leaves the box) | `node packages/course-geo/mapping/check-decisions.mjs --config <build>/mapping/trace-config.json` |
| Trace | `$PX -e mapping python packages/course-geo/mapping/trace-course-surfaces.py --config <build>/mapping/trace-config.json --cache <build>/cache/mapping` The CLI pins the BLAS count before importing NumPy. Its cache includes the training code, numerical environment, lattice, and the hole numbers and pars used for teaching. |
| Measure the terrain under every tee deck | `node packages/course-geo/mapping/deck-ground.mjs --config <build>/mapping/trace-config.json --record` (`--around <ring id>` prints the heights round one; `--check`, in the rebuild's `review` step, fails when a ring was redrawn after the decks were measured: then `--from decks`) |
| Read the photo round every hole against the model's sand, both ways | `$PX -e mapping python packages/course-geo/mapping/audit-sand.py --config <build>/mapping/trace-config.json --compare <leaf-off photo>` |
| Correct a sand lip or shaded face identified on two dated photos | Keep its extracted candidate in `sand-decisions.json`. Its optional `reviewedBoundary` binds a surveyed ring to the seed and both photo checksums. Compare distinct points along the disputed side before running the trace and sand audit. |
| Say what each thing it named is | `node packages/course-geo/mapping/sand-audit.mjs --build <build> --verdict id="what it is"` or `--fault id="what is wrong, and what will put it right"` |
| Water, facilities, infrastructure, from the ground's `layer-decisions.json` | `mapping/prepare-osm-context.py`, then `$PX -e mapping python packages/course-geo/mapping/build-layers.py --config <build>/mapping/trace-config.json` (one builder for every ground: a ground brings decisions, not a script) |
| Every water body traced from the photos and the laser, on a published ground (its packs drawn from the record, whatever builder made them) | `node tools/water-trace.mjs --ground <ground>`, then `--record`, the blind sheets to the `ring-reviewer` agent and `--second`, each doubt answered (a decision in `geo_data/course-v2/<ground>/water/water-decisions.json` and a trace again, or `--resolve`/`--fault`), `--check --looked`; see [the water tracing](water-tracing-2026-12-05.md) |
| The rock beside play and its boulders, traced from the photos and the laser, on a published ground (its packs draw the areas as rock and stand the stones, in both modes) | `node tools/rock-trace.mjs --ground <ground>`, then `--record`, the blind sheets to the `ring-reviewer` agent and `--second`, each doubt answered (`--resolve`/`--fault`), `--check --looked`; see [the rock tracing](rock-tracing-2026-12-14.md) |
| The hard ground round the club (yards, car parks, terraces, and the roads and paths through them), traced from the photos and the laser on a published ground and written into its builder models (both modes draw hardstanding, car parks and ways already) | `node tools/hard-ground-trace.mjs --ground <ground>`, then `--record`, the blind sheets to the `ring-reviewer` agent and `--second`, each doubt answered (a decision in `geo_data/course-v2/<ground>/hard-ground/hard-ground-decisions.json` and a trace again, or `--resolve`/`--fault`), `--check --looked`, `--apply --write`, then the stages or the builder's emit-pack; see [the hard-ground tracing](hard-ground-tracing-2026-12-14.md) |
| Which rings need a look: the new ones and the ones that moved | `node packages/course-geo/mapping/ring-review.mjs --build <build>` (it prints the command that draws them) |
| Those rings on the photo, both photo years; every ring, worst score first, the first time | `$PX -e mapping python packages/course-geo/mapping/render-ring-sheets.py --config <build>/mapping/trace-config.json --compare <leaf-off photo> [--only <ring id>,...]` |
| Record the panels actually examined | `node packages/course-geo/mapping/ring-review.mjs --build <build> --record --reviewer "<who, on what>" --looked <receipt.json>` |
| The same rings blind, for a second reviewer | `render-ring-sheets.py ... --blind [--only ...]`, then `node tools/course-review-run.mjs --rings <blind manifest.json>`. Import the independent verdict with `ring-review.mjs --build <build> --second <verdicts.json> [--manifest <blind manifest.json>]`. |
| Answer each doubt and each feature the reviewer could not judge | Use a dated second flight, a larger crop or ground evidence. Redraw if wrong. Record the evidence with `ring-review.mjs --build <build> --resolve id="why it stands"` or `--fault id="what is wrong or unknown, and what will settle it"`. |
| One place, large, with a grid and any layer drawn on it | `$PX -e mapping python packages/course-geo/mapping/render-photo-window.py --config <...> --at E N --span 80 --out <picture>` |
| Each hole whole, on the photo | `packages/course-workflow/render-source-overlays.py` (the mapping stage prints its command) |
| The owner's look, hole by hole | `node tools/course-review-page.mjs --ground <ground> --overlays <dir>`, then `--import <saved review> [--apply]` |

**Gate, in numbers:** every tee mark more than 5 m from its card length is explained in the walkthrough, not
warped away, and every deck `deck-ground.mjs` names has been looked at: a deck on its deck slopes under 2% in
the terrain, and one that slopes 5% or more is either off its deck or newer than the terrain. **Gate, by eye:**
both reviewers have seen the required panels as the outlines stand. Include fairways, waste and all
their parts and islands. Review point tee marks as locations. Record each look against the private
renderer's manifest, the sheet filenames and the number of labelled features actually examined per
sheet. Use the receipt format in [the reviewer brief](../.claude/agents/ring-reviewer.md#what-you-write).
Keep the JPEGs private. Only the evidence identities belong in the tracked review. Every tee or green
under the score line needs a verdict in words. Four of Bro Hof's wrong decks scored well.

**A look holds for a ring until that ring changes.** The record keeps where each ring lay and how large it was
(its centre, its box, its area and the length of its edge), and a look holds while none of them moves by more
than 0.3 m, or half a metre of edge, or half a square metre or half a percent of area: a trace again shifts a
ring by a centimetre, which no look can see, and a bite of a metre out of a green does not pass. The record
keeps what the look saw until the ring is looked at again, so small shifts add up against it. So a new
trace asks for a look at the rings that are new or moved and at no others, and `ring-review.mjs` prints the
command that draws exactly those. Until 27 November 2026 the record was one hash of the whole outline file:
moving one of Tjusta's greens by 0.9 m voided the look at all 104 rings and dropped the second look with every
answer given to it, so the sheets were drawn 14 times there and the blind look taken 7 times. A look that has
to be repeated whole is recorded without being taken. A look is also of a ring on a photo: outlines traced again
on another photo are looked at whole, however little they moved.

**The second look.** Whoever traced sees what they meant to draw. A second reviewer is given the blind sheets
only (hole order; no scores, no sources, no tee colours) and nothing else: not the decisions, not the first
look. Its doubts are recorded and bind: each is answered by redrawing, by a reason the ring stands, or by
keeping it as a fault that the walkthrough prints. An answer stays with its ring: when the outlines are traced
again, the second reviewer is shown the rings that moved (the doctor lists them), an open doubt on a redrawn
ring goes with the line it doubted, and nothing said of a ring that stayed where it was is asked for twice.
**Record a second look before you redraw what it doubts:** a look recorded after the re-trace is taken as a
look at the redrawn ring, so its doubt stays open on a line the reviewer never saw (Tjusta's 14th fairway, 6
December): answer it with the redrawing, and show the redrawn ring blind again. At Bro Hof it found a tee 3 m over a bank that the first look
had passed, found the two known offset tees again unprompted, and showed that five bunkers were newer than the
terrain. What it cannot judge (shade, crowns) it lists; measure those against the terrain.

**What has no line.** A look at every ring cannot see what was never drawn. `audit-sand.py` finds the bright sand
round every hole with the tracer's own measure and compares it with the model both ways: sand that no bunker or
waste area holds (each with what the map has there: a road, a roof, a shore, or nothing), and rings that hold
little sand or have sand outside their line. Every ring it names and every area on nothing mapped needs a
verdict from someone who looked at its sheet; a missed bunker or a ring on something that is not sand is kept
as a fault. At Bro Hof no bunker was missing; the three rings it named were exactly the three drawn by hand,
and one of those (a "waste area" on Castle 15) turned out to be dark bare ground. It shares the tracer's blind
spots: sand in deep shade, and sand that is not bright.

**The ground's age.** The terrain's record gives one date for a mosaic of flights, so the age of the ground under a
hole is measured instead, three ways. `deck-ground.mjs` names the tee decks that are not level and the bunkers
that lie in no bowl (all but two of Bro Hof's 102 measured bunkers lie 0.25 m or more under the ground round
them). `audit-sand.py --compare <older photo> --compare-captured <date>` reads every bunker on the older photo,
with that photo's own sand and turf levels, and names the ones that were grass then. The walkthrough prints
the signs by hole. A hole with several is one that was rebuilt after the terrain was flown: trust its outlines
from the newer photo, and expect its heights to be wrong. Bare soil reads as sand on a photo, so a bunker on what
was a building site shows only in the terrain; shade hides the rest, and the record says for which.

**The owner's look.** The review page is a local file with every hole's photo and model side by side, what the
checks flag, links into the app and seven verdicts a hole. It keeps its place in the browser and saves one
JSON file; `--import` checks it against what is published and keeps it as evidence, and `--apply` writes its
verdicts as the per-hole rows of the release review. A hole marked wrong stays open with the owner's words.
The page holds crops of the photo, so it lives in the build's private cache and is never published.

A guide plate or a club drawing names things and gives their order. It never places them: check each claim on
the photo.

**When the club has no map.** Tjusta's club publishes no hole map and OSM has no hole ways. A routing read from
the photos alone was right on ten holes and wrong on the rest: two holes swapped, and five tees on the wrong
deck, most of which both looks had doubted. golfisverige.com's hole plates are aerial photos with the yellow tee
and the flag drawn on. `register-guide-plates.py` finds each plate's photo on the orthophoto, with its scale
bounded by the card's length against the drawn tee-to-flag distance (left free, a plate finds a chance peak at a
third of its scale), and reads both marks. A fit whose marks leave the course is rejected; a par 3's plate shows
little but turf and usually is, so read it by eye or fit it on two greens it shows. A plate's drawn line also
gives a hole's bends.

**What the tracer reads from the ground's own configuration.** A ground's sand may not be Bro Hof's white marble:
`sand` in `trace-config.json` states its colour bands, measured on its own photo (Tjusta's raked sand is tan), and
`audit-sand.py` reads the same bands. The fairways have eight switches under `fairways`, each for a fault Tjusta
showed; a ground that sets none is traced as Bro Hof was:

- `training: "decision-lines"`: the turf model learns "fairway" from OSM's fairway outlines. Where those are few or
  old (Tjusta had six, of 2012) it learns that every other hole's fairway is rough and draws fragments. Taught
  from the holes' own lines instead, the 7 m either side of a par 4's or 5's line is fairway and the ground 26 to
  55 m from every line is rough (`skipHoles` names a line that carries over trees).
- `flights`: one model per photo year, and the fairway is what they agree on (the geometric mean of their
  verdicts). No single flight separated Tjusta's fairways from its semi-rough: pale in the June 2025 drought,
  striped in April 2021. One model over all the flights' features did not settle and is not offered.
- `ndviAbove`: the vegetation line. A drought photo's fairway reads NDVI 0.03 to 0.16; the default 0.12 threw
  half of it away before the model saw it.
- `holeReachMetres`: mown ground is shared out to the hole whose line is nearest, and to none beyond that reach.
  Without it a connected piece has one owner, and holes side by side in open ground are one piece (Tjusta's 1st
  took ten hectares; four holes got nothing).
- `fit: "settled"`: fits each fairway model to convergence. The turf model's fixed 900 steps are enough where the
  classes stand apart, as on a ground's verified outlines; fairway against rough from hole lines they never settle
  (the loss bounced between 0.5 and 1.3, the model's fairway accuracy between 0.61 and 0.92), and three hole lines
  moved 2 m took a quarter off Tjusta's 18th fairway. Settled, three samples of the same labels disagree on 0.9%
  of the ground. **A fairway that changes when nothing about it did is this fault: look for it.**
- `semiRough`: splits each par 4's and 5's mown ground into fairway and semi-rough (`split_semi_rough` in
  `turf_tracing.py`; `{}` takes its defaults in `SEMI_ROUGH`). The models above are taught fairway against
  rough, and mown semi-rough is neither: on a spring or drought photo it is mown grass, so they called it fairway,
  and the fairway's edge wandered 5 to 15 m between the two (Tjusta's 7th, 6 December). Short turf greens up
  later and browns earlier than the longer cut beside it, and the semi-rough is cut by rotaries that leave swirls
  where the fairway is even, so the two stand apart on each hole's own ground. Window by window along the line
  (160 m every 40 m), a linear discriminant is taught fairway from the line's 7 m strip and semi-rough from a 3 m
  band starting 3 m inside the mown ground's edge. It reads every flight's NDVI, brightness and near infrared,
  blurred 1.5 m, and the fine detail's energy. Where the line runs off the mown ground (over water or trees) the
  fairway is taught from the mown ground's deep interior. A window that cannot tell them apart keeps its mown
  ground whole: separation under 1, too little band, or under a third of its ground called fairway.
  **Pixel by pixel the swirls are noise:** blurred only 0.5 m and without the detail's energy, Tjusta's windows
  parted at 1 to 2; with them, at 2 to 5. Keep the band clear of the blur's reach: begun 1 m inside the edge, it
  took the rough's colour through the blur, and a hole with no semi-rough was split along it. Mowing stripes as
  a feature were tried and left out: they parted the two a little further but blurred the edge by their reach.
- `edge`: snaps each fairway to its mown edge on one flight (`{flight, reachMetres}`, `snap_fairway`). The split
  decides blurred pixels, so its edge lies a little inside the mown one and wanders with the windows; the eye
  finds the edge on the photo where it is plainest. `refine_ring` takes the ring's inside against its outside on
  that photo and moves each vertex along its normal to the strongest step, stiffly. Tjusta's is the June 2025
  drought, where the fairway is pale and even and the semi-rough green and swirled, and the newest year: on the
  7th the split left the landing area's right edge 10 m inside the pale ground. A snap that cannot tell the two
  sides apart (d' under 1) or moves the area by more than a third keeps the split's outline. **Look at the
  fairways on that photo at its own resolution:** at a hole's scale a 10 m error on a 40 m landing area hides.
- `mowerRadiusMetres`: an outline as a mower cuts it. A mown edge turns no tighter than the mower, so a bite a
  few metres deep, taken by a shadow, a dry patch or a pixel, is not the edge. `mower_smooth` blurs the
  fairway's signed distance over the radius and cuts it again at the level that keeps its area (Tjusta: 3 m).

The shared tracer fits continuous RGBI and texture profiles through each finished mower-smoothed ring by default.
It reads dated controls from the routing’s `mapping/fairway-edges.json`. A routing can name a different evidence
file with `fairwayEdgeEvidence`. Draft tracing can run before a survey exists. Review and export require the dated
controls for a shared-tracer routing with playing fairways. The final centimetre-rounded polygon must pass every
readable reference station. Set `fitFairwayEdges: false` to measure an established outline, as on Castle. Use `node packages/course-geo/mapping/fairway-edge.mjs
--build tjustabuild --check --json` to see each sided displacement, absolute normal median/p95, adjacent failing length,
and evidence coverage by piece and hole. A `sampled` result applies only to those dated arcs. Every changed ring still
needs both visual looks. For each uncertain edge record the reason, the missing evidence and a disposition.

The shared tracer fits continuous RGBI and texture profiles through each finished mower-smoothed fairway. Castle keeps
its established outline with `fitFairwayEdges: false`. Dated controls normally live in the routing’s `mapping/fairway-edges.json`.
Use `fairwayEdgeEvidence` to register a different path. The registered path takes precedence and must exist.

| Stage | Fairway evidence |

| Course Doctor before registration | As soon as a routing has traced polygons, `course-doctor.mjs --ground <id> --ready outlines` evaluates its photographed fairway edges. The same finding follows the routing through registration. |

| Trace and review | Run `node packages/course-geo/mapping/fairway-edge.mjs --build <build> --check --require-measured --json`. Each playing piece needs a dated boundary arc or a recorded source limitation with its feature ID, reason, next observation and dated flight IDs. A genuine short layout with greens and no fairways has a separate result. |

| Join a partially reviewed fairway | Put the observed perimeter under `reviewedFairwayOutlines[featureId]`. Record the same primary photo, seed digest, reviewer and uncertainty used for a reviewed arc. Supply the distinct comparison flight's `sourceId`, `captured`, `path` and `sha256` in `crosscheck`. Use `applyWithinBounds` for one or more EPSG:3006 rectangles covering the photographed reach. The normal trace stops when a new rectangular connector exceeds one fit-grid pixel (0.32 m) or a tighter recorded uncertainty. Place the extent where the source fits meet and review the new ring on both dated sheets. |

| Export and both modes | `fairway-edge-export.mjs` verifies the compiled vertices and tests the actual Detailed and Lätt boundaries against the same survey. Use `turfControls` to retain an observed approach or exclude a photographed rear collar. A one-sided observation can supply a single point. |

The output reports sided displacement, absolute normal median/p95, adjacent failing length and coverage by piece
and hole. Counts of passed stations apply to the sampled arcs. Every changed ring still needs both visual looks.

As soon as a new routing has traced polygons, `node tools/course-doctor.mjs --ground <id> --ready outlines` reports its measured fairway errors and source limitations. The same stage 3 findings follow the routing through catalogue registration.

A visually confirmed approach and collar can also supply a pair of interior control points.
Each `turfControls` entry names the feature, dated tile, the observed inside or outside points and the reason.
Keep an obscured side unscored and record what prevented identification.
The trace and both exported mode boundaries must retain the approach and leave the excluded turf clear of
every playing fairway. Course Doctor identifies the hole, feature and measured distance when either point fails.

Choose a new control on the photo with the model hidden. Record the flight, tile hash, the edge side and brackets.
Reproduce the measurements privately with the mapping Pixi environment and `python packages/course-geo/mapping/measure-fairway-edges.py
--build tjustabuild`. Independent fixed road junctions distinguish inter-flight registration from a different mowing cut.
To guide an unresolved edge, put a separately reviewed polyline in the routing decisions under `reviewedFairwayEdges[featureId]`.
Record its points in EPSG:3006, source ID, capture date, tile and SHA-256, seed SHA-256 from the trace report, reviewer,
reason and interpretation uncertainty in metres. The fitter still requires a stronger continuous edge on the photo.
For a source-supported retirement, `retiredFairways[featureId]` records the reviewed seed hash, dated sources, reviewer and reason.
A retired piece keeps its ID in the trace provenance. Keep the original held-out failure when choosing new authoring evidence.

After compiling and emitting a candidate, run `node packages/course-geo/mapping/fairway-edge-export.mjs --build tjustabuild
--pack <candidate-pack> --check`. The command checks every projected fairway vertex and applies the same detailed and light
boundary functions as the app to the dated stations. It accepts candidate paths through `--surfaces` and `--model`.
Playing-height terrain, screen scale and material appearance are checked in the field and visual gates.

A routing's `greenOpenMetres` (in its decisions) trims its greens: the model's green component follows a mowing
line or an apron out of the putting surface as a spike, and an opening of that radius takes it off. Its
`greenInsetMetres` and `greenReachMetres` start each model-traced green that far inside its component and stop the
edge search short of where it began: the component runs to the collar's outer edge, the strongest edge on a dry
summer's photo, and a search begun there stays there. Tjusta's greens came out 20 to 100% too large that way (the
3rd was drawn at 427 m2 and is 213), and neither look saw it at sheet scale: the second reviewer named only
"spurs". **Look at every green on the photo with its contrast stretched** (2nd to 98th percentile of the window):
the putting surface, its collar and the rough then stand apart, and a spring photo shows the surface as one even
colour. A green whose rim a shadow or an approach hides is drawn by hand as an oval or a closed curve, with what
it was read from. A kept bunker's `trimMetres` (in the sand decisions) takes a bare patch off its lip the same way.

The putting edge has its own check during outline review and again on the compiled model and both packed player boundaries during quality. On a native, dated photograph, identify the putting surface and the adjacent collar before looking at the traced ring. At each unmistakable station record one point on each turf type. The cut must fall between that pair. Register the survey with the routing's `greenEdgeEvidence`. The comparison flight and tracing tile must match their acquisition receipts. Record shadowed sectors separately with the observation needed to resolve them.

Run `node packages/course-geo/mapping/green-edge.mjs --build tjustabuild --pack apps/golf/public/courses/tjusta/pack.bin --check --json` or `node tools/course-doctor.mjs --ground tjusta --ready outlines`. Tjusta 3's three western pairs reject the archived November 427.416 m² outer-collar polygon and pass the current 212.744 m² putting green. Four western pairs on Bro Hof Stadium 3 provide an independent routing control. Other sectors and unsampled greens retain their stated limits.

An unrestricted second edge search can still return to the outside of a bright collar after its starting ring moves inward. For a documented local discrepancy a green decision may supply `reviewedArc` with the dated primary/comparison bytes, old centimetre-rounded polygon hash, photographed window and the line between two retained vertices. The tracer checks both joins, containment, the existing target of the route and the transition at the window. All rounded edges outside the local arc remain unchanged. The Tjusta source records the three recovered arcs and old coordinates. [Independent observations and original arc segments](../geo_data/course-v2/tjusta/acquisition/putting-collar-arcs.json)
**A third and a fourth photo year are cheap, and each showed something.** Tjusta's May 2023 photo showed the 4th
hole's yellow tee deck, built after the laser was flown and in shade on the tracing photo, and that a sand-bright
strip by the 18th tees is a 2.5 m trench and not a tee. Fetch them when a tee or a fairway will not settle.

### 4. Model

The full water trace also searches within 80 m of all play lines, including companion layouts, for persistent water outside the known pond and stream outlines. A new component carries a coordinate, area, dated photographic support and terrain-height variation. Inspect it before reference admission. A completed full trace can refresh this measurement with `node tools/water-trace.mjs --ground <id> --discover`. [Water survey and source dispositions](water-tracing-2026-12-05.md).

| Do | Tool |
| --- | --- |
| Field islands in the source, compiler and served pack | Compile and course quality compare each mapped land-use island to its dated input. The vegetation exclusion mask and both players preserve those islands, including wooded ground inside a farmland relation. |
| Compile each routing | `node packages/course-geo/mapping/compile-grid-course.mjs --config <build>/mapping/course-input.json` |
| Inventory the models in the source records | `$PX node packages/course-geo/inventory-models.mjs --ground <ground>` |

**Gate:** the build's own tests (copy `brohofbuild/course.node-test.mjs`: dry, sane in size, clear of each
other, lengths against the card); `inventory-models.mjs --check`.

### 5. A first course

With automatic trees, so that everything else can be looked at.

| Do | Tool |
| --- | --- |
| Terrain before anything is published, then canopy | `course-workflow/bootstrap-terrain.mjs`, `packages/course-geo/copc-reader/build-canopy.mjs --ground-document <bootstrap ground.json>` (the rasters are bound to the finest tiles: 4,096 cells a side, never the 16 km world) |
| Pin the inputs, run the six stages, promote | `pin-production.mjs --ground <ground>` (the checksums in `production.json`, each the digest its readers check: a text ledger kept with CRLF endings in git is pinned as LF, since 13 December), `production.mjs --ground <ground> --configure`, `$PX node packages/course-workflow/cli.mjs run --ground <ground> --through validate`, `promote.mjs` |
| Verify the sources of the model being built | List the dated edge controls, both ring looks, crossing review, deck and sand measurements, and the campus and footage evidence under `mappingEvidence`. The stage runner watches terrain and canopy rasters under the directories named by the profile. Model inventory projects each surveyed stream-bank pair together with the centreline. |
| Register the ground | the rebuild's `register` step, after `promote`, runs all of this with no hand step, the phone map's frame (`MAP_GROUND_FRAMES`) among the tables. `ground-card.mjs --ground <ground> --apply` adds the card's row to every table the ground is missing from (ten files; it adds at a table's end, never changes a row, and waits with the scenery registry until the scenery module is written), then `ground-card.mjs --ground <ground> --check` and `node tools/sync-course-registries.mjs --check`. A new club changes the start menu's list and the Sverigekarta's groups: on a served build run `tools/check-chooser-ui.mjs` and `tools/check-lobby-scale.mjs` |
| Scenery: roofs, sand, buildings, species, water, campus | `geobuild/facilities/roof-colours.py`, `<build>/facilities/build_campus.py` on `tools/facility-pipeline/campus_mesh.py` (frames, faces that know which way they look, roofs, the export), `tools/facility-pipeline/*` |
| A building's own axes, eaves and roof levels from the laser, before modelling it | `node tools/facility-pipeline/measure-building.mjs --points <points.json> --context <context.geojson> --building <id>` |
| The doctor reports a failed quality check | Each error names the affected routing and the input or check that failed. For missing detailed water, its first diagnostic command tests whether the candidate qualifies for first pictures before its bake. The final gate remains strict. |
| Campus and practice evidence before publishing | With the ground card's facilities inventory and builder, `node tools/course-rebuild.mjs --ground <ground> --from facilities --to facilities` builds locally, pairs the photographed sides with the candidate on the CPU, and gates copying on a recorded look. See [the facility stage](../tools/facility-pipeline/README.md). |
| Read the facility evidence without opening Blender | `node tools/course-doctor.mjs --ground <ground> --ready facilities --private-root <checkout>` verifies the same candidate, photographs and comparison receipt. The result lists unresolved equipment positions and building use separately. |
| The campus model as pictures, on the CPU | `blender --background --factory-startup --python tools/facility-pipeline/preview-facility-glb.py -- --manifest <facilities-v1.json> --out <dir>` |
| Outdoor practice mats and their paving | A measured bay line may name a `matFootprintSurvey` alongside its `matInventory` in the layer decisions. The layers stage matches the survey’s ordered `centres` against the individual stations and carries `modelMetres` into the bay feature. The compiler validates those dimensions and both modes draw its oriented mats and paving. The map test compares all fifteen Tjusta footprints and both ends of the strip. For paving that follows terrain, use shared-edge subdivision and sample the ground inside each panel. Its footprint also excludes grass. [Survey format, dated measurements and uncertainty](../geo_data/course-v2/tjusta/acquisition/outdoor-range-mats.json) |
| A road overlaps a correctly traced playing surface | Survey the travelled edges across two dated flights. An optional `reviewedRoads` entry in the context config identifies the source way, its original coordinates and the observed reaches. The normal compile regenerates the context before either mode reads it. Tjusta hole 6 checks the sand clearance. Roads beyond the observed reaches keep their original path and width. [Road observations](../tjustabuild/mapping/reviewed-roads.json) |
| Dated wet width, dry crossings and far surveyed lakes | Review full-width banks against two dated flights and test the compiled reach in both modes. Keep the rest of each source way at its own evidence level. Far water needs a levelled survey polygon with its islands, a separate land-cover control and a real map bake. Cover the full visible shoreline and keep independent photo checks for its dry side. [Tjusta source review](../geo_data/course-v2/tjusta/water/review-2026-12-06/README.md) |
| Lätt 3D: the map's pictures and its copy of the club's own buildings | `node tools/bake-map-land.mjs --ground <id>` verifies the input and published picture bytes against a ground receipt covering every routing. `--check` reports a stale receipt and `--force` recomputes the pictures. `node tools/bake-map-buildings.mjs` refreshes the club buildings. The rebuild runs both. |

The six stages watch the code they run and nothing else: the stage adapter and the runner with every module they
import (68 modules, one of them the app's), the two lockfiles and the ground's profile. The app may be edited
while they run, and an edit to it expires no stage. Do not edit one of those modules or a stage's input while
they run: the runner refuses a build whose inputs moved under it. `workflow.json` names the two entry points;
their imports are followed each time (`codeInventory` in `packages/course-workflow/io.mjs`).

**Gate:** `node tools/check-course-quality.mjs --ground <ground>` has no errors, and each warning is explained;
`pnpm exec vitest run apps/golf` passes, which includes the test that every kind and list in the new pack is
known to the phone map (`MAP_KNOWS` in `map-course.mjs`) and the test that no mapped surface is both painted by
the ground and laid as a sheet (`mapped-surface-once.test.mjs`); `node tools/lint-app.mjs` is clean; and
`node tools/audit-water-levels.mjs --course <slugs> --check` names no water body near play that stands unlike
every accepted pond, or each one it names has been looked at.

**Both modes, one source** (the owner, 27 November 2026). Detaljerad 3D is for the desktop and may spend the
GPU; Lätt 3D is the phone's, for a round with GPS, and stays light. A ground is built once: its terrain, outlines,
trees, water, roof colours and club buildings are the same records in both, and Lätt 3D draws its own lighter
copy of each. Its copies are baked: the land pictures (`bake-map-land.mjs`) and the club's own buildings
(`bake-map-buildings.mjs`), both in the rebuild after `promote`, and its frame of a new ground is reviewed into
`MAP_GROUND_FRAMES` (`apps/golf/src/map/map-frames.mjs`). `course-doctor.mjs` reads all three for a ground and
says which is missing or behind. Never give one mode a fact the other reads differently: change the record, then
bake.

### 6. The first look

When water looks wider on the phone map, project normals through the observed bank pairs into the actual camera. Compare the coloured terrain and water mask separately. Ordinary lakes retain their shore treatment. The Tjusta 13 regression also checks ordinary lakes on both Bro Hof routings. [Measured map widths and crossing controls](../geo_data/course-v2/tjusta/water/review-2026-12-06/map-native-banks.json)

The release reviewer examines all routings in both modes. Each hole has a dated photograph, a tee view, an overhead view, a phone map and a native approach along the shot plan within 80 m of the pin. The plan also covers individual campus buildings, the range, practice greens, low-quality phone emulation and winter. The served build, source overlays and measured render cases must verify before the blind reviewer opens the pictures. An actionable observation blocks release until a repaired candidate receives a fresh look or evidence resolves the observation. The `pictures` and `verdict` steps run the process for changed advisory grounds as well as new ones. [Release pictures and the blind verdict](course-visual-review.md)

```sh
node tools/course-walkthrough.mjs --ground <ground> --pictures     # prints the commands; it starts nothing
```

It chooses the views from the ground's own records, each for a fault it can show: the first tee (trees and
species), the last green (the buildings), holes with water (levels against banks, walls and tees), short holes
whole, waste areas (colour at a distance), every flagged hole, low quality, a low sun, winter, the phone map
of the same holes, and the practice ground from above, which no hole's view shows (the plan prints where to
stand). Look at every picture. For each fault: fix it, add the check that would have found it, and
put a row in the walkthrough's fault table.

**Gate:** a round of pictures with nothing new in it.

### 7. Trees

Their own sitting: [the tree placement workflow](tree-placement-workflow.md) and its agent. The placed trees
are built on the promoted first generation (`baselineGround` in `production.json`), or every tile outside their
window loses its trees.

**Gate:** 90% precision and recall on trees the detector never saw. If it is missed, score the automatic trees
on the same sample and put both scores in front of the owner; the gate is never loosened and no exception is
written into it. An unseen sample can be used once.

If the latest aerial and the laser disagree in a logging or construction area, carry that area as a negative example. A photo-presence round can calibrate the current leaf-on foliage test against a previous typed detector, then compare both locks on new holes. Tjusta preserved two failed trials, including the fresh-sample comparison, in its [tree and height review](../geo_data/course-v2/tjusta/vegetation/review-2026-12-06/README.md).

When a render check calls a strip of ground dry, tie the checked pixels to the dated source. The hole 12 bend is wet on both surveyed flights. The release case also checks both banks and the dry reach on 15. [Tjusta controls](../geo_data/course-v2/tjusta/water/review-2026-12-06/rendered-bend.json)

The review and both render exports require a measurement or a documented source limitation on every fairway piece. Course Doctor reports the number of measured pieces and stations, names any missing work and gives the field observation needed for each unreadable cut. The reference check keeps an entirely source-limited piece open.

For an apparent bump on a fairway outline, use the independent edge stations to cut cross-sections through the native height grid and published triangles. `tools/measure-fairway-sections.mjs` records heights, source hashes and spacing from the played ground. The [Tjusta sections](../geo_data/course-v2/tjusta/acquisition/fairway-height-sections.json) cover six stations at 0.5 m intervals.

### 8. Release build

| Do | Tool |
| --- | --- |
| Final six stages and promotion | `cli.mjs run`, `promote.mjs` |
| Pine canopy in the approach and original camera | The existing normal, repeat and removed-crown images must show needles across the width and height of each identified crown's visible area. A small isolated tuft fails. |
| Bare trees in the winter release pictures | The native temporal camera inspects the actual broadleaf billboard materials in the playing area and distance. An opaque batch fails the capture and names the tree group. The existing summer and multisample paths keep their original coverage. |
| Dated water overlays for blind review | The mapping stage projects the compiled pack's shores, islands and paired banks. Blue shows water. Tan shows a mapped drain with unconfirmed open water. |
| Check a gallery view that still draws a picture | Run `BANVY_GPU=1 node tools/gfx-gallery.mjs --base <origin> --views <view-id>` for Detailed or `BANVY_GPU=1 node tools/map-gallery.mjs --url <origin>/ --views <view-id>` for Lätt. Each writes its failed view and error URL in the labelled `gallery.json`. An HTTP failure, browser console error or page exception fails either command. A loopback static server can return 404 on its own `GET /api/health` probe. |
| Files no published generation names | `promote.mjs --ground <ground> --prune` lists them; `--apply` removes them. The generation before stays whole, as the rollback. |
| A change to the release camera | The camera's own code is part of every course's review (`cameraTools` in `packages/course-workflow/visual-candidate.mjs`: `course-review-pictures.mjs`, `site-camera.mjs`, the overlay renderer and the render checks). Editing one expires every admitted review, the reference course's with it, and the Cloudflare gate then stops. Make such a change only in a pull request that draws and reviews Tjusta again (14 December: a small fix to the picture tool on Johannesberg's branch was taken back for this). |
| A club model rebuilt from its source | Johannesberg: `build_architecture.py` in headless Blender (`--background --factory-startup`), `render-export-architecture.py`, `publish-model-assets.py`, then `apply-roof-returns.mjs --write`, `bake-map-buildings.mjs` and `bake-map-tree-placement.mjs`. An unchanged rebuild reproduced every September building to the millimetre in Blender 5.3; compare with `johannesbergbuild/facilities/compare-facility-glb.mjs` before publishing a change. |
| A tree still stands in a club building in Detaljerad 3D | The draw proof replays the planting, not the boot's order: a ground whose campus installs after the trees keeps none out. Its scenery module must export `loadFacilitiesBeforeSurfaces` (`facility-load-order.test.mjs`), and `V3D.stats.facilityExcludedTrees` on a booted course says how many it kept out (14 December: Johannesberg's said 0). |
| The reviewer names something in a picture you cannot find on the ground | Take the same view with the world's befores, one at a time, before tracing anything: a butterfly held still by `det=1` read as "a stray flat white object" in the rough from Johannesberg's 17th tee (`?butterflies=0`), and a row of reeds as "small conical trees" on the nine's channel bank (`?reedlakes=0`). The terrain is placed in a shader, so `V3D.pick` passes through it: march the camera's ray over `V3D.probeH` to find the ground under a pixel. |
| A map building differs from the Detailed model | `node tools/check-course-quality.mjs --ground <id>` reports the building and changed fields, a missing building, or failure to draw faces at the measured terrain heights. |
| A measured tree disappears during a rebuild | The vegetation stage checks measured trees and clear ground against its finished tree registry. For automatic trees it reports the nearest contributing candidate and its classification. The tree inventory and its source observation are stage inputs. |
| Map pictures, the map's club buildings, roof colours | `tools/bake-map-land.mjs`, `tools/bake-map-buildings.mjs`, `roof-colours.py` (both modes read the roof colours) |
| Every course's prepared water, tints, vista and scatter, then the boots | `BANVY_GPU=1 node tools/gpu-pass.mjs` (one sitting; `--dry-run` shows the order; it takes the first free port by itself and says which, so a pass beside another session's never serves or bakes the other checkout's build) |
| Posters, then the catalogue row and scorecard | `tools/make-posters.mjs --candidates` then `--write`; `packages/course-pack/emit-manifest.mjs --only=<slug>` |
| The walkthrough | `node tools/course-walkthrough.mjs --ground <ground>`, then write its hand parts |
| Release | The reviewer's verdict: `tools/course-review-pictures.mjs` (every hole needs a playable line to its pin; a facility record without `boundsLocalRh2000`, as on the older grounds, takes its extent from its own GLB node, which must carry no transform), `tools/course-review-run.mjs --record` (the blind look), `--resolve`/`--fault` each doubt, `--open` each open item, `--check` (the rebuild's `pictures` and `verdict` steps). Earlier grounds: `cli.mjs release`, or the owner's recorded acceptance: `acceptance.mjs --ground <ground>` prints what is open, and `--record --accepted-on <date> --basis "<what the owner was asked and answered>" --reasons <file>` writes the record, refusing one that leaves an open item out |

**Gate:** the rehearsal, which is one command: `node tools/course-rehearsal.mjs --ground <ground>`. It makes a
clean worktree of the commit to be pushed, with no private caches, and runs there what the pull request's two
pipelines run (the manifests, the controls, the acquisition tests, the whole suite, the renderer proof, the build
and its prepared data, the migration check, the workflow checks, `check-new` against main) and the walkthrough's
check; about two minutes. `--dry-run` lists the steps and the three commands it leaves out, with why. A test
holds its list to the workflow files. Commit first: uncommitted changes are not in it. Open the pull request
only when it and the GPU pass have finished.

Each rehearsal and clean boot publishes its progress by replacing a complete JSON receipt. On Windows the writer waits up to one second for a status reader to release the file. If the write still fails, close the reader and rerun the command. The last complete receipt remains available.

**The Cloudflare deploy has a gate no pull request runs:** the browser journeys of
`tools/check-release-journeys.sh` (the start menu, the lobby at a hundred clubs, a round on the map, a played
round, the hand-over). They run on main after the merge, and a failure stops the deploy: the course is then on
GitHub Pages and not on Cloudflare. Run them before the pull request, against a local Worker (the script as it is
on Linux; on Windows start `wrangler dev --local` as the script does, build with `BANVY_BASE=/` from PowerShell,
since Git Bash rewrites `/`, and run each `tools/check-<journey>.mjs` against it).

### 9. Ship

Sync with main first; if the engine moved there, bake again before merging. Merge when CI is green, watch the
four pipelines on main (course production, course geo, pages, cloudflare), then look at the live site: both
modes on each new routing and on one old course, with no console errors. `tools/check-live-course.mjs --base
<url> --ground <ground>` does that walk in a browser (first run on both hosts on 27 November 2026, for
Veckefjärden and Bro Hof). Then update the walkthrough and the memory.

Other sessions merge too. Each time main moves with a change to engine code every course runs, a branch that
holds baked data is merged with main and baked again, so decide who merges first and tell the others (27 November: six sessions, main moved
up to three times under each, and the GPU pass was run for some three hours in all, when one revision still held every course). A branch that changes one ground's pack or one
ground's own modules bakes that ground only (`--only`), and merges `index.json` course by course.

## The walkthrough

`docs/courses/<ground>-walkthrough.md` is the page a course is accepted on, and the list every later upgrade
starts from.

```sh
node tools/course-walkthrough.mjs --ground <ground>            # writes it, or refreshes its generated parts
node tools/course-walkthrough.mjs --ground <ground> --check    # fails when it is stale or a prompt is left
```

- **Generated, never typed:** what is there (holes, card lengths, ring counts, the tee marks against the card,
  the ring review, trees and their score, buildings, the quality gate, what the release left open), a row for
  every hole with what the checks flag and links that open it, and the commands to check it.
- **Written by hand:** what is known not to be right, what is worth looking at, how each fault was found and
  what holds it now, the owner's decisions, and the befores. A new file comes with prompts where these go.
- **Held by a test:** `course-walkthrough.node-test.mjs` fails when a generated part falls behind its records.

[Bro Hof's](courses/bro-hof-walkthrough.md) is the first. Its fault table is the reason for most gates above.

## Improving a published course

Generate the ground's walkthrough first if it has none; it works on every published ground. Then:

| What is wrong or new | Change | Run again | Bake |
| --- | --- | --- | --- |
| A tee, green, bunker or fairway outline | its `decisions.json` | stages 3, 4, the six stages, promote, map pictures | that ground: `gpu-pass.mjs --only <slugs>` |
| A water edge, wall, bridge, plate or cart row | `layer-decisions.json` | `course-rebuild.mjs --from layers`, then as above | that ground |
| A traced water body's shape (a doubt, a newer photo) | `geo_data/course-v2/<ground>/water/water-decisions.json`, or new photo years | `course-rebuild.mjs --from water`: the trace, its looks, the packs (`emit-pack.mjs` or the stages) | that ground |
| The card (lengths, par, index, a new tee) | `card.json` and the scorecard reference | stage 4, the six stages, promote, `emit-manifest.mjs --only` | that ground |
| A newer photo | stage 1 for the window | all of stage 3, with a full ring review | that ground |
| Newer terrain or laser | stage 2 | everything after it | that ground |
| Trees | a new round in `trees.json`, on a new unseen sample | stage 7, the six stages, promote, map pictures | that ground |
| A building or the campus model | `build_campus.py`, `publish-facility-glb.mjs`, `validate-facility-glb.mjs` | the campus test, then `bake-map-buildings.mjs` for Lätt 3D's copy (`map-club-buildings.test.mjs` fails until it runs) | none for the model alone |
| Colours, species, stated buildings, a ground's own switches | the ground's scenery module | the first look | that ground (its module is in its own revision, and in no other's) |
| A rule every course runs (how water stands, how the ground is drawn) | the engine | the first look, on more than one ground | **every course** |
| Something missing on the phone map | `map-course.mjs`, `map-paint.mjs`, `MAP_KNOWS` | the map tests, a look at phone width | none |
| A tee or a green that nobody could settle from the photos | ask the rounds: `tools/rounds-evidence.mjs --ground <ground> --shots <extract>` says where golfers tee off and putt (the extract is the owner's to make; the tool's header has the query) | then the row above for an outline | that ground |

After any of them: the quality gate, the walkthrough (`--check`), a first look at the holes that changed, and
the rehearsal. A ground built with its own older builder keeps that builder for small fixes; its walkthrough,
the quality gate and the map test work on it as they are. The looks work on it too (Ängsö, 27 November 2026):
`packages/course-geo/mapping/export-model-surfaces.mjs --build <build> --migration <its migration record> --slug <slug>`
writes its published outlines and tee marks in EPSG:3006 as `playing-surfaces.geojson`, marked as an export (it is
not a trace, and the ground stays "own builder"); a `trace-config.json` without decisions points the ring sheets, the
deck check and the sand audit at its photos and terrain, and the ring review, the second look and the walkthrough's
card column read it as they read a traced ground. A tee or outline is then fixed in the builder's own records, which
is where a fault found this way is put right; at Ängsö that was a decision file read after the review
(`angsobuild/mapping/tee-decisions.json`, [its walkthrough](courses/angso-walkthrough.md)).

## What catches what

Each row is a fault that happened, and what stands in its way now.

| Fault | Caught by | Stage |
| --- | --- | --- |
| A PR asks for review of changes already on main | In the tested pull-request merge, verify the second parent equals the submitted head. Run `node packages/course-workflow/cli.mjs check-new --base-ref <first-parent-sha>` to reproduce its actual review scope. | 8 |
| A tool-only push would publish an earlier player whose visual review failed | Before the browser journeys, `node tools/deployed-course-base.mjs` reads the live revision. For the unbound 7 December upload it verifies the deployment ID, version and full traffic allocation with Cloudflare and returns the last admitted commit. Run `node packages/course-workflow/cli.mjs check-new --base-ref <admitted-base>` across that interval. Recheck the live base before migrations. The public smoke verifies the new commit and served assets. | 9 |
| An outline off the photo (an old OSM sketch, a deck since rebuilt) | ring sheets and the recorded review | 3 |
| A tee far from its card length | the card column of the walkthrough and the trace report | 3 |
| A decision file that cannot be traced (a card tee without a deck, an OSM id that is gone) | `check-decisions.mjs` | 3 |
| A tee ring off its deck under crowns, where neither photo shows the edge | `deck-ground.mjs`: the terrain under it is not level | 3 |
| A deck or bunker built after the terrain was flown | `deck-ground.mjs` for decks; for bunkers the second look's two photo years only | 3 |
| What the person who traced cannot see in their own work | the blind second look, whose doubts bind | 3 |
| A hole rebuilt after the terrain was flown, which the terrain's one date hides | the ground's age: bunkers without a bowl (`deck-ground.mjs`) and bunkers that were grass on the older photo (`audit-sand.py --compare`) | 3 |
| A bunker that was never drawn; a ring drawn by hand on ground that is not sand | `audit-sand.py`: each area and ring it names needs a verdict | 3 |
| Find the earliest stage that needs work | `node tools/course-doctor.mjs --ground <id> --ready outlines\|crossings\|facilities\|trees\|map\|release\|reference --json` returns the generation, findings and next action. Omit the ground for the fleet. A failed or missing required result exits 1. | 0–9 |
| Qualify a reference course | `node tools/course-doctor.mjs --ground <id> --ready reference --json` checks the same candidate, draw, review and public-journey evidence as release. Open source survey gates and unresolved facility facts also block reference qualification. Each row points to its source and next observation. The first actionable repair is listed before work that needs external evidence. | 1–9 |
| Verify hardware boot coverage | On the current build, run `BANVY_GPU=1 node tools/gpu-pass.mjs --only <routing>[,<routing>] --steps boot-hi,boot-lo`. The reference Doctor matches the served player and prepared routing to the real WebGPU and WebGL2 results for both quality settings. Each result includes the actual adapter, routing, quality lock and rendered frames. | 8 |
| Verify the final checkout and documentation | Run `node tools/course-rehearsal.mjs --ground <id> --ref HEAD --base origin/main` on the release commit. Simultaneous runs reserve separate short checkout paths. The actual checkout root, commit and tree are checked at the start and end. The reference Doctor checks the complete step list and individual log hashes, reports the first failed step, and compares the ground walkthrough and catalogue with their current generated content. The normal tools write their evidence under ignored output. | 6–9 |
| Check a hole preview against the competition card | Open the phone map from its normal bookmark, browse during a round and change tees. The preview names the selected tee’s card metres, par and index. The active hole receives the score. The front, centre and back readouts measure directly from the player’s position. Run `node tools/check-map-round.mjs` against the local D1 Worker. [Tjusta card and camera measurements](courses/tjusta-walkthrough.md) |
| Diagnose a failed rehearsal suite | The rehearsal reads the final test report from the last attempt. Course Doctor shows that assertion or failing test name alongside the hashed full log. | 8 |
| Confirm a public build passed on the course | Pass the same `--evidence-dir <directory>` to `check-map-field.mjs`, `check-live-course.mjs` and the release doctor. The result names the served app, course, prepared revision and map data. Run the full field tour on each routing, then both live modes on the ground and a control. | 9 |
| Keep the dates of the comparison flights on an ordinary rebuild | Set `reviewComparisons.sheets` and `reviewComparisons.sand` in the trace configuration. Each records its capture date and private rasters. Both ring reviewers see the date below each image. An explicit `--compare` overrides the stored flight for that run. | 3 |
| Keep a reviewed fairway's identity after retraining | Match classified pieces to the routing's recorded footprints. A missing, split or absorbed piece needs a disposition before an old decision can follow it. A measured whole perimeter can reacquire a misplaced terminal. Limit its geographic extent when adjacent cuts already have independent evidence. | 3 |
| Join a partially reviewed fairway to its retained edge | Inspect both banks where the review extent ends on the primary and comparison photographs. A new connector longer than one fit pixel (0.32 m), or longer than a tighter recorded uncertainty, stops the trace. Place the extent where the two fits meet on the photographed reach and retain the independent control stations. | 3 |
| Decide which round tours to run on a release | `course-field-evidence.mjs --changed-from <commit>` reads pack, manifest, map-land and map-building changes, selects every routing on an affected ground and adds a different ground as a control. A map-land record is read as a phone is served it: an edit to a shore rule file restamps every ground's `rules`, and a ground whose pictures and lakes came out byte for byte the same is not affected (13 December 2026: nine restamped grounds asked for thirteen tours, more than the release job's 75 minutes). Shared map changes replay Tjusta and Bro Hof Stadium. Every selected round is played on this machine's own renderer before a pull request (`node tools/check-release-rounds.mjs`, the rehearsal's `rounds` step, about two minutes a round); GitHub, whose renderer has no GPU, plays the first routing of each changed ground, three at most, or Tjusta alone for shared map code (`github` in the selection). Round and offline scenarios start in separate browser processes. | 9 |
| A table that does not name a new ground, or names it differently | `ground-card.mjs --check` and its test | 0, 5 |
| A tee or green in water, a tee on ground at a water's own level | the build's tests; `check-course-quality.mjs` | 4, 5 |
| Ground in a pack that the phone map does not paint | `MAP_KNOWS` and its test on every pack | 5 |
| Tables that must agree and do not (frames, grounds, roofs) | `sync-course-registries.mjs --check` | 5 |
| A campus model that is too bright, too heavy or not what its manifest says | `validate-facility-glb.mjs`, the campus loader's tests | 5 |
| A pond whose outline misses its basin, or that stands at the height of its bank | `audit-water-levels.mjs --check`: the lines every accepted pond keeps (`tools/water-line.mjs`) | 5 |
| White stakes drawn across a hole's play, so Spela calls a ball on its own fairway or green out (Veckefjärden's 2nd, 3rd, 5th, 12th and 14th, found playing) | the quality gate, item 8: every tee shot and approach onto the hole's own ground replayed against the stakes (`tools/out-of-bounds-shots.mjs`) | 5 |
| Ponds standing low inside their banks because the engine read its level from carved ground (Bro Hof, 24 November; Ängsö's 15th and four other grounds until 5 December) | the frontier carves no bed under a world (`worldCarvesWater`), and `check-prepared-water.mjs` sets every lake's level in Detaljerad 3D against the map's bake | 8 |
| Water drawn past its outline onto a fairway, up a ditch or over a saddle into the next hollow, in both modes (Upsala's 3rd and 13th, Veckefjärden's 6th and 9th, Ängsö's 15th, found by the owner on 5 December) | the outline bounds the water: the band of its own precision and the ground mapped dry (`water-reach.mjs` `band`, `waterDryGround`), held by `water-reach.test.mjs` | 5 |
| An ordinary water line remained where dated flights showed a vegetated drain on Tjusta’s eighth | The quality check reads each registered `reviewedStreams` survey, compares the packed reach and both players’ geometry with its source banks, and identifies the failing reach. A separate open reach and its measured wet width remain independent controls. | 5 |
| The phone listed an extra crossing where two mapped water features meet | Follow the selected tee's played route through the actual water polygons. One continuous wet passage has one near bank and one far bank. Compare the phone's hole sheet with the measured banks and a dry interval between real crossings. [Tjusta and Bro Hof controls](../geo_data/course-v2/tjusta/water/review-2026-12-06/hole-13-phone-water-carry.json) | 8 |
| Rock that golfers see beside play drawn as a flat grey patch, or not at all (every ground until 14 December; the owner: "Rock with boulders") | `rock-trace.mjs`: bare and lichen rock beside play traced, its stones measured or placed by rule, looked at and blind-reviewed, drawn by every pack in both modes (`rock-trace.node-test.mjs`, `rock-stones.test.mjs`) | 3 |
| The ground round a clubhouse drawn as its builder guessed: car parks as rough rectangles over a lawn, a gravel courtyard and a rebuilt car park as grass, roads metres off the photo's (Johannesberg until 14 December; the owner: "the ground around the clubhouse and parkinglots look quite off") | `hard-ground-trace.mjs`: the club's hard ground traced from the newest leaf-on photo and the laser, its ways moved onto the photo's, its car parks decided, looked at and blind-reviewed, carried by every model and drawn by every pack (`hard-ground-trace.node-test.mjs`) | 3 |
| A water outline that was a builder's sketch, a plate, a hand ring or a lake cut into pieces (every ground until 5 December) | `water-trace.mjs`: every body under the photos traced, looked at and blind-reviewed, its record drawn by every pack (`water-trace.node-test.mjs`) | 3 |
| Close-mown range turf covers a measured vegetated channel. On Tjusta 308.05 m² of the bed disappeared under the old field polygon. | The grid compiler checks the range against the paired banks before writing the model. The quality check repeats the same calculation on the exported pack. Course Doctor identifies the source survey and the rebuild from layers to compile. A measured mown channel can carry its own observation. [Survey and independent transects](../geo_data/course-v2/tjusta/acquisition/range-field-west-edge.json) | 4–5 |
| A mapped surface painted by the ground and laid as a sheet as well | `mapped-surface-once.test.mjs`, on every published course | 5 |
| A surface wrong at a distance for another reason | **a picture only** | 6 |
| The water's reflection finding ground under an opaque sheet (Visby's 32 m squares, 27 November) | **a picture only**; compare `?waterreflect=0` | 6 |
| Trees of the wrong kind | **a picture only**; then the ground's species rule and its test | 6 |
| Trees placed worse than they should be | the held-out benchmark | 7 |
| Prepared data that no longer matches the code | `check-prepared-startup.mjs`, `check-prepared-water.mjs` | 8 |
| A shader over the varying limit, a console error at start | `check-gpu-clean-boot.mjs` (in the GPU pass) | 8 |
| An older ground is sent to take native review pictures before it has a production profile or a dated photo pin | The photographer, release check and Course Doctor name the missing input. The doctor identifies the production profile at stage 5 or the acquisition at stage 1. | 1, 5, 6 |
| A check that needs a private file | the rehearsal in a clean worktree | 8 |
| A walkthrough that has gone stale | its test | always |

The rows marked "a picture only" are the gaps. Until a check exists for each, the first look is the gate.

## What a ground writes by hand

- its card, first: `course-workflows/<ground>/ground.json`. The rows marked (card) below are printed from it and
  held to it by a test; write the fact in the card and add the row with `--apply`;
- its frame and ring spec (`packages/course-v2/<ground>-ground-{graph,rings}.mjs`, a row in
  `ground-rings-registry.mjs`), its entry in `EXPECTED_GROUNDS` (`packages/course-geo/manifest.mjs`), and its
  runtime contract (`apps/golf/src/engine/v2-<ground>-config.mjs`, `v2-frontier-configs.mjs`,
  `v2-terrain-select.mjs`);
- `decisions.json` per routing, `sand-decisions.json` and `layer-decisions.json` (data only: the tracer and the layer builder are shared);
- its rows in `packages/course-pack/emit-manifest.mjs` (name, club, tees and their colours) (card);
- a scenery module (`apps/golf/src/engine/scenery/<ground>.js`, registered in `scenery/index.js` (card)). Go through
  this list for every ground:
  - `houseKit` and `roofColours`;
  - the sand's colour, if measured on the photo;
  - buildings the kit would guess wrong (`houseKitBuildings`) and the clubhouse fallback;
  - `species`: which broadleaves and conifers grow there, or every typed broadleaf is drawn a birch;
  - the campus, if it has one;
- `course-workflows/<ground>/trees.json` for the tree pipeline;
- the start menu's rows (card): `shell/course-places.mjs` (place, and `HOST_CLUB` for a second routing),
  `shell/course-clubs.mjs` (the club and each layout's label), `shell/club-picker.js` (signature hole and its
  poster), `shell/club-search.mjs` (label, search words, the describing line);
- `tools/make-posters.mjs` (which holes, which framings), and a view or two in `tools/gfx-gallery.mjs` and
  `tools/map-gallery.mjs` (card).

`sync-course-registries.mjs --check` writes or checks the tables that only repeat the frontier registry, and
`ground-card.mjs --check` the ones a person fills in. The card does not generate the tables: other work edits
them, and the app's bundles may not import from the workflow. It is the one place a fact is written first.

## Lessons kept

They are on their own page, with the review of 27 November 2026 that measured where the time of nine sessions
went, what found the faults, what was changed and what is still heavier than it earns:
[what building the courses taught](pipeline-v2-lessons.md). Read it before a first ground, and its review before
adding a gate, a record or a tool.

## Where every ground stands

Written by `node tools/course-walkthrough.mjs --catalogue`; a test fails when it falls behind.

<!-- generated:catalogue -->
| Ground | Holes | Outlines | Ring review | Trees | Quality gate | Walkthrough | Release |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `angso` | 18 | own builder | recorded | automatic, candidate review (review-2026-12-14) | 1 errors, 1 warnings | [yes](courses/angso-walkthrough.md) | advisory, 3 open |
| `bro-hof` | 18 + 18 | decisions as data | recorded | one by one (review-2026-11-24) | 18 errors, 1 warnings | [yes](courses/bro-hof-walkthrough.md) | blind review blocked (historical visual review lacks candidate-bound native panels: capture and look again) |
| `johannesberg` | 18 + 9 | own builder | recorded | one by one (review-2026-11-08) | 0 errors, 0 warnings | [yes](courses/johannesberg-walkthrough.md) | blind review blocked (capture belongs to another served candidate, renderer or view specification) |
| `lidingo` | 18 | own builder | no record | automatic | 4 errors, 1 warnings | [yes](courses/lidingo-walkthrough.md) | advisory, 4 open |
| `norrfallsviken` | 18 | own builder | no record | one by one (review-2026-11-09) | 0 errors, 0 warnings | none | advisory, 3 open |
| `puttom` | 18 | own builder | no record | automatic | 1 errors, 0 warnings | [yes](courses/puttom-walkthrough.md) | advisory, 3 open |
| `ribbingsfors` | 9 | own builder | no record | automatic | 1 errors, 1 warnings | [yes](courses/ribbingsfors-walkthrough.md) | advisory, 3 open |
| `tjusta` | 18 | decisions as data | recorded | one by one (review-2026-12-06) | 0 errors, 0 warnings | [yes](courses/tjusta-walkthrough.md) | admitted on the blind review of 2026-12-14 |
| `tortuna` | 18 | own builder | no record | automatic | 0 errors, 0 warnings | none | advisory, 3 open |
| `upsala` | 18 + 9 | decisions as data | recorded | automatic | 0 errors, 0 warnings | [yes](courses/upsala-walkthrough.md) | advisory, 3 open |
| `veckefjarden` | 18 + 9 | own builder | no record | automatic | 3 errors, 1 warnings | [yes](courses/veckefjarden-walkthrough.md) | advisory, 3 open |
| `visby` | 18 | own builder | no record | automatic | 1 errors, 0 warnings | [yes](courses/visby-walkthrough.md) | advisory, 7 open |
<!-- /generated:catalogue -->

"Outlines: own builder" means the ground was built before the shared tracer, so it has no decision files and no
ring sheets. A quality-gate error on an older ground is a fault to fix or to explain in a walkthrough, and is
the best place to start improving it.

## Not done yet

- The two interim checks are weaker than they should be. The water lines are drawn from the 99 ponds that were
  accepted, not derived, and the audit reckons each level itself, so it cannot see the engine getting a level
  wrong. The drawn-once test lifts the sheet rule out of `main.js` as text. Both want the engine's own rules in
  a module a check can call: an engine edit, and so a bake of every course. Do it with the next engine change.
- The stake check (quality gate item 8, 27 November) names three holes on two other grounds where Spela calls good
  shots out: Ångsö 6 and 16 (a white run that zigzags across the hole, up to eleven crossings) and Johannesberg 16
  (its own white run crosses its fairway). They are errors in those grounds' gates until their stakes are redrawn.
  Spela's rule counts crossings of open lines, so a stake line must run unbroken past the play it borders.
- The water lines name two ponds on published grounds. Upsala's by the 4th (the outline misses its basin by 0.33 m)
  was looked at on 27 November: it is a creek drawn as a pond, partly off its channel, and its walkthrough keeps it
  as a fault for the layers step. Johannesberg 11 (it stands at the height of its bank) was looked at on 13 December:
  on the 2021 and 2023 photos it is open water filling its traced outline to a low, flat meadow bank (in June 2025
  it is mostly under water plants), and it is one of the ground's reviewed ponds, which the app stands at its
  measured surface plus 6 cm (`reviewedWaterLevel` in `johannesberg-water.mjs`): 17.00 m, 0.24 m under its bank.
  The audit's `boot` column still reckons the level the boot used before 8 November (`simulatorLevel`), without the
  reviewed levels or the shore rule, so it reads 17.21 m and names the pond. It stays named until the audit reads the
  engine's own order (the first item above).
- The tracer does not stop on a low score by itself; the recorded review is what holds it.
- The deck check names a deck that is not on level ground; it cannot tell a ring off its deck from a deck newer
  than the terrain. The ground's age is read from three signs (a deck not level, a bunker without a bowl, a
  bunker that was grass on the older photo); a hole rebuilt without moving a tee or a bunker shows none of them.
  Nothing puts the ground right where it is older than the course: a new tee is drawn on the old slope and a new
  bunker as flat sand. That takes reshaping the terrain under them, which is a new ground generation and a bake.
- Every ground has a card and a test holds each to its tables, but the tables do not read the cards yet: a fact
  is still written twice. The ten older grounds' cards were derived from the tables (`ground-card.mjs --derive`),
  so they say that the reason for a position or a poster hole was not recorded.
- The tracer writes `start: "extracted-sand"` on a sand ring that was drawn by hand; the sand audit is what finds
  those today. The sand audit does not see sand in shade.
- Five older grounds fail the quality gate on white campus materials brighter than the glow's ceiling (Lidingö 4,
  Veckefjärden 2, Puttom, Ribbingsfors and Visby 1 each; six of the nine are above the glow's own threshold of
  0.86, three between 0.82 and 0.86). It is not a patch: each model's checksum is pinned in its ground's own
  validation records (for Veckefjärden in a tree review's input lock as well), so a dimmer white means rebuilding
  the model with that ground's builder and validating it again, and it changes how the clubhouse looks. The
  owner's to decide, ground by ground: rebuild, or accept the model as it was looked at and say so in its
  walkthrough.
- The owner's review page has not been used by the owner (see the review of 27 November).
- The second look has been taken on six routings, each time by an agent. Its "no doubt" on bunkers is weak: a white line on white
  sand hides a line drawn a metre inside the edge.
- Real rounds have not been read yet: `rounds-evidence.mjs` is tested on made-up shots only, because the extract
  from the players' data is the owner's to make. A phone's fix is good to a few metres, so it names a place only
  on several shots that agree.
- Four grounds' source data is on the build machine (Tjusta 18 GB, Bro Hof 4.9, Ängsö 1.4, Visby 0.9;
  `course-doctor.mjs --private` lists it). Nothing is backed up, and the other eight have none in the main
  checkout, so tracing one of them again starts with fetching its sources.
- No ground has been looked at on a real phone as part of this process, and none has passed the full release
  review: Bro Hof came in on the owner's recorded acceptance.
- `tools/check-map-field.mjs` and two start-menu checks failed on 24 November for reasons older than Bro Hof;
  they have not been run again since.
- Three of the twelve grounds have no walkthrough (Johannesberg, Norrfällsviken, Tortuna).

Stage 1 records the checksum of each acquired local source. After verifying a refreshed download, run `record-artifact-checksum.mjs --ground <id> --path <repo-relative file>` to update every registration of that file. Course Doctor checks those bytes with `--ground <id> --ready sources`. The rebuild checks them after model inventory. The ordinary production source preflight also verifies them when run directly.

A bounded manifest refresh compares the registered water, tint, vista and scatter products with their runtime identities. A source-registry change can create a new ground even when the playing pack is identical. The normal promotion retains each still-current product and schedules only the missing products for baking.

When a machine vegetation update changes canopy inputs or its course model, the pin step retains the preceding published ground for tree identities. The vegetation stage and Course Doctor compare IDs at unchanged coordinates. For a recovery from an already promoted bad candidate, pin the independently identified preceding ground with `pin-production.mjs --ground <id> --tree-baseline <ground-sha256>`.

Each blind hole overview has its native phone map and original tee, overhead and dated photo panels in the isolated review folder. The independent reviewer can inspect an ambiguous cut or a small channel at full scale. Standalone native approach sheets already supply that panel.

The roof-colour parity rehearsal reports each ground separately and exercises the native map loader for every measured building inventory.

Run `pnpm deploy:cloudflare` to publish remote main manually. The root and Worker package commands both dispatch the ordinary Cloudflare workflow through the authenticated GitHub CLI and wait for its exact result. That workflow checks course evidence, tests the release, binds the deployed Git revision and checks the public site.

A photographed landmark that shapes a golf shot can be recorded in the ground’s `vegetation/landmarks.json`. Missing crowns and trees on confirmed open ground fail their individual checks. The independent placement benchmark covers the wider population.

| Stage | Tree placement check | Tjusta and Bro Hof controls |
|---|---|---|
| 5 and 7 | The vegetation compiler validates photo-confirmed, isolated laser crowns. Course Doctor shows the registered and validated candidate positions. The quality gate measures distinct trees and open controls in the actual detailed and map planters. | The old first-hole population lost one of a pair and the detailed apron concealed a third-green evergreen. Both Bro Hof routings retain their car-park tree and exclude both lamp posts. [Workflow and commands](tree-placement-workflow.md#isolated-crowns-in-the-rough) |
| Vegetation, players and Course Doctor | Scan fairway exclusions for isolated canopy, corroborate the count, then validate each surveyed tree and nearby open grass in both players. | The search found both missing first-hole crowns and another on Tjusta’s second fairway. All nine Tjusta controls and the three controls on each Bro Hof routing pass in both modes. [Method](tree-placement-workflow.md#trees-inside-fairways) |
| Vegetation and final admission | Inspect touching laser crowns against two dated flights, carry confirmed landmarks across the detector handoff, and replay both players against the frozen population. | Tjusta's four source-reviewed merges removed two extra placements on the development plots. All nine local controls survived the reviewed import. [Crown-group workflow](tree-placement-workflow.md#touching-tree-crowns) |
| Tree review beside play | Record the confirmed single's measured position, height and radius in the review table. Check the same tree in both players. Treat dense forest as a stand and check its outline and height from the course. | Tjusta 11 revealed an individual lost at the green surround. One stand on Tjusta 9 replaced 186 individual placements. [Player comparisons](courses/tjusta-walkthrough.md#individual-trees-beside-play) |
| Tree evidence after recent felling | Review held trees whose two photo samples disagree. Inspect their exact locations on the dated photos. Course Doctor samples exposed stacks and clearings every 25 cm. | Both Tjusta players contained a trunk on a photographed timber stack. Rebuilding from the traced opening removed it. [Walkthrough](courses/tjusta-walkthrough.md#timber-stacks-and-surviving-trees) |
| Tree review on changed ground | Use the individual tree's upper laser returns to locate its former crown in both dated photos. Save the laser and image fingerprints with a confirmed removal. | Four trees on Tjusta's logging ground still appeared in both players. Bro Hof's surviving car-park tree and its two lamp posts provide separate controls. [Field results](courses/tjusta-walkthrough.md#trees-on-the-logged-ground) |
| False trees beside play | Course Doctor checks the trees drawn near play and prepares ten locations for a dated photo review. It can capture both native players at each location. | The first ten Tjusta locations revealed two old trees on a timber stack and a logging track outside the development plots. Screening took 33 seconds at Tjusta and 50 seconds at Bro Hof with prepared inputs. [Workflow](tree-placement-workflow.md#quick-review-of-individual-trees-beside-play) |
| Dense woodland | Mark the continuous canopy, distinct trees, glades and recent cuts on dated sources. Preserve identifiable trees and count each source cell once. Compare projected cover, edges and open corridors in both players. | On Tjusta 9, four representative trees and one distinct tree cover 90.6% of the reviewed interior. Tjusta 10 shows why an opening also needs a crown-overhang check. [Woodland workflow](tree-placement-workflow.md#dense-woodland-and-recent-clearing) |
| Release rehearsal | Exercise stale tint, vista, scatter and water against a verified recorded bake. Check current revisions when admitting the release. | A stale Ängsö tint previously hid three independent failures in the test fixtures. [Regression tests](../tools/check-prepared-startup.test.mjs) |
