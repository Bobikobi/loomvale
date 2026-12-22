## 2026-12-22 ✅ A kit piece on the painted valley wears the painting's own drawing, and `pnpm check` refuses a new piece from another hand (amends 2026-12-06, kit trees in the painting's ramps)
- **Why:** the owner, 22.12: "not polished in how the objects are cut and pasted". The recolour of 06.12 left the kit's black ring and coarser grid.
- **What:** `valley-v1.cuts.png` holds things cut px for px from the whole painting (`docs/art/reuse/kit-hand/`); a piece wears its kind's, picked by tile. First: berry bush, its picked stage, reeds, dead tree, stone heap; the heap at (19,12) is not drawn, the painting has stonework there. `?nocuts` shows the kit's.
- **No dead props (2026-10-10):** the painting's own three berry bushes, which nobody can pick, wear the picked look.
- **Gate:** `tools/src/painted-hand.ts`: a placed piece is cut from the painting, judged beside a named twin (3), or on a list that only shrinks (20).
- **Retry when:** a new plate moves those bushes (the test of `plateSwaps` says so); the oaks, cut too, wait for the owner. Model: Claude Opus 5.6, lane kit-hand.
