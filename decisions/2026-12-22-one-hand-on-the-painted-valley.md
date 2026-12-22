## 2026-12-22 ✅ A kit piece on the painted valley wears the painting's own drawing, and `pnpm check` refuses a new foreign one (amends 2026-12-06)
- **Why:** the owner, 22.12: "not polished in how the objects are cut and pasted". The recolour of 06.12 left the kit's black ring and coarser grid.
- **What:** `valley-v1.cuts.png` holds things cut px for px from the painting (`docs/art/reuse/kit-hand/`): berry bush, its picked stage, reeds, dead tree, stone heap. None at (19,12): the painting has stonework there.
- **No dead props (2026-10-10):** the painting's three berry bushes, which nobody can pick, wear the picked look.
- **Gate:** `tools/src/painted-hand.ts`: a placed piece is cut from the painting, judged beside a named twin, or on a list that only shrinks (23).
- **Retry when:** a new plate lands: it may move those bushes (`plateSwaps`' test says so), and the reeds at (10,24), which keep the kit's drawing over a smeared hole (`keep`), take the painted ones. The oaks wait for the owner. Model: Claude Opus 5.6, lane kit-hand.
