# Where lakes meet: slabs, seams and dug banks (17 December 2026)

The owner sent seven pictures of Bro Hof Stadium's 15th and 17th on 17 December: flat brown slabs with straight edges
in the ponds by the 15th tees, stepped terraces and a zigzag berm on the spit in Mälaren's bay, a straight line down
Mälaren where its tone changes, and a straight dark strip across the far water. Each came from a different rule that
every course shares, so each is put right for every course, with its before switch.

![Before (left) and after (right): the ponds by the 15th tees from above, the 15th from its free view, Mälaren from
the south](graphics/water-meeting-2026-12-17/before-after.jpg)

## A lake's bank is not another lake's water

`refineReachedWaterBeds` (`water-reach.mjs`). Each lake reads its shore on its own lattice, 32 m past its ring. Where
two ponds lie closer than that, one pond's lattice holds the next pond's water as its own dry bank: the next pond
stands higher than its level. The first lattice that owned a sample decided it, so that water was never carved. The
laser's surface stayed a few centimetres under the sheet and was drawn as a flat brown slab ending on the lattice's
straight edge. At Bro Hof there were three: the middle pond's east end (its neighbour's lattice, at 2.13 m), the
pond east of the 15th tees (the middle pond's, at 1.00 m), and Mälaren's bay below the tees (the middle pond's again;
Mälaren has no reach of its own).

Now a lattice that says dry gives way to one that holds the sample as water. A lake that wets the sample decides it.
A lake whose open water it is (more than 10 m from any bank) leaves it to the broad field, as does a mapped body that
the broad field carves at a level other than the dry lake's. Where nothing holds the sample as water, the first dry
answer stands, as before. `?reachoverlap=0` is the before.

## A seam between two laser strips is the lake

`detectFlatWater` (`v2-flat-water.mjs`). The laser was flown in strips, and two strips can read one lake's surface
a few centimetres apart. Off Bro Hof, Mälaren reads 0.96 m on one side of a dead-straight line 6.5 km long and 0.88 m
on the other. Every cell on the step failed the 3 cm neighbour test, so the lake was two flats with a strip two
cells wide between them. That strip was nobody's water: no sheet covered it and no bed was carved under it, so it
showed as a pale straight band across the lake.

Now a cell that is not flat counts as water when it has a kept flat on both sides of it in a row or a column within
16 m, and its height lies between those flats' levels, within the 5 cm level tolerance. It joins the nearer flat.
A causeway or a spit stands above both levels, so it stays land. The map's bake runs the same detection, so Lätt 3D
takes the same water. `?flatseams=0` is the before.

## A lake too large for its reach keeps its ring at its shore

`refineMappedWaterBeds` `coarseShores` (`mapped-water-bed.mjs`), with `reachTooCoarse` (`water-reach.mjs`). Since
27 November a lake whose reach's lattice would be too coarse to draw its shore keeps its traced ring as its sheet.
That is Mälaren at Bro Hof and Ängsö, and Skagern at Ribbingsfors. Their bed was still the broad field's, cut by its
8 m cells. Any bank up to half a metre over the level, inside a cell whose centre was water, was dug in squares that
no sheet covered. Those squares were the terraces, pits and zigzag berm on the spit beside the 15th.

Near such a lake's shore (within two cells of an edge of the broad mask) its ring now decides what is water, as a
reviewed pond's does, and the broad field keeps the depth. So a ring that ends in open water leaves no shallow seam
along that end. The flat water past the ring and another body's water stay the broad field's. `?coarseshore=0` is
the before.

## A lake clipped by its extract is not shored by the clip

`clippedShoreline` (`water-shore.mjs`). Mälaren's ring is cut along the course window at x = 2048 and z = 2048, and
the flat water the ground found carries it on past the cut. Read as a shore, the cut drew the pale shallows band down
a straight line in open water. The sea's own window has had this rule since 27 November (`SEA_WINDOW` in `main.js`).

Now an edge of a lake's ring counts as a clip when it runs along an axis, lies on the ring's own bounding box and is
at least 64 m long. No surveyed shore is straight, level with a grid axis and the outermost line of its water for
64 m. Such an edge is left out of the sheet's shore distance. Only how the sheet is drawn changes, so
`?clippedshore=0` is on the prepared tint's display-only list.

## What was measured

- Bro Hof's bed, cell by cell (`tools/goldens/gfx/brohof/bedmap.mjs`, local). Around the 15th tees, the cells inside
  a mapped ring that stood uncarved under the level fell from 872 to 176, and those that remain are on the shoreline
  itself.
- Mälaren's seam strip (x 904-920) is now flat and carved: depth 3.5 m, as on either side of it.
- The engine's tests: each rule has its own, with its before (`v2-flat-water.test.mjs`, `water-reach.test.mjs`,
  `mapped-water-bed.test.mjs`, `water-shore.test.mjs`).
