## 2026-12-23 ✅ The still water reaches the painted shore, and at night its shallows are lit by a band and by the painted wave (supersedes 2026-12-06, the lake's right shore smoothed in a box)
- **Found:** the water's field was the walk map's coarse bed; its foam, hue and dark ended on straight steps inside the painted shallows.
- **Chosen:** `tools/src/painted-still.ts` grows the field to the painting's last wave, once. The outline is smooth on every bank, so `water.smooth` in a scene file is no longer read. The night's wave gets 14 L* (`STILL.shore.line`), picked over 7 and 10 on stills.
- **Tried:** ❌ 14 L* where the field itself ends: a torn edge, so 7 there (`edge`). ❌ grey wood taken for wet sand: wave light on a stump and a log, so `markWood` keeps a grey patch behind a drawn line as a thing in the water.
- **Cost:** 12.7% more covered pixels, no new pass or texture.
- **When a land's ground is baked again:** run it on the first bake's tiles (the valley: last argument 430), add the new sum to `GROWN`, and look at the mask first where stone, quays or snow meet the water.
- Model: claude-opus-5-6. Link: #1898.
