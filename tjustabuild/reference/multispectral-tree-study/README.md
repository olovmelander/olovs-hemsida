# Multispectral crown calibration at Tjusta

The five-model Freudenberg, Magdon and Nölke U-Net ensemble was trained on German 20 cm RGBI imagery. This replay uses the 14 June 2025 Swedish RGBI, the registered 2021 canopy model and the 22 already scored Tjusta windows. The strongest setting found 290 of 339 crowns and added 51 extra. Selecting the model on the other 17 primary holes yielded 286 matches, 50 extra and 53 missed. The existing 90% precision and recall requirement still applies. [Measured results](../../../geo_data/course-v2/tjusta/vegetation/review-2026-12-06/multispectral-crown-feasibility.json) · [Current canopy sources](../../../geo_data/course-v2/tjusta/acquisition/current-canopy-coverage.json)

Run from the repository root with the registered private canopy inputs restored. Generate the earlier study's `geometry.json` with its `laser-candidates.mjs` command. The preparation step checks the reference locks and requires complete 16 cm coverage including a 16 m context margin. Download `tcd-20cm-RGBI-v1.0.zip` from the authors’ share into the ignored study directory. The CPU runner checks its published-study digest before loading TorchScript. [Earlier geometry replay](../low-tree-study/README.md) · [Authors’ model archive](https://owncloud.gwdg.de/index.php/s/9cUza134XSOwZsB/download?path=%2F&files=tcd-20cm-RGBI-v1.0.zip)

```sh
study=tjustabuild/reference/multispectral-tree-study
cache=tjustabuild/cache/trees-2026-12-06/multispectral-study
node "$study/prepare.mjs" "$cache"
python "$study/predict.py" "$cache" "$cache/tcd-20cm-RGBI-v1.0.zip"
python "$study/instances.py" "$cache"
node --max-old-space-size=6144 "$study/score.mjs" "$cache"
```

The measured CPU run used PyTorch 2.11.0+cpu for inference and SciPy 1.18.1 with scikit-image 0.25.2 for watershed segmentation. The two Python steps may use separate environments. The score step accepts a second argument pointing to an earlier study geometry file. It checks the reference lock and requires the original 289 matches, 52 extra and 50 missed on the combined spent windows before scoring the ensemble. The shared benchmark handles ignored regions and margin crowns. Per-setting/per-window counts are in the private `all-scores.json`, with the 18 geographic fold choices in `scores.json`. Public receipts contain hashes and aggregate measurements. Fresh blind windows remain available for a future method that first clears calibration.
