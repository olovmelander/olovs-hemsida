# Canopy heights from national stereo previews

Lantmäteriet’s flight index identifies three oriented 15 cm RGBI camera frames from 14 June 2025 that place every December Tjusta calibration plot inside at least two nominal image footprints. The agency offers the full TIFFs and camera orientation under a paid licence. Its public GeoLex service supplies 1323 × 850 previews. Their roughly 3 m ground sampling permitted a coarse stereo test on all 22 previously scored plots. No new blind plot was opened. [Frames, access and results](../../../geo_data/course-v2/tjusta/acquisition/stereo-canopy-sources.json)

On 339 previously identified crown centres the median absolute disagreement between preview heights and reference heights was 5.2–5.9 m depending on correlation radius. The two dates and the earlier laser contribution to the reference heights limit interpretation of that disagreement. The strongest of 720 laser and stereo configurations matched 289, added 51 extra and missed 50. It disabled both stereo rejection and extra stereo proposals. Separate geographic folds yielded 287 matches, 56 extra and 52 missed. No setting reached either 90% requirement.

Use Node and a CPU Python with OpenCV, Rasterio, Pillow, NumPy and SciPy. The recorded versions were 5.1.0, 1.5.2, 13.0.0, 2.5.5 and 1.18.1 respectively. Restore the locked June 2025 native orthophoto overview, DTM and tree rasters, then generate the previous calibration study’s laser geometry. Run from the repository root. [Laser geometry replay](../low-tree-study/README.md)

```sh
study=tjustabuild/reference/stereo-tree-study
trees=tjustabuild/cache/trees-2026-12-06
cache=$trees/stereo-study
node "$study/study.mjs" prepare "$cache"
python "$study/surface.py" "$cache" --ortho tjustabuild/cache/ortho/2025/overview-2025.tif --terrain-config tjustabuild/mapping/trace-config.json --rasters "$trees/rasters"
python "$study/sample.py" "$cache" "$trees/low-tree-study/geometry.json"
node "$study/study.mjs" score "$cache"
```

Preparation checks the R2 reference and detector locks. Surface fitting downloads the public previews and checks each digest. Its ground control report includes the outliers in the unconditional median and publishes the counts used for the inlier quantiles. The score step checks the original laser/June baseline before testing. The acquisition receipt lists the canonical digests for a second complete CPU replay. Images, disparity rasters and per-crown samples remain in the private cache.

The three full frame IDs end in `3504`, `3505` and `3506` on strip 27. An authorized native-frame trial would also require the corresponding interior and exterior orientation files and independent ground/height checks. It would still need to clear calibration before freezing a candidate and opening fresh blind plots.
