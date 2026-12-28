## 2026-12-28 ✅ The browser tests' walk lets go where the game tells her tile, and looks for a way round on a finer grid too

- **Was:** the painted night of 28.12 (develop 554da0d9c) was red twice in a row in `opening-desktop` and in `stealth-hud-landscape`. The game's ways were open in both; the walk of the tests was at fault.
- **A tile of two heights** (`cut` in `body-ground.json`; 3,9 is one since #2235) is told a few px after her body enters it. The walk let go on the first px, read the tile behind and planned the same step again. It lets go when the game tells the tile now; on every other tile nothing changes.
- **The way round:** the search's 4 px grid starts at her feet. Between the shore and the pool at 10,26 it missed a way a few px wider than her foot, and found it from 4 px beside. A walk over the whole reach searches again at 2 px when the first grid finds none; a step of a planned road still takes another road.
- **Held by** `game/test/e2e-walk-two-heights.test.ts`: the page code of the walk on the real valley, with both cases as they failed.
- **Retry when** a walk needs a tile the game never tells: it is to name another tile, not to let go sooner.
