## 2026-12-22 ✅ A node or find half hidden or more fails the check, behind stone too; the mushrooms at 18,26 and the deep ruins' mound come into sight

- **Found:** the check read trees and bushes only, by their boxes. A stone heap hid all of the mushrooms at 18,26, a ruin's wall 80% of the mound at 27,13.
- **What:** it counts the thing's own pixels under every standing piece of the plate, the woods, the map's props and other nodes. Under half passes; a thing taller than a tile is read on its lowest tile. Not read: the flat walls layer, drawn under them all.
- **Moved:** mushrooms to 19,27, mound to 29,9, outside the ruin's east wall. 26,14 would make four mounds in a row.
- **Kernel:** a slot's `tiles` lays nodes too. Changing the node's `count` instead would move its price. Old logs replay by `map.moved_nodes`.
- **Known:** `core/ruins-gate#2` at 22,10 waits for #1758.
- **Retry when:** a new plate. Model: Claude Opus 5.6. Link: this pull request.
