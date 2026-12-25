## 2026-12-22 ✅ A new decision is a file of its own in `decisions/`; the release folds the files into `DECISIONS.md`

**Seen:** GitHub ignores `merge=union`, so each landing put every other pull request with an entry into conflict, and a conflicting one gets no CI. On 22.12, 26 open pull requests touched the log; #1667 turned ten into conflicts.
**Chosen:** one entry is `decisions/YYYY-MM-DD-<slug>.md`, its text the entry itself. `pnpm decisions:fold` runs in the release's prep pull request: by date, then first commit, byte for byte. No old entry moves.
**Not chosen:** an index file (the same conflict again); a bot that pushes to develop.
**Until 2026-12-29** an entry at the end of `DECISIONS.md` is a warning, then an error (`LOG_APPEND_REFUSED_FROM`): move the date if the release moves.
**Retry when:** the folder holds more entries than a reader can scan between two releases. Model: Claude Opus 5.6. Link: this pull request.
