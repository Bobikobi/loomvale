## 2026-12-27 ✅ A walk under a heavy object is judged at the pace the game gives it, and says what made it heavy

`pnpm clip:gate` knows the body `figure-carry`: a figure's walk with an object held in both hands. Its pace is `load.heavy_step_ms` of `content/core/params.json`, read each time, and the meta owes `load`: the object, the whole weight and the might of the take.

- **Why:** the game slows a figure under a large stone to 492 ms a tile, the gate held every figure to the light walk's 364, so a true film of the carry failed on `pace` and `ground-speed` and only a film of a pace nobody sees could pass.
- **Why the load is asked:** without it any slow walk could take the name. The line fails when the object is not one for both hands, when the weight is under the object's own, when the might is enough to walk on, and when it is too little to lift that much (`loadBand` and `loadMax` in `kernel/src/load.ts`, with the race's share of the weight).
- **Not covered (known):** a steady load (`walk_step_ms`) has no body in the gate, and a bag that raises the limit is not counted in `load`.
- **Retry when:** a second thing slows a figure in both hands, or the kernel changes how a load sets the pace. Model: Claude Opus 5.6.
