## 2026-12-23 ✅ A `Code review:` line that reports no review is a missing line (extends 2026-12-23, form faults are notices)

**Seen:** the check read the form of the line and not its outcome, so `Code review: medium #n - not run` passed as a review. Of 316 such lines in the last 400 pull requests none said so; the gap was open, not yet used.
**Chosen:** a line in the form whose outcome begins with "not run", "not done", "skipped", "pending", "n/a", "TBD" or "to be run" fails like a missing line. Only the start is read: 20 of the 316 mention something skipped or not run further on, as part of a real outcome, and pass.
**Retry when:** an honest outcome is refused by its first words. Model: Claude Fable 5.2. Link: this pull request.
