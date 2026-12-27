## 2026-12-27 ✅ What stops the player is judged at her soles: her body walks on the shore's water tiles and on 18 shut tiles that looked empty

- **Wrong:** the test asked 44 px above her lowest sole; asked there, 124 shut tiles stopped her over 16 px from anything drawn.
- **Now:** on the painted valley her body also stands in the water tiles beside the bank (not at the bridge) and in 18 named tiles (`game/src/body-ground.ts`). The kernel is told an open tile beside it.
- **Tried:** the tiles opened in `map.json` moved the scattered plants (23 check errors); 19,13, 22,14, 24,15, 27,27, 35,24 caught her; 25,18, 31,17, 36,30, 37,30 opened ground inside a closed line or behind a wall; a second water tile out let a sole 8 px in (bar 6).
- **Still shut:** by name and reason in `STOPS`. **Retry when** the new town lands, and those nine with better lines.
- Model: Claude Opus 5.6. Follows 2026-12-26 "What stops the player is seen".
