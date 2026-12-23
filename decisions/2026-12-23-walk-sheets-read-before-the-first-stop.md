## 2026-12-23 ✅ The walk sheets' contact cells are read before the first stop, a sheet at a time (fix desk #40)

- **Rule:** no frame of play reads a sheet through `getPixelAlpha`: a stop takes its contact cells from `WalkContacts`, which reads each sheet once through the shared `sheetAlpha`, in idle slices that have the time.
- **Found:** the first stop in each view read 9,944 to 16,176 pixels one at a time, 111 to 255 ms in one block (load 11, about double a quiet laptop).
- **Not the cause:** `NormalMaps.adopt`, done before the walk. An animal's sheet adopted mid-walk (64 and 99 ms) is a hitch of its own, not mended here.
- **Retry when:** a stop shows a late frame again. Model: Claude Opus 5.6. PR #1863.
