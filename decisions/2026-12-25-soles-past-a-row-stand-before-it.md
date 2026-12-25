## 2026-12-25 ✅ Whoever has their soles past a thing's row is drawn before it, whatever foot stands beside them

A foot just south of the body draws the player's sort row up to its own, meant for a tree they stand behind (`behindTrunk`), and so put them behind every other thing there too: a house's corner, two street lamps, the sign's board and a fire's ring were drawn over whoever stood in front.
**Rule:** a thing that names its row (`front`: every kit thing, and a drawn foot line that carries one) hides nobody whose soles are past that row, and they are drawn before it. The house and the two lamps name theirs in `valley-v1.blocks.json`. In the air the order is the feet's alone, as before. No foot moves, so no walk, landing or tile changes.
**Counted** over every place of the walk on a 4 px grid (166,683), with the camp empty and with each of its built pieces (GitHub run 51709680292): 126 pictures change, each a thing whose foot is north of the soles that no longer covers the player; none is newly covered, and the 251 places over an oak whose trunk stands further south are the same 251. `game/test/drawn-over-her.test.ts` fails with the rule off.
**Not used:** mending the five things by name. The row on the lines alone did not mend the sign, and the next thing would be missed.
**Still so:** 145 places at 46 painted things that name no row, and 15 at four trees and logs a player gathers from.
**Retry when:** one of those is seen in play: give its line a `front`. Opus 5.6.
