## 2026-12-23 ✅ A gait's lowest foot stands within 2 art px of the standing foot, in every view (fix desk #40)

- **Found:** the man dropped about 13 art px at every stop. His jog and slow walk sheets (six) named their sole (row 118) as the ground point; every other sheet of the body names a row over the feet (99 to 101), so in motion he was drawn higher than he stands.
- **What:** the six name 99 (front) and 100 (side, back), the rows nearest to the idle's feet at each sheet's own fit. Drawings, stride and pace are untouched.
- **Check:** `tools/test/gait-stands-where-it-stops.test.ts`: every race, gait and view, the lowest foot against every take of the idle, as the painted land draws them. The bar is the look seat's.
- **Retry when:** new gait sheets come in: the check reads them by itself.
- Model: Claude Opus 5.6.
