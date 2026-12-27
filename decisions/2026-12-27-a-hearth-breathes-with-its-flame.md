## 2026-12-27 ✅ A room's fire is alive: its flames come in no fixed order, its glow goes with them, and an open hearth's embers swell and sink

**The flame** turned through its twelve frames in one order, a round of 0.9 seconds that was seen. Now each frame has the frames near it in size and shape (`fire.next`, measured on the pictures), and at each step one of them is drawn anew, never the one it has just come from.
**The glow** goes half the way at each step toward the size of the flame that is drawn (`fire.breath`). It took the place of a flicker of its own that kept no time with the flame.
**The embers** of an open hearth are its own glowing pixels, cut out of the approved picture in patches (`fire.embers`): each patch cools to a dark red and comes back, slowly and at a pace no other shares. Hot, it is as it was painted. A closed stove shows no wood, so it has none; its flame and glow go by the same rule.
An open hearth (`fire.spark`) lets one spark go now and then; a closed stove none. A house is shut, so its fire does not answer the wind.
**Test:** `game/test/house-room.test.ts` measures each of these on the pictures.
**Retry when** a hearth is drawn that can burn low or go out: its light then rises by the rule of `game/src/fire-rise.ts`. Model: Claude Opus 5.6.
