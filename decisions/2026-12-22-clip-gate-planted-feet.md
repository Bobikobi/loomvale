## 2026-12-22 ✅ clip:gate reads a figure's planted feet from the frames, as a share of the step; the drift speed is dropped for a side view

**Tried:** `foot-drift` (a planted foot's speed, bar 0.1 of the body's). A real 60 fps take whose body outran its feet by 0 to 50% read 1.024 every time: it measures a held picture.
**Chosen:** `step-slip`: how far a planted foot moves in one stance over the step, median and worst at most 0.1, from the cells and a 60 fps log. `sheet-shadow`: a video's shadow left in them fails.
**Result:** computed: a foot kept in place 0.066 / 0.080, sliding 0.147 / 0.203. Real 60 fps takes: side run 0.068 / 0.068 (old line 0.237, worst 1.02), side jog 0.074 / 0.080, the refused jog 0.088 / 0.136.
**Limit:** references filmed from life slide a third of a step under a held picture: no pass case.
**Retry when:** a real take disagrees with a computed row, or screens over 60 Hz are judged. Model: Claude Opus 5.6. Link: #1743.
