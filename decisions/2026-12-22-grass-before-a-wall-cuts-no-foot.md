## 2026-12-22 ✅ Grass that stands in front of a wall or a tree cuts no leg (fix desk #40)

- **Found:** at tile 20,8 of the valley a leg ended at the knee. Three threads in front of the low wall (roots at rows 527 and 528, the foot at 525) cut the feet's mask, and behind lay stone.
- **What:** `PaintedThreads.edge` leaves the walker uncut beside such a thread, also between two tufts at a post's sides. Threads from the foot row down stay drawn over the foot. Open meadow is unchanged.
- **Tried:** the same for creatures: a whole paw stood on the grass, so they are cut as before. And for a wall's strips: the cut jumped at 27.5,3.7 as they went, so they do not count.
- **Retry when:** grass by a wall reads as painted over the feet. Model: Claude Opus 5.6.
