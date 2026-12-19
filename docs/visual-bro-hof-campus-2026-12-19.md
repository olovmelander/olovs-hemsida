# Bro Hof's forecourt houses, glass halfway house and estate flags (19 December 2026)

The owner asked for the buildings round Bro Hof's castle to look as they do in real life, for the estate flags to move
in the wind like the pins' flags, and for the Stadium course's glass halfway house to be fixed. All three are drawn
in Blender from photographs and measured from the laser; the flags reuse the pins' cloth.

![Before (left) and after (right): the forecourt from the owner's autumn photograph's angle, the Stadium halfway
house, and the flags on the lawn below the terrace](graphics/bro-hof-campus-2026-12-19/before-after.jpg)

## The forecourt's four houses

The two long wings and the houses to the north and the east were house-kit drawings on their footprints. They are
now campus parts (`timber_house()` in `brohofbuild/facilities/build_campus.py`): white board-and-batten walls on a
plinth, black standing-seam hipped roofs, pediments with round windows over the wings' court doors, dormers,
chimneys, small-paned windows, panelled and glazed doors and their steps. Plans are OpenStreetMap's; eaves, ridges,
pediments and chimney tops the laser's; the order of each side the club's drone photograph of 21 July 2020, its 2010
photograph of the east wing and the owner's autumn photograph. The houses stand on the plateau's edge, so on their
low side the plinth stands up to 2.1 m tall, as the club's photograph shows at the east house.

## The Stadium halfway house

A regular glass octagon (OpenStreetMap's ring, 5.04 m to each corner) on its stone deck in a hedged garden: 32
glazed doors under half-round fanlights, a white frieze, a black seamed roof whose plane the laser gives within 5 cm
(10.67 - 0.20 d), a glazed lantern to 11.66 m with a globe and an iron weathervane. Its look is the club's drone
photograph of 21 July 2020, the same picture the owner sent. The garden's "walls" were hedges (brown in the
April 2021 photo), so they are hedges now, in flower. The deck's stone sheet stays hidden: the ground paints the
terrace (`bro-hof-ground-plates.mjs`).

## The estate flags

The castle's eight flags were still rectangles. `engine/standing-flags.mjs` finds each flagpole's flag in the campus
(`flagHoist`, `flagFly`, `flagDesign` on the pole), hides the rectangle and flies the pins' own cloth there, scaled to
the flag's fly and slowed by the same factor, so a large flag ripples more slowly in the same wind. `main.js` poses
them with the pins (`poseFlagCloth`); they follow the day's wind, hold still under reduced motion and `det=1`, and
`?estateflags=0` is the still rectangles.

## Review

The facility gate compared every photographed side with its photograph (11 views). Bro Hof's own blind look and
Tjusta's (the reference ground for the shared flag code) admitted the build on 19 December; the answers and
measurements are in `geo_data/course-v2/*/acquisition/blind-look-2026-12-19-*.json`. Open: the east house's site
picture stands inside a tree crown (the shared site camera's fault), and the sides no photograph shows are estimated
(the campus README lists them).
