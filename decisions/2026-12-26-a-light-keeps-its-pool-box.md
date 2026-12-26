## 2026-12-26 ✅ A light of the night pool keeps its own box while other lights come into view and leave it

- What was wrong: the scene lists only the lights whose pools reach the view, and a light's box was kept by its place in that list. A lamp that left moved every light after it, and all their boxes were filled again in one frame.
- Counted on a walk through the town at 21:00 (21 crossings): 128 boxes filled, 15 in the worst frame. Now 13, at most 2 a frame.
- Now: the boxes are put in the order of the frame's lights. A steady box is also compared once with each new field of the land: until now only a shift of the list brought a late wall into it.
- **Retry when:** a light may move and be no light she holds. Model: Claude Opus 5.6. Test: `/game/test/pool-box-by-light.test.ts`.
