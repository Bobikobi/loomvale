## 2026-12-24 ✅ A sole stops at the drawn water, and the bridge has parapets: the walker's edge is traced from the still water's own field

- What was wrong: the river's tiles are squares, the drawn bank runs through them, and soles are drawn 44 px under the point the tiles stop. South of the bridge a sole stood 56 px out in the water.
- The rule: `pnpm painted:shore` traces the water field's alpha into `water` lines of `valley-v1.blocks.json`; the bridge's two parapets are drawn there by hand. The kernel's tiles, fishing and drinking stay. At most 6 px of wet sole (OPEN, by eye).
- Tried and left: the body's box moved down to the soles (701 of 1683 wet places stay, the bridge stays open) or grown down to them (106 tile middles lost).
- Evidence: `game/test/painted-shore.test.ts`: at most 5 px, all reached before is reached still.
- Retry when: the water's field is made again: run the tool. The 3D game has its own water and bridge.
- Model: Claude Opus 5.6. Link: #2048.
