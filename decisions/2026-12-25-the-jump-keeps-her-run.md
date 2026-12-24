## 2026-12-25 ✅ The jump keeps her run: from a walk or a run she leaves from where her body is, at her own speed, and lands where the arc ends (kernel 0.66.0)

- **Rule:** a jump pressed on the move keeps the speed and the way of her last walked frame, any of eight, and she walks on if the key is still held. Water one tile wide lengthens the flight, anything else in the way shortens it, never the speed. From standing nothing changes.
- **The kernel:** `flightRule` takes a landing up to two tiles off when it is one jump of `jumpRule` and steps she could have walked, so no new ground is reached (G71). A flight of two tiles is heard and paid as a run. `jump.first_minute_ms` is gone: no reason for it was written.
- **Numbers, `game/test/jump-run.test.ts`, eight ways at 60 frames a second:** before, 45 % of her run in the slowest frame and 7.7 frames' step in the largest; after, 100 % and 1.0.
- **Retry when:** the run's pace or `jump.air_ms` changes (`FLIGHT_TILES` is what her fastest pace covers in the air), or the jump is drawn for more sides than one. PR #2058. Model: Claude Opus 5.6.
