## 2026-12-25 ✅ Her sheets come in a band a frame while she plays, each sent to the graphics card once

- **Rule:** a race's clip sheets skip the engine's loader (`game/src/sheet-queue.ts`). A worker fetches and cuts them, a frame lays one band of 128 rows, and a sheet joins the textures only when whole. Order: the sheets she stands and walks on, a pressed verb, the run, the jump, the blow she takes, the other gaits, then work and fight.
- **Why (counted):** the loader sent each sheet up three times, 310 MB for a human's 103 MB, while she could already walk.
- **As before:** without WebGL or a worker, and under `?hold=nosheetqueue`, the loader brings them.
- **Trap:** `adoptStorage` turns uploads off during the join, and with them `kit-smooth.ts`'s sampling: `filterStorage` sets it after.
- **Retry when:** the entry's recording (`pnpm feel:record --entry`, #2097) shows the sheets to be a small part of the stop. Track: #1019. Model: Claude Opus 5.6.
