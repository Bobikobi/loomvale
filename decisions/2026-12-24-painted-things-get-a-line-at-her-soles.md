## 2026-12-24 ✅ A solid thing painted into the ground gets a line of its own, 12 px above its ground

- What was wrong: the well's ring, its barrel and other things (logs, planks, a post, terrace walls) are painted into the ground, their pieces are empty, and nothing stopped a body there.
- The rule: the feet that stop are drawn 12 px above her soles, so the line lies 12 px above the thing's ground. A row of stones one course high is stepped over. The sliding test judges a run past a line's end too.
- The stone ring at the ruins is shut all round, and tile 22,10 behind it until the arch opens. **Three routes planned in `map.json` and not walked yet (`core/old-road`, `core/maru-round-west`, `core/smuggler-way`) pass 22,11, inside the ring: whoever builds them moves that point.**
- Evidence: `well-yard.test.ts`, `painted-slant.test.ts`.
- Retry when: the walker stops the soles themselves.
- Model: Claude Opus 5.6.
