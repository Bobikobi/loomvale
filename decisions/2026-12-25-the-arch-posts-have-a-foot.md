## 2026-12-25 ✅ The two stone posts at the ruins' arch have a foot and are not drawn over whoever stands in front

`core/arch-bowl-west` and `core/arch-bowl-east` are `solid`. Before, a neighbour's stones pulled her sort row up (`behindTrunk`, meant for a tree she stands behind) and the post covered her; a thing with a foot puts her before it (`beforePiece`).
**Way:** the arch stays open on the painted walk and the server's own walk. Where a solid thing shuts its whole tile (the 3D game, the pixel ground, a drawn wolf, a hop's landing) 21,11 and 22,11 are shut: the way goes round, 22,12 is 39 steps from the start instead of 23 (33 once the arch is mended), and 22,10 waits for the arch. No find, wake or quest spot lies on 21,11, 22,11 or 22,10.
**Routes on paper:** `core/maru-round-west` and `core/smuggler-way` now pass 22,12, not 22,11, where the east post stands.
**The pull itself stays:** 165 of 166,665 places, 53 things, counted and named in `game/test/drawn-over-her.test.ts`.
**Retry when:** that count grows. Opus 5.6.
