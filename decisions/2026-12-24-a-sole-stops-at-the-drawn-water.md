## 2026-12-24 ✅ A sole stops at the drawn water, and the bridge has parapets: the walker's edge is traced from the still water's own field

- What was wrong: the river's tiles are squares and the drawn bank runs through them, and the soles are drawn 44 px under the point the tiles stop. A sole stood up to 56 px out in the river south of the bridge and up to 55 at the banks.
- The rule: `pnpm painted:shore` traces the field's alpha into closed `water` lines of `valley-v1.blocks.json`; the bridge's two parapets are drawn there by hand. The kernel's tiles, fishing and drinking stay as they are. A sole goes at most 6 px into the drawn water (OPEN, by eye).
- Tried and left: the body's box moved down to the soles (still 701 of 1683 wet places, the bridge still open) or grown down to them (106 tile middles lost).
- Evidence: `game/test/painted-shore.test.ts`: at most 5 px, everything in reach before still is; it fails when the field and the lines differ.
- Retry when: the water's field is made again: run the tool. In the 3D game the water and the bridge are its own models.
- Model: Claude Opus 5.6. Link: the pull request of `fix/river-and-objects-stop-a-body`.
