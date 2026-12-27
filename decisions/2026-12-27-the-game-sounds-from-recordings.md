## 2026-12-27 ✅ The house, the work, the food and the fight sound from approved recordings, and no made sound stands in for one

Each such moment has its own recording (`RECORDED_ONLY` in `game/src/audio/sfx.ts`); it waits up to 0.6 s for its file and is silent after that. The made wings, bite, hammer, tug, bag and dousing are gone from the code. Steps on boards play at twice the level they were cut at.

- **A flutter in the slow walk** was the made wings of birds that lift, not the steps: they are a recording now. **Drinks, stews, bandages, feeding a burning fire, guarding and being hurt** keep the made sound: nothing approved fits them yet.
- **No moment yet, kept as drafts:** a pick in a tunnel, a stone that crumbles, large birds that lift, a carrot's snap. **Retry when** the game has the moment.
- **Test:** `game/test/audio/wired.test.ts`. Model: Claude Opus 5.6. Record: hub:sounds-in-the-game-1227.
