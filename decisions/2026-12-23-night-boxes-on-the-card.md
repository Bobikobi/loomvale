## 2026-12-23 ✅ The night's light boxes are drawn on the graphics card, in the game's own context, from tables the processor makes

- **What:** each light's box and the patch under a figure's shadow are drawn inside the engine's frame. Each step of the rule is a look-up; the one comparison is in whole numbers, so the card rounds nothing.
- **Result:** 0 texels differ over the real boxes of woods and camp, nor in the browser parity. A refill sends at most 4 KB and its shadows' rows, not 283 KB.
- **Why:** the trial of 2026-12-18 matched too, but had to be read back; this one reads nothing back.
- **Way back:** no WebGL2, an error or a lost context leaves the boxes to the processor for good (`hold=noboxgl` asks for it).
- **Retry when:** `boxMs` stays over 0.6 ms on a quiet night. Model: Claude Opus 5.6. Link: #1833.
