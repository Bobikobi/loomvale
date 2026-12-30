## 2026-12-30 ✅ A fire is laid by hand: a pile of logs, then a light

- **Rule.** The player's own fire is made of logs laid one by one on one tile and lit by a separate act (`lay`, `unlay`, `light`; kernel 0.73). In the camp's ring the same acts end in `build` of `core/campfire`.
- **One pile.** A log for the pile's tile or one next to it joins it; anywhere else is refused, and the logs can be taken back until they are lit.
- **Weather is no condition** (G48), and two logs start a fire that burns one log's time, as `kindle` does. `kindle` stays, so logged games replay.
- **Retry when:** a player reads two logs burning for one as a fault, or a second pile is asked for.
- Model: Claude Opus 5.6. The ground rule: `kernel/src/own-fire.ts`.
