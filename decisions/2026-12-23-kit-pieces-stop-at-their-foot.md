## 2026-12-23 ✅ Every kit tree, stone and prop stops the player at its drawn foot, by the camp pieces' rule (fix desk #40)

- **Found:** a kit piece's circles stood for the body's point, not for the drawn soles: from the south she stopped 26 art px too far down, at all of the valley's pieces.
- **What:** `groundDiscs` (kit-feet.ts, was the camp's own) lays the circles of every upright piece; a tree, a stone or a prop is a line 2 art px under its foot.
- **Result:** from the south her feet end 3 art px under the lowest row, from the north her soles stay just behind it. Every one of the 817 tiles she could reach is still reached, and no way behind a piece closed (`kit-stops.test.ts` names the 14 that a wall or the water shuts).
- **Tried, not taken:** a foot 16 or 11.5 art px deep, or a line nearer the foot: each shut a way behind a tree or a stone.
- **Unchanged:** the plate's own trunks and fences, the pixel walk, throws, landing. The 3D game still blocks whole tiles: raised with the manager.
- **Retry when:** a race's soles are drawn elsewhere. Model: Claude Opus 5.6.
