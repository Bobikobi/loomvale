## 2026-12-25 ⏸ The unit the player stands in first in the queue of alpha reads: no gain on a waking, it is first there already

- **Seen:** the see-through window counts a piece only once its unit's alpha is read. Put by a script at tile 25,15 right after waking, the player waited 8.0 to 8.8 s on develop and 5.3 to 6.1 s with this change (3 wakings a side).
- **But:** the stream brings the standing unit first (`wanted`), so on a waking its read is first without this change: 1.2 to 2.6 s in the three wake pockets, all in one unit. Only somebody moved far within the first 8 s gains.
- **Retry when:** a player can enter the land far from the unit that was brought first.
- Model: Opus 5.6. Public #1204, #2107.
