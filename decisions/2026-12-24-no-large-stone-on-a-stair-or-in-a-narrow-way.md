## 2026-12-24 ✅ A loose large stone lies neither on a stair nor in a way three tiles wide or less

**What.** A large stone blocks no path, so a figure walks up onto it: on a stair or a narrow way it reads as standing on a rock. The stone on 23,22 moved to 29,22 and the one on 7,28 to 3,27. `pnpm check` names any other with a `!` line (`tools/src/stone-place.ts`): a warning, not a refusal. Narrow means at least three tiles long, so a gap between two lone things does not count.

**Retry when:** large stones block a path, or a map needs one in a narrow place. Record: public #2037. Model: claude-sonnet-5-6.
