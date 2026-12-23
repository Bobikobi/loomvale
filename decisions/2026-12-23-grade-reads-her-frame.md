## 2026-12-23 ✅ The colour pass keeps her skin where her frame is drawn, no longer inside a fixed oval
- **Tried:** the oval hung from her sheet's ground point, 37 to 40 screen px above her drawn soles, so at 19:30 it kept 22.6% of her warm skin, none of her legs, and 2,373 px of ground round her head; by day the same, paler (proven, on raw frames).
- **Chosen:** the pass reads the frame of her sheet that was just drawn (`figureRect`), less what stands in front of her: the grass by the mask her sprite wears, the rest by a small mask laid only when something changed (`figure-mask.ts`).
- **Not taken:** the oval sized from her opaque box (a ring of warm ground stays); matching the screen's colour to her sheet's (the lights move it).
- **Retry when:** a second figure must keep its colour (the town's people take the whole pass as before): then a mask drawn once is cheaper than a bind each.
- Model: claude-opus-5-6 · PR #1859
