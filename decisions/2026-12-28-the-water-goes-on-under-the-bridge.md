## 2026-12-28 ✅ The still water goes on under what hangs over it: no foam, shallows or wet band along a bridge's arch or a jetty's planks

- **Rule:** a thing drawn over the still water is no shore; the land names it in `game/painted/<scene>.overhangs.json`, and only its feet and posts, which stand in the water, keep their foam. The valley has two: the bridge and the broken jetty.
- **No shade is added under the arch:** the water there reads as deep and darkens by itself (the look lead, 28.12).
- **The texels that change are worked out once**, by `pnpm painted:overhangs`, and shipped in that file: worked out in the game they took 150-216 ms in one task, laid from the file under 1 ms (node, cold).
- **Retry when:** a new land has a bridge or a jetty over still water: it needs its own file. The whole-picture page (`?whole`) is not mended.
- Model: claude-opus-5-6. Link: #2258.
