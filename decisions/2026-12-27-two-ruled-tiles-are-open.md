## 2026-12-27 ✅ Two shut map tiles that look empty are open, 33,23 and 34,24; 20,7, 25,14 and 31,23 stay shut

- **Opened:** 33,23, the ground by the lamp post of the hut's yard, and 34,24, the ground below the boulder at the moor wall.
- **A line with it:** that boulder is painted into the ground and had no foot. `boulder-moor-wall` gives it one, so nobody walks through it.
- **Proof:** `game/test/seen-stops.test.ts` walks into each tile and out again by held keys.
- 🔁 **20,7 waits:** open, it uncovers a fault in the animals' flock rule. After the oak at 29,11 falls, two sparrows put each other to flight without end (`kernel/test/wild-work.test.ts`). Retry when that rule is mended.
- **Stay shut:** 25,14 and 31,23, as ruled.
- Model: Claude Opus 5.6. Follows 2026-12-26 "What stops the player is seen".
