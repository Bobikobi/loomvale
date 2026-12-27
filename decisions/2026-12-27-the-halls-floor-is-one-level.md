## 2026-12-27 ✅ The south hall's floor is one level, and its stair is marked where it is drawn

The hall's northern tiles, 23,27 to 26,27, stand on level 0 with the rest of its floor, and the stair's mark (`core/valley-steps-23-23`) is at 23,27, where the stair ends. They were a level up with the ground above the wall, so she stopped on open floor 47 to 71 art px from anything drawn.

- The mark at 24,28 (`core/valley-steps-24-23`) is gone: with 24,27 on level 0 it joined no two levels.
- 24,27 and 26,27 stand under `cut` (#2214): the level ended up to 24 art px before the drawn wall, now the wall's own foot stops her there.
- The way from the higher ground is the stair alone, as drawn; a jump from standing over the low broken wall, down or up, lands on the tile it did. `hall-floor.test.ts` holds both.
- The terraces' tiles 36,14 and 38,15 keep their level: #2214 mended them by `cut`.
- Retry when the hall or its stair is painted anew.
- Model: Claude Opus 5.6. Pull request: #2220.
