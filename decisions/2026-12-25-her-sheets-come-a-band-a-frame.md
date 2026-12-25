## 2026-12-25 ✅ Her sheets come in a band a frame while she plays, each sent to the graphics card once

- **Rule:** a race's clip sheets do not go through the engine's loader. A worker fetches and cuts them, a frame lays one band of 128 rows, and a sheet joins the textures only when whole (`game/src/sheet-queue.ts`). First the sheets she stands and walks on, then one whose verb was pressed, then her gaits, then work and fight. In the dark of the waking up to 4 bands a frame, at most 3 ms.
- **One upload a frame:** where the land or a torch copy has laid pixels in a frame, a sheet not asked for by the moment waits, 8 frames running at most.
- **Why (counted in the code and the files):** the loader's texture went up whole in its picture's load event, then twice more by the two filter calls: 310 MB for a human's 103 MB, 32 downloads together, while she could already walk. How long that stood on a player's screen is not measured yet.
- **As before:** no WebGL or no worker, `?hold=nosheetqueue`, and a sheet the worker could not have take the loader's way. The page's readers draw from the same kind of picture.
- **Trap:** `adoptStorage` turns uploads off during the join, and with them the sampling `kit-smooth.ts` asks for at that moment: the card stayed nearest while the texture said smooth. `filterStorage` sets it by its parameters after the join.
- **Retry when:** the recording from the first frame (`pnpm feel:record --entry`, #2097) shows the sheets to be a small part of the stop. Track: #1019. Model: Claude Opus 5.6.
