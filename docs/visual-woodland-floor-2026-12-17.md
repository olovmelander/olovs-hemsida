# The wood's floor

The second half of the woodland phase of the Detaljerad 3D review, against `c07c0f59` (the release through sand and worn edges). The [handover](handoff-2026-12-16-detaljerad-3d.md) named it as the next subject: where trunks meet the ground, and the plants under the trees. Crowns, branches and autumn colour were the first half, on 16 December.

Stand beside a pine in Johannesberg's rough. Its bark ran at one tone into a lawn of one tone, as if the tree were set down on a carpet. The lowest half metre of the trunk is now mossy and earthy, and the ground round its roots lies in a soft shade that the grass stands through. Walk on to the pond: the shrubs in the rough were one arrangement of sprigs at every site, a rosette repeated along the bank. They now come in four shapes.

![The same crops with the two switches off and on: a pine in Johannesberg's rough, a birch by Puttom's lake, a coastal pine at Visby and the shrubs by Johannesberg's pond](graphics/woodland-floor-2026-12-17/comparisons.jpg)

## Comparisons

| Before | Where to look | What changes |
| --- | --- | --- |
| `rootlight=0` | Johannesberg 1, the pines right of the tee; Tjusta 13, the wood; Visby 1, the pine beside the fairway | Moss and earth climb the trunk's foot raggedly, darker toward the ground. The ground round the roots is shaded, deepest at the trunk. |
| `coverleaf=0` | Johannesberg 1, the rough by the pond; Puttom 5, the rough | The same shrubs at the same sites, as the modelled shape, a lopsided one, a low wide one and a tall thin one. |

Set `q=hi&qualitylock=1&det=1&aa=traa` for repeated photographs. Append `&rootlight=0&coverleaf=0` for the whole earlier look. Each switch works alone, and both leave prepared tint valid. Both desktop quality levels and both backends take the change. A phone builds the earlier graph, also when it asks for high quality.

## What changed in the drawing

Nothing is planted, moved or removed. The trees and the shrubs stand where the prepared data puts them. The code is in `apps/golf/src/engine/woodland-floor.mjs`.

**The trunk's foot.** The lowest 0.55 m of a trunk takes up to a 60% share of earth or moss, chosen by the detail texture's blotches, with an upper edge that wanders by 70% of that height. Under it the bark darkens by up to 30% at the ground. It is measured in the tree model's metres, so a tree drawn larger has a foot as much taller. A birch keeps its own foot of dark bark plates and takes none of this.

**The shade round the roots.** Each tree within 90 m of a hole's line (the trees a golfer walks among, not a wood's fill) gets a small disc on the ground: 3.2 times the trunk's foot plus half a metre, between 0.75 and 2.4 m in radius. It lies 2 cm over the ground on the ground's own slope, so the grass blades and the roots stand through it. It is near black and unlit: it takes away up to 54% of the ground's light at the trunk and adds no colour of its own, with a ragged edge and a fine mottle from one read of the detail texture. It is gone between 85 and 150 m from the eye, and it is hidden under snow. A disc whose rim would reach a fairway, green, tee, bunker or path is drawn at 55% of its size, and left out if it still reaches. All of them are one instanced draw.

**The shrubs.** The modelled shrub is thirty sprig cards. Three more forms are made from the same cards at load: one with the sprigs on one side left out, one low and wide (120% across, 60% tall, four sprigs in five) and one tall and thin (72% across, 145% tall, about three in five). A site's form comes from its place: the modelled form at two sites in five, each other form at one. No form's footprint is more than a fifth wider than the modelled one's.

| | Trees beside play | Shaded | Drawn smaller | Left out | Shrubs by form (modelled, lopsided, low, tall) |
| --- | ---: | ---: | ---: | ---: | --- |
| Johannesberg, high quality | 6,555 | 6,468 | 16 | 87 | 1,402 · 729 · 681 · 680 |
| Tjusta, high quality | 2,744 | 2,690 | 13 | 54 | 997 · 472 · 495 · 483 |
| Tjusta, low quality | 8,942 | 8,888 | 13 | 54 | 495 · 218 · 235 · 239 |

At low quality a wood's fill is not set one band out from play, so the fill within 90 m of a hole is counted and shaded as well.

## What the controls showed

All figures are from 1920 × 1080 stills on the RTX 5080 Laptop GPU, high quality on WebGPU unless stated, with the camera, light and settled terrain matched.

The ground beside the Johannesberg pine's foot (a 320 × 80 px window) fell from a mean luminance of 50.2 to 42.5. The same size of open rough well away from any tree stayed at 75.0 and 75.1. So the shade lies where the trees are and nowhere else.

The whole-frame change is the mean absolute difference per 8-bit channel between the switches off and on. The repeat column is the same page photographed again, which is what temporal anti-aliasing and the grass leave between two identical captures.

| View | Change | Repeat |
| --- | ---: | ---: |
| Johannesberg 1, pine in the rough | 1.42 | 1.04 |
| Norrfällsviken 1, trees by the tee | 0.81 | |
| Puttom 1, birch by the lake | 0.86 | |
| Tjusta 13, the wood | 0.92 | 0.93 |
| Visby 1, coastal pine | 0.43 | |
| Johannesberg 1, shrubs by the pond | 1.30 | 1.70 |
| Puttom 5, the rough | 1.19 | |
| Tjusta 13 in winter | 0.50 | |

Trunk feet and their shade cover a small part of a frame, so the whole-frame figures sit at the size of the repeat. In the window that holds the shrubs by Johannesberg's pond the change is 3.28. WebGL2 at high quality changes by 1.41 (pine) and 1.51 (shrubs). Low quality, where captures repeat almost exactly, changes by 0.37 (pine) on both backends and by 0.06 in the shrub view.

## What I tried and dropped

- The first shade was a lit brown material pulled toward the eye by a polygon offset. The offset drew it in front of the grass blades and of the trunk's own foot, as a haze over the lawn. There is no offset now: the disc lies 2 cm up.
- Blended brown still read as a film on the grass. A near-black unlit colour only takes light away, so the grass keeps its own green.
- A shade under every tree out to 300 m added 177,000 to 374,000 triangles a frame, for ground nobody stands on. It is under the trees within 90 m of a hole's line only.
- At 46% the shade was hard to find from standing height; it is 54%.

## Checks and limits

- At high quality the shade is under trees beside play only, and not under a wood's fill. Deep in a wood the trunks have their mossy foot and no shade.
- In winter the shade is hidden with the other ground cover. The trunk's mossy foot stays.
- The four shrub forms are regroupings of one shrub's sprigs. They break the repeated rosette; they are not new plants.
- A birch's trunk is unchanged.
- No comparison with the parent build was photographed for this phase. With both switches off the page takes none of the new paths: no foot on the trunks, no shade and one shrub shape.
- No 4K comparison and no filmed clips were made. Phones keep the earlier graph and their speed is unverified, as before.
- All 1,764 engine tests pass, with the new `woodland-floor.test.mjs` (nine tests: the switches, the foot's bounds, the disc's size and placement on a slope and beside mown ground, the shrub forms' counts, normals and footprints, and the wiring in `main.js`).

## The blind review

The reference course, Tjusta, was drawn again on this build (67 sheets) and looked at by the isolated reviewer, which knows nothing of the change. It doubted twelve sheets and could not tell on five. None of the seventeen comes from this change: no remark is about a trunk's foot, the ground under a tree or a shrub's shape in the summer sheets.

- Thirteen are places an earlier look had already raised and measured, and each sheet is as in the capture admitted earlier on 17 December: the ditch on the 8th in two pieces, the heap in the yard by the silo (two sheets), the ladder on its own mast (two sheets), the range shelter's stepped floor, the snowed silo top, the three practice flags, the tee's shot-guide line, the 3rd green seen edge-on from a tee 3 to 4 m below it, the range's pole, and the phone map's height curves.
- The wood by the 9th green on the phone map is new in words only. That panel is the admitted one to the pixel (0.02 levels). The map looks up the hole on a slant, so crowns standing short of the green are drawn over the open ground behind them; the overhead panel of the same build shows that ground open.
- The small green trees on the three winter sheets are young conifers. Enlarged, each has a trunk, and the two on the play sheet carry a white cap. They take the one snow rule every conifer takes, snow on faces that look up, and a narrow crown has few of those. The sheets hold the same count of green pixels as the admitted capture (6,829 against 6,843, 10,785 against 10,793 and 30,565 against 30,437), which was drawn on the build before this change. Under snow this build draws nothing new: the shade and every shrub are hidden.

Two things are newly written down as open looks, neither from this change. A green patch at the wood's edge on the left of the winter play sheet was not identified; it has the same 463 green pixels in the admitted capture. And whether Lätt 3D draws the range's row of hitting mats was not established: the phone map's picture of the shelter does not reach it. [The measurements](../geo_data/course-v2/tjusta/acquisition/blind-look-2026-12-17-woodland-floor.json)

With those answers the review is admitted.

## Performance

Uncapped frame intervals on the RTX 5080 Laptop GPU, 540 intervals a run, no deterministic clock, quality locked. The two high-quality WebGPU tree views each ran ABBA and BAAB (eight runs); the shrub view and low quality ran ABBA, WebGL2 BAAB (four runs each). The GPU read 3% busy at the start. Values are the medians of the per-side runs, before → after.

| Camera | Median ms | 95th percentile ms | Draw calls | Triangles |
| --- | ---: | ---: | ---: | ---: |
| Johannesberg 1 pine | 5.65 → 5.80 | 7.50 → 7.80 | 276 → 280 | +40,096 |
| Tjusta 13 wood | 8.60 → 8.70 | 10.05 → 10.20 | 174 → 178 | +6,182 |
| Johannesberg 1 shrubs | 6.50 → 6.40 | 9.00 → 8.30 | 282 → 286 | +40,096 |
| WebGL2 Tjusta 13 wood | 15.80 → 15.90 | 31.90 → 32.60 | 175 → 179 | +6,182 |
| Low Tjusta 13 wood | 6.70 → 6.75 | 9.95 → 10.00 | 121 → 125 | +94,150 |

The cost is about 0.1 ms a frame, the size of the spread between single runs. The four added draws are one for the shade and three for the shrub forms. The forms with fewer sprigs give back part of the shade's triangles. [Individual timing runs](graphics/woodland-floor-2026-12-17/runs.json) · [picture statistics](graphics/woodland-floor-2026-12-17/pictures.json)

## The bake

The full bake refreshed the source revision on all 16 routings. The 13 prepared water packages have new identities; after decompression their fields and their metadata apart from identity match the previous files byte for byte. Tint, vista and scatter kept their files. Prepared water, all 64 startup cases (both backends, both quality levels), the 17 standard gallery views and the map suite passed on the hardware GPU.
