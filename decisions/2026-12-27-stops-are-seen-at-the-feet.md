## 2026-12-27 ✅ What stops the player is judged at her soles: she walks to the drawn water, and 27 shut tiles that looked empty are open

- **What was wrong:** `seen-stops.test.ts` asked at the body's edge, 44 px above her lowest sole, so a stop on bare ground could pass. Asked at the sole, 101 shut tiles stopped her more than 16 px from anything drawn.
- **The water:** the drawn line along the water (2026-12-24) already held her soles, and the map's water tiles stopped her before she came to it, up to 50 px up the sand. On the painted valley her body may now stand in a water tile beside the bank (`game/src/bank.ts`). The tile told to the kernel stays the bank's own, so fishing, animals, jumps, saves and the broken bridge are as they were.
- **Not in the kernel, and why:** water open under `makeWalkable(b, true)` would let a report or a jump cross the river without the bridge.
- **Opened in the map:** 27 tiles whose drawn things have their own feet. Five new lines hold what is painted into the ground: two on the moor wall, one on the lowest terrace wall, one on top of `terr-L`, one round the fallen corner of the south ruin.
- **Still shut:** each by name with its reason in `STOPS`. The town's wait for the new town.
- Model: Claude Opus 5.6. Follows 2026-12-26 "What stops the player is seen".
