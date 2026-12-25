## 2026-12-25 ✅ Work pressed on the move shows its clip: an action that holds her feet keeps the clip it started
- **What was wrong:** a lift, a small stone picked up, a throw, a gather and a chop pressed out of a walk or a run showed no clip for that action or that unit of work. The clip starts when the action is answered, while the body still counts as walking from the last frame, and `drawClip` gives a walking body to the walk. The live version (5548c6127) has it too.
- **The rule:** `drawClip` stops a clip for a walking body only while her feet are free. She is held while the kernel says she is busy, except in what is left of a jump she has landed from (`feetHeld`).
- **Test:** `game/test/clip-from-walk.test.ts`: the five actions, from a walk and a run, the key held and let go. All 20 fail without the rule; the 5 from standing pass with and without it.
- **Not chosen:** marking the body as standing when the clip starts, as the jump does (#2085): the next frame's walk then sees no stop and does not redraw her on her feet.
- **Retry when:** an action is made that she may walk through and that has a clip. **Model:** Claude Opus 5.6. **Link:** found by the review of #2085.
