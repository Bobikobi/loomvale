## 2026-12-28 ✅ The frame walk and the speed recorder read the ground her body has, not the map's shut tiles

- **Was:** a setup walk to the town square ended "no-route" with her feet at 541.8,480.0, on 25.12 and again on 28.12. 8,7 is shut on the map and she stands on a part of it; the leg read the whole tile as shut, so its search had no first step. By held keys she walks out of it.
- **Now:** `leg` (`game/e2e/valley-walk.ts`) asks `bodyGround.open`, the rule the game walks her by. A page without one, or a room, is read as before.
- **Held by** `game/test/valley-walk-ground.test.ts`, which also keeps the old reading as the case that fails.
- **Retry when** the game's rule for the body's ground changes its shape.
