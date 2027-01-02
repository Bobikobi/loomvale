## 2027-01-02 ❌ A standing jump up a level where the middle is drawn on does not fit the drawn ground

- Tried (#2122, #2365): letting a jump from standing pass a change of level, to reach 36,14 from 2344,1016, 38,15 from 2392,1016 and from 2408,1016, and 4,9 from 296,648.
- Result: all four stay refused on the ground the player meets; over a grid of the valley no jump up is gained, only 18 presses near one spot, each going a level down.
- Why (proven): the level check is not what refuses; the body's drawn ground (#2207) refuses her feet across the middle of each of the four tiles along her line.
- Retry when: the drawn ground under those four tiles changes.
- Model: Claude Sonnet 5.6. Link: #2365 (closed, branch `port/2122-jump-up-a-level`).
