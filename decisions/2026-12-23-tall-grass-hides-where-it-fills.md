## 2026-12-23 ✅ Tall grass hides a leg only where it fills the place before the foot (fix desk #40)

- **Found (proven):** at tile 14,10 two lone tall threads by the foot cut a leg 9 px up; at 14,12 one thread cut both feet 9 to 12 px up. Bare ground lay under it: a column took the middle height of the threads beside it, however few.
- **What:** `grassBefore` is the share of the 8 rows over the feet filled by threads rooted there or before them, counted less toward the sides and the far row. A tall thread cuts by its height times that share, from 0.1 (nothing) to 0.3 (all).
- **Tried:** a hard count of the same px: a leg's cut jumped 3 px or more on 58 of 8000 one px steps aside (develop 14). Counted softly: 6; up and down 98 of 4000 (develop 227).
- **Result:** no cut at the two tiles. Fields of tall grass still hide 11 px in the middle (p10 7, was 8). Short grass and creatures are unchanged.
- **Retry when:** a leg flickers along a field's rim. Model: Claude Opus 5.6.
