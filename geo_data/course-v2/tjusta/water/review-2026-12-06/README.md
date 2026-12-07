# Tjusta water evidence, 6 December 2026

The original 26 OSM way parts have no width tag. The old pack supplies a 1 m display width to both modes. We sampled 20%, 50% and 80% of every part, following the original way. Each 24 × 14 m window has a fresh Min karta RGB crop and separately fetched 2021 and 2025 RGBI data. The WMS service did not supply a capture date. The 156 dated crops identify their STAC item(s), capture time, resampling grid and SHA-256. The inventory records what each way supports, including seasonal water, obscuring trees, a separate pond, farm tracks and unreadable wet edges. Sparse sections cannot establish a full-way width or the number of months it holds water. [Way inventory](drains.json) · [Imagery and five exact route intersections plus bridge](sources.json).

## The northern field in the hole 2 overhead

Six rays through the old blue line hit the vicinity of OSM drain `w33918522` at chainages 867–1126 m. All three 0.16 m RGBI flights show the same incised bed there. Shadow and vegetation make its exposed water width uncertain. At those stations the measured bed is 1.88–4.06 m wide. Four old rays fall inside it and two are 0.39–0.42 m outside. The six measured centres lie from 2.84 m left of the original way to 0.42 m right, using the signed survey normal. The old player assigned a 1 m water width to the whole way. [Six ray locations, per-date widths and optical values](hole-02-northern-field.json)

The April 2021, May 2023 and June 2025 flights cover the entire survey between the northern farm crossing and the southern road. The physical ditch ends and restarts on opposite sides of the grassed crossing at 555–578 m. From 578 to 1186 m, 305 bank pairs describe vegetated ground. At the sharp turn the OSM corner sits outside the photographed bend. Eight direct transects through the photographed turn keep the two banks separate. Beyond 1186 m, the June image distinguishes a smoother grey-brown, low-infrared core beside a bluer shaded bank. The existing darker spring bed limits its extent. With June NIR at most 65 and blue minus red at most 10, 91 sections give a visible width of 0.91–2.17 m (median 1.51 m). One interrupted section uses adjacent observations. Changing both cutoffs gives median widths of 1.05 and 1.92 m. The roadside crown hides the bed after about 1367 m. The model ends the exposed surface at 1366 m and retains the remaining mapped alignment as contextual drainage. Depth, year-round flow and any connection under either crossing remain unknown.

The rebuilt pack adds the 610-vertex vegetated polygon and the 182-vertex visible water polygon to Lätt 3D. Detailed draws one 180.08 m water strip in the exposed reach and zero water triangles in the crossings and the whole 608 m channel behind hole 2. The original source interval north of 555 m keeps its previous geometry. [Three-flight survey configuration](approach-drains.json) · [Measured banks](../../../../../tjustabuild/mapping/reviewed-stream-banks.geojson)

## Behind the 12th green and across 13

The June 2025 flight shows continuous water through 686 m of source way `w34627498`. Its centre passes up to several metres from the original OSM line. It remains visible through two hole 13 route crossings. We traced a perpendicular pair of banks every 2 m. The 344 sections cover original arclength 394.062–1080.062 m and about 689 m on the corrected line. The unchanged OSM line enters the observed corridor at either end. A 2 m cadence is tied to the source way, so it need not be exactly 2 m on the corrected channel.

Each section samples the registered 0.32 m June RGBI image every 0.125 m across the channel and takes the median along ±0.75 m. A reviewed channel seed selects the connected dark water region. The edge is the interpolated NIR crossing at 65; thresholds 55/75 bound the sensitivity in the control file. For April 2021 the review thresholds are 65/75/85. A ±4 m median limits single-section noise. Three June sections meet shadow or adjoining dark cover and use the adjacent measured bank transitions. April confirms local continuity. At +60 m a real branch joins the channel in both photos. The 5.41 m June transect there includes the junction. The candidate measures the trunk; the smaller side arm remains untraced. [Production bank pairs](../../../../../tjustabuild/mapping/reviewed-stream-banks.geojson) · [Ten dated profile comparisons](reach-comparison.json).

At the nearest section to the green, the April apparent wet width is 6.05 m and the June width is 4.72 m. The mapped candidate spans 4.56 m with a centre 0.09 m from the June read. The previous terrain-limited ribbon spans 2.00 m there. The compiled candidate produces one continuous detailed strip and a 688-vertex wet polygon from the same source bank pairs in Lätt 3D. The level is a display estimate of 6 cm above the local median DTM floor. The profile report also counts the portion of the sheet above published 1 m ground. A dated photograph does not measure a channel water elevation or hydroperiod.

We reviewed all five intersections between playing routes and drainage ways, plus the mapped deck on 7, on the 2019, 2021, 2023 and 2025 orthophotos. The 24 m head of `w293867846` through hole 15 is turf before the cut starts, with no distinct open surface on any flight. A deck crosses the same way at 73.66 m on hole 7 in every flight. The candidate preserves the open downstream cut, the concrete bridge and the relief responsible for the dark far bank. Hole 8 remains vegetated with an unmeasured surface width. A separate 38.52 m way on a distant pond bank crosses a path with no distinct second water surface in either 2021 or 2025. The pond remains in the model. The two dry/context spans carry their own source observation. The original source-way count remains 26.

## Fysingen and Halmsjön

The DTM break-geometry GPKGs already held both lakes beyond the played 4,096 m square. Fysingen is feature 32 in item `660_66`, with 2.52 m RH2000 and five islands. Halmsjön is feature 116 in `661_66`, with 24.08 m and two islands. A point inside each named lake identifies the feature. Both GPKG byte hashes match the acquisition catalogue. Independent national 2023 land-cover WMS versions V0.x and V2.x agree at all comparison cells. Each lake also has a separately fetched 500 × 500 m orthophoto. The dashboard comparison covers the 12.8 km land-cover sheet; Fysingen extends beyond it. [Survey and actual painter comparison](lake-comparison.json).

| Independent 10 m water centres | Fysingen, 41,287 cells | Halmsjön, 3,358 cells |
| --- | ---: | ---: |
| Previously labelled water by the authored 12 m land-cover grid | 0 | 0 |
| Candidate labelled water | 41,061 | 3,295 |
| Previously painted wet by the 8 m map bake | 38,187 | 3,004 |
| Candidate painted wet | 41,142 | 3,293 |
| Previously painted forest on independent water | 2,854 | 346 |
| Candidate painted forest on independent water | 77 | 33 |
| Candidate forest farther than the 20 m interior threshold | 1 | 2 |

The candidate changes 30,976 survey-covered cells against a paired run of the same contemporary classifier; zero changed outside the wet polygons. The actual map baker changes 6,941 wet cells, all inside the survey shells. The shoreline proximity rule changes some forest values up to 24 m beyond the outlines. No farther forest pixel changes against the paired run. Rebuilding the uncorrected 26 November authored grid with today's stand inputs separately changes 3,624 classifications. It is not part of the survey-only effect. The remaining cross-source disagreements occur mostly on the shore. Neither NMD nor a dark colour supplies a water elevation.

### Dry shore and full lake extents

The first survey-only comparison above uses the original 12.8 km sheet. Southern Fysingen continues into the map's fallback area. There, 2,920 of 2,942 unambiguously open national land-cover cells were painted as forest. Extending the classifier to 16.64 km reduced this to 754 but also dropped mapped forest agreement from 2,661 to 1,898 of 2,878 cells. The final candidate takes a broad cover reading in the 20–250 m band outside each surveyed exterior from Naturvårdsverket's 10 m NMD2023 v2.1 maps. The source centre and at least seven of its nine neighbours must agree. Shrub, clear-fell, marsh, ambiguous classes and the first 20 m of shore keep their optical reading. The NMD forest classes require only 10% canopy coverage. These cells supply a stand-level land class and cannot establish individual trees or species. The input pins the georeferenced source bytes and the official Appendix 5 palette. [National product specification](https://geodata.naturvardsverket.se/nedladdning/marktacke/NMD2023/Basskikt_v2_x/NMD2023_Produktbeskrivning_Basskikt_NMD2023_v2_x.pdf)

Across the full 20–250 m band Fysingen's indexed forest over NMD open cells drops from 5,221 to 1,286 of 8,711. Halmsjön drops from 906 to 591 of 3,581. These comparisons measure agreement with the dry authoring source. As a separate check, we fetched 27 systematic dry-side orthophoto windows and read their 12 m centre squares before viewing predictions. Nine mixed or obscured windows remained unscored. The map agreed with the 18 interpretable photos at 15 before and 17 after; the authored classes improved from 14 to 16. S10 shows a separate wet pocket outside the reviewed lake, present on the map but classified as trees by the authored land cover. S24 shows a wooded centre that both final painters classify as open. We retain both discrepancies. [Photo controls, painter comparisons and full-lake counts](shore-comparison.json)

| Entire named lake, independent NMD wet centres | Fysingen | Halmsjön |
| --- | ---: | ---: |
| Wet centres | 44,869 | 3,358 |
| Previous → candidate authored water | 0 → 44,580 | 0 → 3,295 |
| Previous → candidate prepared map water | 40,927 → 44,670 | 3,004 → 3,293 |
| Previous → candidate prepared map forest on water | 3,106 → 102 | 346 → 33 |
| Candidate map forest more than 20 m inside | 1 | 2 |

## Reproduction

The blind release views raised three further apparent breaks. At the second approach, three dates and four image windows show only grass, trees and a field-edge furrow beside the third tee. The 302.68 m mapped line carries context. At the fifth approach and beside the range, three flights agree on the vegetated bed. The candidate draws the 96 m and 284 m reaches as damp ground, using 49 and 143 measured sections respectively. Every section had readable edges on at least two dates. A farm crossing near chainage 98 m on the fifth interrupts the surface. The channel at the range road has grass and exposed headwalls on opposite sides. The imagery leaves current water levels and subsurface connections unresolved. The original surveyed water by 12 still reproduces across 344 sections to within 1 cm. [Sections, source hashes and independent image reads](approach-drains.json)

The apparent missing pond on 11 is visible in the overhead. With the saved 1280 × 720 approach camera its 3,410 drawn mesh vertices project to x = 1,487–3,324. The bright strip across 12 is water. The three screen probes view the nearest drawn stream surface at 9.85°, 11.14° and 10.81° above the horizontal. In the 1,240 × 25 band starting at pixel (10, 295), hiding only streams changed 10,167 pixels by more than 20 on at least one colour channel. Hiding only pond geometry changed 56. The stream uses the shared water shader with zero foam and a viewing-angle-dependent sky reflection. [Camera and surface observations](approach-drains.json)

Run these commands from the repository root in the registered source environment. The uncommitted source rasters stay under their configured cache roots. Use a staged checkout for pack publication.

```text
pixi run --manifest-path packages/course-geo/toolchain/pixi.toml -e mapping --frozen python tjustabuild/verify-drain-imagery.py --cache tjustabuild/cache/hydro-20261206/rgbi --fetch-missing
pixi run --manifest-path packages/course-geo/toolchain/pixi.toml -e mapping --frozen python tjustabuild/prepare-vista-water.py --cache tjustabuild/cache/water
pixi run --manifest-path packages/course-geo/toolchain/pixi.toml -e mapping --frozen python tjustabuild/verify-stream-banks.py --mosaic tjustabuild/cache/trees-2026-12-06/ortho/2025/mosaic-2025-032.json
pixi run --manifest-path packages/course-geo/toolchain/pixi.toml -e mapping --frozen python packages/course-geo/mapping/verify_channel_beds.py --config tjustabuild/mapping/course-input.json
node packages/course-geo/mapping/compile-grid-course.mjs --config tjustabuild/mapping/course-input.json
node packages/course-pack/emit-pack.mjs tjustabuild <staged-course-directory> tjusta
pixi run --manifest-path packages/course-geo/toolchain/pixi.toml -e mapping --frozen python tjustabuild/prepare-shore-cover.py --fetch-missing
node tools/build-landcover.mjs tjustabuild
pnpm exec vitest run apps/golf/src/engine/tjusta-hydro.test.mjs apps/golf/src/engine/stream-water.test.mjs apps/golf/src/map/map.test.mjs
```

The normal layout manifest publishes the authored surroundings. The map bake reads that same published sidecar and the 8 m terrain cells. In a staged public tree run the usual manifest, map-land and prepared-water/scatter steps. After those bakes, run `pixi run --manifest-path packages/course-geo/toolchain/pixi.toml -e mapping --frozen python tjustabuild/verify-shore-cover.py --public <staged-public-directory> --fetch-missing`. The control checks the staged index, actual water/forest map PNGs, authored land-cover grid and independently downloaded image hashes. With a full local cache the fetch option is unnecessary. The GPU release views, bridge/water interaction and full field review remain release-stage checks. A national laser catalogue refresh returned only four April 2021 items over the course. [Spatial catalogue receipt](laser-catalogue-refresh.json) · [Provider index change](https://www.lantmateriet.se/sv/geodata/vara-produkter/Produktnyheter/Geografisk-information/rattning-av-laserdata-nedladdning-skog/).

## Pond and lake review on the rebuilt course

Two isolated readers reviewed the labelled and blind sheets. The first compiled pass exposed false holes under floating cover and a clipped northern pond whose original raster stopped at N6612250. The final water trace used 16 registered windows from July 2019, April 2021, May 2023 and June 2025. All 22 distinct bodies have current source and blind readings. Sixteen triggered new blind admission against the normal geometry gate. Six retained their existing canonical approval. Full reader comments, sheet hashes, coverage and unresolved seasonal visibility are indexed per sitting. No private pictures are published. [Pond review and dispositions](pond-review.json)

- At W06 the April profile distinguishes three wet controls with near-infrared 13 from adjacent dry controls at 39–167. At W15 the six wet samples read 24–27 against four dry samples at 84–159. The final polygons include all nine wet and exclude all seven dry controls. Three independent April-proven interior regions lost 29.4, 202.9 and 194.5 m² on the preceding trace. The remaining gaps measure 0.6, 0.3 and 2.7 m². Two further W15 holes of 6.3 and 6.7 m² coincided with summer mats over uniform April water. The candidate contains a connected horseshoe, with its bank and causeway intact.
- At W27 three profiles across the northern June canopy nib reveal the water-to-bank transition on the April and May images. The old apex at E668661.06 N6612122.50 now lies 1.0 m outside. The independent wet control at E668661.1 N6612119 remains 1.8 m inside. The southern sedge margin is seasonal.
- At W28 both spring images show standing water over the bottom grey strip while the summer photographs show vegetation and possible exposed substrate. The model captures the summer interpretation. The adjoining property's use of the strip, precise seasonal bank and hydroperiod remain unresolved.
- At W29, 153.0 m² of the former 219.9 m² modeled water lay beyond the previous private photo crop. Newly acquired source windows include the complete annular pond in April 2021 and June 2025. At N6612254 the new outer banks are E669699.23 and 669721.93 and the island remains. The previous outer crossings were E669701.37 and 669718.71.
- At W20 the southwestern tail is a physical drainage neck visible in three campaigns; whether it carries open summer water every year is unknown. The northeast corner recurs in all four photographs, although the wet vegetation leaves a 1–2 m local uncertainty. At W24 four campaigns show the photographed channel south of the pond. Separately mapped creek alignment downstream can differ by 3–4 m from the aerial.

The last run reopened W05 and W19. On W05 the blind reader identified the south-east lobe inundated in April 2021 and exposed in June 2025. June near infrared at the measured bed was 88 against 23 in April. The June outline follows the summer water and keeps the separate 141 m² pool. The reviewer could see the 2025 vegetation inside W19, but its 2,716 px sheet had been reduced for display. A separate blind reader saw each of the three 900 px source panels at original size. The northern reed fringe lay outside the visible water line on both dates. Shadows concealed its root line and the June east-lobe vegetation remained ambiguous. A same-season repeat or field level would distinguish temporary growth from marsh. The original reviewer statements and the hashes of all three crops are in the [pond review](pond-review.json).

The synthetic control below exercises the wet-evidence mask, date and digest mismatches, missing coverage and protected banks. The Node tests use Tjusta's original W15 vertices, the two real compiled Bro Hof routings and the normal review gate. [W15 regression geometry](w15-local-control.json)

```sh
pixi run --manifest-path packages/course-geo/toolchain/pixi.toml -e mapping --frozen python -m unittest discover -s packages/course-geo/mapping -p test_water_observation.py
node --test tools/water-trace.node-test.mjs
node tools/course-rebuild.mjs --ground tjusta --from water --to water
```
