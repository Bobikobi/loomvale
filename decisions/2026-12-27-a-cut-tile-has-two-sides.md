## 2026-12-27 ✅ A shut tile a drawn wall runs through is walked on from both sides, and shut ground two tiles deep is walked on too

- **Wrong:** a shut tile her body stands on belonged to the larger side of open ground round it, so south of the town wall she still stopped at nothing. A shut tile with no open tile at its side could not be named at all.
- **Now:** `cut` in `game/src/body-ground.json` names a tile a drawn wall runs through. Both sides stand on it, the wall's own line keeps them apart, and she is told on the side she came from. A tile in `tiles` with nothing open at its side takes the open tiles of the named tile next to it, one step further in and no more.
- **Also:** `told` names the open tile she comes from where the tiles round a named one would say another. The three lists' new rows come with their lines, each land's in its own pull request.
- **Limit:** a `cut` tile without a whole line along its wall is a way through the wall. Every one needs its line, and a test that walks up to it from both sides.
- **Retry when:** ground three tiles deep has to open.
- Model: Claude Opus 5.6. Follows 2026-12-27 "What stops the player is judged at her soles".
