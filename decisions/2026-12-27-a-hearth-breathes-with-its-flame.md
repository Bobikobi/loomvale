## 2026-12-27 ✅ The glow of a room's fire opens and closes with the drawn flame, and an open hearth lets one spark go now and then

The glow's strength at each step of the flame is the size of that step's drawn flame, read off its frames into the house's data (`fire.breath`), eased over its two neighbours. It took the place of a flicker of its own that kept no time with the flame.
An open hearth (`fire.spark`) shows at most one spark at a time; a closed stove shows none. A house is shut, so its fire does not answer the wind.
**Test:** `game/test/house-room.test.ts` measures each frame against its number.
**Retry when** a hearth is drawn that can burn low or go out: its light then rises by the rule of `game/src/fire-rise.ts`. Model: Claude Opus 5.6.
