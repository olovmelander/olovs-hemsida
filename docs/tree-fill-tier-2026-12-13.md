# The wood's fill is never Hero by its place (13 December 2026)

What a golfer sees: the trees measured one by one beside every hole are drawn in full detail, as
before. The trees that fill a wood behind them use the lighter model, which is the one every wood
further from the holes already uses. Walk up to any of them and it is drawn in full detail.

## Why

Tjusta's woods are now drawn to their measured cover. A reviewed stand does that with many
representatives (`v2-vegetation.mjs`: as many crowns as cover the cell, by the overlap of random
discs), two to three times the trees the older planting stood. With the trees placed one by one
on 12 December, the ground went from 12,868 trees within 300 m of a hole line to 33,476:

| Within | Measured trees, before and now | Stand trees, before and now |
|---|---|---|
| 90 m of a hole line (Hero) | 430, 2,706 | 3,528, 6,248 |
| 90 to 300 m (Full) | 1,203, 4,771 | 7,707, 19,751 |

Every one of them within 90 m was a Hero model of 12,000 triangles. A wooded hole's frame doubled.

This was found on the first pictures after the merge, not before. The speed the owner had
confirmed on 12 December was measured against a like-for-like stage with the same dense woods, on
open holes. Measure speed against what is published, and on the holes with the most trees.

## The rule

A tree measured one by one keeps the corridor's tiers. A reviewed stand's representative
(`canopyFill`) inside the corridor stands in the band round it, so it draws as the Full model in
the Hero's materials (`standFillBands`, `treeBandZone` in `distant-hero-review.mjs`). It is place
and what the tree is, fixed for the visit: nothing switches in a flight, and nearness raises a
representative as it raises any tree. Only Tjusta's ground holds reviewed stand cells, so no other
course's picture changes. `?fillbands=before` is the before.

## Measured

The owner's RTX 5080 laptop, 1920 x 1080, the ordinary player (temporal AA), frame cap lifted,
median frame in milliseconds, runs interleaved and repeated.

| View, high quality | Published before | Every tree placed, fill as Hero | With the rule |
|---|---|---|---|
| Hole 9, free view | 11.5 | 24.1 to 25.9 | 17.7 |
| Hole 9, tee | 9.8 | 20.0 to 20.8 | 13.7 |
| Hole 15, free view | 7.9 | 17.0 to 17.8 | 11.1 to 11.4 |
| Hole 13, green | 8.0 | 13.0 to 13.1 | 9.3 to 9.7 |
| Hole 1, tee (open) | 4.2 | 5.9 to 6.5 | not measured again |

Hole 9's free view drew 845 Hero and 844 Full trees before, 3,183 and 4,636 with the fill as Hero,
and 1,096 and 6,723 with the rule. Matched pictures of five wooded views with and without the rule
read the same at a glance (`tools/gfx-gallery.mjs --compare`); the Full birch shows fewer white
stems at a wood's edge.

Sending the fill beyond 150 or 200 m from a hole line to impostors was measured too. It gained a
millisecond or two, because nearness raises most of those trees again, and they would switch as a
flight passes them. It was not taken.

## Still open: low quality

Low quality draws one model for every tree within 300 m of a hole line, so the rule changes
nothing there. On the same machine the wooded views went from 4.7 to 6.1 ms a frame to 10.4 to
16.4 ms (hole 9's free view: 900 model trees before, 7,684 now); the open first tee from 2.9 to
4.2 ms. A phone opens Lätt 3D, whose trees are budgeted, but a weak computer or a phone sent to
Detaljerad 3D draws these. No such device was measured. A reviewed stand is not thinned at low
quality, because thinning cut holes through the verified canopy (7 December), so the way out is a
lighter drawing of the fill there, and that is a decision for the owner.
