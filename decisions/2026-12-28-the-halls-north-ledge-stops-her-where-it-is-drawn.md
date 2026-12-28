## 2026-12-28 ✅ The ledge north of the south hall stops her where it is drawn, and a step between two open tiles is held to the drawing

- **Wrong:** the platform and the hall's paving met at the tile's edge under row 28, 25 art px south of the drawn ledge's upper edge. From above she went over the ledge and stood on open paving; from below she stopped on bare slabs before it.
- **Now:** one line, `hall-north-ledge`, follows the ledge from its broken west end, with a turn up to the oak's foot at x822, to the pier beside the stair and up along the pier; 13,28 to 18,28 and 13,29 stand under `cut`. The map's levels and its stairs are as they were.
- **Why the test was silent:** `seen-stops.test.ts` looked at shut tiles alone. It reads the step between two open tiles as well now, and finds the hall as it was.
- **The pier is part of the line** because whoever leaves the stair sideways is told below it (`body-ground.ts`), so the platform is entered from the stair's head.
- **Retry when:** the ledge or the stair is painted anew. Model: Claude Opus 5.6.
