## 2026-12-22 ✅ A kit piece on the painted valley wears the painting's own drawing, and `pnpm check` refuses a new foreign one (amends 2026-12-06)
- **Why:** the owner, 22.12: "not polished in how the objects are cut and pasted". The recolour of 06.12 left the kit's black ring and coarser grid.
- **What:** `valley-v1.cuts.png` holds things cut px for px from the painting (`docs/art/reuse/kit-hand/`): berry bush, its picked stage, reeds, three stones by the lake.
- **Left out:** the painting's bare tree for the dead tree. It is paler than the living trunks (noon mean 103 against 73-76); the pick of 06.12 is dark wood. The painting's three berry bushes nobody can pick get the picked look in a later pull request.
- **Gate:** `tools/src/painted-hand.ts`: a placed piece is cut from the painting, judged beside a named twin, or on a list that only shrinks (23).
- **Retry when:** a new plate lands: the reeds at (10,24) (`keep`, over a smeared hole) take the painted ones. The oaks wait for the owner. Model: Claude Opus 5.6, lane kit-hand.
