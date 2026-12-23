## 2026-12-23 ❌ The walk that slides along one outline and keeps the side round a foot catches a body on the fence and rock lines

**Tried:** the held motion slides along one outline, two feet closer than her foot are one shape, the side round a lone foot is chosen once (`slidePiece`, `Outline`). On the sweep's 1200 legs it was better: the guard holds her in 1 leg, was 59; turn-back legs 41, were 78.
**Result:** `painted-blocks.test.ts` "never in a pocket" fails at 6 spots (rock-506, stump-499): under its 10 px bar. Replayed with rounded spots, held 5 s, best of 8 ways: `develop` 13.3-15.1 px (tight too, it goes no further), this walker 9.9, 9.1, 8.8, 10.1 (rounding), 8.8, 4.4. The measured sketch itself gives the same numbers, so the fault is in the design.
**Why (hypothesis):** the sweep's feet were the trunks and stone faces only; the drawn fence and rock lines were never walked by this bar.
**Retry when:** the outline is proved against `painted-blocks.test.ts` first, or those six spots are mended without giving back the 1200 legs' numbers.
**Model:** Claude Sonnet 5.6. **Link:** #1855, branch `feat/walk-kept-way`.
