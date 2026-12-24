## 2026-12-25 ✅ The jump keeps her run: from a walk or a run she leaves from where her body is, at her own speed, and lands where the arc ends (kernel 0.66.0)

- **Rule:** a jump pressed on the move takes the speed and the way of her last walked frame, in any of eight directions, and she walks on in the frame she lands with the key still held. Where the whole flight has no ground, water one tile wide lengthens it to the far bank and anything else shortens it at the same speed. From standing nothing changes.
- **The kernel:** `flightRule` (`kernel/src/jump.ts`) takes a landing up to two tiles off on each axis when it is one jump of `jumpRule` and steps she could have walked, so no tile is reached that a one-tile jump and a walk did not reach. Walls, trees, two tiles of water and the climb of one level hold (G68, G33).
- **The first minute:** `jump.first_minute_ms` is gone, no reason for it was written. From all three wakes, every mend made, a jumping player still does not reach the map's edge (G71, `tools/test/mapplan.test.ts`).
- **Numbers, `game/test/jump-run.test.ts`, eight ways at 60 frames a second:** before, 45 % of her run in the slowest frame and a shift of 7.7 frames' step in the largest (14.2 from a walk); after, 100 % and 1.0.
- **The server** charges a jump as a run (`paceOf`): at a walk's price a jump on the run could be refused.
- **Open:** with an account she still waits for the server's answer before she leaves the ground. The drawn jump has the side alone; the other sides hold the nearest one.
- **Retry when:** the run's pace or `jump.air_ms` changes: `FLIGHT_TILES` is what her fastest pace covers in the air. Model: Claude Opus 5.6.
