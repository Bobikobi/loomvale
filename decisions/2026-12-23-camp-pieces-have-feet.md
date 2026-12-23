## 2026-12-23 ✅ The camp's built pieces stop the player at their drawn foot, not at their tile's edge (fix desk #40)

- **Found (proven):** each built piece shut its whole tile for the painted walk too, so she stopped about 45 art px short of the fire's stones.
- **What:** the walk leaves those tiles open, and `campDiscs` (kit-feet.ts) puts a row of circles on the piece's drawn ground: the fire's stones, or a quarter tile for an upright piece. They are made once, at opening.
- **Result:** from the south the feet stop 0 to 2 px under the lowest row; from the north the soles stay behind the piece. 20 circles at most for the fire, 30 for all.
- **Unchanged:** landing, throws and the pixel walk keep the whole tile. The recording routes at the camp keep their start and turning.
- **Not done:** other kit props keep their old circles, about 26 px short.
- **Retry when:** a race's soles are drawn elsewhere. Model: Claude Opus 5.6.
