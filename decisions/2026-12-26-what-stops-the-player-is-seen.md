## 2026-12-26 ✅ What stops the player is seen: every foot of a drawn line lies within 8 art px of something drawn, and the shut tiles that stop on bare ground are named

- **Seen (the owner, 26.12):** a walk stalled at things one does not see. Three rubble heaps in the ruins (`ruin-heap-nw`, `ruin-heap-c`, `ruin-hole-heap`) held it 10 to 15 px off their stones.
- **Chosen:** their edges are drawn in to the stones. `game/test/seen-stops.test.ts` holds every line to 8 px of the cut pieces and the walls. It also walks the ground from the waking place and holds each shut map tile to the same bar.
- **Opened:** tile 13,9, open earth beside a log, where a walk down-left from 13,8 was held 20 times on 26.12. The log keeps its own foot line, and the test walks the ground of the tile.
- **Left shut:** the ruins' tiles 21,13, 22,13, 23,13 and 24,14. Nothing is drawn at their stops either, but on the map's tiles each one gives a night road past the ruins that no longer meets the ruins wolf (`tools/test/first-night.test.ts`).
- **Named, not mended:** two lines on bare ground (`BARE_LINES`), 37 lines painted into the ground (`PAINTED_IN`, not measured) and the tiles of `BARE_TILES`. Each list can only shrink.
- **Limit:** the bar finds a place and never clears one. Water, banks and crowns are not measured; a frame of the game, read by someone who does not know the map, says whether a stop is seen. 8 px is a working number (OPEN).
- **Retry when:** the land is painted anew, or a judge of frames disagrees with the 8 px.
- Model: Claude Opus 5.6.
