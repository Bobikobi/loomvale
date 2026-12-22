## 2026-12-22 ✅ The painting's own three berry bushes stand picked: berries on a bush mean they can be picked (the manager, via the look lead)

- **Why:** the pickable bushes now wear the painting's drawing, so its three bushes nobody can pick (map tiles 5,4 / 3,6 / 1,7) looked like food and gave none (2026-10-10, no dead props).
- **What:** `over` in `valley-v1.cuts.json` lays each bush's picked twin on the plate's piece as its sheet is read. No new plate, no upload.
- **Tried:** the first build laid it on the unit's sheet alone and nothing changed on screen: a swaying piece is drawn from the wind's own sheets, which the exporter bakes. So a piece that wears a cut is left out of the wind and stands still.
- **Retry when:** a new plate draws the three without berries: drop `over`.
- **Model:** Claude Opus 5.6, lane kit-hand.
