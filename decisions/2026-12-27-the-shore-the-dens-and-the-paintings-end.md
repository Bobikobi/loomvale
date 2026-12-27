## 2026-12-27 ✅ Her body walks to the drawn shore everywhere, to the bridge's sides, over a wolf's den by day and to the painting's end

- **Wrong:** 31 shut tiles stopped her over 16 px from anything drawn.
- **Now:** they are ground of her body (`game/src/body-ground.json`). A den is shut while its wolf is out; one whom the night finds on it, even by the edge of her box, may walk there until she leaves it, then not back.
- **The painting's end counts as seen:** the camera stops there, so it is the edge of her screen.
- **Accepted:** a load shows her on the open tile beside such ground, up to about 54 px away.
- **Retry when** the camera may show ground past the painting.
- Model: Claude Opus 5.6. Follows "What stops the player is judged at her soles".
