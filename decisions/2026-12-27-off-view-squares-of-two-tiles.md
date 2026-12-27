## 2026-12-27 ✅ The off-view cull groups the painted pieces in squares of two tiles, not eight

A square is drawn whole when any part of it is near the view, so a large square brings pieces nobody sees. The squares are counted from the map's corner: when the map gained five rows the pieces fell into other squares, and the camp at night went from 417 to 473 draws a frame.

- **Measured, a walk of about 13 tiles in town, 568 frames on a stepped clock, squares of 128 / 64 / 32 world px:** draws p50 at noon 509 / 441 / 403, at night 404 / 341 / 306; texture binds p50 954 / 806 / 742 and 800 / 677 / 593.
- **Measured, standing:** camp at night 473 / 343 / 287 draws, town at noon 402 / 370 / 329.
- **The price:** the draw list is rebuilt on 12 / 36 / 90 of the 568 frames, 0.3 to 0.4 ms each and 0.8 ms at most at every size. Choosing what to draw stays at 0.18 to 0.26 ms a frame.
- **Not measured:** the frame's milliseconds on a quiet laptop (owed), and a walk at the camp. On 2026-12-21 about 130 fewer draws were worth less than the noise on this GPU, so no faster frame is claimed.
- **Retry when:** the rebuild shows as a hitch, or a land has many more pieces a square. Model: Claude Opus 5.6. Link: #2173.
