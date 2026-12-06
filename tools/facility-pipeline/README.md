# Facility and practice stage

Tjusta and the two Bro Hof routings use the same stage after the surface layers and compiled models. The ground card names its inventory and Blender builder. Each inventory records dated source hashes, measured levels, authored replacements, unresolved building uses, photo or estimate status for each side, required mesh parts and shared practice surfaces. Other grounds can adopt this stage by providing these records and a builder with the same candidate contract. Their established builders continue to run under their documented workflows.

```sh
node tools/course-rebuild.mjs --ground tjusta --from facilities --to facilities
node tools/facility-pipeline/facility-stage.mjs --ground tjusta
```

The first command builds the GLB with the ground's measured terrain, then renders a CPU view from each reference bearing. It stops before copying the campus if a source, required part or look has changed. A second run reuses matching comparisons. The second command reads the published campus and its local evidence. In another worktree set `COURSE_PRIVATE_ROOT` to the checkout holding the source photos and terrain. A ground under development needs its own inventory, builder, actual sources and first look.

The builder writes `<build>/cache/facilities/{facilities.glb,facilities-v1.json}`. The renderer writes `<build>/cache/facility-review/comparisons.json` and private PNG pairs with the reference at left and the candidate at right. The renderer uses the same content-addressed asset as the detailed viewer. Plain ground and an equivalent compass side support a shape comparison. Perspective, lighting and vegetation can differ. The phone map takes its building masses from the installed GLB and uses the same compiled mat centres and practice polygons as the detailed view.

For a changed candidate, inspect each named comparison. Copy its `id`, `photoSha256`, `modelSha256` and comparison `sha256` (called `sheetSha256` in the review) into a private draft shaped like the ground's `facilities/photo-review.json`. Supply the actual reviewer, review date, observation, outcome and any limitation. A qualified outcome needs a stated limitation. A fault stays open until the corrected model has a current comparison and a new look. A missing photo or wrong-side association blocks copying.

```sh
node tools/facility-pipeline/facility-stage.mjs --ground tjusta --prepare
node tools/facility-pipeline/facility-stage.mjs --ground tjusta --from tjustabuild/cache/facilities --review <draft.json>
node tools/facility-pipeline/facility-stage.mjs --ground tjusta --publish
```

The recorded text and hashes are shareable. Keep source photos, laser points, extracted crops, authoring workspaces and comparison PNGs in the ignored caches. A copyright or Commons source attribution belongs with its inventory entry. Set `captured` only from a reliable capture record, give a null date and explain conflicts when necessary. An upload month or download date describes publication or retrieval.

The inventory preserves the building under each authored replacement and assigns an observed use or unresolved use to nearby footprints. Four sides of an authored building each carry a photographic association or an explicit estimate. The two example inventories retain lawful structural intersections as measured geometry. Vertex probes reject the old barn eave crossing and the shelter partition through the low roof. Changing a traced practice surface, mat row, required model part or candidate bytes reopens its check.

For a new course use its measured ground rather than default counts. Individual station centres belong in `equipment.matCentres` in EPSG:3006. Each ground gives the independent count, source and uncertainty of the individual locations. A line with equally spaced stations is supportable when the number was independently counted and spacing is labelled estimated. Capture uncertainty for nets, boards and target markings. Where a club describes a target and no source locates it, record the missing evidence and area in the inventory.

The read-only API is `facilityReadiness(groundId, {root, privateRoot, from, preview})`. It returns `configured`, `ok`, `errors` and doctor `findings`. Omitting `from` checks the installed public asset. Passing a candidate directory checks its private bytes before publication. Raw references stay private even if a ground's checks are run in a clean checkout.
