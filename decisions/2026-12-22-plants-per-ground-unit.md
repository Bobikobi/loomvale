## 2026-12-22 ✅ Plants are paid for by the piece of ground, not by the plant, and 300 stand-ins hold them to it (#1646)
- **What:** about 1000 plants, budgeted per ground unit; none is a game object of its own. Still ones are painted into the ground, those that lean go through one shared sheet, and only the few she touches stand alone.
- **Gate:** `future-load` with `&plants=300` puts 300 stand-in plants over the view (`pnpm feel:split --plan future`, row `plants-300`). The real plants are held to at most 5 draws a frame over the same scene without them.
- **Why:** under the light a batch holds one texture pair, so plants with a sheet each cost a draw at every change of sheet.
- **Status:** the stand-ins are ordinary sprites and are expected to miss the gate; their count is still to be measured.
- **Retry when:** the renderer takes several lit sheets in one batch. Model: Claude Opus 5.6.
