## 2026-12-28 ✅ Each area has its own birds, twelve recordings the owner approved, and they take turns

The wood, the meadow, the shore, the ruins and the town each sing with their own birds beside the songbird of before, and a nightingale sings in the wood at night. Which, when, how often and how loud is one table, `game/src/audio/area-birds.ts`, and its numbers are pinned in `game/test/audio/area-birds.test.ts`.

- One bird of a kind at once, at most two unseen birds together when one of these is among them, no bird of the day after 19:50, and never the owl and the nightingale together. A bird whose turn is due waits for it.
- The songbird stays as it was: alone, up to three of it may still sing together. Only its last call moved, from 20:00 to 19:50, so none runs into the night.
- In the rain none falls silent: softer and with longer rests, as before.
- A small owl was refused ("not needed, not clear"); the owl of before stays. The skylark is the cleaned cut.
- Record: hub:real-birds-by-area-1227 (wood-1 to town-2, night-2) and hub:old-wood-1228 (skylark). Model: Claude Opus 5.6. **Retry when** he finds an area too full or too empty in the running game: the rests are start values.
