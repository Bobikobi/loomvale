## 2026-12-26 ❌ The framebuffers made ahead ask the card only once whether they are whole: the wait moved

- **Tried (#2118, closed; branch `perf/warm-unasked`):** only the first of `stepPoolWarm`'s framebuffers asked `checkFramebufferStatus`.
- **Result (laptop GPU, one build, three runs a side in turns):** their own wait fell from 379-649 to 9-80 ms in the first 8 s, and the time lost beyond 50 ms did not: medians 1200 against 1100 ms in a new game, 1083 against 1184 in Continue.
- **Why (hypothesis):** the card still has the land's uploads to finish, and the next call that needs it waits instead.
- **Retry when:** the uploads before it are gone. Track: #1019. Model: Claude Opus 5.6.
