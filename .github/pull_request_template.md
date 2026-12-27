<!-- Thank you for adding to the valley. Say what you added and where to find it. -->

## What this adds

<!-- One or two sentences, and where a player finds it (for example "a plum bush in the quiet glade west of the river"). A code change: what changed and why, and how you checked it. -->

## Tools that fire on this pull request

<!-- Code review: asked when the pull request changes a code file under game/src, kernel/src, server/src, web/src or tools/src (a failure without it; an outcome that says the review was not run, skipped or pending counts as no line); Security review: asked when it touches the server, the API routes, web/src/dev, web/src/feedback, the workflows or deploy/ (a failure). A fork's pull request and the ledger bot's branch are exempt. -->
<!-- The first five lines are asked only when this pull request changes a quest, text a player reads as story, adds a picture under content/kit/, or adds or changes an interaction clip (lift, carry, throw, push) or adds a new object (a prop or an item) (the Player eye line is a notice, not a failure, for now), or changes a file that takes, stores or sends personal data or the privacy and terms pages (the Privacy review line is a notice too); otherwise, as in most code pull requests, answer them "n/a - code change". -->
<!-- Tree: where the work sits in the skill tree (the schools and nodes in content/core/schools/), owed by every pull request in one of the three forms below; docs/team/ONBOARDING.md, "The pull request template", explains them. -->
Quest review: <verdict of the quest-designer skill in one line, or "no quest changed">
Story review: <verdict of the story-keeper skill in one line, or "no story text changed">
Source: <where each picture added under content/kit/ came from (docs/art/PROP_FROM_REF.md), or "no new picture">
Player eye: <verdict of the player-eye skill in one line (pass | fail - ... | unsure - ...), or "no new clip or object">
Privacy review: <verdict of the privacy-keeper skill in one line (pass | fail - ... | unsure - ...), or "no data flow changed">
Code review: <low | medium | high | xhigh> #<this pull request's number> - <outcome of /code-review on it, or delete the line when no code file under game/src, kernel/src, server/src, web/src or tools/src changed>
Security review: <outcome of /security-review in a line, or delete the line when the change leaves server/src, web/src/dev, web/src/pages/api, web/src/feedback, .github/workflows and deploy/ alone>
3D door: <why the shared code needs it, when a file under game/src/play3d/ or game/public3d/ changed; else delete the line>
Ceiling: <speed work only: <ms> <scene> from <feel:split variant, profile or DECISIONS entry>, what is saved when the part is removed whole; else delete the line>
Fails on: <a new check under tools/ only: the refused frame, clip or build - its number; else delete both lines>
Passes on: <the approved one - its number, from the same run>
Tree: <school>/<node ids> | extends the tree: <path of the proposal> | none: <why nothing a player can grow in changes>
<!-- Kernel: only a pull request that changes the kernel's State or Action types (kernel/src/state.ts, step.ts) and leaves KERNEL_VERSION as it was adds the line "Kernel: no bump: <why this change needs no new version>"; otherwise move KERNEL_VERSION by a minor step. -->

## Author checklist

- [ ] `pnpm check` passes on my machine (a code pull request: `pnpm verify`)
- [ ] I played it, locally with `pnpm dev` or in this pull request's preview
- [ ] Every AI tool I used is credited: in `ai_tools` for a kit or an extension (content), in a `Co-Authored-By:` line of the commit for code (docs/team/ONBOARDING.md, step 7)
- [ ] My files are only under `content/extensions/<my-handle>/` and `content/kit/<my-handle>/` (a code pull request: n/a - code change)
- [ ] A design choice, an abandoned approach or a recorded result found broken has its entry in a new file `decisions/YYYY-MM-DD-<slug>.md` (or: none made; an ordinary bug fix owes none)

## Reviewer checklist

An extension merges with a green check and one approval, the owner's, until five creators have had an extension merged; from then on, three approvals. Before you approve, confirm each point:

- [ ] **It plays.** I opened the preview, found it, and it does what the description says.
- [ ] **It fits.** Names, text and art suit the valley: cosy, plain words for every age, menace within its limit (GAME_RULES.md G22 and G46), handheld-era pixel art.
- [ ] **It is fair.** Nothing is much better than what exists for the same effort, and the rarity feels right.
- [ ] **It is clean.** No copied art or text, and no ads, links or personal data in the content.
- [ ] **It is credited.** The creator and every AI tool used are named.

### A code change

For a change to the game's code, confirm these as well (they are explained in `docs/team/ONBOARDING.md`, "What the reviewer checks"):

- [ ] **It is correct against the kernel.** The client never decides an outcome, and `kernel/` stays pure: integers only, no clocks, timers, randomness, floats or I/O.
- [ ] **Its text is accurate.** Anything a player reads is correct and has no em dash.
- [ ] **It has tests.** The behaviour it adds or changes is covered.
- [ ] **It does one thing.**
