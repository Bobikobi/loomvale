## 2026-12-24 ✅ A crown the painting's cut parted from its tree is lit at night from the tree's foot row

- **Fault:** by the lake (tile 12,18) a lantern drew a level line through a tree in mid leaf. Piece 392 ends there and 424 goes on; each took the light of its own last row, 92 art pixels apart.
- **Now:** seven such crowns name the piece they were cut from (`CUT_CROWNS`), and the night's light reads that piece's foot row. How they sway and whom they cover stays as drawn.
- **How they were found:** a search for pieces that end on a level row with leaves going on under them gave 13 joins; read by eye, 8 are one tree cut in two and 5 are two trees that touch.
- **Left out:** pine 279 (the west pines, tile 4,13). The piece under it ends in 59 art px of grass below the trunk, so that row made the pine far brighter than the trees beside it and its tip stood out dark.
- **Pictures** (lantern at 22:30, develop beside this): at the lake the step across the line falls from 9 to 3 grey levels of 255; a thin edge is left under a player who stands in the see-through crown.
- **Not a fixed row:** the box corners move when the painting is cut again, the ids stay, so the table holds ids.
- **Retry when:** the painting is cut again with these trees whole: then the table goes. Model: Claude Opus 5.6. Link: branch `fix/cut-crowns-light`.
