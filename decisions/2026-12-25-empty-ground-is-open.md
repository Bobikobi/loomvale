## 2026-12-25 ✅ Ground that looks empty is open: 22 tiles of the valley, and three more things get a line

- What was wrong: the map shut whole tiles where the picture shows bare ground (7) or a thing smaller than a tile (15), so a body stopped at nothing.
- The rule: a tile is shut for what fills it (walls, houses, water, terraces). A small thing stops a body by its own line in `valley-v1.blocks.json`; new here: the three stones under the steps, the short log by the meadow road, the boulder at the moor wall.
- **Old logs:** no gather point moved. The slots of the berry bushes and the ruins' gate name their tiles, since a new open tile in a slot deals its nodes anew. No `moved_nodes` entry is owed; ground that was open stays open.
- Six of the tiles are crows' anchors. A tree bird's anchor is any tile of the woods, shut or open, as the kernel has always read it; the content check now says the same.
- Evidence: before and after the bridge is mended, the ground reached grows by these 22 tiles and by no other; all 77 gather points stand where they stood.
- Retry when: the ground is drawn anew: look at the 22 tiles again.
- Model: Claude Opus 5.6.
