# Release pictures and the blind verdict

A visual review covers one served candidate across every routing on a ground. The capture checks the deployed app entry, built JavaScript and CSS, routing packs, course and ground manifests, ready-to-load prepared assets, and the ground's map, tree and facility assets. Each view records the camera specification and the digest and size of each image. The photographs, originals and comparison masks remain in the private build archive. The repository receives the hashes, measurements and observations.

The landscape site view starts at its original eye and aim. When a subject would clip, the photographer backs along the same sightline until every corner has a 5% frame margin. After settling, the player projects the eight corners of the loaded facility mesh, or the four ground corners of a practice area. The report checks positive camera depth, position and margins before the photograph enters review.

## Capture and review

Build the player from the same checkout as the candidate. Prepare the current pinned survey images through the mapping stage and keep the private cache available. In PowerShell, run these commands from the repository root.

```powershell
corepack pnpm --filter @banvy/golf build
$env:BANVY_GPU = '1'
node tools/course-review-pictures.mjs --ground tjusta
node tools/course-review-run.mjs --ground tjusta --record
node packages/course-workflow/visual-review.mjs --ground tjusta --check
```

The photographer normally serves the local build. Use `--base <url>` to verify an already served copy of that build. The rebuild's `pictures` and `verdict` steps use these commands. The photographer pins the acquisition and mapping inputs to the same compiled pack it photographs. Missing images, wrong routing, wrong image size, incomplete photo coverage, insufficient colour variation and missing capture dates fail before the external reviewer starts. For each of the five images, preflight also compares 81 patches of the composite JPEG to the matching native view at its displayed location. It rejects a hidden photo even when the native image exists and the other four parts of the sheet are readable. The largest mean RGB channel error on the 270 baseline panels was under three of 255 levels. The check allows 16, requires at least 85% of patches to stay within 26 levels and requires luminance correlation of at least 0.7. A blocked default tee is recorded and the camera checks the other rated tees for a playable route to the surveyed pin. If every tee is blocked, the archive cannot enter review. A partial selection with `--holes 1,13` leaves the pointer to the full archive in place.

Each hole has a 1,560 px overview containing the detailed tee, overhead view, phone map, detailed approach and dated orthophoto. Each approach is also reviewed at its native 1,280 × 720, 15 m above the actual shot plan and at most 80 m from the pin along that plan. Separate native views show each authored campus building and the mapped range and practice areas in each mode. Each routing adds one representative 412 × 915 detailed low-quality phone emulation. The host routing adds winter campus, crown and playing-surface views. Physical phone measurements have their own field record.

The isolated reviewer receives only the review pictures, their manifest digest and the brief. The response names every sheet and counts every panel, including separate approaches and campus views. A resolution cites an existing, hashed evidence file. The same observation carries forward only with the same sheet, panels and plan. A still-actionable fault blocks release. When a new blind look omits an earlier open observation, the recorder retains its reason, the original sheet digest and its disposition. Inspect the new native views and answer its carried key, such as `doubts@tjusta-h13`, with named evidence. A bounded external-data disposition identifies the original observation, source, affected sheet and next piece of evidence in `course-workflows/<ground>/visual-dispositions.json`. Earlier reviewer verdicts and owner acceptances remain available as history.

```sh
node packages/course-workflow/visual-review.mjs --ground GROUND --resolve 'SHEET=The measured or photographed observation in a sentence.' --evidence path/to/evidence.json
node packages/course-workflow/visual-review.mjs --ground GROUND --fault 'SHEET=The observation and what is needed to examine it.' --needs-data path/to/source.json --next 'Identify the required survey or photograph and the local feature.'
```

If both types of observation use the same sheet, pass `--kind doubts` or `--kind cannotTell`. An edited candidate receives fresh pictures and an independent look. An unchanged prepared file can retain its pictures when only its bake identity is refreshed. CI selects changed advisory grounds as well as added grounds. A general change to shared drawing code selects the importing grounds. The tested measured-mat renderer change selects grounds whose old or new vectors use that rendering. CI identifies that edit by the exact changed range code with its surrounding context. Unrelated movement elsewhere in the file retains its scope. An additional change in the same diff requests a fresh review from all importers.

## Measured render comparisons

The photographer runs these cases in the same slot as the normal photographs. To repeat one in isolation, substitute an empty private output directory and the URL of the verified build.

```sh
node tools/course-render-repro.mjs --ground tjusta --base http://127.0.0.1:8080/ --out PRIVATE_DIR
node tools/course-render-repro.mjs --original-approach 1 --base http://127.0.0.1:8080/ --out ANOTHER_PRIVATE_DIR
node tools/course-render-repro.mjs --ground bro-hof --base http://127.0.0.1:8080/ --out BRO_PRIVATE_DIR
node tools/course-render-coverage.mjs PRIVATE_DIR
```

At 1,280 × 720, the camera takes a baseline, a repeat and a third exposure removing only the identified crown instance. The maximum absolute RGB channel change must exceed both 14 levels and twice the repeat-frame change plus five. A counted pixel has to be in the fixed projection of the crown with all eight neighbours also changed. The case requires at least 128 such pixels and 0.5% of the projected window. Replacing the observed crown with its removed exposure must return zero. These thresholds detect a complete dropout in the specified views. They do not measure botanical density.

On Tjusta 13 the west and east Scots pines both contributed visible needles from the reviewer's original 87.08 m approach. The stable counts were 5,156 of 61,425 pixels and 598 of 18,231. At the current 80 m approach they were 4,960 of 60,320 and 790 of 22,655. The east pine also remained visible from below, overhead and across the green. Sparse branches against dark trees remain difficult to read. A fresh blind look must decide the remaining visible fault on the replacement candidate. The original observation and measurements are retained in the [Tjusta baseline](../course-workflows/tjusta/visual-case-baseline.json).

On Tjusta 12 the draped ribbon occupied 372 of 372 and 215 of 215 columns in two fixed windows. The separate dry control occupied zero of 31. The same pose on `?ditchdrape=0` produced blank runs of 28 and 35 columns. Wet runs must cover at least 98% of their marked columns with no gap longer than three, with the dry interval preserved. Seasonal off-camera water and the colour of the separate map renderer fall outside these windows. [Tjusta baseline](../course-workflows/tjusta/visual-case-baseline.json)

At Bro Hof, the isolated Scots pine used as the control was 15.49 m tall at local coordinates (−323.25, −218.25). Its low, level and overhead views contributed 25,016, 14,011 and 12,077 stable pixels. The search starts at Stadium 17 and selects an isolated tree with an 18 m spacing requirement, away from the island itself. Two cuts across the separately captured island water covered 261 of 261 and 231 of 231 columns. The dry island covered zero of 161. Cutting a 31-column stripe through the left water sample reproduced a gap and preserved the island. [Bro Hof baseline](../course-workflows/bro-hof/visual-case-baseline.json)

The December 6 baseline ran on commit `77c545f4`. Its complete first Tjusta capture took 412 seconds for 62 sheets, including both modes, the additional cameras, native outputs and comparisons. The corrected Tjusta campus framing and full controls ran in 362 seconds. Bro Hof produced 113 sheets in 602 seconds, and the check caught a missing approach on Castle 9. The selected tee had no playable route. A targeted replay used rated tee index 3, 80 m from the surveyed pin. The Stadium 9 control used the default tee and reached its own pin. The partial replay produced four sheets in 75 seconds. The rejected full archive stays out of blind review. These elapsed times exclude the independent blind look. The public baseline records identify cameras, tree instances, projected windows and native exposure digests for a repeat on a later candidate.
