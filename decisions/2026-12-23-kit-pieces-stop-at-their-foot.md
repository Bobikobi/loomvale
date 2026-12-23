## 2026-12-23 ✅ Every kit tree, stone and prop stops the player at its drawn foot, by the camp pieces' rule (fix desk #40)

- **Found:** a kit piece's circles stood for the body's point, not the drawn soles: from the south she stopped 26 art px too far down.
- **What:** `groundDiscs` (kit-feet.ts) lays every upright piece's circles; a tree, a stone or a prop is a line 2 art px under its foot.
- **Result:** from the south her feet end 3 art px under the lowest row, from the north her soles stay just behind it, and her drawing is cut where the foot is ragged (`footRow`). All 817 tiles she could reach are still reached; no way behind a piece closed (`kit-stops.test.ts`).
- **Tried, not taken:** a foot 16 or 11.5 art px deep, or a line nearer the foot: each shut a way behind a piece.
- **Unchanged:** the plate's trunks and fences, the pixel walk, throws, landing. The 3D game still blocks whole tiles: raised with the manager.
- **Retry when:** a race's soles are drawn elsewhere. Model: Claude Opus 5.6.
