## 2026-12-23 ✅ The colour pass keeps her skin where her frame is drawn, no longer inside a fixed oval
- **Found:** at 19:30 her shins, feet and hands took the sunset's red while her chest did not, and a dark ring of ungraded ground stood round her head. The oval hung from her sheet's ground point, 37 to 40 screen px above her drawn soles: it covered rows 389 to 551 while she stood at 430 to 580. Of her warm skin 22.6% was kept, of her legs none; 2,373 px of ground were kept with it.
- **Chosen:** the pass reads the frame of her sheet that was just drawn, laid where the engine laid it (`figureRect`, worked out at the draw, after the camera moved), and keeps warm skin only where that frame is opaque. One more texture bound; the read runs on about 0.6% of the screen, and the oval's distance at every pixel is gone.
- **What stands before her is not her:** the grass over her feet comes off by the mask her own sprite wears already; a trunk, a fence or a wall by a mask of her frame less those, one byte a pixel, only the rows that hold her, laid again only when her frame, her place or a cover changed (`figure-mask.ts`). With nothing before her there is no mask.
- **By day too:** the pass is on from 10:00, so the fault was there at noon as well, paler.
- **Not taken:** the oval sized from her opaque box: no new bind, but a ring of warm ground stays.
- **Open:** the town's people take the whole pass as before.
- **Retry when:** a second figure must keep its colour: one more frame is one more bind, and then a mask drawn once is cheaper.
- Model: claude-opus-5-6.
