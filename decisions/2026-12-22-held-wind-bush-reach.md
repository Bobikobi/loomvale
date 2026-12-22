## 2026-12-22 ✅ With the wind held, a bush mesh is drawn only near the view: the counter gate counts a player's frame (#1646, #1543)
- **Was:** `hold=wind` drew every bush mesh of the valley wherever it stood, and the counter gate holds the wind. After #1710 it read 556 / 445 / 446 draws (town noon, town night, camp night), 453 / 339 / 340 without the meshes: the rise was taken for their cost in play.
- **Now:** a held wind works out the reach as a moving one does (`painted.ts` `stepWind`). Play is unchanged.
- **Not built:** the bushes' strips laid into the wind sheet (a lit batch holds one texture pair). Estimated from the piece list, the meshes near a view cost up to 4 draws.
- **Retry when:** many pieces with their own sheets stand in one view. Model: Claude Opus 5.6.
