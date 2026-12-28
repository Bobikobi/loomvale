## 2026-12-28 ✅ The held lamp lights the woods' lying stones on a wider falloff, so a heap comes up over a tile of walking

- **Rule:** a rubble stone of the woods sheet takes the held lantern's light straight from the lamp's centre to its edge; the ground, the figure, the trees and the standing lamps keep their curve. The reach does not change.
- **Why:** the lamp's own curve gives 80 of its 100 parts within 6.8 world px, so walking up to a heap of stones took it from dark to lit in a third of a second and read as a light switched on (measured on the night film of the quarry's arch, 30 to 92 in brightness).
- **Result:** the same 80 parts are spread over 12.6 world px (`game/test/pool-turned-light.test.ts`, in both directions and held mid-step).
- **Price:** no texel, probe, pass or fill more; two small tables of 4 KB in all.
- **Retry when:** a heap still jumps on a walk: then it is the turn of its fill (`STEADY_WAIT`), not the falloff.
- Model: gpt-6.2-sol (Codex), reviewed by claude-opus-5-6.
