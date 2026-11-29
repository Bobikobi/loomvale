# Privacy findings: where the code and the law disagree

For the manager. Found by the privacy keeper from the code on `develop` (`d89b4a1e`) and the law lines in [LAW_MAP.md](LAW_MAP.md), 2026-11-29. Public tracker: #995. **The keeper changes no product code**: each finding says who decides. Sizes are estimates of the work to close it: small (a sentence or a few lines), medium (a design choice plus code), large (a feature).

Rows are in [DATA_INVENTORY.md](DATA_INVENTORY.md); law lines in [LAW_MAP.md](LAW_MAP.md).

| Id | What | Inventory rows | Law lines | Size | Who decides | Status |
|---|---|---|---|---|---|---|
| F1 | The feedback panel tells the sender that nothing about them is kept, but the message becomes a permanent **public** GitHub issue in the project's repository. The panel does not say it is public. | IN-1 | IL-3 (notice), US-4 (a statement the code does not follow) | small | the manager; a sentence in the panel | already the fix desk's task 5 (v0.1.16) |
| F2 | Reports (up to 240 characters of free text per record) have no expiry; the list is capped at 50 per record but nothing ages out. | CT-3 | IL-4, US-1 (a published retention policy from 22 Apr 2026) | small | the manager: pick an expiry (for example 90 days) and a sweep | open |
| F3 | After an account on the game server is erased, the action log and the gold ledger stay under its id, the first action of a character carries the character's name, and the nightly backups hold erased accounts for 14 days. (Confirmed by `server/test/signin-db.test.ts:218`.) | SV-1, SV-7, SV-11 | IL-5, EU-3 (erasure, if the GDPR applies) | medium | the owner: delete, or pseudonymise (drop the name from the first action), or keep with a stated reason; lawyer list 6 | open; the page may not promise erasure until ruled |
| F4 | `deleteAccount` on the developers' sign-in deletes only the session used for the call. Other sessions of the same person stay in the store until they expire (up to 30 days), but resolve to no user. | DV-2, DV-9 | IL-5 | small | the builder of `web/src/dev/auth.ts` | open |
| F5 | The staging web server's log of `/auth/` requests (address, browser) is kept as the host's log rotation keeps it; the repository sets no figure. Vercel's own log and analytics retention depends on the plan (1 hour or 1 day for runtime logs; 1 month or 12 for analytics reports); the plan is not known to the keeper. | SV-12, HS-1, HS-2 | IL-3, US-1 | small | the manager: tell the plan and set a retention for nginx | open |
| F6 | The team's block in #997 "outlives the account". What exactly it stores (the account id, the display name?) is read when #997 lands. | DV-8 | IL-5 | to be read | the builder of #997 and the manager | waits on #997 |
| F7 | There is no written security procedure, database definition document or incident log. The Data Security Regulations ask for them of every database that is not "managed by an individual" (basic level), and COPPA (2025 amendment, compliance 22 Apr 2026) asks for a written security programme. | all DV, CT-3, SV rows | IL-6, US-1 | medium (documents, not code) | the owner, with a lawyer (lawyer list 1) | open |
| F8 | `/privacy/` and `/terms/` are not live, and Google keeps the sign-in's consent screen in Testing until the site links a privacy policy. No live flow today carries the notice the Israeli law (s.11) asks for. | all LIVE rows | IL-3, PL-1 | small (the page exists on dev-social's branch) | dev-social's PR (`feat/dev-privacy`); the keeper extends it after it lands | waits on that PR |

## What is not a finding

- The demo's local storage (LC-1 to LC-6, LC-8) leaves the device nowhere: inside the cookie rule (LAW_MAP EP-1).
- Vercel Web Analytics sets no cookie (per Vercel's docs). Whether it needs a notice and an objection route is a lawyer question (LAW_MAP EP-2), not a code gap.
- The dev area stores no email address.
