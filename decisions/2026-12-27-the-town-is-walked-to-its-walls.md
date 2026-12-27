## 2026-12-27 ✅ The town is walked up to what is drawn: 25 lines hold her at the houses, stalls, lamps, Maru and the whole wall, and the shut tiles round them are her body's ground

- **Was:** 32 shut tiles stopped her with nothing drawn at her feet.
- **Chosen:** each drawn thing has a line at its foot (`valley-v1.blocks.json`, ids `town-`); the tiles are ground of her body, `cut` where the wall runs through. Maru has a line too: 12,7 is his own tile.
- **Sides of a cut tile (`body-ground.ts`):** two levels are two sides, a stair's head belongs to neither, and a missing side is lent by the named tile beside it.
- **No jump over the wall:** beside a stair the kernel lets one pass, so the three wall lines carry `"jump": false`. Proof: `town-wall-corner.test.ts`, 105,630 landings, 0 over the wall; 423 without the mark.
- **Retry when** the town's top row (eight tiles in `seen-stops.test.ts`) is cleared by the rule for the painting's edge (#2211).
- Model: Claude Opus 5.6. Follows "The town wall is shut at its west corner".
