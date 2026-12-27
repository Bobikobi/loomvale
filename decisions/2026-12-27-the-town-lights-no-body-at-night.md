## 2026-12-27 ✅ In the town the night pool lights only small still things; a walking body takes its light back over three tiles outside it (public #1204)

In the town a figure takes 0.32 of the lamp's light under it, by a tint (the whole of it read half again too bright). Houses, stalls and the fire's bowl take the ground's light and throw no lamp shadow. Posts, signs and crates stay lit.

- **Why:** the town at night read main p90 22.5 ms, card 20.0; no body lit 11.3 and 10.4 (one run).
- **Tried:** the houses' shadow in the old plane lay darker than the night on the ground.
- **By the body's own place:** a switch on where she stands would change every house as she crosses.
- **Held by:** `game/test/town-bodies.test.ts`, `pnpm ground:check`. **Lever:** `hold=townbodies` lights them all.
- **Retry when:** the town's bodies cost under 2 ms. Model: Claude Opus 5.6.
