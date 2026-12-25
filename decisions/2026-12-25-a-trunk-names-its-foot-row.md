## 2026-12-25 ✅ A painted trunk names its foot row, so whoever has their soles past it stands before the tree
- **What was seen:** at tile 25,15 a man with his soles past the small oak's drawn foot was drawn behind its crown. The order is old (v0.1.22 has it too); the see-through window that leaves a third of the leaves made it show.
- **Cause (proven by the count):** `behindTrunk` holds a body north of a trunk's circle behind the tree, although the soles hang 44 art px lower. "Soles past a row" (the same day) asks for a disc that names its row, and the painted trunks' discs named none.
- **Mend:** `landDiscs` gives each trunk's disc `front`, the row under its drawn foot.
- **Result:** places where a painted tree is drawn over somebody whose soles are past its foot, by its own hold: 1187 at 206 things to 20 at 6 more than 4 px past it (a rock's line or a kit plant beside it holds them). Places drawn over by a neighbour's foot: 145 at 46 things to 77 at 22 (`game/test/drawn-over-her.test.ts`).
- **Left open:** a kit oak sorts by its tile's lower edge, 11 px under its drawn foot: 209 places at the 17 oaks to fell, live too.
- **Retry when:** a trunk's foot in the scene no longer is its drawn foot.
- Model: Opus 5.6. Public #1204.
