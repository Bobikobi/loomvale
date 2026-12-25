## 2026-12-25 ✅ A jump from standing leaves from her body and lands on free ground ahead, not on the tile's middle or nowhere

- **Rule:** she lands a tile (over water two) straight ahead of her body, or at the nearest free place to that on the same line and tile, never nearer than half a hop, a free walk from where she stands or from the tile's clear middle; else the clear middle takes her. Walls, water and things refuse her as before.
- **Before:** the jump was refused whenever the middle of the tile ahead was drawn on, and its first frame set her on her own tile's middle, up to 34 px.
- **Numbers** (painted valley, free places on a 16 px grid, four ways): of 40596 presses 925 were refused with free ground a hop ahead, 217 now (131 if a hop of a few px counted as one); new landings cut off or past a wall, water or a post: 0. Held by `game/test/painted-landing.test.ts`.
- **Tried first:** any free place on the line: 10 refused, but it set her past walls and in gaps between drawn feet. Free ground of a far bank whose middle is drawn on: 11 landings on ground she could not walk back from; refused as before.
- **Retry when:** a low thing (a log, a fence) should be jumped from anywhere: the lines must first say which can be crossed.
- Model: Opus 5.6. Touches: the jump keeps her run (#2058).
