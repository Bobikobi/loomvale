## 2026-12-25 ✅ A jump from standing lands on free ground ahead of her body, and every jump over water passes the water's drawn edge

- **Rule:** from standing she lands a tile (over water two) straight ahead, or at the nearest free place to that on the line and tile, half a hop off at least and a free walk from her start or the tile's clear middle; else the clear middle takes her. A jump over a water tile, passes the water's drawn edge as it passes the water, up to two tiles and a half. Anything else drawn stops it, but from standing a clear middle is always reached, as before.
- **Before:** refused whenever the middle of the tile ahead was drawn on. The water's drawn edge (#2070) then closed two of the five streams to a running jump and four of the ten banks to a standing one.
- **Numbers** (painted valley, 16 px grid): standing presses refused with free ground a hop ahead 925, now 217. New landings she can neither walk away from nor jump back from: 0; in the water, or through a fence, wall, post or trunk: 0. Held by `game/test/painted-landing.test.ts` and `game/test/jump-water.test.ts`.
- **Tried first:** any free place on the line: 10 refused, but it set her past walls and in gaps between feet. The edge passed on every jump: a run entered a closed pocket south of the bridge. Far banks with a drawn middle kept refused as "no way back": a jump back exists.
- **Retry when:** a log or a fence should be jumped from anywhere: the lines must first say which can be crossed.
- Model: Opus 5.6. Touches: the jump keeps her run (#2058), the water's edge (#2070).
