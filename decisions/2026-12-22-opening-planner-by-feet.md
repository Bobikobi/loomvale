## 2026-12-22 ⏸ The opening e2e planned and walked by the feet: not chosen, #1856 takes another road at a drawn wall instead (track #1661)

**Tried:** the test's plan read each tile at 16 x 16 points and asked for a lane the feet can pass; each planned step looked for a foot in its straight way before it pushed (`footAhead`).
**Result:** in a replay without a browser 240 walks, 0 timed out (before: 2 of 220). On the card (24.12, cd3d15154) the opening was red in 4 of 4 tries on another line, the step away from the oak, which #1856 mends.
**Why not chosen:** #1856 mends the same stop at the wall with a smaller change and was ahead on the card.
**Retry when:** #1856's play stops at a trunk inside a tile again (seen at 19,7): take `footAhead` alone first. Code: tag `attempt/2026-12-opening-planner-by-feet`, #1709. Model: Claude Opus 5.6.
