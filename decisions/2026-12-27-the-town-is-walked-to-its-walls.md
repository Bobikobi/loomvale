## 2026-12-27 ✅ The town is walked up to what is drawn: 24 lines hold her at the houses, stalls, lamps and the whole wall, and the shut tiles round them are her body's ground

- **Was:** 32 shut tiles of the town stopped her with nothing drawn at her feet, up to a tile before a house, a stall or the wall.
- **Chosen:** each drawn thing got a line along its foot in `valley-v1.blocks.json` (ids `town-`), and the tiles are named in `body-ground.json`. The wall is one line in three parts with the two stairs between them; the tiles it runs through are `cut`, so both sides are stood on and none is crossed.
- **Stays shut:** 10,5, 11,5 and 12,5, the row above the town, until the rule for the painting's top edge holds her there.
- **Proof:** `game/test/town-wall-corner.test.ts` (no jump over any part of the wall but by a stair), `game/test/seen-stops.test.ts` (the list).
- Model: Claude Opus 5.6. Follows "The town wall is shut at its west corner".
