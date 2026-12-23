## 2026-12-23 ✅ The jog's bob runs out at a stop and comes in at a start, 1 art px a frame (fix desk #40)

- **Found:** the bob lifts a jogging figure up to 4 art px; the lift was cut to 0 in the frame she stopped, so the body dropped by all of it, or by nothing, as the bob stood.
- **What:** `BobEnds` (feel.ts) carries what the drawing stood off by over the change of sheet or gait and takes 1 art px off it a frame.
- **Result:** at every point of the bob no frame of a stop moves the body more than 1 art px by the lift, and it is gone in 4 frames.
- **Unchanged:** the bob itself, the body, the feet's place, the length of a stop.
- **Retry when:** the bob's size changes. Model: Claude Opus 5.6.
