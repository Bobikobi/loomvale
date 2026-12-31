## 2026-12-30 ❌ Matching the valley's grass with what stands in it over several frames

- **Tried:** the search for the tufts a standing thing overlaps ran 48 tufts at a time inside the look round's 0.4 ms, and the chunks then took the answers together. Tag `attempt/2026-12-grass-placed-over-frames` (local).
- **Result:** three runs of 120 frames beside develop. Camp walk p90 +0.3 ms at noon and at night, -0.1 in a storm; stills of the town and the lake equal, no chunk missing in view. But `place` still took 0.7 to 1.2 ms in its longest frame (1.6 to 5.3 before; the bar was 0.5), the mean cost rose by up to 0.14 ms in the meadow, and a changed list of standing things reached the grass about 10 frames later.
- **Why:** by reading, not timed apart: what is left is the change itself. All chunks in view take their new windows in one frame, because the front layers are made from all of them at once.
- **Retry when:** the front layers can be made again for one chunk at a time, so the windows need not change together.
- Model: Claude Opus 5.6.
- The grass worker prepares each streamed unit’s ground and relief. It transfers the trimmed pictures, upload bands and the grass mask’s pixels.
- The stream installs one unit’s work per frame and closes pictures that arrive after eviction.
- If the worker cannot prepare a picture, the main thread composites, starts each bitmap and reads the mask in separate frames.
