# Your first code pull request

This page is for a developer outside the core team: you have your own GitHub account and no write access to `Bobikobi/loomvale`. It takes you from nothing to an open pull request that changes the game's code. Adding content (a townsperson, a fruit, a quest) is simpler and has its own guide: [Add a townsperson in 15 minutes](../creators/README.md).

You need no invitation and no access. The repository is public: you fork it, work in your fork, and open a pull request from there.

## Who is who

The docs say "the owner", "the lead" and "a core maintainer". Today all three are one GitHub account, **`Bobikobi`**. It reviews and approves every code pull request, and it merges it into `develop`. Nobody else can merge. When the team grows, [.github/CODEOWNERS](../../.github/CODEOWNERS) will name who owns each folder; today every line names `Bobikobi`.

## Read first, in this order

1. [AGENTS.md](../../AGENTS.md): the short rules every contributor follows, people and AI tools alike.
2. [CONTRIBUTING.md](../../CONTRIBUTING.md): how a pull request is merged, and the rules for changing the game.
3. [WORKFLOW.md](WORKFLOW.md): the core team's page, optional for you. Everything an outside developer needs from it is on this page: the branch names, who is who, the steps, and [what a reviewer checks](#what-the-reviewer-checks). Its worktree and merge steps assume write access, so skip those.
4. [GAME_RULES.md](../design/GAME_RULES.md): the rules of play. Read it before you touch quests, camps, map props, lines a character says, rewards, timing or the opening. A change that collides with a rule goes to the owner first (its section 6).
5. [STORY.md](../design/STORY.md): before you write any text about the valley's past or a new character.
6. [STANDARDS.md](../STANDARDS.md): the current fight, weapons, figures and maps, and what is open to build.

## What you need

- Node 24 (the version in `.nvmrc`; with nvm, `nvm install` in the checkout reads it) and pnpm 10 (`npm install -g pnpm@10`).
- Git, and a GitHub account. The [GitHub CLI](https://cli.github.com/) (`gh`) is optional; every step below also works on the GitHub website.

Check the installed versions before you install dependencies: `node --version` must start with `v24`, and `pnpm --version` with `10`.

## The steps

1. **Fork.** On GitHub, open [Bobikobi/loomvale](https://github.com/Bobikobi/loomvale) and press **Fork**. Leave "Copy the main branch only" unticked, so your fork has `develop` too. Or:

   ```bash
   gh repo fork Bobikobi/loomvale --clone=false
   ```

2. **Clone your fork and add the main repository as `upstream`.**

   ```bash
   git clone https://github.com/<you>/loomvale
   cd loomvale
   git remote add upstream https://github.com/Bobikobi/loomvale
   git fetch upstream
   ```

3. **Make a branch from `upstream/develop`.** Every branch starts from `develop`, never from `main`. Name it after its kind and its topic: `feat/<topic>` for a feature, `fix/<topic>` for a bug, `docs/<topic>` for docs, `chore/<topic>` for tooling. One task per branch.

   ```bash
   git switch -c feat/<topic> upstream/develop
   ```

4. **Install, exactly as the lockfile says.** `--frozen-lockfile` installs what CI installs and stops instead of changing `pnpm-lock.yaml`; the shorter `pnpm install` in the README works too, but a changed lockfile does not belong in your pull request.

   ```bash
   pnpm install --frozen-lockfile
   pnpm dev            # optional: play your copy in the browser at the address it prints
   ```

5. **Make the change, and check it as you go.** These are fast; run them often:

   ```bash
   pnpm check                          # the content and the rules of play
   pnpm typecheck                      # TypeScript across the repository
   pnpm test <path of each test file you touched or that covers your change>
   ```

   A change to `kernel/` comes with a test. A change to the game's behaviour comes with a test under `game/test/` or the package it touches.

6. **Run the touched suites before the pull request.** The whole check, `pnpm verify`, runs in CI on the pull request (with the browser tests and the database tests); you run only the suites your change touches, and `pnpm verify` yourself to debug a red CI:

   ```bash
   pnpm test:changed --stage handover
   ```

   `pnpm verify` (in CI) also fails on anything that belongs to one machine or one person: a home-directory path, a private tool's name, a personal address. Write such things in neutral words.

7. **Commit and push to your fork.** Stage files by name, never `git add -A` or `git add .`. Write the commit subject as `feat(<area>): <what changed>` (or `fix`, `docs`, `chore`). If an AI tool did the work, add a `Co-Authored-By:` line naming the model. That line is the credit for code. `ai_tools` is the credit for content (a kit or an extension), so a pull request that adds both uses both. [CLA.md](../../CLA.md) section 1 asks you to "list the tool": for code, this line is that listing.

   ```bash
   git add <path> <path>
   git commit -m "feat(game): <what changed>"
   git push -u origin feat/<topic>
   ```

8. **Open the pull request against `develop`.** GitHub offers `main` first, because `main` holds the releases: change the base to `develop`. CI refuses any other base.

   ```bash
   gh pr create --repo Bobikobi/loomvale --base develop --head <you>:feat/<topic>
   ```

   Fill in the template (see [The pull request template](#the-pull-request-template) below). The description says what changed and why, and how you checked it.

9. **Sign the contributor agreement, once.** On your first pull request a bot comments and asks you to sign [CLA.md](../../CLA.md). Post this one comment, as it is written:

   > I have read the CLA Document and I hereby sign the CLA

   It holds for every later pull request.

10. **Wait for CI.** On a first pull request from a fork, GitHub holds the workflow runs until a maintainer approves them; this is GitHub's guard for first-time contributors, not a fault in your pull request. Then CI runs. The required check is **"Check, test, build and play"**: it is green only when `pnpm verify`, the database tests and the browser tests that play the opening in Chrome all pass (a docs-only pull request skips the browser tests). The workflow **"Pull request triggers"** reads the template's tool lines and the `Tree:` line. The preview is not a job in this repository's workflows: Vercel's own GitHub connection builds it, and for a fork it asks a member of the project's Vercel team to authorize the build first. That is the owner's call; the link is posted once the build is authorized. So a pull request from a fork may have no preview link for a while, or at all. Do not wait on it: say in the description how you checked the change, and the owner can run your branch locally.

11. **Review and merge.** GitHub asks `Bobikobi` for review automatically. The owner plays the preview, may ask for changes, approves, and merges with squash, so your pull request becomes one commit on `develop`. To answer a review, push more commits to the same branch. If `develop` moved on, bring it in with a merge, not a rebase, so the review stays readable:

   ```bash
   git fetch upstream
   git merge upstream/develop
   git push
   ```

Your change reaches the live game at the next release, when `develop` is merged into `main`.

## The pull request template

The template was written for content first. For a code pull request:

- **What this adds:** what changed and why, and how you checked it.
- **`Quest review:`, `Story review:`, `Source:`, `Player eye:`** are asked only when the pull request changes a quest file, text a player reads as story, adds a picture under `content/kit/`, or (for `Player eye:`) adds or changes an interaction clip (lift, carry, throw, push, fell) or adds a new prop or item (a missing `Player eye:` is a notice, not a failed check, for now). `Player eye:` is the one-line verdict of the player-eye skill (`.claude/skills/player-eye`): `pass`, `fail - <question and why>` or `unsure - <what to ask>`. Otherwise answer each with `n/a - code change`.
- **`Code review:` and `Security review:`** are asked of a code pull request (track #1385). `Code review: <low|medium|high|xhigh> #<this pull request's number> - <outcome>` is the result of `/code-review` run on this pull request, owed when a code file under `game/src`, `kernel/src`, `server/src`, `web/src` or `tools/src` changes (a failed check since 22.12.2026). A line that names this pull request's number and gives an outcome, but not in that form (no level, no dash), is a notice; a line with no number, another pull request's number or no outcome of at least two words fails. So does a line, in the form or not, that says the review did not happen ("not run", "skipped", "pending", "no review", the template's `<outcome>` left in): it is a missing line. Only how the outcome begins is read, so "skipped one nit, fixed two" is a review that ran. `Security review: <outcome>` is the result of `/security-review`, owed when `server/src`, `web/src/dev`, `web/src/pages/api`, `web/src/feedback`, `.github/workflows` or `deploy/` changes (a failed check from the start); a line that begins by saying the review did not happen ("not run yet, later", "pending") is a missing line here too. A fork's pull request is reviewed by hand, and the ledger bot's branch (`bot/verdict-ledger`) is exempt too: neither owes either line.
- **`Privacy review:`** is asked (a notice, not a failed check, for now) when the pull request changes a file that takes, stores or sends personal data, or the privacy and terms pages: the files are listed in `docs/legal/DATA_INVENTORY.md` and matched by `PRIVACY_PATHS` in `tools/src/pr-rules.ts`. It is the one-line verdict of the privacy-keeper skill (`.claude/skills/privacy-keeper`): `pass - <inventory rows checked>`, `fail - <what and why>` or `unsure - <what to ask>`. Otherwise answer `no data flow changed`.
- **`Ceiling:`** is asked (a notice) of speed work: code under `game/src` on a `perf/` or `speed/` branch or under a title that says speed. `Ceiling: <ms> <scene> from <the feel:split variant, the profile or the DECISIONS entry>` is what a frame saves when the part is removed whole, read before the mend is built. Work that saves nothing itself, such as a measuring lever, writes `Ceiling: n/a - <why>`.
- **`Fails on:` and `Passes on:`** are asked (a notice) when a file named like a check is added under `tools/`: the refused frame, clip or build with its number, and an approved one with its number, both from the same run. A file that judges nothing writes `Fails on: n/a - <why>`.
- **`Tree:`** is owed by every pull request. It says where the work sits in the skill tree (the schools and nodes in `content/core/schools/`). Use one of three forms: `Tree: <school>/<node ids>` for the nodes it builds or serves, `Tree: extends the tree: <path of the proposal>` for a new branch of the tree, or `Tree: none: <why nothing a player can grow in changes>`. A change to how a skill, a tool or an activity works in play (foraging, digging, cooking and the rest) names the school and the node it serves, for example `Tree: digging/quick-trowel`; the node ids are the `nodes` of that school's file in `content/core/schools/`. A fix to the build, a tool or the docs is usually `none:`, with the reason. If you are not sure, write `none:` and why: the reviewer says if it should name a node. A missing line, a bare `none`, a single word, a placeholder left in and the other lines' `n/a` fail the "Pull request triggers" check with a message that names the three forms; a line that says where the work sits, or why it sits nowhere, in other words (`Tree: none - CI only`) is a notice that names them; edit the body and the check runs again, no push needed.
- **The author checklist:** the line about `content/extensions/<my-handle>/` is for content; answer it `n/a - code change`.

## What the reviewer checks

The template's reviewer checklist has a block for a code change. These are its points, so you can check them before the owner does:

1. **Correct against the kernel.** The client never decides an outcome; the rules of play stay in `kernel/`, pure and integer-only (see the list below).
2. **Player-facing text is accurate** and has no em dash.
3. **Tests come with the change.** Behaviour you add or alter is covered by a test, as in step 5.
4. **One thing per pull request.** A second fix or a tidy-up you noticed on the way goes in its own pull request.

## Ask before you touch these

Open an issue first and wait for the owner's answer before a pull request that:

- **changes the opening e2e** (`game/e2e/opening.ts`) or loosens what it expects. It is the game's main proof that a new player can start.
- **breaks the purity of `kernel/`.** The simulation stays pure: integers only, no clocks, timers, randomness, floats or I/O. ESLint enforces it, and `kernel/test/invariants.test.ts` replays thousands of random actions.
- **changes a value anchor** in `content/values.lock.json`. That is a core maintainer decision: run `pnpm values` and say why in the pull request.
- **edits a generated file by hand.** `schema/json/`, `content/values.lock.json`, `CREDITS.md` and `content/board.json` are written by commands (`pnpm schemas`, `pnpm values`, `pnpm credits`, `pnpm board`), never by hand. If one conflicts, take the `develop` copy and run its command again.
- **collides with a rule** in [GAME_RULES.md](../design/GAME_RULES.md). It goes to the owner before any code (its section 6).

## A design choice owes an entry

When your pull request makes a real design choice, abandons an approach, or finds that something `DECISIONS.md` reported as working is broken, add a file `decisions/YYYY-MM-DD-<slug>.md` in the same pull request (the slug is lowercase words joined by hyphens). One file is one entry, and its text is exactly this:

```markdown
## YYYY-MM-DD ✅ <the choice, in one line>

What was tried, and the result with its evidence (a number, an output). Why: proven, or a hypothesis.
**Retry when:** what would have to change. Model: <the AI model, if one did the work>. Link: <the pull request>.
```

The status is ✅ chosen, ❌ failed, ⏸ superseded or postponed, or 🔁 worth retrying. The name and the heading give the same date, and the body has at most 6 lines and 150 words; `pnpm check` holds all of it. The name, the heading and an open code fence fail the check; the size alone is a notice up to twice the cap (12 lines, 300 words) and fails beyond. Start a link to a file of the repository with `/` (`/docs/team/WORKFLOW.md`), so it works in both places.

Do not add it to [DECISIONS.md](../../DECISIONS.md) itself: two pull requests that both add at its end conflict, and a conflicting pull request gets no CI. Each release's prep pull request folds the files into it (`pnpm decisions:fold`), so the whole log is `DECISIONS.md`, then the files of `decisions/` by name. Earlier entries are history: do not edit them.

An ordinary bug fix owes no entry. It owes one only when it reverses something the log already records: a choice it made, or a result it reported as working. Then add an entry that says what the fix reverses, and link the earlier entry by its heading.
