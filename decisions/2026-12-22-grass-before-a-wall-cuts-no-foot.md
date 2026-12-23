## 2026-12-22 ✅ Grass that stands in front of a wall or a tree cuts a leg no higher than its ground (fix desk #40)

- **Found:** at tile 20,8 a leg ended at the knee. Three threads before the low wall cut the feet's mask over row 518, where stone lay behind.
- **What:** `PaintedThreads.edge` cuts the walker beside such a thread no higher than the piece's ground row or the short grass's cut, also between two tufts at a post's sides. Open meadow and creatures are unchanged.
- **Tried:** the ground row alone: the shin ended flat. No cut there: before a house one foot stood on the grass, the other in it (14.38,3.92). A wall's strips counted: the cut jumped at 27.5,3.7 as they went.
- **Retry when:** a foot by a wall reads as cut or pasted. Model: Claude Opus 5.6. PR #1821.
