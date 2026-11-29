# The strip rule: player text in the developers' feed

For `DV-10` in [DATA_INVENTORY.md](DATA_INVENTORY.md) (owner, 29.11, #727): player reports are shown in the developers' feed, **text only, personal data stripped, never the reporter**. This is the rule the feed code has to follow before it is built. The keeper's skill checks a pull request that touches the feed against it ([skill](../../.claude/skills/privacy-keeper/SKILL.md)). Public tracker: #995. Written 2026-11-29. The skill and `LAW_MAP.md` named here land in the next privacy pull request; until then those links are dead.

## Why a rule is needed

A box that takes free text takes anything people choose to type: a name, an e-mail, a phone number, a school, an age. A computer cannot find every name, so a strip cannot make the text anonymous; it can only remove what a pattern can see. The law then asks for three things around it (sources and dates are in [LAW_MAP.md](LAW_MAP.md)):

1. **Tell the writer** where the words go, at the moment of writing (GDPR Art. 13 and 5(1)(a), the Israeli notice at collection, the same idea in COPPA's notice). Today the feedback panel says "nothing about you" and does not say the message becomes a public GitHub issue (finding F1). Showing the text to developers is a second place it goes, so the panel text has to be fixed first.
2. **Use as little as needed** (GDPR Art. 5(1)(c)): the feed gets the words and a few game facts, not the account, the address, the browser or the time to the second.
3. **Let a person take it back** (GDPR Art. 17, the Israeli right to correct or delete): one entry can be removed on request. Children's text is the hard case: under COPPA a child's e-mail or phone typed into a box is personal information the moment we know the writer is under 13.

## The rule (each line can be tested)

**R1. Sources.** Only the in-game feedback and review text (`IN-1`) and the placed-record report (`CT-3`) may feed it. **Never** `IN-4` (the player's own GitHub issue: it carries the reporter's GitHub account, browser string and last 15 actions) and never a server log line.

**R2. Allowed fields, a closed list.** An entry stores exactly: `kind`, the stripped `text`, `rating` (1 to 5), `liked` and `confused` chip ids from the fixed lists, `map` id, `quest` id, `build` tag, the day (date only, no time), and an opaque entry id made at random. Nothing else is stored, and the stored type has no other key. Not stored: caller address (not even hashed), user agent, account id, GitHub login, issue number or link, `tile`, valley `hour`, exact time.

**R3. No link back.** No field, key name, log line or error message ties an entry to the reporter or to the public issue. The limiter key of `IN-2` is never written beside an entry. There is no "reporter" in the feed's data model, so no one can look one up.

**R4. Strip before storing, on the server.** The raw text is never written to the feed's store, not even briefly. Order:
1. Normalise (NFKC), drop zero-width and control characters, so that a hidden character cannot defeat the next steps.
2. Replace with the fixed marker `[removed]` (never an empty string): e-mail addresses; URLs and bare domains; any `@handle`; IPv4 and IPv6 addresses; any run of 6 or more digits once spaces, dashes, dots and brackets are ignored (phones, ids, card numbers); any 20-or-more-character run of letters and digits (tokens, keys).
3. Cut the text to its stored length (1,200 for feedback, 240 for a report, 200 for a review line) after the replacements.

**R5. Hold, then a person approves.** A pattern cannot see a name or "I am 11 and go to X school". So by default **nothing shows until a team member has read the entry and approved it.** An entry waits, unseen by other developers, in the team's queue. In addition the entry goes to the queue marked `check`, with the reason shown, when step 2 removed anything or the text has a first-person self-description cue (a list the code keeps in one place: "my name", "I am", "I'm", "years old", "age", "grade", "school", "my mom", "my dad", "my teacher", "I live"). The approver can edit text out, never in.

**R6. Under-age text.** Where the build knows the writer's age (the sign-up age gate on the server build), text from a writer under 16 never goes to the feed, approved or not. The public demo has no age gate, so there R5 is the only safeguard and the page must not claim more (the demo cannot tell a child from an adult).

**R7. Life and removal.** An entry expires on its own: the keeper proposes **90 days** from approval (the owner decides the number). A removal request is honoured within one month (the GDPR answer time, Art. 12(3); the Israeli access answer time is 30 days) by deleting the entry by its opaque id; removing an entry from the feed does **not** remove the public issue of `IN-1`, which the owner deletes separately, and the policy page says so. The team can delete any entry at any time.

**R8. No reuse.** The feed text is not copied into comments, exports, search indexes, the hub or any other store, and is not sent to a third party.

**R9. Tests the feed's pull request must carry** (by name in the PR body):
- a table of inputs and expected outputs for R4: plain e-mail, e-mail with spaces or `at`/`dot` words (goes to `check`), URL, bare domain, handle, phone with spaces and dashes, 6-digit id, a 24-character token, an IPv6 address, and a zero-width character inside an e-mail;
- the stored record's keys equal the R2 list exactly (a test that fails if a key is added);
- the raw text never reaches the store (a spy on the store's write);
- a held entry is not returned to a developer who is not on the team; an approved one is; a removed one is gone;
- an entry older than the expiry is not returned.

**R10. Notice and policy.** Before the feed ships: the feedback panel and review panel say where the words go (the public issue, and the developers' feed); the `/privacy/` page gets the sentence; the PR carries `Privacy review: pass - DV-10, IN-1, CT-3` from the privacy keeper. The inventory row `DV-10` moves from `PLANNED` to `PENDING` in the same PR.

## What the rule does not claim

- It does not make text anonymous. The page must say "we remove what we can recognise and a person reads it before it shows", never "anonymised".
- It does not touch the original public issue (`IN-1`) or the report list (`CT-3`), which have their own findings (F1, F2).
- Claim timers and proposals (`DV-11`) are not text from players. They are account data and follow `DV-1`, `DV-9`: a claim must expire on its own, and a proposal must be deleted with the account or be shown without the name.
