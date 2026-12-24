## 2026-12-23 ✅ A wolf's bite plays the hit clip on the player's body (fix desk #40)

- **What:** each `hurt` from a predator starts the race's `hit` clip once, the way the player faces, on the tick the jaws shut. The tint, the shake and the 2 px flinch stay. The kernel is untouched.
- **Never holds the player:** a step or a turn ends it on that frame, and a body on the move keeps its walk or run.
- **Gives way:** a strike, a throw, a jump and the last bite's clip play on; an idle clip is replaced; work goes on under it and its swing comes back in step.
- **No clip:** reduced motion, another look or a full clothing set (the sheets are the base figure's), a large stone overhead.
- **Not done:** `hit_behind` (only the human has it); the 3D door has no hurt clip, so it waits.
- **Retry when:** all races have `hit_behind`, or a running body gets a hit of its own. Model: Claude Opus 5.6.
