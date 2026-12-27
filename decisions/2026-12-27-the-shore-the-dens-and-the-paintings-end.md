## 2026-12-27 ✅ Her body walks to the drawn shore everywhere, to the bridge's sides, over a wolf's den by day and to the painting's end

- **Wrong:** 31 shut tiles still stopped her over 16 px from anything drawn: 10 on the shore, 4 at the bridge, 2 dens, 1 crown, 14 at the painting's sides.
- **Now:** all 31 are ground of her body (`game/src/body-ground.json`). A den (`denShut`) is shut while its wolf is out; one whom the night finds on it walks off and not back. `told` names the open tile where the tiles round do not say it, `lean` two banks her box may lean between.
- **The painting's end counts as seen:** the camera's bounds are the painting, so it is the edge of her screen. Her middle stops 14 px before it, half her box.
- **The shore tool** (`pnpm painted:shore`) fills dry patches smaller than a tile (reeds, a log): they cut the water too thin for a line, and her sole went past the 6 px bar at 8,31 and 9,31.
- **Retry when** the camera may show ground past the painting: then its end needs something drawn.
- Model: Claude Opus 5.6. Follows 2026-12-27 "What stops the player is judged at her soles".
