## 2026-12-27 ✅ The town is walked up to what is drawn: 25 lines hold her at the houses, stalls, lamps, Maru and the whole wall, and the shut tiles round them are her body's ground

- **Was:** 32 shut tiles of the town stopped her with nothing drawn at her feet, up to a tile before a house, a stall or the wall.
- **Chosen:** each drawn thing got a line along its foot in `valley-v1.blocks.json` (ids `town-`), and the tiles are named in `body-ground.json`. The wall is one line in three parts with the two stairs between them; the tiles it runs through are `cut`, so both sides are stood on and none is crossed.
- **Two rules with it (`body-ground.ts`):** ground of two levels is two sides of a cut tile, also beside a stair that joins them; and a cut tile that touches one of its sides only over another named tile is lent that side by it.
- **No jump over the wall:** beside a stair the kernel lets a jump pass, since the stair joins the two levels, and the map cannot forbid it. The three wall lines carry `"jump": false`: a flight or a hop is not laid over such a line. She lands before it, and with no room there she is told so, as at any wall. A test holds the field to these three lines.
- **Stays shut:** 10,5, 11,5, 12,5, 16,5, 17,5, 18,5, 20,5 and 21,5, the row above the town, until the rule for the painting's top edge holds her there.
- **Proof:** `game/test/town-wall-corner.test.ts` (no jump over any part of the wall but by a stair), `game/test/seen-stops.test.ts` (the list).
- Model: Claude Opus 5.6. Follows "The town wall is shut at its west corner".
