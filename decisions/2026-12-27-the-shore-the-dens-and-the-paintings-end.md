## 2026-12-27 ✅ Her body walks to the drawn shore everywhere, to the bridge's sides, over a wolf's den by day and to the painting's end

- **Wrong:** 31 shut tiles still stopped her over 16 px from anything drawn, on the shore, at the bridge, at two dens and at the painting's sides.
- **Now:** all are ground of her body (`game/src/body-ground.json`). A den is shut while its wolf is out; one whom the night finds on it walks off and not back. Lines at the bridge's corners lead a held key past the parapets.
- **The painting's end counts as seen:** the camera stops there, so it is the edge of her screen.
- **Accepted:** she is saved on the open tile beside such ground, so a load shows her up to about 54 px away.
- **Retry when** the camera may show ground past the painting: then its end needs something drawn.
- Model: Claude Opus 5.6. Follows 2026-12-27 "What stops the player is judged at her soles".
