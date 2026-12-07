# Tjusta lower-crown calibration

This retrospective uses the December R2 reference lock, including all 22 previously scored windows. Each script reads registered course inputs and writes only the ignored `tjustabuild/cache/trees-2026-12-06/low-tree-study` directory. The original benchmark files identify the windows used for tuning and held-out evaluation in each earlier round. [Survey and outcome](../../../geo_data/course-v2/tjusta/vegetation/review-2026-12-06/low-tree-feasibility.json)

Start from the repository root with the original canopy rasters, points and both dated orthophoto packs restored. The laser search uses Node and the repository's mapping Python environment. The laser geometry search covers the existing typed, broadleaf-window and photo-refereed methods. The Python scorer sweeps explicit canopy-presence rules and a regularized spectral classifier trained with each primary hole left out in turn.

```sh
node tjustabuild/reference/low-tree-study/prepare-photo-windows.mjs
node --max-old-space-size=6144 tjustabuild/reference/low-tree-study/laser-candidates.mjs
pixi run --manifest-path packages/course-geo/toolchain/pixi.toml -e mapping --frozen python tjustabuild/reference/low-tree-study/score-laser.py
```

For the photo search, use a separate CPU Python environment with `torch==2.11.0+cpu`, `torchvision==0.26.0+cpu`, NumPy and `safetensors==0.8.0`. The unmodified public DeepForest weights at revision `cc21436bc5d572dde8ff5f93c1e71a32f563cace` have SHA-256 `d37a7af0b5ba2754282a80d41b4c7b66e8c7149234df5bf3f41bdaf57d329fc8`. The loader checks the digest and requires every parameter to match the one-class RetinaNet. The detector uses the repository's ordinary native RGB tiler and suppression rule. [Pinned model](https://huggingface.co/weecology/deepforest-tree/tree/cc21436bc5d572dde8ff5f93c1e71a32f563cace)

```sh
python tjustabuild/reference/low-tree-study/predict-photo-cpu.py --weights /path/to/model.safetensors
node --max-old-space-size=6144 tjustabuild/reference/low-tree-study/fused-candidates.mjs
```

The fusion step uses the shared `confirmedFromPrepared` detector and `scoreWindows` benchmark. It also checks the baseline and selected laser search results against the ordinary one-to-one matcher, including margin crowns and ambiguous polygons. Compare `screen-summary.json`, `fused-summary.json`, `native-windows.json` and `cpu-pretrained-crowns.json` with the canonical digests in the receipt. The photographic proposal count includes the 8 m context margin used at each window.

### Diagnose the 30 misses from the scored second round

These commands use the registered half-metre laser canopy and the geometry from the laser search above. Run them from the repository root with the mapping Python environment. The output names the reason for each missed reference, verifies all 79 original matched identities and calculates how many distinct trees the candidate coordinates could possibly explain. Raw peaks stay in the private tree cache.

```sh
cache=tjustabuild/cache/trees-2026-12-06
study=tjustabuild/reference/low-tree-study
python "$study/split-peaks.py" "$cache" "$cache/low-tree-study/split-peaks.json"
node "$study/diagnose-misses.mjs" "$cache" "$cache/low-tree-study/split-peaks.json"
```

The original coordinates can explain at most 81 of the 109 marked trees. The expanded search has a different peak within 4 m for every marked tree when the correct choices are supplied. Extra placements still count in the production benchmark. The dated images, experimental classifications, original airborne returns and aligned 2020 satellite comparison are summarized in the [diagnosis](../../../geo_data/course-v2/tjusta/vegetation/review-2026-12-06/crown-selection-diagnosis.json). Its private replay directory contains the source-only experiment archive and the original evaluation sheets.
