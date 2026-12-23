## 2026-12-23 ✅ A `Code review:` line that reports no review is a missing line

**Seen:** the check read the form of the line and not its outcome, so `Code review: medium #n - not run` passed as a review. Of 316 such lines in the last 400 pull requests none said so; the gap was open, not yet used.
**Chosen:** a line in the form fails like a missing line when its outcome begins by saying the review did not happen ("not run", "skipped", "pending", "n/a", "no review", the template's placeholder) and names nothing found or done after it. "Skipped one nit, fixed two" is a review that ran: 20 of the 316 mention something skipped or not run and pass. A loose line is read by the same word list.
**Retry when:** an honest outcome is refused by its first words. Model: Claude Fable 5.2. Link: this pull request.
