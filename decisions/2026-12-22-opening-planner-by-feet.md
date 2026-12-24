## 2026-12-22 ✅ The opening e2e plans and walks by the feet, so a wall or a trunk inside a tile is walked round (track #1661)

**The rule:** on the painted ground the test's plan asks for a lane the feet can pass, 6 px clear on each side and 12 px broad (tighter only where nothing else leads, by tiles last, and the log says so), and each step of it looks for a foot in its straight way before it pushes (`footAhead`, `game/e2e/walk.ts`). A recorder keeps the plan by tiles: the reading by feet would cost time inside its window.
**Evidence:** `game/test/height-walk.test.ts`, `game/test/e2e-walk-foot-ahead.test.ts`; the account of the red runs and the replay's numbers are in #1709.
**Retry when:** the game gets its own walk to a point: plan by that. Model: Claude Opus 5.6.
