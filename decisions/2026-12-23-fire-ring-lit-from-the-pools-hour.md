## 2026-12-23 ✅ A built fire's ring is lit as a body from the hour its light falls, not from 19:18 (fix desk #40)

- **Found:** the camp fire's grey stones stood almost white at 18:30. A fire lights the ground from 16:30, but its ring became a body of the pool only at 19:18; in between the pool lifted it as ground, over its drawn colour.
- **Chosen:** the ring is a body of the pool through `GATES.fire` (16:30 to 07:30). The flame loop's copy keeps the night's hour.
- **The flame:** its pixels (the emissive mask) show as drawn. They were lifted from the whole sun's light, twice the flat ground's at dusk, and held by the knee, so they went dull; now from the flat ground's light under the rain's wash, with no knee.
- **Held by:** `game/test/pools-at-dusk.test.ts`, `game/test/pool-casters.test.ts`, `game/src/gpu-parity.ts`.
- **Retry when:** `GATES.fire` moves, or a flame loop, the unbuilt fire's mark or a lamp post reads washed out before 19:18.
- Model: Claude Opus 5.6.
