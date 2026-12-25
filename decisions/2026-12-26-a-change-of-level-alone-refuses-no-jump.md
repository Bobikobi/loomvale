## 2026-12-26 ✅ A change of level alone refuses no jump from standing

- What was wrong: on five places of the valley the jump key did nothing in front of bare paving (tiles 36,9, 38,10 twice, 24,22 twice). The landing ahead had to be a place one could walk to, and a walk is stopped by a level; the hop to the tile's middle was the way up, and there something is drawn.
- Proof of the cause: with the tile aimed at one level lower, none of the five is refused.
- Now: when there is no place she could walk to, and the middle is drawn on or a foot reaches it, `hopLanding` takes a place straight ahead that only the level parts from her (G68). A wall, water, a drawn thing's foot and a climb of two levels still refuse, and she lands in no line. Down, the kernel's rule stands as it was: any height, with its harm.
- Refused jumps with free ground ahead: 216 before, 211 after; the five are the ones that went, and none of the rest moved.
- Retry when: the walk itself gets a way up a level without a crossing.
- Model: Claude Opus 5.6.
