## 2026-12-23 ✅ Grass stays before a piece the player is seen through (fix desk #40)

- **Found:** at tile 20,8 the see-through window took 46 of the 51 threads near her feet, 214 of 499 around her; with the window held shut, none.
- **Why:** a piece drawn row by row sinks its own sprite to depth 0.3 while it is seen through. The grass's look round read that depth as a thing lying on the ground and took off every thread over its whole box.
- **What:** `lookRound` passes over a sunk sprite that carries `footDepth` (only those pieces do). Its rows still stand and still sort the threads. What does lie on the ground clears its grass as before.
- **Retry when:** a tuft shows inside the open window where stone should be. Model: Claude Opus 5.6.
