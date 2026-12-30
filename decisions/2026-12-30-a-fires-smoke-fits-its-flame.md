## 2026-12-30 ✅ A fire's smoke fits the flame that is seen, and both lean by one wind

- **Rule:** a camp fire's smoke takes its width, height, thickness and root from the flame as it is drawn now: a small or rain-beaten flame leaves a small thin smoke, three logs a big one. In rain it is grey and see-through. The flame and the root of its smoke lean the same way by about the same angle, and the smoke bends a little more with height; only a gale lays it flat. It is seen from the flame's tip on as one column, thickest there and thinner as it goes.
- **Replaces:** a plume of one size over every fire, which stood 7 flames high over one log and 11 over half a log, and lay as a pale slab wider than the ring in rain.
- **How:** `seenTall` and `seenWide` of `game/src/flame-outline.ts` are read off the picture; `girth` and `reached` in `game/src/fire-smoke.ts` follow them within a second. A flame's square shoulder (8 columns level within 2 px) falls away to both sides as a tongue does.
- **At every moment:** puffs that lie over each other share one depth, so a sinking flame never lets out a solid cloud (`thinStack`). Over a minute of four fires in dry storm wind, one log hid 98% of the ground at its worst moment and hides 56% now.
- **Over the fire:** a puff used to fill in over half a second while the wind already ran it sideways, so nothing was seen over the flame and the smoke lay over the grass beside it. `overTheTip` in the tests holds its middle, its share and its gaps over the tip.
- **Test:** `game/test/fire-smoke.test.ts` ("the column fits the flame that is seen") and `game/test/flame-outline.test.ts`.
- Model: Claude Opus 5.6.
