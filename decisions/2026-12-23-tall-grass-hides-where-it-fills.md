## 2026-12-23 ✅ Tall grass hides a leg only where it fills the place before the foot (fix desk #40)

- **Found (proven):** at tile 14,10 two lone tall threads by the foot cut a leg 9 px up; at 14,12 one thread cut both feet 9 to 12 px up. Bare ground lay under the cut: a column took the middle height of the threads beside it, however few.
- **What:** `grassBefore` is the share of the 8 rows over the feet that threads rooted at or before them fill. A tall thread cuts by its height times that share, from 0.08 (nothing) to 0.2 (all).
- **Result:** the two tiles fill 0.09 and 0.05: no cut. Tall fields fill 0.23 or more on 19 spots of 20 and hide 8, 11, 13 px (p10, p50, p90), as before. Short grass and creatures are unchanged.
- **Retry when:** a leg flickers along a field's rim. Model: Claude Opus 5.6.
