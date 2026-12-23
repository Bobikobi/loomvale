## 2026-12-23 ✅ The night's light boxes are drawn on the graphics card, in the game's own context, from tables the processor makes

- **What:** each light's box and the patch under a figure's shadow are drawn inside the engine's frame, by look-ups and one comparison in whole numbers: the card rounds nothing.
- **Result:** 0 texels differ over the real boxes of woods and camp, nor in the browser parity. A refill sends at most 4 KB, its shadows' rows and any new ground, not 283 KB.
- **Why:** the trial of 2026-12-18 matched too, but had to be read back.
- **The land's picture is 2048 x 2048 (16.8 MB on the card, 4.2 at first):** at 1024 it is 16 map tiles wide and lamps of one view shared places in it: 44 tiles sent again in a night walk of 640 frames. Two lights over about 26 map tiles apart can still share one.
- **The bar moved after a count:** at most 16 land tiles in one frame, and the first count had 19, where a new field landed. The bar is now 24, over 16 only within 12 frames after a new field and never two frames in a row. Spreading them over frames would show old land under a light for a few frames.
- **Way back:** no WebGL2, a thrown error or a lost context leaves the boxes to the processor for good (`hold=noboxgl` asks for it).
- **Retry when:** `boxMs` stays over 0.6 ms on a quiet night. Model: Claude Opus 5.6. Link: #1833.
