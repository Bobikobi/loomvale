## 2026-12-23 ✅ A gait's lowest foot stands within 2 art px of the standing foot, in every view (fix desk #40)

- **Found:** the man dropped about 13 art px at every stop. His jog and slow walk sheets (six) named their sole (row 118) as the ground point; his idle, run and sneak name a row over the feet (99 to 101), so in motion he was drawn higher than he stands.
- **What:** the six name 99 (front) and 100 (side, back), the rows nearest to the idle's feet at each sheet's own fit..
- **Check:** `tools/test/gait-stands-where-it-stops.test.ts`: every race, gait and view, the lowest foot against every take of the idle, as the painted land draws them.
- **Retry when:** new gait sheets come in: the check reads them by itself.
- **Left:** his front action, push and carry sheets stand 2.8 px higher than the front idle; not in this change.
- Model: Claude Opus 5.6. PR #1897.
