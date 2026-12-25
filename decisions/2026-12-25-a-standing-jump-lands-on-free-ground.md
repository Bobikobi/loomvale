## 2026-12-25 ✅ A jump from standing leaves from her body and lands on free ground ahead, not on the tile's middle or nowhere

- **Rule:** the key still aims at one tile ahead, or two over water. She lands straight ahead of her body, or at the nearest free place to that on the same line and tile. The place must be a free walk from where she stands, or from the tile's clear middle; with none, the clear middle takes her as before. The refusal stays for walls, water and things.
- **Why:** a jump was refused whenever the middle of the tile ahead lay on something drawn, although the ground beside it was free. She was also set on her own tile's middle in the first frame of the hop, up to 34 px.
- **Numbers** (the painted valley, every free place on a 16 px grid, four ways): 928 presses from 836 of 10149 places were refused with free ground a hop ahead; 131 are now. Each of the 131 has something drawn between her and that ground. New landings that are cut off, or past a wall, water or a post: 0. `game/test/painted-landing.test.ts` holds both.
- **Tried first:** any free place on the line, with 40 px of room some way. It left 10 refused, and set her past walls and in gaps between drawn feet.
- **Retry when:** a hop over a low thing (a log, a fence) should be hers wherever she stands: then the lines need to say which of them can be crossed.
- Model: Opus 5.6.
