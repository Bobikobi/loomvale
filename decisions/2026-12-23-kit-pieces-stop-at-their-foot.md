## 2026-12-23 ✅ Every kit tree, stone and prop stops the player at its drawn foot, by the camp pieces' rule (fix desk #40)

- **Found:** a kit piece's circles stood for the body's point, not for the drawn soles: from the south she stopped 26 art px too far down, at all of the valley's pieces.
- **What:** `groundDiscs` (kit-feet.ts, was the camp's own) lays the circles of every upright piece.
- **Result:** from the south her feet end 1 art px under the lowest row, from the north her soles stay about 11 behind it.
- **Tried, not taken:** a foot 16 art px deep shut the way between a stone or a lantern and the closed tile behind it; at 11.5 no way round a piece is closed.
- **Unchanged:** the plate's own trunks and fences, the pixel walk, throws, landing, the 3D game.
- **Retry when:** a race's soles are drawn elsewhere. Model: Claude Opus 5.6.
