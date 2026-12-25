## 2026-12-22 ✅ The arch's west bowl stands on ground, its dig spot stands clear, and the bowls' pillars take the painted pillars' warmth (the manager)

`core/arch-bowl-west` moves from (20,11), where its foot stood on the well's rim, to (21,11). The slot `core/ruins-gate` loses its top row, so its third dig spot moves from (22,10), behind the east bowl, to (24,12); the other two stay.
**Replay:** `map.moved_nodes` now covers dig spots too: a logged dig at the old tile replays, a live one is refused (`server/test/moved-gate-dig.test.ts`).
**Colour:** the painted pillars in the same frame have green 30 to 37 under red; the west pillar had 15, its shaded face none. `warm.py` mode J takes every stone step from the linen ramp, below the bowl only.
**Cost:** none on clothing's route: 47.2 minutes with #1722 in, as before. Opus 5.6.
