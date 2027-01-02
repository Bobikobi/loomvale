## 2026-12-26 ✅ A change of level alone refuses no jump from standing

- What was wrong: the jump key did nothing in front of bare paving at the foot of a step up (by 2027-01-02: 36,14 and 38,15, seven presses on a 16 px grid). The landing ahead had to be a place one could walk to, a walk is stopped by a level, and the hop to the tile's middle, the way up, had something drawn on it.
- Now: when there is no place she could walk to, and the middle is drawn on or a foot reaches it, `hopLanding` takes a place straight ahead that only the level parts from her (G68). A wall, water, a drawn thing's foot and a climb of two levels still refuse, and she lands in no line. Down, the kernel's rule stands as it was: any height, with its harm.
- Refused jumps with free ground ahead, the whole valley: 427 before, 419 after; with nothing drawn on the way: 7 before, 0 after. On an 8 px grid, four ways: 102 refused presses now land, and 155 that put her on a middle a foot reaches now put her straight ahead on her own line; nothing else lands elsewhere.
- Retry when: the walk itself gets a way up a level without a crossing.
- Model: Claude Opus 5.6; ported to the tree of 2027-01-02 by Claude Sonnet 5.6.
