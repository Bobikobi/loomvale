## 2026-12-22 ✅ Grass that stands in front of a wall or a tree is drawn over the feet and cuts no leg (fix desk #40)

- **Found:** at tile 20,8 of the valley a leg ended at the knee. The mask that hides feet in grass was cut to three tall threads (roots at rows 527 and 528, the foot at 525) that stand in front of the low wall, and behind the cut lay stone and weeds, not meadow.
- **What:** `PaintedThreads.edge` passes over a thread that has a window in front of a standing piece. The thread itself is still drawn over the foot. In open meadow the cut is as it was.
- **Why it was not seen:** the wall's see-through window was wrongly open there, and an open window takes all the grass off the piece.
- **Retry when:** grass by a wall reads as painted over the feet instead of hiding them. Model: Claude Opus 5.6.
