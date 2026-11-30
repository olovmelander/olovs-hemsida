# The club wheel

The feature the map is built around (owner request, 5 November): a wheel that is always
on screen, where a player picks a club and locks the shot. Two locks make a shot, and
every shot of every round becomes a player's true distances and how they play each hole.

## The goal, and the order it comes in

1. **Now:** choose a club in a second, get the length of every shot, and let the card
   fill itself.
2. **Next:** a player's own lengths drive the suggestions, the stats grow (below), and a
   hole shows how it has been played before.
3. **Later:** rounds leave the phone, so they survive a new phone and can be compared.

The first version stores everything needed for the rest, because a shot that was not
recorded cannot be recovered: each one keeps both fixes, their accuracy, the lies, the
height gained and when it was struck.

## Using it

It has to be obvious with a glove on, in sunlight, in the middle of a conversation.

- **It is always there,** on the right under the distances, where the thumb rests and
  where every hole is framed clear of it. Five clubs show on a tall phone and three on a
  short one, and it moves to the left when the phone lies on its side. It turns for ever,
  with the putter next to the driver, so there is no end to run into.
- **It is already right.** The wheel rests on the suggested club for the shot in hand, or
  for the measured point, and turns by itself as the player walks. On the green it turns
  to the putter.
  A turn the wheel makes by itself always finishes (18 November). Arriving on the next
  tee, the hole just played is still on screen for its 20 s and the wheel turns toward a
  wedge for the green behind. When the new hole came a moment later it asked for the
  driver, found the wheel not yet moved, did nothing, and the turn landed on the wedge:
  PW on a 490 m par 5. A frame slower than the wheel's settle time, as when the camera
  flies to the new hole, cut a turn short the same way.
- **A finger overrules it at once.** Spin it, or tap a club. The suggestion keeps a yellow
  dot. Tapping or dragging a new target immediately centres the wheel on its club.
  Clearing a measured point, a new automatic landing, a new hole, or walking 15 m
  from a shot lock also hands the wheel back to the suggestion.
- **Logga slag** records the selected club, and it is the one way to log: the button under the wheel names the
  club (Logga · Dr) and the hole when the shot belongs to another. The wheel only chooses. Until 22 November a
  hold of 0.9 s on a club also logged it; the map's simplified HUD of that day turned the hold off
  (`holdToLock: false` in `map-session.js`, and a test that a long press never logs), so a pocket or a thumb
  resting on the wheel can never start a shot. The owner kept it so on 30 November: one explicit button, no
  accidental locks. `map-wheel.mjs` still supports a hold, should it come back as a shortcut.
- **The confirmation** names the played hole, stroke and club. It shows the previous length for a measurable shot, or “osäker längd” when the fixes are imprecise or a lock appears to have been missed.
- **By the ball** the band turns green: that one sign says it is locked.
- **While walking**, “Från slaget” shows the distance from the recorded ball position when both GPS fixes are accurate enough.

The Mät slag button is gone: the wheel does its job.

## What happens at each lock

| The situation | What the player does | What is recorded |
| --- | --- | --- |
| Standing at the ball, first shot | Chooses the club, then Logga | A shot opens at this fix |
| Standing at the ball, next shot | Chooses the next club, then Logga | The last shot ends here, with its length and lie, and the new one opens |
| On the next tee | Waits for a second fresh fix after 20 s, or selects Spela hål in the hole sheet | The previous hole closes and the player can log the tee shot. Until the change, the log button names the hole being played. |
| Second lock within 12 m | Chooses Byt klubba, Nytt slag or Omslag +1 | Changed club, a duffed shot, or stroke and distance |
| Slip of the thumb | Ångra | Reverts the last shot action and its calculated score fields. Hand-entered scores remain on the card. |
| The wrong club, found out later | Taps the shot under Dina slag in Hålet, then the right club in the bag that opens there | The club changes on any shot of the round, a shot under way too. The length stands and counts for the new club, and the check for a missed lock runs again against it. Putts are counted, so they stay out of this |
| Ball in water or a penalty area | Plikt +1 after the next lock | A stroke on the shot that went in, which leaves the lengths |
| Out of bounds or lost, played again from the spot | Omslag +1 | The shot stays a stroke and leaves the lengths; a new one opens at the same spot |
| On the green | Logs the putter once and taps the number of putts | The approach ends here and the card counts shots, penalties and putts. Reopening the round restores an unanswered putt question. |
| A lock forgotten, so a shot runs far past its club | Nothing | It shows with a question mark, and leaves the lengths |
| Chip-in, or the putter never held | Nothing | The next tee closes the shot with no length, and the prompt offers the logged strokes |

## Being honest about GPS

A phone is good to about 5 m, and both ends of a shot carry that error, so one shot's
length is rough. That shapes the design:

- **A club's length is told by many shots,** never one. Below five shots it shows no figure
  and changes no suggestion.
- **Lengths are total, roll included.** The ball stops where it stops. They are not carry,
  and the bag's figures are, so the two are not the same thing. The wheel says what the
  player really gets.
- **Chips and tops must not drag a club down.** A player will not mark every half shot, so
  the lower third of a club's shots is set aside and the typical length is the median of
  the rest.
- **A fix worse than ±15 m** still counts the stroke, but says nothing of a length.
- **Putts are counted, never measured:** they are shorter than the error.
- **A player must stand at the ball.** The lock is taken as the ball's spot.
- **A position over 10 s old is not trusted:** a phone just woken shows where it was. A
  lock waits up to 10 s for a fresh fix, and otherwise asks to be logged again.

Height and wind are not taken out of the lengths yet. Height gained is stored per shot, so
that can come later without losing a round.

## What it fills in

- **The card:** strokes and putts from the putter's count.
- **Fairways:** the tee shot's lie, with left or right from the line of play. It is the
  player's own answer that counts if they gave one.
- **Green in regulation** follows from the strokes and putts, as before.
- **The hole:** every shot is drawn on the map, and listed in Hålet.
- **Mina klubbor,** in Meny: each club's typical length and number of shots.

The score the putter writes is said out loud, with Ändra beside it, since a lock can be
missed. A number entered by hand is never overwritten: the card keeps it and says so. A
lock counts on the hole being played, even with another hole on screen. A card left for
over six hours is that day's: the same course played again starts a new round.

## Next

- Shots drawn on the map as a landing area, beside the spread Mina klubbor already shows.
- Shots gained, once there are enough rounds to compare with.
- Taking height and wind out of the lengths with what is already stored.
- Rounds kept off the phone.

## Where it lives

`map-shots.mjs` is the log and its rules, pure and tested. `map-wheel.mjs` is the control:
the browser's own snap scrolling, which gives a flick a phone's true momentum and costs the
map no frames. `map-session.js` joins them to the GPS, the card and the suggestions. Shots
are stored on the phone under `banvy-map-shots-v1`, the newest 6,000, across all courses.

**Not yet proven:** nothing here has been tried on a real course, or on a real phone with a
glove on. The wheel's feel and reaching Logga with the thumb that spins it are the first things to judge there.
