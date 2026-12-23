## 2026-12-23 ✅ A built fire's ring is lit as a body from the hour its light falls, not from 19:18 (fix desk #40)

- **Found:** the camp fire's grey stones stood almost pure white at 18:30 and right at 19:30. A fire lights the ground from 16:30, but its own ring became a body of the pool only once the night's strength passed 0.15, at 19:18. In between the pool lifted the stones as ground, on top of their drawn colour.
- **Chosen:** the ring is a body of the pool for as long as a fire's light has its hour (`GATES.fire`, 16:30 to 07:30), the camp's fire and a map fire that shows its own sprite. The flame loop's copy over the pool keeps the night's hour.
- **Held by:** `game/test/pools-at-dusk.test.ts`.
- **Retry when:** `GATES.fire` moves, or a flame loop, the unbuilt fire's mark or a lamp post reads washed out before 19:18: they still wait for the night's strength.
- Model: Claude Opus 5.6.
