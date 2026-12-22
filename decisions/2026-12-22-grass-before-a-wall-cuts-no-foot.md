## 2026-12-22 ✅ Grass that stands in front of a wall or a tree cuts no leg (fix desk #40)

- **Found:** at tile 20,8 of the valley a leg ended at the knee. Three tall threads in front of the low wall (roots at rows 527 and 528, the foot at 525) cut the feet's grass mask, and behind the cut lay stone, not meadow.
- **What:** `PaintedThreads.edge` leaves the walker uncut in the columns beside such a thread, also between two tufts at a post's sides. Threads from the foot row down are still drawn over the foot. Open meadow is as it was.
- **Tried:** the same for creatures: no grass is drawn over their feet, so a whole paw stood on top of it. They are cut as before.
- **Retry when:** grass by a wall reads as painted over the feet. Model: Claude Opus 5.6.
