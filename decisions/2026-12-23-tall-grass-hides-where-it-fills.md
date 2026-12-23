## 2026-12-23 ✅ Tall grass hides a leg only where it fills the place before the foot (fix desk #40)

- **Found (proven):** at tile 14,10 two lone tall threads by the foot cut a leg 9 px up; at 14,12 one cut both feet. Bare ground lay under it: a column took the middle height of the threads beside it, however few.
- **What:** a tall thread cuts by its height times `grassBefore`, the share of the 8 rows over the feet that threads rooted there or before them fill: 0.1 nothing, 0.3 all. Threads count less toward the sides and the far row.
- **Tried:** a hard count: the cut jumped 3 px or more on 58 of 8000 one px steps aside (develop 14). Softly: 6.
- **Result:** no cut at the two tiles; fields still hide 11 px in the middle (p10 7, was 8). Short grass and creatures are unchanged.
- **Retry when:** a leg flickers along a field's rim. Model: Claude Opus 5.6.
