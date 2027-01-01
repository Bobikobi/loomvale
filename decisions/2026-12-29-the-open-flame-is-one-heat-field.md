## 2026-12-29 ✅ The open flame is one rising field of heat, drawn in its own picture

- **Rule:** a camp fire in the open is worked out whole at each step, from the logs to the tip: heat around a swaying, leaning middle line, less a noise that climbs, in the sheet's five colours. Tongues, holes and loose tips are only what the field gives, and their number is never set. The logs are the drawing's own pixels. A candle, a lamp, a hearth and a fire in a room keep the drawn flame.
- **Replaces:** new tongues set on the drawn flame above a fixed row. It showed as a shelf across the fire in 434 to 509 of 600 steps; the field has none.
- **How:** `game/src/flame-outline.ts`, a picture of 112 x 88 art pixels, one upload a step, 0.16 ms a step in node. Beat, lean, height and strength are in the picture, so the sprite itself never stretches, turns or mirrors. Strength moves by at most 22% of itself a second, so a fed log or a spent one never jumps.
- **Not measured:** the upload's cost on a GPU (39 KB a step against 9 KB). **Retry when:** a quiet night shows it over its row of the budget; then the picture is cut to what the fire's strength needs.
- Model: Claude Opus 5.6.
