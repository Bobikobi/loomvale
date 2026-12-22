## 2026-12-22 ✅ A picks manifest line keeps how it was drawn in the private record
**The rule:** a line of `tools/kit-gen/*.manifest.jsonl` says what was picked, by whom and when; its `prompt`, `seed` and `note` are in `jobs/picks.jsonl` of the private repo. Lines and their numbers stay, so `kit.json` does not change.
**How:** `pnpm art:pick` writes both halves, `pnpm art:picks move` splits lines added by hand, `pnpm check` refuses a new line with one of the three. A row finds its line by the line's public text, so a merge that renumbers lines keeps it.
**Cost:** without the private repo `kit:gen` draws a picked entry from a new seed, and says so. The old lines are split in a later pull request.
**Retry when:** two lines with the same public text are renumbered in one merge: their seeds are not guessed.
**Model:** Opus 5.6. Code: `tools/src/art/picks-home.ts`.
