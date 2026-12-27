## 2026-12-25 ✅ Her sheets come in a band a frame while she plays, each sent to the graphics card once

- **Rule:** a worker fetches a race's clip sheets and cuts them, a frame lays one band of 128 rows, and a sheet joins the textures only when whole (`game/src/sheet-queue.ts`). Order: the sheets she stands and walks on, a pressed verb, the run, the jump and the blow she takes (with a pressed verb's standing), the other gaits, work and fight, and last a gait sheet no walk is drawn from.
- **Why (counted):** the loader sent each sheet up three times, 310 MB for a human's 103 MB, while she could already walk.
- **Trap:** `adoptStorage` turns uploads off during the join, and with them `kit-smooth.ts`'s sampling: `filterStorage` sets it after.
- **Retry when:** the entry's recording (`pnpm feel:record --entry`, #2097) shows the sheets to be a small part of the stop. Track: #1019. Model: Claude Opus 5.6.
