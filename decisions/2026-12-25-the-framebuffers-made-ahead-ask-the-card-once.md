## 2026-12-25 ✅ The framebuffers made ahead ask the card once whether they are whole, for the first of them

- **Rule:** `stepPoolWarm`'s framebuffers are made by `PoolWarm` (`game/src/pool-warm.ts`): the first asks `checkFramebufferStatus`, the rest take its answer, for they are all of one make and differ in size only. Everyone else's framebuffers ask as before. `?hold=warmasked`: each one asks.
- **Why (counted, laptop GPU, develop 8c4712a86, six entries):** the card answers only after it has done all it was sent before. In the first 8 s of a game, behind the land's uploads, framebuffers held the page 297 to 682 ms, up to 57 ms one. Whether the wait goes or only moves is what the next recording says (hypothesis).
- **Retry when:** the recording shows the wait moved to another call; then the framebuffers are made later or behind the title. Track: #1019. Model: Claude Opus 5.6.
