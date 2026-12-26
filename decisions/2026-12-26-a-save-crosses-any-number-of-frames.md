## 2026-12-26 ✅ A save crosses any number of map frames, in order

- **Rule:** a change that raises `map.frame` moves today's step into `map.earlier`, with that frame's own size and, for a `remap`, its own slots; a save takes every step it has missed, in order. No old frame is ever dropped, and `pnpm check` refuses a map with one missing.
- **Retry when:** the list grows so long that loading a save is felt; then the oldest steps are joined into one. Models: Codex wrote it, Claude Opus 5.6 reviewed it. PR #2137. Record: ruling:2026-12-26:659d1f80e6.
