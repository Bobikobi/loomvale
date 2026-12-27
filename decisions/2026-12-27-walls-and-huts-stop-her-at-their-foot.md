## 2026-12-27 ✅ The walls, ruins and huts of the valley stop her at their drawn foot, and 29 more shut tiles are walked on

- **Wrong:** 30 shut tiles by the ruins, the moor walls, the terraces and the huts stopped her more than 16 art px from anything drawn.
- **Now:** 28 of them, 38,30 beside them and 36,28 are named in `game/src/body-ground.json`, and each wall, stone and house painted there has its line. Two strips between walls were open to the ground behind: two of the ruins' own stones are laid there a second time (`valley-v1.woods.json`, `docs/art/reuse/painted-woods/stones.py`).
- **25,14 and 31,23 are open now, unlike the entry "Two shut map tiles that look empty are open" of today.** They stayed shut so that nobody comes past the closed arch. Her body alone walks there and the kernel keeps an open tile, so the arch closes the way as before: a test holds that a walk reaches no open tile the map's own ways do not lead to.
- **The terraces' rim** (36,11 to 36,13 and 37,8): these open tiles stand under `cut`, so she walks up to the drawn rim from below and the map's levels stay. A jump onto such a tile comes down on the tile's own height alone (`lands`), or she would stand below and be told above.
- **Still named in `STOPS`:** 23,13, 24,13 and 24,14, the stones under the broken arch. They open with its quarrying (#2159).
- **The bars moved** (`painted-blocks.test.ts`): five more sliding starts lie inside `ruin-ring-pocket`, and the corner list holds the wall beside its pier and the moor wall beside a stone. **Retry when** the arch opens.
- Model: Claude Opus 5.6. Follows "What stops the player is judged at her soles".
