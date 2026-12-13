# The farm fields, 13 December 2026

The owner, looking at Tjusta's 2nd hole: the farm field beside it "looks like grass" in Detaljerad 3D.
Asked to fix it, they added: "we need to ensure it will work for other courses than Tjusta aswell so
we need to have it as a rule or tool or something in the pipeline."

## What was wrong

Lätt 3D paints every mapped farmland or farmyard ring one field colour, and turns it back to the
course's rough within 48 m of a hole's line (the 96 m strip it strokes along every hole). The
detailed course's planters already treat a mapped field as open land: no guessed tree stands in one
(`openLand` in `main.js`), and the map's bake keeps no guessed forest there.

Only the detailed ground's colour still asked the orthophoto's land-cover record whether the field
was there. Where a 12 m cell read as trees, the crop was refused and the ground stayed rough. That
record is an appearance mask: a June crop is as dark and as even as a stand. Measured over every
published layout's mapped fields, sampled every 12 m:

| Ground | Field land read as trees | Same, within 300 m of play |
|---|---|---|
| Tjusta | 45% | 44% |
| Ribbingsfors | 39% | (none near play) |
| Veckefjärden | 26% | (none near play) |
| Puttom | 24% | 19% |
| Bro Hof | 22% | 6-8% |
| Upsala | 19% | 11% (Mellanbanan 30%) |
| Johannesberg, Visby, Ängsö, Tortuna | 4-15% | 1-8% |

Norrfällsviken and Lidingö have no mapped fields. The detailed ground had no played-strip rule
either, so where an old field outline runs under a hole the two modes disagreed there as well.

## The rule

`apps/golf/src/engine/field-ground.mjs`, read by both of the detailed ground's paths (`groundAt`
through `cropToneAt`, and `vistaGround` for the far ground) and by Lätt 3D's hole strip:

- A mapped field is a field. The land-cover verdict chooses only its crop: green, pale or, where the
  record is silent, the field's own seed. A cell read as trees is a dense green crop.
- Within 48 m of a hole's line it is the course's rough. The detailed ground fades the crop out
  over 40-56 m, a ramp the 6 m tint raster can carry; Lätt 3D strokes the same 96 m strip.
- The trees that stand in a field are the measured ones, where the laser found them.

`?fields=before` draws the ground as it was. It is not on the prepared tint's display-only list,
so the before is worked out live.

## How it holds on every course

`field-ground.test.mjs` reads every published layout's pack, surroundings and land cover, samples
its mapped fields every 12 m away from their edges, and fails if any sample beyond the played strip
is drawn without its crop, or any sample inside it with one. A new ground is held to the rule by the
ordinary suite, with no step for its builder. With the old refusal put back, the test fails on every
course that has fields; it also checks that Tjusta still shows the case it guards (over a quarter of
its field samples read as trees).

Where an outline no longer holds a field (a field gone to forest, or under a new hole beyond the
strip), correct the outline. Never correct it through the colour rule.

## What a golfer sees

Pictures from one build, `?fields=before` against the rule, tee and overhead views (private, in
`C:/Users/olovm/repos/farm-fields-pictures`):

- From above, the fields beside Tjusta 2, Upsala 12 and Puttom 3 lose their dark, woodland-coloured
  patches and read as one field each, with a clear edge against the course's rough. Ängsö 7 changes
  little: only 7% of its field land was misread.
- From the tees, almost nothing changes. A field still wears the rough's grass texture: the turf
  detail is chosen by surface class, and a field has none of its own.

## Not done

A field surface of its own: drill rows and tramlines along the field, a grass margin, a crop colour
by season, and no rough blades or tussocks on it. That needs a ground class or a field mask the
ground material can read, in both modes, and is the next step if the fields still look like grass
from the tee.
