## 2026-12-22 ✅ A room is dark at night around its one source: the stove in Pell's shop, a lantern in Maru's room

**Found:** the room scene had no night at all. The floor of both rooms read 99 of 255 at noon and 99 at 22:00; only the window's picture changed (the owner's light note L13, 15.11: at night the light comes from a source).
**The rule:** one picture the size of the room, made once and laid over floor, walls and people together by multiply (`game/src/room-shade.ts`), opens warm around the source and leaves about four tenths of the day's colour far from it, never black (L5, 10.11). By day it is not drawn. A room that comes later names its own source, and a dark room with none uses the same shade, not a second way to be dark.
**Source of the lantern:** our own lantern post's drawing, cut off its post; its day frame is a colour swap.
**With it:** no food sign outside Pell's shop (the owner, 19.12: a building carries no sign of its own), so the code that drew the old rooms (`tools/src/kit/interiors.ts`) is gone.
**Retry when:** a room has two sources, or the player carries a torch indoors. Model: Claude Opus 5.6.
