## 2026-12-23 ✅ The walk sheets' contact cells are read before the first stop, a sheet at a time (fix desk #40)

- **Found:** the first stop in each view froze the game: `stoppedPhase` read the sheet one pixel at a time through `getPixelAlpha`, 9,944 to 16,176 calls and 111 to 255 ms in one block (load 11, about double a quiet laptop).
- **What:** `WalkContacts` reads a sheet once through the shared `sheetAlpha`, in idle time after the race's clips have come, one step a slice. A stop that comes first reads its sheet then, once. The cells are the same on every walk sheet of the kit (test).
- **Not the cause:** `NormalMaps.adopt`, 8 to 22 ms a sheet, was done before the walk. An animal's sheet adopted mid-walk (64 and 99 ms) is a hitch of its own, not mended here.
- **Retry when:** a stop shows a late frame again. Model: Claude Opus 5.6.
