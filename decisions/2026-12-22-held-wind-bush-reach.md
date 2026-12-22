## 2026-12-22 ✅ With the wind held, a bush mesh is drawn only near the view: the counter gate counts a player's frame (#1646, #1543)
- **Void:** the counter gate's 556 / 445 / 446 / 559 draws (town noon, town night, camp night, town rain), and any count taken with the wind held since #1710 (22.12.2026, 05:25). `hold=wind` drew every bush mesh of the valley, in view or not. Without the meshes: 453 / 339 / 340.
- **Now:** a held wind works out the reach as a moving one does (`painted.ts` `stepWind`). Play is unchanged.
- **Not built:** the bushes' strips laid into the wind sheet. The meshes near a view cost up to 4 draws (estimate, piece list).
- **Known gap:** the gate does not count rain and fireflies (`hold=air`) or the crowns' sun flecks (`hold=wind`).
- **Retry when:** many own-sheet pieces share a view. Model: Claude Opus 5.6.
