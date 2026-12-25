## 2026-12-23 ✅ A `Security review:` line that reports no review is a missing line too

**Seen:** the security line was refused only when it began with "n/a", "none", "skipped" or "not needed", so `Security review: not run yet, later` passed a change under `server/src`.
**Chosen:** the line is also read by the function that reads the code review's outcome: it begins by saying no review happened and names nothing found or done. A real outcome that only mentions such words ("not run as root: the job drops to the runner user") passes: "as" starts a reason only before a word that points at the change.
**Retry when:** an honest security outcome is refused by its first words. Model: Claude Fable 5.2. Link: this pull request.
