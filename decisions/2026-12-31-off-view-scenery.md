## 2026-12-31 ✅ Cull stationary scenery and overlays with the painted view squares

Use the existing two-tile squares, margin and `nooffviewcull` lever for kit scenery, resource nodes, woods, shine and lit panes. Cull main-camera submissions while keeping light, shadow and reflection inputs.
The saved develop captures had 282 of 400 draws outside the view at noon and 194 of 300 at 23:00. Omitting subpixel-coverage draws in the earlier replay changed zero pixels across 92 frames.
Same picture by `pixel:compare` standing and on three walks (only the camp fire's sparks differ). Draws a frame, median: town night 257 to 195, camp night 310 to 222, town in rain 339 to 247. Frame time is unmeasured, so no faster frame is claimed.
**Retry when:** something pops in at the view's edge. Link: #2318.
