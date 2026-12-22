## 2026-12-22 ✅ A bush mesh is the painting's own piece and asks for no wall strips; a held wind draws only those near the view (#1646, #1543)
- **Found:** since #1710 the bush meshes cost about 93 draws a frame in play. `stepStrips` took each for a body behind a wall (`PIECE_KEY` did not name `painted:clumpmesh`). One frame at town noon: 357 wall strips, 545 draws; without the meshes 33 and 452.
- **Now:** the key is named, with a test.
- **Also:** `hold=wind` drew every mesh of the valley, 6 to 14 draws more than play. It keeps the reach now.
- **The gate counts the air:** rain and fireflies repeat exactly. The baseline is retaken; the last one held both faults.
- **Known gap:** the crowns' sun flecks (`hold=wind`).
- **Retry when:** a new kind of painted piece gets a key: name it in `PIECE_KEY`. Model: Claude Opus 5.6.
