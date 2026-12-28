## 2026-12-28 🔁 The midday shade leans further to the side: tried on stills, not landed

- **Tried:** at 13:00 a cast shade leans 0.21 of the thing's height to the side and lies mostly behind it. Two stronger leans (`sl` of the 10:30, 11:30, 13:00 and 14:30 rows of the river table in `game/src/painted-light.json`), at the river bank 7,17 and the town square 18,8, mist held off: 0.42 and 0.64.
- **Result:** the grass right of a lone crown goes from L* 46 to 36 (0.42) and 34 (0.64), open grass 50; the paving from 55.3 to 54.9 and 54.5. Things sit a little firmer on the ground at 1:1, and at the whole frame it is not noticed, so it is not worth its timing run alone.
- **The limit:** 0.64 turns the shade only 8.5 degrees from 13:00 to 17:00 and fails `day-light.test.ts` (more than 20, "the way turns with the hour", 2026-12-08); 0.42 turns 20.7 and passes. By reckoning the layer is painted as often as today (368 times against 372, 08:00 to 18:00).
- **Watch out:** the painted land does not read `params.json` `light.sun`; `painted.ts` puts its own table's rows in its place, so a change there draws nothing.
- **Retry when:** the day's light is worked on next, together with it and not alone. Owed then: one paint of the shade layer at 13:00 beside develop's 16:00, in the square and among the trees. Model: Claude Opus 5.6. Tag: `attempt/2026-12-midday-shade` (the 0.42 version).
