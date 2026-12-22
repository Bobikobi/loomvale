## 2026-12-22 ✅ The facing check reads a knockdown and a push in the last frame, where the person stands again (amends 2026-12-22, "A left sheet is held to face left")

- **Broken:** the check read the head in the first frame. It refused the woman's side knockdown (1.16: she lies on her back) and side push (1.10: a hand is beside her head), though both face left.
- **Mended:** for these two moves, in every race, it reads the last frame: 0.83 for her knockdown and 0.42 for her push, under 1. The same sheets mirrored are still refused.
- **Where:** `STANDS_LAST` in `tools/src/facing-check.ts`; `tools/test/facing-check.test.ts`.
- **Retry when:** a move's first frame hides or tilts the head and its last one does not show the person standing.
- Model: Claude Opus 5.6 · branch `swap/woman`.
