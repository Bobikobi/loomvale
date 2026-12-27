## 2026-12-27 ✅ The walls, ruins and huts of the valley stop her at their drawn foot, and 32 more shut tiles are walked on

A wall, stone or house painted into the ground has a foot line of its own (`valley-v1.blocks.json`), and the shut tile with bare ground beside it is named in `game/src/body-ground.json`. An open tile that holds ground of two heights (36,11 to 36,14, 37,8 and 38,15, at the terraces' walls) stands under `cut`, the map's levels stay, and a jump comes down on the tile's own height alone (`lands`).

- **25,14 and 31,23 are open now, by the manager's ruling in the order for these 30 tiles (27.12):** the entry "Two shut map tiles that look empty are open" kept them shut so that nobody comes past the closed arch. Her body alone walks there and the kernel keeps an open tile, so the arch closes the way as before; a test in `seen-stops.test.ts` holds it.
- **A line of a thing painted into the ground picture has `ground`** and moves nobody's row, as the water's edge does: no piece of it is drawn over her, and by the usual rule a tree beside a hut was (seven things, 15 places).
- **Two strips between walls** were open to the ground behind: two of the ruins' own stones are laid there a second time.
- **Still named in `STOPS`:** 23,13, 24,13 and 24,14, the stones under the broken arch. **Retry when** the arch opens with its quarrying (#2159).
- Model: Claude Opus 5.6. Pull request #2214.
