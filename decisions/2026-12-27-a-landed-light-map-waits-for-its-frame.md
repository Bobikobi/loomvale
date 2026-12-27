## 2026-12-27 ✅ A light map that lands is read in a frame, with one wait for the graphics card a frame

A sheet's light map was read in its picture's load event. That read waits until the card has drawn what it was given, so each landing took the gap between two frames, and for some 40 frames after the waking the page answered nothing else (issue #1019). Now a landed map waits for its frame: the first in view is read whatever it costs, up to 3 more go with it within 4 ms, a large sheet is read alone, the sheet she shows goes first, then the nearest to her: by night, in a light, the step is seen.

- **Evidence:** the fishing e2e on #2099's code, software GL: read on arrival 4 of 6 views red, in the frame 6 of 6 green (run 52085601546); the page's longest silence 7.4-12.5 s and 1.5-2.7 s. Says nothing about a player's milliseconds.
- **Not taken:** one map a frame. The silence is the same and the last map comes later.
- **Held by:** `game/test/maps-in-turn.test.ts`.
- **Retry when:** the kit's cut sprites are kept in memory: then a read may not wait at all. **Model:** Claude Opus 5.6.
