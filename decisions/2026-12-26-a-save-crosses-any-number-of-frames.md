## 2026-12-26 ✅ A save crosses any number of map frames, in order

A later map keeps the ordered steps through its older frames; adapting a save composes every step after that save's frame and carries each saved tile once into today's frame.
Why: browsers hold saves nobody can see, so no old frame is ever dropped. Before this, a save two frames behind got only the last step and landed on wrong ground.
What it asks: a change that raises `map.frame` moves today's step into `map.earlier`, with that frame's own size and, for a `remap`, its own slots. `pnpm check` refuses a map with a frame missing.
Retry when: the list grows so long that loading a save is felt; then the oldest steps are joined into one.
Model: Codex wrote it, Claude Opus 5.6 reviewed it. Tests: see the pull request.
