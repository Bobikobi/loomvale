## 2026-12-22 ✅ A drawer holds the game's camera when it paints over our own render at 30 degrees: 9 of 9 draws (SDXL 6 of 6, Codex 3 of 3)

- **What was tried:** the "retry when" of 2026-12-07: a plain 3D shape rendered at 30 degrees is the picture the drawer paints over, with no words about a view (`"solid": true` in `kit:gen`).
- **Result:** the ruler reads 29.5 to 31.7, fit 0.96 or more, on a pit (7 draws) and a fire ring (2). Words alone never landed on 30 in 37. The valley's pit went from 67 to 30.9. Codex paints the richer picture; SDXL needs the shape tinted in the sprite's ramps.
- **Why:** proven for flat round things, a hypothesis for what stands: Codex lost our render's angle on the wolf (2026-11-22).
- **Retry when:** a standing object needs its angle: model it the same way, over a flat disc the ruler can read. Model: claude-opus-5-6. Link: [the ruler page](/docs/art/ANGLE_RULER.md), pull request 1740.
