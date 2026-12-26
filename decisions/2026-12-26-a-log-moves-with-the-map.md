## 2026-12-26 ✅ What was played before the map moves still counts after it: the log's tiles move with the save's

- **Rule:** when the whole map moves, the tiles of a played log move with the save's, and a kernel rule that reads a tile's own number counts from `gridOrigin`, never from the map's corner. The pull request that raises `map.frame` raises `KERNEL_VERSION` too.
- **Proved by:** on a made map five rows taller the old logs were refused ("That is further than a walk goes in that time.") and now play; the shipped map is laid out byte for byte as before (run 51957052274); a server rolled back under a newer kernel's state answers 503 and changes nothing (run 51961171224).
- **What a builder owes, what is left as it was, the known gap:** `docs/team/MAP_FRAMES.md`.
- **Retry when:** a redrawn map's old logs are worth keeping, or a map moves by less than whole tiles.
- Model: Claude Opus 5.6. Link: the pull request of `fix/logs-cross-a-map-shift`, on #2137.
