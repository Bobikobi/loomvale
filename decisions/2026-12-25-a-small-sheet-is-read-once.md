## 2026-12-25 ✅ A small sheet is read back once, whole: a band or a frame of it costs as much

- **Rule:** a picture of up to 262,144 px (`WHOLE_PX`, `game/src/sheet-alpha.ts`) is read in one step for its light map, and that read serves the grass and the shadows (`keepAlpha`, `frameRgba`). A larger one is read in bands, and by the frame while nobody has read it.
- **Result (laptop GPU, three runs a side, #2115):** time lost beyond 50 ms in the first 8 s, medians: new game 1767 ms (develop 3334), Continue 1967 (3067). The bar was half in both, so it is a gain and not the end of the stop. The town at night is equal, 0 px.
- ❌ **Before it:** the animals' maps in a queue of their own (`perf/animal-maps`): the count of long pictures stayed inside develop's spread.
- **Retry when:** the light maps still show; then a worker unpacks them. Track: #1019. Model: Claude Opus 5.6.
