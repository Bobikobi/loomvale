## 2026-12-24 ✅ By day the valley's lake wears a water of its own: teal and woven, with short chains of light (replaces the painted flat blue under streaks and dashes)
- **Rule:** the day's look is one object of numbers, `DAY` in `game/src/waterday.ts`, written into the still water's one shader as constants. A change to any of them is a new look and needs a new picked frame: `game/test/waterday.test.ts` holds the fingerprint.
- **Night:** at full night (`uNightK` 1) none of it runs and the picture of 2026-12-23 stands. Through dusk the one turns into the other.
- **Low sun:** at 17:30 the lake read as a grey veil beside the warm sand (saturation 0.35). `dayHue` keeps the red to a share of the green while the sun is low and takes the painted water's own hold on the hue (`uHold`). Both are gated to exactly nothing at 13:00, the picked hour.
- **Cost:** no new pass, texture or uniform. Under a whole cover the darks' pass ends before its noises.
- **Tried:** ❌ clouds of tone 50 px wide (no body at the figure's scale). ❌ level dashes and 3 px runs of light (they read as bars, and hopped together). ❌ grain that rides the drift (it crawls). ❌ rings on open water.
- **Retry when:** the thin parts are over the frame's budget: first the fine mottle goes, then the second round of chains, each after a look.
- Record: hub:valley-day-lake-1224:pick. Model: claude-opus-5-6. Link: feat/day-lake (after #1898).
