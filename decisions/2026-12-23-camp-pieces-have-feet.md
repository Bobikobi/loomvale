## 2026-12-23 ✅ The camp's built pieces stop the player at their drawn foot, not at their tile's edge (fix desk #40)

- **Found:** each built piece shut its whole tile for the painted walk: she stopped 45 art px short of the fire.
- **What:** the walk leaves those tiles open; `campDiscs` (kit-feet.ts) lays circles on the drawn ground: the fire's stones, a quarter tile for an upright piece.
- **Result:** from the south the feet stop 0 to 2 px under the lowest row; from the north the soles stay behind.
- **With it:** a piece is upgraded from its own tile, and a save kept there opens beside it in the 3D door (kernel 0.60.0).
- **Unchanged:** landing, throws, the pixel walk and the 3D game keep the whole tile, as for props.
- **Not done:** other kit props stop her about 26 px short.
- **Retry when:** a race's soles are drawn elsewhere. Model: Claude Opus 5.6.
