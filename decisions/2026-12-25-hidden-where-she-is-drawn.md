## 2026-12-25 ✅ The see-through window asks whether she is hidden where she is drawn, and a kit tree over her counts

- **What was seen:** at 337c5ee1c a man who stands still by the oak at 1,13, the small oak at 25.69,15.5 and at 18,18 is covered by leaves and the window stays shut; on v0.1.22 it opened there (two covered points were enough).
- **Cause (proven, read in the running game):** the 0.55 of see-hidden.ts was asked of points hung from the row she SORTS by. Beside a trunk that row is lifted, so the points lay 11 to 15 art px over her. Head / body marked against covered as drawn: 1,13 0 / 0.40 against 0.81 / 0.89; small oak 0.24 / 0.51 against 0.94 / 0.54; 18,18 0 / 0.49 against 0.72 / 0.92. And a kit oak over her marked nothing (at 1,13 it hides her head).
- **Mend:** `game/src/see-marks.ts`: the points hang from her drawn soles, and the kit's standing plants mark her. They keep all their leaves. The share stays 0.55, the window's shape, place and time are untouched.
- **Result:** open at the three places at rest, and at 1,13 and 18,18 in the axe's swing; shut as before at 6,12 (a crown over the legs) and open as before behind a house and a rock. By calculation over 166,645 places: open at 21,577 before and 22,556 after; 1016 open now and did not, 37 the other way.
- **Not the cause:** the window that leaves a third of the leaves (#2092): without it the value is 0 at 1,13 and the small oak too.
- **Left open:** a fellable oak itself is never thinned (19,15: it covers the head).
- **Retry when:** somebody hidden behind leaves is again not found, or the window opens for a few leaves at a shoulder.
- Model: Opus 5.6. Public #1204.
