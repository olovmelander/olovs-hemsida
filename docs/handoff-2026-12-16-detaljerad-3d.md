# Detaljerad 3D handover · 16 December 2026

**Stop point — Phase 5.** The graphics work ends with the woodland pass at `910e927f`. The release contains all five implementation and review commits since `2105e2ce`, the version used for the original audit. The release branch adds this handover. The work after Phase 5 and the final repeat of the original audit are still open.

## A five-minute tour

Start at high quality on desktop. The links open the production player. The phase reports include matched pictures, camera records, measurements and rejected trials.

| View | What to look for | Change and evidence |
| --- | --- | --- |
| [Johannesberg 1 in daylight](https://banvy.olovmelander.workers.dev/?bana=johannesberg&karta=0&hal=1&vy=tee&ljus=dag&q=hi) | Turn back towards the tee from the bend. The light reverses across the cut and carries into the blades. In Spela, look under the ball and shoes at address. | [2 · Turf and contact](visual-turf-light-2026-12-16.md) · [#311](https://github.com/olovmelander/olovs-hemsida/pull/311) · `b45b2478` |
| [Puttom 5 in snow](https://banvy.olovmelander.workers.dev/?bana=puttom&karta=0&hal=5&vy=green&ljus=vinter&q=hi) | Follow the green collar through the long shadows, then look inside the left bunker. At [Ängsö 3](https://banvy.olovmelander.workers.dev/?bana=angso&karta=0&hal=3&vy=green&ljus=vinter&q=hi), look for patches of exposed ice near shore. | [3 · Winter relief](visual-winter-relief-2026-12-16.md) · [#312](https://github.com/olovmelander/olovs-hemsida/pull/312) · `5d38c630` |
| [Tjusta 13 by the green](https://banvy.olovmelander.workers.dev/?bana=tjusta&karta=0&hal=13&vy=green&ljus=dag&q=hi) | Look left into the shaded pine. On [Tjusta 9](https://banvy.olovmelander.workers.dev/?bana=tjusta&karta=0&hal=9&vy=tee&ljus=dag&q=hi), the ridge behind the red barn recedes. The new fill follows high sun under broken cloud in Dag and Nu. | [4 · Light in the hollows](visual-lowland-light-2026-12-16.md) · [#313](https://github.com/olovmelander/olovs-hemsida/pull/313) · `b520be56` |
| [Puttom 1 in autumn](https://banvy.olovmelander.workers.dev/?bana=puttom&karta=0&hal=1&vy=tee&ljus=host&q=hi) | Approach the birch by the water. Notice the uneven sprays against the sky. From [above Ängsö 7](https://banvy.olovmelander.workers.dev/?bana=angso&karta=0&hal=7&vy=ovan&ljus=host&q=hi), follow the groups of turning trees. | [5 · Woodland](visual-woodland-branches-2026-12-16.md) · [#314](https://github.com/olovmelander/olovs-hemsida/pull/314) · `910e927f` |

![Earlier and revised low pine branches, birch leaves and autumn woodland](graphics/woodland-branches-2026-12-16/comparisons.jpg)

## Comparing the work

Append one switch to a player link with `&`. Each restores the earlier appearance of that feature on this build. For an exact historical comparison, build the recorded commit separately.

| Surface or effect | Earlier appearance |
| --- | --- |
| Turf sheen, wear, rough and contact | `nap=0` · `cutwear=0` · `tuftblend=0` · `liecontact=0` |
| Packed snow, bunker rim and lake ice | `snowpack=0` · `snowrim=0` · `iceedge=0` |
| Cloud shade and air over low ground | `skyreturn=0` · `hollowair=0` |
| Inland pine, birch shoots, birch leaves and autumn grouping | `pineboughs=0` · `birchveil=0` · `birchsprigs=0` · `autumnstands=0` |
| Tree pictures on the map | `mapwoodland=0` with `karta=1` |

The phone uses the earlier effects and tree artwork. Low quality also keeps the previous turf shading. Preserve those paths until real handset measurements support a change. The three shared birch shapes are all vårtbjörk. Two have the drooping habit called hängbjörk. The third is more upright. There is no separate fjällbjörk model. The coastal martall and all course-specific artwork retain their original assets.

The [woodland report](visual-woodland-branches-2026-12-16.md#rebuilding-the-trees) gives the Blender rebuild commands. Keep the artist’s working scene isolated. All 30 geometry files reproduced byte for byte. The new birch leaves come from the project’s own procedural artwork. Keep the earlier meshes and map records for comparisons, phone and offline use.

## What was measured

The local audit folder `tools/goldens/gfx/audit-2105/` contains the 281 original stills, nine clips, `method.md` and `index.html`. The four local galleries are `tools/goldens/gfx/phase2/index.html` through `phase5/index.html`. Together they contain 364 comparisons and 21 paired clips, including controls and discarded trials. Those folders are ignored by Git. Keep them together on the capture machine. The reports, selected pictures and timing data linked above travel with the repository.

- On the RTX 5080 Laptop GPU the final woodland pass measured 6.50 → 6.70 ms at Tjusta 13 on high WebGPU. On high WebGL2 at Puttom 1, the median adjacent difference across eight pairs was +0.25 ms. Taking the two sides separately gave 6.60 → 7.15 ms. The high WebGL2 Tjusta approach already exceeded 16.67 ms. These are individual phase comparisons. Total performance against the original audit still needs measuring.
- The Phase 5 bake covered all 16 layouts. The 13 refreshed water packages kept identical decoded fields. All 64 startup cases, 17 standard views and the map suite passed. The [67-sheet blind review evidence](../geo_data/course-v2/tjusta/acquisition/blind-look-2026-12-16-woodland.json) records the unresolved lower end of the silo ladder. Preserve the recorded limits.
- Phase 5 passed the 18-step clean rehearsal, including 2,979 Vitest and 868 Node tests. Of 13 optional skips, 12 passed separately with the mapping, PROJ and Blender tools. The retained Lidingö terrain input was unavailable. The phone-map rounds at Bro Hof Stadium, Tjusta and Veckefjärden passed 196 checks each on the desktop GPU. Physical phone speed remains unverified.

## Release and recovery

The [Cloudflare workflow](../.github/workflows/cloudflare.yml) publishes the Worker and static assets from `main` to [Banvy](https://banvy.olovmelander.workers.dev/). It verifies the release identity, served assets, bookmarks and changed courses. GitHub Pages retains its migration redirects. See [the hosting record](pages-retired.md).

To inspect a checkout, use the locked dependencies and run these commands from the repository root. The static preview has no live account service.

```powershell
corepack pnpm install --frozen-lockfile
corepack pnpm --filter @banvy/golf build
node tools/check-prepared-startup.mjs --public apps/golf/dist
node tools/serve.mjs apps/golf/dist 18765
```

For a regression, reproduce the camera with one switch at a time. If a rollback is needed, revert the release merge in a separate PR, keeping the prepared catalogue, source revisions, water packages and art together. Run the normal checks against the current live base and verify the resulting deployment.

## If graphics work resumes

Woodland moved ahead of sand in the original proposal. Sand and worn edges followed on 17 December: [bunker rake runs, worn paths and gravel, and the stones' mossy foot](visual-sand-worn-2026-12-17.md) (`?rakerun=0`, `?wearband=0`, `?stonefoot=0`). The wood's floor followed the same day: [mossy trunk feet, a shade round the roots of the trees beside play, and four shapes of shrub](visual-woodland-floor-2026-12-17.md) (`?rootlight=0`, `?coverleaf=0`). The open studies are local wind and shoreline wetness, shared props, and the final repeat of the original audit. Two looks the blind review wrote down on 17 December are also open: the unmown dark rough south-east of Tjusta's 17th tee is drawn as ordinary rough, and sunlit pines read as bare in winter beside dark spruces although they carry as much snow. The look at the wood's floor added two: a green patch at the wood's edge on the left of Tjusta's winter play view is unidentified (it predates that build), and whether Lätt 3D draws the range's row of hitting mats is not established. Keep the surveyed placements, terrain, water, gameplay, accessibility and authored course identity intact.

First revisit the hard-to-read winter carry at Bro Hof Stadium 17, the missing evening sky gap at Norrfällsviken 1, flat leaf fans at close range and sparse winter birch twigs. Watch the Tjusta ridge during movement. Follow [CLAUDE.md](../CLAUDE.md) for matched cameras, settled frames, interleaved timing in both orders, independent review, bakes and the clean rehearsal. At the end, replay the original audit against `2105e2ce` in a fresh output directory so the baseline survives.
