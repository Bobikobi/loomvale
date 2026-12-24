## 2026-12-24 ✅ Every room at night: each flame keeps a warm circle of its own, the corners far from them go dark, the window is a small cold blue

**The rule, for every room, built or to come** (record hub:rooms-night-1224:night): a room is warm because something around it is dark. Each fire, lamp and candle keeps its own warm circle and what stands by it is brighter than the rest; far from all of them a thing keeps about a quarter of its colour, cool and never black; the window is a small cold blue; the keeper, the player and the way out are still found at once, so the door and the head of the stairs keep half as much again as a dark corner.
**How:** one shade a room (`SHADE_FAR` in `game/src/room-shade.ts`, one number for all rooms) and over it one picture of all its glows, in place of the one fire's. Both are made as the room opens, only their alpha moves, and they are the most a room lays over its whole picture at night: an hour's tone folds into the shade and never becomes a third. A painted house writes its flames' measures in its sheet's data (`light`, `glow`); a new room that writes none gets the kind's own.
**With it:** a lantern stands on Pell's counter, the one from Maru's wall, unlit by day. No new drawing.
Replaces the numbers of 2026-12-22 "A room is dark at night around its one source" (four tenths of the colour left, one source a room).
Compared by computation with the picked pictures: Pell's shop the same to 1 level of 255 in 99 of 100 places, Maru's room within 10. A person's skin stays under white by every flame (`room-skin.ts`).
**Retry when** a torch is carried indoors, or people take the room's light by their own shader.
model: Claude Opus 5.6
