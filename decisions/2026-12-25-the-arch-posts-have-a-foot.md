## 2026-12-25 ✅ The two stone posts at the ruins' arch have a foot and are not drawn over whoever stands in front

`core/arch-bowl-west` and `core/arch-bowl-east` stop a body at their drawn foot on the painted land. Before, a neighbour's stones pulled her sort row up (`behindTrunk`, meant for a tree she stands behind) and the post covered her; a thing with a foot puts her before it (`beforePiece`).
**How:** the land's own file names them (`feet` in `game/painted/valley-v1.rests.json`); the map keeps both tiles open. Calling them `solid` on the map was tried first and refused: it shuts the whole tile for whatever reads the tile map, so a jump from 20,11 found nothing to land on, and the 3D game's way from 20,11 to 23,11 was 23 steps instead of 3.
**The pull itself stays:** 165 places, 53 things, counted and named in `game/test/drawn-over-her.test.ts`.
**Retry when:** that count grows, or a third prop needs a foot on an open tile. Opus 5.6.
