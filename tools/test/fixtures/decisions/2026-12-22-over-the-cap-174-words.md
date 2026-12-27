## 2026-12-22 ✅ Grass that stands in front of a wall or a tree is drawn over the feet and cuts no leg (fix desk #40)

- **Found:** at tile 20,8 of the valley a leg ended at the knee. The mask that hides feet in grass was cut to three tall threads (roots at rows 527 and 528, the foot at 525) that stand in front of the low wall, and behind the cut lay stone and weeds, not meadow.
- **What:** `PaintedThreads.edge` leaves the walker uncut in the columns beside a thread that stands in front of a standing piece, also between two tufts at a post's sides. Such a thread rooted from the foot row down is still drawn over the foot. In open meadow the cut is as it was, and so is a creature's everywhere: no grass is drawn over its feet, so an uncut paw would stand on top of the grass.
- **Why it was not seen:** the wall's see-through window was wrongly open there, and an open window takes all the grass off the piece.
- **Retry when:** grass by a wall reads as painted over the feet instead of hiding them. Model: Claude Opus 5.6.
