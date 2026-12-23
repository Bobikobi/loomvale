## 2026-12-22 ✅ A picks manifest line keeps how it was drawn in the private record
**The rule:** a line of `tools/kit-gen/*.manifest.jsonl` says what was picked, by whom and when; its `prompt`, `seed` and `note` are in `jobs/picks.jsonl` of the private repo. Lines and their numbers stay, so `kit.json` does not change.
**How:** `pnpm art:pick` writes both halves, `pnpm art:picks move` splits lines added by hand, `pnpm check` refuses a new line with one of the three. The line names its row by a random id (`record`), so a renumbering merge or an edit loses nothing.
**Cost:** without the private repo `kit:gen` draws a picked entry from a new seed, and says so. The old lines are split in a later pull request.
**Retry when:** a contributor without the private repo has to redraw a picked entry exactly.
**Model:** Opus 5.6. Code: `tools/src/art/picks-home.ts`.
