## 2026-12-22 ✅ Four ruins are read again where their stone ends higher than one row; no rule by column (fix desk #40)

- **Found:** at tile 20,8 the low temple wall was drawn over a body before it: weeds 12 px below the stone were read as its base. Two slanting heaps and the well's back had one row too far south.
- **Tried:** each column's lowest pixel as its ground: 79 more images, and 20,8 stayed wrong, for weeds are drawn pixels too.
- **What:** four readings in `valley-v1.stand.json`, by eye: 15 more images, no code. Bad spots a walk can reach: 24 to 7, none new. The 7 are held by her depth's cap beside a block's foot (`sortPlayer`).
- **Counting:** her drawn feet are 13 px under the body's row, and many spots are shut by blocks: count only where a walk can stand.
- **Retry the rule when:** many unread pieces show this at once. Model: Claude Opus 5.6.
