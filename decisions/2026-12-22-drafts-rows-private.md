## 2026-12-22 ✅ A new draft's row goes to the private record repo; the public drafts index is closed and still read

**The rule:** `kit:gen` and `art:drafts` write a draft's row, and every later fact about it, to `drafts/drafts.jsonl` in the record repo. `tools/kit-gen/drafts.jsonl` takes no new row and both are read as one index. A draft in the game keeps a short public row in `tools/kit-gen/in-game.jsonl`.
**Moving over:** a branch with rows of its own runs `pnpm art:drafts move`; the public file is given back only when every row was read back. With no record on the machine the rows stay in `.scratch/art-drafts/index.jsonl`.
**Proven:** `tools/test/drafts-home.test.ts`; `pnpm check` refuses a new public row.
**Retry when:** a save of the record holds a draw up. **Record:** chat:2026-12-22:cd9292c49a. **Model:** Claude Opus 5.6.
