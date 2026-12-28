## 2026-12-27 ✅ In the town the night pool lights the player and the small still things, no house, stall, townsperson or animal (public #1204)

Houses, stalls and the fire's bowl take the ground's light and throw no lamp shadow; a townsperson or an animal takes 0.32 of the lamp's light under it, by a tint. The player, posts, signs and crates stay lit.

- **Why:** all lit, the town at night read p90 17.9 ms main, 16.9 card; this 14.1 and 15.2 (bar 16.7, four runs each).
- **Tried:** the player unlit too, 13.9 and 14.2: the head read 35 of 255 against 52, and the shadow on a wall was gone.
- **Other look:** `TOWN_STILL` (or `hold=townwhole`) lights the large still things too. The owner picks.
- **Held by:** `game/test/town-bodies.test.ts`, `pnpm ground:check`. `hold=townbodies` lights all.
- **Retry when:** the town's bodies cost under 2 ms. Model: Claude Opus 5.6.
