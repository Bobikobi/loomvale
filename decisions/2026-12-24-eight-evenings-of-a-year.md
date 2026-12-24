## 2026-12-24 ✅ The valley has eight evenings, two for each season, and the day's weather says where between them it stands (supersedes the four of 2026-12-23)

**The rule.** Each season has a dry evening and a wet one (`evenings.year` in `game/src/painted-light.json`), picked on the game's own frames; their numbers are locked by a test and are picked again, not refitted. The season is the real year's number (`season.ts`). The world's even days have one half of the way between the two and the odd days the other, with an empty gap between the halves (spring 1/2, summer 1, autumn 1/3, winter 3/4), so two evenings in a row never look alike; the weather moves the evening inside its half. In summer and winter the two ends are near each other, so there the weather has little or no say.

**Between seasons.** For about a fortnight on each side of a turn the two seasons' evenings mix. Which half the even days have is set by season so that neighbours stay apart there too: 9 or more in Lab on the river's low sand, and 8.7 for a few days from summer to autumn.

**The lamp.** A lit pane keeps red at or above green on all eight. The dry summer one and the overcast autumn one came out green in the game and were mended.

**The turn after it.** An evening is held whole to 19:30, so the whole picture turns to 20:00 in half an hour. There the figure's skin may move over 3 of 255 a game minute only while the pale stone beside it moves too, at most 0.4 over the stone and 4.5 in all (4.1 and 0.3 until now). The overcast autumn evening measures 4.40 and 0.36; the look lead allowed it on 24.12.2026. An evening that goes over 4.5 gets a softer turn, and the bar stays.

Record: `hub:evenings-game-1224`. **Retry when:** a ninth evening is added or a gap changes; `game/test/evening.test.ts` holds the steps. Model: Claude Opus 5.6. Track: private #118.
