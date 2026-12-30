## 2026-12-31 ✅ Cull stationary scenery and overlays with the painted view squares

Use the existing two-tile squares, margin and `nooffviewcull` lever for kit scenery, resource nodes, woods, shine and lit panes. Cull main-camera submissions while keeping light, shadow and reflection inputs.
The saved develop captures had 282 of 400 draws outside the view at noon and 194 of 300 at 23:00. Omitting subpixel-coverage draws in the earlier replay changed zero pixels across 92 frames.
Pixel comparison, draw counts and frame timing for this implementation are unmeasured.
