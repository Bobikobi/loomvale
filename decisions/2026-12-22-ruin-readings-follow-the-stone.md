## 2026-12-22 ✅ Four ruins are read again where their stone ends higher than one row; no rule by column (fix desk #40)

- **Found:** at tile 20,8 the low temple wall was drawn over a body standing before it: weeds hanging 12 px below the stone were read as its base. Two slanting heaps and the well's back had one row too far south.
- **Tried:** each column's own lowest pixel as its ground, in 4 px steps: 113 bad spots to 32, 79 more images, and 20,8 stayed wrong, for weeds are drawn pixels too.
- **What:** the four readings in `valley-v1.stand.json`, by eye: 15 more images, no code. Where a walk can put her: 24 bad spots to 7, none new; in the well's hole the back wall no longer hides her.
- **Counting:** the 113 above took her drawn feet for the body's row, 13 px higher, and left out the cap beside a block's foot (`sortPlayer`): most of those spots cannot be reached. The 7 left are held by that cap, not by a reading.
- **Retry the rule when:** many unread pieces show this at once. Model: Claude Opus 5.6.
