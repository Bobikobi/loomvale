## 2026-12-27 ✅ What stops the player is judged at her soles: her body walks on the shore's water tiles and on 23 shut tiles that looked empty

- **Wrong:** `seen-stops.test.ts` asked at the body's edge, 44 px above her lowest sole. Asked at the sole, 101 shut tiles stopped her over 16 px from anything drawn; at the water up to 50 px up the sand.
- **Now:** on the painted valley her body also stands in the water tiles beside the bank, but for those at the bridge, and in 23 named tiles (`game/src/body-ground.ts`); drawn lines and feet hold her soles. The kernel is told an open tile beside it.
- **Not in the kernel or the map:** open water there lets a jump cross without the bridge; opening 27 in `map.json` moved the scattered plants (23 errors in `pnpm check`).
- **Still shut:** by name and reason in `STOPS`. Opened and shut again: 19,13, 24,15, 27,27 and 35,24 (pockets, or a held key caught), and a second water tile out (soles 8 px in the water, bar 6). Retry the town's when the new town lands.
- Model: Claude Opus 5.6. Follows 2026-12-26 "What stops the player is seen".
