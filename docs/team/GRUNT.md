# GRUNT: the mechanical work behind the platform plan

Each item is one handoff in the shape of `docs/team/HANDOFF_TEMPLATE.md`: one
goal, the exact files, the command that proves it, the decision it implements.
A session takes one item, works in its own worktree (`docs/team/WORKFLOW.md`),
opens a pull request into `develop`, and stops. No design questions remain in
these items; where a choice is left, the item says which to take. Anything not
covered is a question for `docs/team/PLATFORM.md`, not a guess.

Rules for every item: plain hyphen, never an em dash; no hour estimates; no
new hex outside `design/tokens.css`; a new page comes with its criteria from
PLATFORM.md section 5.5 as tests; `pnpm verify` green before the pull request;
commit messages end with the `Co-Authored-By` line of the model that ran.

Order: M1 (1-3) and M2 (4-9) can run in parallel in two worktrees. M3 (10-14)
waits for both. M4 (15-16) waits for M1. M5 (17-19) waits for M3; question 4 was answered 2026-10-08 (DECISIONS.md).

## M1 - data

### 1. Points as parameters, commits in, hours out

Goal: `pnpm board` reads its weights from `.github/points.json`, publishes
commits per creator, and publishes no hours anywhere.

Files:
- `tools/src/board.ts`: replace `POINTS_PER_RECORD` and `POINTS_PER_COMMIT`
  with `readPoints(root)` that parses `.github/points.json` (fields
  `per_record`, `per_commit`, `per_approval`, `weekly_pool`,
  `weekly_pool_active`; refuse a file with other keys). `computeBoard` takes
  the points object. Remove `sessionHours`; add `commits` to each entry.
- `kernel/src/bundle.ts`: `BoardEntry` becomes `{ points, records, commits }`.
- `content/board.json`: regenerate with `pnpm board`; the `note` mentions
  `.github/points.json`.
- `game/src/ui/panels.ts` (`openCreators`): show points, records, commits;
  remove the hours line and the "a guess" text.
- `schema/src/hub.ts`: nothing; `HubCreator` already has `commits`.
- Tests: `tools/test/board.test.ts` (new if absent): a fixture of commits gives
  points equal to `per_record * records + per_commit * commits`; a points file
  with an unknown key is refused.

Proving command:
```
pnpm board && git diff --stat content/board.json && grep -rn "hours" kernel/src tools/src/board.ts game/src/ui/panels.ts content/board.json; pnpm verify
```
The grep prints nothing; verify is green.

Decision: DECISIONS.md 2026-10-07, "Points are parameters, hours are not
published, nothing is called credits".

### 2. The game imports the token sheet

Goal: `game/src/style.css` takes its colour tokens from `design/tokens.css`
instead of its own copy.

Files:
- `game/src/style.css`: first line `@import '../../design/tokens.css';`. Delete
  the 21 colour tokens, `--px` and `--font` from its `:root`; keep
  `--font-body: var(--font);` and `color-scheme`. Everything else unchanged.
- `tools/test/design-tokens.test.ts`: replace the case "keeps every colour
  token of the game, with the same value" with: `game/src/style.css` contains
  the import line and its `:root` block declares no hex.
- `game/vite.config.ts`: nothing, unless the build fails to resolve the import;
  then add `css: { preprocessorOptions: {} }` is not the fix - use the path
  `new URL('../design/tokens.css', import.meta.url)` in an alias and say so in
  the pull request.

Proving command:
```
pnpm build && grep -c "1b1a2e" game/dist/assets/*.css && pnpm test
```
The grep prints 1 or more (the token reached the built CSS); tests green.

Decision: DECISIONS.md 2026-10-07, "One token sheet and the pixel frame tie the
site to the game".

### 3. `pnpm hub:data` builds the document

Goal: one command builds a valid hub-data document from the checkout, GitHub
and the loop's preview comments, and succeeds without a token.

Files:
- `tools/src/hub/build.ts`: `buildHubData(options)` returning `HubData`;
  options `{ root, client: LoopClient | null, now, previews: boolean }`.
- `tools/src/hub/github.ts`: the reads, through `LoopClient` from
  `tools/src/loop/github.ts`: issues labelled `request` (kind from the form
  field, mapped to `REQUEST_KINDS`, `other` when unknown; support counted the
  way `tools/src/loop/requests.ts` counts it - call its function; `open_call`
  and `capability` from the labels); pull requests labelled `proposal` with
  `evaluateMerge` from `tools/src/loop/merge.ts` for `merge_rule` and `checks`
  (one line per rule, `detail` as the loop writes it); the vote issue number
  from the `vote` label link; the preview from the loop's own comment on the
  pull request (the URL plus `/play/`); issues labelled `vote` for `votes`
  (`bar` and `percent` from the loop's display rule in
  `tools/src/loop/votes.ts`; `postponed` when the loop closed it without a
  decision); the newest issue labelled `weekly summary` for `summary`;
  `reviewers` from APPROVED reviews on the merged head of merged proposals by
  anyone but the author, `points = per_approval * approvals`.
- `tools/src/hub/content.ts`: `creators` from `computeBoard` and the creator
  profiles (`name`, `role`, `signature`; `name` falls back to the handle; `url`
  is the GitHub tree link of the folder); `extensions` one row per content file
  of a `RECORD_TYPES` type, `merged_at` from the first commit that added the
  file, `slot` from the instance that places it (`assemble`); `kits` from the
  kit files with their sprite count; `slots` from the core map with `filled_by`
  from the instances; `parameters.game` the bounded objects of
  `content/core/params.json` flattened with `.` (arrays as `.0`, `.1`);
  `parameters.values` from `content/values.lock.json`; `parameters.loop` and
  `parameters.points` the two JSON files verbatim.
- `tools/src/hub/cli.ts`: `pnpm hub:data [--from <url>] [--out <path>]`.
  Default out `web/public/api/hub-data.json`; also copies
  `schema/json/*.schema.json` to `web/public/api/schema/`. `--from` downloads a
  document instead of building, validates it, writes it. Token from
  `HUB_GITHUB_TOKEN`, else `GITHUB_TOKEN`, else no client and
  `sources.github = null`. Exit 1 when `validateHubData` reports anything, with
  the issues printed.
- `package.json`: script `"hub:data": "tsx tools/src/hub/cli.ts"`.
- `.gitignore`: `web/public/api/`.
- `.env.example`: the four names from PLATFORM.md section 9.3, no values.
- `tools/src/index.ts`: export `buildHubData`.
- Tests: `tools/test/hub/build.test.ts` with the fake client the loop tests use
  (`tools/test/loop/`): a build with the fake client validates and its
  `requests`, `proposals`, `votes`, `reviewers` match the fake data; a build
  with `client: null` validates and has `sources.github === null` and empty
  loop sections; the fixture `schema/test/fixtures/hub-data.json` stays the
  reference shape (do not regenerate it from a real build).

Proving command:
```
pnpm hub:data && node -e "const d=require('./web/public/api/hub-data.json');console.log(d.format,d.sources.github,d.creators.length)" && pnpm test
```
Prints `1 null <n>` without a token; with `HUB_GITHUB_TOKEN` set, prints a
fetch time instead of null. Tests green.

Decision: DECISIONS.md 2026-10-07, "One hub-data document, built by a tool,
read by everything".

## M2 - the site

Order since 8.10 (owner, DECISIONS.md): M2, then M3, then M4 once the repository
is public, each item in its own pull request into `develop`; the owner keeps
item 2 and the content.

### 4. The `web/` package, one build, the game at `/play/`

Goal: `pnpm build` produces `web/dist` with the site at `/` and the game at
`/play/`, and Vercel deploys that folder.

Files:
- `web/`: `pnpm create astro@latest web -- --template minimal --no-install
  --no-git --typescript strict` from the repository root, then pin the exact
  `astro` version the install resolved (no caret) in `web/package.json`; name
  `@game/web`, `private: true`, licence `AGPL-3.0-only`. No integrations, no
  React, no Tailwind. `astro.config.mjs`: `output: 'static'`, `trailingSlash:
  'always'`, `build: { format: 'directory' }`.
- `pnpm-workspace.yaml`: add `- web`. Run `pnpm install` and commit the
  lockfile.
- `web/src/styles/site.css`: `@import '../../../design/tokens.css';` first, then
  the site's own rules using tokens only. Fonts: self-host Atkinson
  Hyperlegible (regular and bold woff2 from the `@fontsource/atkinson-hyperlegible`
  package, copied once into `web/public/fonts/`, not a runtime dependency) and
  the Pixelify Sans file the game already ships (`game/public/fonts/`, copied
  to `web/public/fonts/`). `font-variant-ligatures: none` on the page, as the
  game does.
- `web/src/layouts/Site.astro`: header (wordmark in the pixel face, links Play,
  Build, Boards, Rules), footer printing `source.kernel_version`,
  `source.content_tag`, `source.sha` and `built_at` as `DD.MM.YY HH:MM`, from
  `web/public/api/hub-data.json` imported at build time. When the file is
  missing (a fresh clone), import `schema/test/fixtures/hub-data.json` instead
  and print "fixture" beside the time.
- `package.json` (root): `"build": "pnpm bundle && pnpm --filter game build &&
  pnpm hub:data && pnpm --filter web build && tsx tools/src/site/copy-play.ts"`;
  `tools/src/site/copy-play.ts` copies `game/dist` into `web/dist/play/`
  (`cpSync`, recursive, after emptying the target). `verify` adds
  `pnpm --filter web build && pnpm --filter web test` after the game build.
- `web/package.json` scripts: `dev`, `build`, `preview`, `test` (vitest run on
  `web/test/**`).
- `vercel.json`: `outputDirectory: "web/dist"`; the immutable cache header for
  `/play/assets/(.*)` and `/_astro/(.*)`; the rest unchanged.
- `game/src/style.css`: the `@font-face` `url('/fonts/pixelify-sans-latin.woff2')`
  must not be root-absolute under `/play/`. Take the first that works: move
  the `@font-face` block into `game/index.html` next to the preload that
  already uses `./fonts/`; or move the woff2 under `game/src/fonts/` and
  import it with `url('./fonts/pixelify-sans-latin.woff2')` so Vite emits it
  as a hashed asset with a relative URL. Say which in the pull request.
- `web/test/tokens.test.ts`: every hex in `web/src/**` and `web/public/**/*.css`
  is one of the nine site colours of `design/tokens.css` by token name, that
  is: no hex at all in `web/src`; the only hex on the site is in
  `design/tokens.css`.
- `web/test/build.test.ts`: after `astro build`, `web/dist/index.html` exists;
  `web/dist/play/index.html` exists after the copy; no script but Vercel Web Analytics (JSON-LD is data, DECISIONS 2026-10-15) in
  `web/dist/index.html` (criterion 2 of the home page).

Proving command:
```
pnpm build && ls web/dist/index.html web/dist/play/index.html web/dist/api/hub-data.json && grep -c "<script" web/dist/index.html; pnpm --filter web test
```
The `ls` lists three files, the grep prints 0, the tests are green. On the
pull request preview: `/`, `/play/`, `/api/hub-data.json` answer 200 and the
game's font loads at `/play/` (no 404 in the network panel).

Decision: DECISIONS.md 2026-10-07, "The site is an Astro package beside the
game, one Vercel project, the game at /play/".

### 5. The home page

Goal: `/` is the first screen of PLATFORM.md section 6 with the five criteria
of section 5.5, built from the landing branch's content and nothing of its CSS.

Files:
- `web/src/pages/index.astro`: wordmark, one sentence ("A valley the players
  rebuild together", the game's tagline), the buttons Play (`/play/`, primary,
  green) and Build the valley (`/hub/`, secondary, frame only), the hero image
  in the pixel frame, then the loop in four steps (Request, Propose, Review,
  Vote - the four labels of `docs/loop/README.md`, each a sentence and a link
  into GitHub), This week (title and link of `summary`, or the line "No summary
  yet" when `summary` is null), the board teaser (top three creators by points,
  link to `/hub/boards/`).
- `web/public/hero.webp` and `web/public/hero-sm.webp`: `git show
  feat/landing-page:game/public/landing/hero.webp` and `hero-sm.webp` (126KB
  and 43KB). `<picture>` serves `hero-sm.webp` under 640px.
- Copy from `feat/landing-page:game/src/landing.ts` for the pitch and the step
  texts (read with `git show`, do not check the branch out); not its CSS, not
  its class names, not `game/src/style.css` of that branch.
- `web/test/home.test.ts`: the built `index.html` has exactly two links with
  class `btn` above the hero (Play, Build the valley); the sum of
  `index.html`, the CSS it links and `hero-sm.webp` is under 300KB; the
  built HTML has no inline `style=`.
- Criterion 1 (the first screen at 390x844) is checked by a screenshot in the
  pull request, taken with the e2e helper's headless Chrome
  (`game/e2e/opening.ts` shows how) at 390x844, attached to the pull request.

Proving command:
```
pnpm build && pnpm --filter web test && du -b web/dist/index.html web/dist/_astro/*.css web/dist/hero-sm.webp
```
Tests green; the byte sum printed is under 300000.

After this item the lead tags the landing branch:
`git tag attempt/2026-10-landing-splash feat/landing-page && git push origin
attempt/2026-10-landing-splash && git push origin --delete feat/landing-page`
(the lead's hand, not the session's).

Decision: DECISIONS.md 2026-10-07, "The landing splash is not merged; its
content moves to the site".

### 6. A way back from the game

Goal: the game's title screen has one link, "Site", to the page above it.

Files:
- `game/src/ui/title.ts`: a text link `Site` under the demo note, `href="../"`,
  class `btn btn-ghost` or the title screen's existing link style; nothing
  else changes.
- `game/e2e/opening.ts`: no change needed unless it counts links on the title
  screen; then update the count.

Proving command:
```
pnpm build && grep -c 'href="../"' game/dist/index.html web/dist/play/index.html; pnpm e2e
```
Prints 1 for each file (the link is in the static title markup), e2e green.
If the title screen is built at runtime, the grep targets
`game/dist/assets/*.js` and prints 1 or more.

Decision: PLATFORM.md section 6 (`/play/` row).

### 7. The hub page

Goal: `/hub/` is the creator's first screen of PLATFORM.md section 6.

Files:
- `web/src/pages/hub/index.astro`: Start here (links: `/docs/`, the template
  folder on GitHub, the AI prompt in a `<pre>` with the copy button, the line
  `pnpm check`); Tools (the MCP snippet in a `<pre>` from item 16 - until then
  the text "MCP: lands with the next release" -, `/api/`, `/api/schema/`, the
  kit importer command `pnpm kit:import`, the palette as 32 swatches drawn
  from `CORE_PALETTE` at build time); This week (`summary`); Boards teaser;
  Rules (`/hub/rules/`, `CONTRIBUTING.md`, the licence).
- `web/src/components/Copy.astro`: the one island: a `<button>` that copies the
  text of its target `<pre>`; the `<pre>` is rendered without JavaScript.
- `web/src/data/prompt.ts`: the AI prompt text (one paragraph: "You are helping
  me add content to <name>. Read llms.txt at <site>/llms.txt, then the guide.
  Content lives in content/extensions/<handle>/. Run pnpm check before you
  tell me it is done.").
- `web/test/hub.test.ts`: the built `hub/index.html` has exactly one `<button>`
  (the copy button) and no `<form>`; every `href` under the Start here section
  resolves to a page in `web/dist` or to `https://github.com/`.

Proving command:
```
pnpm build && pnpm --filter web test && grep -c "<button" web/dist/hub/index.html
```
Tests green, the grep prints 1.

Decision: DECISIONS.md 2026-10-07, "The hub shows the loop and never casts".

### 8. The API folder and `llms.txt`

Goal: `/api/` lists the published files with their formats, and `/llms.txt`
tells an AI tool where everything is.

Files:
- `web/src/pages/api/index.astro`: a list: `hub-data.json` (format, `built_at`),
  each `schema/<name>.schema.json` with its `$id`, each as a link; one line
  on the stage-2 plan (same paths, served by the server).
- `web/public/llms.txt`: H1 with the product name, Loomvale, named Openfold when this was written (question 2,
  settled on 9.10 in `DECISIONS.md`), one sentence, then sections `## Guide`,
  `## Schemas`, `## Data`, `## MCP`, `## Rules`, each a list of links with a
  short description, per llmstxt.org.
- `web/test/api.test.ts`: every link in the built `api/index.html` resolves to
  a file in `web/dist`; `llms.txt` starts with `# ` and lists `/api/hub-data.json`.

Proving command:
```
pnpm build && pnpm --filter web test && head -3 web/dist/llms.txt
```

Decision: DECISIONS.md 2026-10-07, "The creator MCP is read-only" (the API
paragraph).

### 9. CI runs the expensive steps only when their paths changed

Goal: a docs-only pull request finishes the one required job in about a minute,
and a game change still plays the opening.

Files:
- `.github/workflows/ci.yml`: keep the job id `verify` and the name
  "Check, test, build and play". Add a first step that computes two outputs
  with `git diff --name-only` against the base (`github.event.pull_request.base.sha`
  on pull requests, `HEAD^` on pushes): `game=true` when any changed path starts
  with `game/`, `kernel/`, `schema/`, `content/`, `tools/`, `design/` or is
  `pnpm-lock.yaml`, `package.json`, `vercel.json`; `web=true` when any starts
  with `web/`, `design/`, `docs/`, `schema/`, `tools/src/hub/`. The steps
  `pnpm --filter game build` and `pnpm e2e e2e-shots` get `if:
  steps.paths.outputs.game == 'true'`; the web build and tests get
  `if: steps.paths.outputs.web == 'true'`. `pnpm schemas --verify`, `pnpm check`,
  `pnpm lint`, `pnpm typecheck`, `pnpm test` always run. On `workflow_dispatch`
  everything runs.
- Do not add `paths:` filters to the workflow trigger, and do not rename the
  job: `.github/loop.json` `required_checks` names it.

Proving command:
```
gh run list --workflow ci.yml --limit 3
```
On a docs-only pull request the run shows the build and play steps skipped and
the job green; on this item's own pull request (it touches `.github/`) every
step ran.

Decision: DECISIONS.md 2026-10-07, "CI keeps one required job and skips the
expensive steps by changed paths inside it".

## M3 - the hub pages

### 10. The loop page

Goal: `/hub/loop/` shows requests, open calls, capabilities, proposals and
votes from hub-data, every one a link into GitHub, with no control.

Files:
- `web/src/pages/hub/loop.astro`: four sections in this order: Open calls
  (requests with `open_call`, capability marked), Requests (the rest, newest
  first, with support as a number), Proposals (open first; each: title, author,
  the slots, the merge-rule checklist as a list with pass / pending / fail in
  words, approvals as `n of approvals_to_merge`, the preview link labelled
  "Try it", competitors), Votes (each: title, closes `DD.MM.YY`, options as bars
  of width `bar`% in the frame, `percent` when not null, "Vote on GitHub" as a
  link).
- `web/src/components/Bar.astro`: a bar is a `<div>` with an inline width in
  percent from `bar` - the only allowed inline style; the test allows
  `style="width:` and nothing else.
- `web/test/loop.test.ts`: built from the fixture, the page has no `<button>`
  and no `<form>`; every number printed (support 6 and 2, approvals 3 and 1,
  bars 100 and 60) appears in the HTML; every `https://github.com/` link of the
  fixture appears in the HTML.

Proving command:
```
pnpm build && pnpm --filter web test && grep -c "<form\|<button" web/dist/hub/loop/index.html
```
Tests green, the grep prints 0.

Decision: DECISIONS.md 2026-10-07, "The hub shows the loop and never casts".

### 11. The boards page

Goal: `/hub/boards/` shows the creators board and the reviewers board with the
parameters they were computed with, and says that player boards open with
accounts.

Files:
- `web/src/pages/hub/boards.astro`: Creators (rank, signature drawn as the game
  draws it - text in the pixel face, style as a class, glyph as a sprite -,
  points, records, commits, links to the folder), Reviewers (rank, handle,
  approvals, points), under both the line "points = per_record x records +
  per_commit x commits; reviewer points = per_approval x approvals" with the
  numbers from `parameters.points` and a link to `.github/points.json` on
  GitHub; Players: one line, "Player boards open with accounts (stage 2a)",
  no number; when `weekly_pool_active` is false, no mention of the pool.
- `web/src/styles/signature.css`: the five styles and seven glyphs, tokens only
  (the game's `panels.ts` shows which colour each style uses).
- `web/test/boards.test.ts`: built from the fixture, the creators table has
  the header cells Points, Records, Commits and no cell "Hours"; 542 and 13 and
  10 appear; the string "opens with accounts" appears.

Proving command:
```
pnpm build && pnpm --filter web test && grep -ci "hours" web/dist/hub/boards/index.html
```
Tests green, the grep prints 0.

Decision: DECISIONS.md 2026-10-07, "Points are parameters, hours are not
published" and "Player and gold boards wait for accounts".

### 12. The rules page

Goal: `/hub/rules/` is the one public page of rules (spec P-1): the loop's
numbers, the points, the value anchors, the licences, conduct.

Files:
- `web/src/pages/hub/rules.astro`: The loop (every field of `parameters.loop`
  as a two-column table with one sentence each, text from
  `docs/loop/README.md` section Parameters), Points (`parameters.points`, the
  same way, plus the sentence "Nothing is called credits until the fund has a
  formula; the fund is 40% of net income; there is no income yet"), Values
  (`parameters.values` as a table id / value, and `drift_budget_permille` from
  `parameters.game` as a sentence), Licences (AGPL-3.0-only for code; the
  content licence from `CONTRIBUTING.md`; the fonts' OFL), Conduct (the Conduct
  section of `CONTRIBUTING.md`, rendered from the file, not copied).
- `web/test/rules.test.ts`: every key of `parameters.loop` and
  `parameters.points` of the fixture appears in the built page; the string
  "credits" appears only in the sentence above.

Proving command:
```
pnpm build && pnpm --filter web test
```

Decision: DECISIONS.md 2026-10-07, "Points are parameters, hours are not
published, nothing is called credits".

### 13. The docs pages

Goal: `/docs/` renders every markdown file of `docs/creators/` from its one
source, with anchors on headings.

Files:
- `web/src/content.config.ts`: a collection `creators` with
  `base: '../docs/creators'` (glob loader), markdown.
- `web/src/pages/docs/[...slug].astro`: one page per file; `README.md` is
  `/docs/`; headings get ids (Astro's markdown does this by default).
- `web/src/pages/docs/index.astro`: not needed when README maps to the index;
  otherwise a list.
- `game/src/ui/panels.ts`: unchanged (`?raw` import of the same file).
- `web/test/docs.test.ts`: the built `docs/index.html` contains the first H1
  of `docs/creators/README.md`; every `##` of the file is an element with an
  id.

Proving command:
```
pnpm build && pnpm --filter web test && grep -c 'id="' web/dist/docs/index.html
```
Tests green; the grep prints at least the number of `##` headings.

Decision: PLATFORM.md section 5.5 (Docs criteria) and section 6.

### 14. The hourly refresh

Goal: within an hour of a change on GitHub, production carries a new hub-data
document, and nothing deploys when nothing changed.

Files:
- `.github/workflows/loop.yml`: after the hourly `loop all` step, a step that
  runs `pnpm hub:data --out /tmp/hub-data.json` with `HUB_GITHUB_TOKEN:
  ${{ secrets.GITHUB_TOKEN }}`, fetches `https://<production host>/api/hub-data.json`,
  compares the two with `tools/src/hub/same.ts` (`pnpm hub:same`; equal when
  every section but `built_at`, `sources.*.fetched_at` and `usage.since` /
  `usage.until` is equal), and when different runs
  `curl -fsS -X POST "$VERCEL_DEPLOY_HOOK"`. The hook URL is the repository
  secret `VERCEL_DEPLOY_HOOK` (the lead creates the hook in the Vercel project
  for `main` and adds the secret; the item's pull request says so and does
  nothing until it exists: the step is skipped when the secret is empty).
  The schedule is hourly (`23 * * * *`; the repository is public, so Actions
  minutes are free).
- As built (15.10): the run reads the usage counters too, with the repository
  secrets `KV_REST_API_URL` and `KV_REST_API_READ_ONLY_TOKEN` (`usage.ts`
  accepts the read-only token), so its `usage` matches production's; without
  them every run would read `changed`, so the step warns and compares nothing.
  DECISIONS.md 2026-10-15, "The hourly refresh reads the counters".
- `tools/src/hub/same.ts` with `tools/test/hub/same.test.ts`: two documents
  that differ only in times are the same; a changed support count is not.

Proving command:
```
gh run list --workflow loop.yml --limit 2 && gh run view --log $(gh run list --workflow loop.yml --limit 1 --json databaseId -q '.[0].databaseId') | grep -E "hub-data (same|changed)"
```
The log line says `same` on a quiet hour and `changed` after a merge.

Decision: DECISIONS.md 2026-10-07, "One hub-data document" (section 3.4 of
PLATFORM.md).

## M4 - the MCP server

### 15. The stdio server

Goal: `pnpm mcp` starts a server that answers the nine tools of
`mcp/src/tools.ts` from the checkout, writes nothing, needs no token.

Files:
- `mcp/package.json`: add `@modelcontextprotocol/sdk` (pin the version
  resolved) and `@game/tools` as dependencies; script `"start": "tsx src/server.ts"`.
- `mcp/src/server.ts`: `McpServer` over `StdioServerTransport`; register each
  tool of `TOOL_LIST` with its `input` as the input schema (TypeBox is JSON
  schema; pass it as `inputSchema` directly, or convert with the sdk's helper
  if it insists on zod - say which in the pull request); validate every
  answer against the tool's `output` with `Value.Check` before returning it,
  and return an error with the issues when it fails.
- `mcp/src/answers/`: one file per tool. `schema`: from `SCHEMAS` and
  `DOCUMENT_SCHEMAS`. `check`: `runCheck(root)` filtered to `paths` when given.
  `slots`, `requests`, `preview`: from the hub-data document at
  `web/public/api/hub-data.json`, else `schema/test/fixtures/hub-data.json`
  with `meta.content_tag` from the bundle and a `note` in the first line of
  the text content that the data is the fixture. `template`: the files of
  `templates/extension/` for the type, with `your-handle` replaced by `handle`
  and the id by `handle/name`. `value`: copy the checkout's `content/` to a
  temporary folder, write the drafts into it, `runCheck` there and
  `computeValues` on the assembled bundle; `anchor` from `values.lock.json`,
  `drift_permille`, `within_budget` against `drift_budget_permille`; delete
  the folder. `guide`: `docs/creators/README.md` and its `##` headings as
  `{ title, anchor }` (anchor the way Astro slugs them: lowercase, hyphens).
  `rules`: `.github/loop.json`, `.github/points.json`, the licence from
  `package.json`, `lines` = the four sentences of PLATFORM.md section 4.1's
  last paragraph.
- `mcp/src/meta.ts`: `meta(root)` reads the bundle tag through `assemble`
  (cache per process) and the package version.
- `package.json` (root): script `"mcp": "pnpm --filter @game/mcp start"`.
- `mcp/test/server.test.ts`: `InMemoryTransport` pair; `tools/list` returns
  nine tools in the order of `TOOL_LIST`; `rules` and `schema({type:'resource'})`
  answers validate against their output schemas; `check` on the checkout
  returns `ok: true`; `value` with a draft resource whose yield is too high
  returns an issue and does not leave a temporary folder behind.

Proving command:
```
pnpm test && printf '{"jsonrpc":"2.0","id":1,"method":"tools/list"}\n' | pnpm -s mcp 2>/dev/null | head -c 400
```
Tests green; the output starts a JSON-RPC answer listing `schema` first.

Decision: DECISIONS.md 2026-10-07, "The creator MCP is read-only and runs on
the creator's machine".

### 16. Registration and the snippet

Goal: a clone of the repository has the MCP in Claude Code and Cursor without
a step, and the hub shows the one-line setup.

Files:
- `.mcp.json` (repository root): `{"mcpServers": {"<name>": {"command": "pnpm",
  "args": ["-s", "mcp"]}}}` with the product name from question 2,
  `loomvale`.
- `.cursor/mcp.json`: the same shape.
- `docs/creators/README.md`: a section "Your AI tool and the project" with the
  two lines for a tool that does not read `.mcp.json` (`claude mcp add` and the
  JSON for Codex), and what the nine tools answer, one line each.
- `web/src/pages/hub/index.astro`: the Tools section's MCP `<pre>` now holds
  the `claude mcp add` line; the "lands with the next release" text goes.
- `web/public/llms.txt`: the `## MCP` section links the README section.

Proving command:
```
cat .mcp.json && pnpm build && grep -c "claude mcp add" web/dist/hub/index.html
```
Prints the file and 1.

Decision: DECISIONS.md 2026-10-07, "The creator MCP is read-only and runs on
the creator's machine".

## M5 - the stage-1 service (question 4 answered 2026-10-08, see DECISIONS.md)

### 17. The endpoints

Goal: four endpoints count visits, pickups and stops and keep short reports,
with no identity, in Upstash Redis.

Files:
- `web/astro.config.mjs`: `adapter: vercel()` from `@astrojs/vercel` (pin),
  output stays `static`; the four routes export `prerender = false`.
- `web/src/pages/api/s1/visit.ts`, `pickup.ts`, `stop.ts`, `report.ts`: `POST`
  with a JSON body validated by TypeBox (`schema/src/s1.ts`, new: `{ id: Id }`
  for visit and pickup, `{ step: string }` for stop, `{ id: Id, text: string
  (max 240) }` for report); `405` otherwise. Store: `@upstash/redis` with
  `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`; keys
  `s1:<window>:visits:<id>`, `...:pickups:<id>`, `...:stops:<step>` (INCR),
  `s1:report-expiries:<id>` (a sorted set scored by each report's end time, 90 days after it was written: ZADD, ZREMRANGEBYSCORE, ZREMRANGEBYRANK to the 50 newest, PEXPIREAT; the older list `s1:reports:<id>` stays until the cutover gives it an end). Rate limit: `INCR` on
  `s1:rl:<sha256 of ip>:<minute>` with `EXPIRE 60`, refuse over 30 with `429`;
  the hash is never stored beyond the minute. `204` on success. CORS: same
  origin only.
- `schema/src/s1.ts` joins `DOCUMENT_SCHEMAS` so its JSON schema is emitted.
- `tools/src/hub/usage.ts`: `pnpm hub:data` reads the window's keys when the
  two env names are set and fills `usage` and `sources.usage`; otherwise both
  stay null.
- `web/test/s1.test.ts`: the handlers with a fake store: a visit increments,
  a report over 240 characters is refused, the 31st call in a minute is 429.

Proving command:
```
pnpm --filter web test && curl -s -o /dev/null -w "%{http_code}\n" -X POST -H "content-type: application/json" -d '{"id":"core/berry"}' https://<preview>/api/s1/visit/
```
Tests green; the curl prints 204 on a preview that has the two env names. The URL ends with a slash, like every URL of the site (`trailingSlash: 'always'`; without it the host answers a redirect).

Decision: DECISIONS.md 2026-10-07, "The stage-1 service runs as Vercel
Functions with Upstash Redis in the same project".

### 18. The client calls

Goal: the game reports a visit when a player reaches a placed record, a pickup
when they gather from it, a stop on each opening step, and lets a player send
one report per record.

Files:
- `game/src/net/s1.ts`: `post(path, body)` with `navigator.sendBeacon` when
  available, else `fetch` with `keepalive`; swallow every error; do nothing
  when the page is `file:` or `localhost`; the base URL is `../api/s1/`
  (relative to `/play/`).
- `game/src/session.ts` (or where `visit`, `gather` and the opening steps are
  observed): call `s1.visit(id)` once per record per session, `s1.pickup(id)`
  on a successful gather, `s1.stop(step)` when an opening step is reached.
- `game/src/ui/panels.ts`: a "Report" line in the record's panel that sends
  the text once per record per browser (`localStorage` key `s1.reported.<id>`).
- `game/test/s1.test.ts`: with a fake `post`, one visit per record per
  session, a second report for the same record is not sent.

Proving command:
```
pnpm test && pnpm e2e
```

Decision: the same as item 17.

### 19. The creator's data page

Goal: `/hub/creators/<handle>/` shows a creator's records with visits, pickups
and reports from `usage` (spec C-2).

Files:
- `web/src/pages/hub/creators/[handle].astro`: one page per creator in
  hub-data: signature, points, records, commits; a table of their records with
  visits, pickups, reports and the window from `sources.usage`; when `usage`
  is null, the line "Usage opens with the stage-1 service".
- `web/src/pages/hub/boards.astro`: creator rows link to their page.
- `web/test/creators.test.ts`: built from the fixture (usage null), the page
  for `trout-maker` exists and prints the opening line; with a fixture copy
  whose `usage` is filled, 40 and 31 appear.

Proving command:
```
pnpm build && pnpm --filter web test && ls web/dist/hub/creators/
```

Decision: PLATFORM.md section 6 (the last row).

## P - the rules of play

Read [docs/design/GAME_RULES.md](../design/GAME_RULES.md) first. The original
breaches and the owner's rulings are in [DECISIONS.md](../../DECISIONS.md#5-known-breaches-on-2026-10-07).
The order is fixed: P-1 needs no schema
change, P-2 is the schema, P-3 is the content and flips the warnings to errors,
P-4 is the session rung of the ladder; P-5 (health and danger) follows P-2 and
P-6 (the expedition) follows P-3 and P-5, both added 8.10. A collision with a
rule stops the item
and goes to the owner (GAME_RULES.md section 6); it is never resolved in the branch.

### P-1. The collection shelf stops being a build

Status: built 8.10 in the pull request `feat/p3-content` together with P-3 (one
content change, one proving run); live when the owner merges.

Goal: no build opens a panel (G10). `pnpm check` prints no G10 line for the
core content, and the journal is reached by its Log button and the J key only.

Files:
- `content/core/camp/collection-shelf.json`: deleted.
- `game/src/ui/ui.ts`: the branch that opens the journal when the camp's slot
  is `shelf` goes; the `shelf` slot renders like any slot with nothing to
  build (check how `panels.ts` draws an empty slot and keep that).
- `content/values.lock.json`: run `pnpm values`; a camp is not an item, so the
  anchors should not move. If they do, stop and say why in the pull request.
- `tools/test/play.test.ts`: the shelf expectations move to a temporary
  content root (copy `content/core`, add a camp with neither `provides` nor
  `bag_bonus`, run `runCheck(root)` as `template.test.ts` does), so the G10
  rule stays tested after the content goes.
- `README.md`: "a camp with four places to build" becomes three, or names the
  empty one as waiting.

Proving command:
```
pnpm check | grep -c "G10," ; pnpm verify && pnpm e2e
```
The grep prints 0; verify and e2e are green.

Decision: [the breach table](../../DECISIONS.md#5-known-breaches-on-2026-10-07), row 1, after the owner's word.

### P-2. The `find` and `riddle` steps, and ids on map props

Status: built 8.10 in the pull request `feat/p2-find-riddle`, stacked on the danger
docs; live when the owner merges. The fixtures live in the tests themselves, as
`play.test.ts` already does.

Goal: a quest can carry a beat that is not repeat-the-verb, and an inscription
can be paid for by a riddle that cites it. Additive: an old file reads the
same, so `FORMAT_VERSION` does not move.

Files:
- `schema/src/index.ts`: `QuestStep` gains
  `{ kind: 'find', item: Id, clue: Text }` (a bring whose journal line is the
  clue, not the count, until the item is in the bag) and
  `{ kind: 'riddle', clue: Text, props: Id[] (1-4), answer: { kind: 'dig', treasure: Id } | { kind: 'visit', slot: Id, at: 'day' | 'night' } }`.
  Map props gain an optional `id: Id`. `QuestBody` gains `type`, one of the
  twelve palette keys in GAME_RULES.md section 3 (`investigation`,
  `discovery`, `fetch_twist`, `dilemma`, `skill`, `collection`, `tending`,
  `riddle`, `mastery`, `gamble`, `persuasion`, `errand`); optional for one
  release so extensions keep validating, then required. Descriptions on
  every new field.
- `schema/json/`: regenerated with `pnpm schemas`.
- `tools/src/assemble.ts`: a riddle citing a prop id or treasure that does not
  exist is an error; a `find` of an item that is not dig-only is an error
  ("a find must be found, not gathered").
- `kernel/`: `find` completes like `bring`; `riddle` completes when the
  answer's dig or visit event happens, and only then. A test for each, and one
  that a dig elsewhere does not complete it.
- `game/src/ui/panels.ts`: the journal shows the clue for both kinds and never
  the answer; the tracker shows the clue's first line.
- `tools/src/play.ts`: `find` and `riddle` count as beats for G2; G8 becomes
  per prop: a note prop with an id that no riddle cites is reported by id, a
  note prop without an id stays in the count line. G17: two consecutive
  quests of one type in a `requires` chain, and fewer than five types among
  the first ten quests, each a line that names the quests.
- `templates/extension/`: a quest example with a `find` step and a comment
  line in the creators' guide on when to use it.
- Tests: `schema/test` (both kinds validate; an unknown prop is refused),
  kernel tests above, `tools/test/play.test.ts` with fixtures under
  `tools/test/fixtures/play/`.

Proving command:
```
pnpm schemas && pnpm check && pnpm verify
```
Green, and `pnpm check` prints one G8 line per note prop that no riddle cites.

Decision: [the breach table](../../DECISIONS.md#5-known-breaches-on-2026-10-07), rows 2 and 4; a DECISIONS.md entry "two
step kinds, no format bump".

### P-3. The town quests and the ruins riddle; warnings become errors

Status: built 8.10 in the pull request `feat/p3-content`, stacked on P-2; live
when the owner merges. Two things differ from the file list below, both forced
by the P-2 rule that a find is never of something sold or grown elsewhere: the
berries and the herbs that count are new timed plants (`core/bell-bushes` in the
garden behind the ruins, `core/sun-herbs` on a new sun bank up the river) with
items of their own, and the coin is a new one-spot dig under the hill lantern
(`core/lantern-foot`). The coin's reward is Maru's basket, the stand-in for the
place the owner named until the schema has a place reward. The opening recut B
(10.10) added the place reward (`reward.opens`): the coin now gives gold and the
herb tea recipe, and the quest after it, the arch at night, opens a place.

Goal: the five rows of [the breach table](../../DECISIONS.md#5-known-breaches-on-2026-10-07) are closed in the content, and
`pnpm check` prints "0 errors, 0 warnings" on the core content.

Files:
- `content/core/quests/three-fruits.json`: a `find` of `core/berry` with
  Maru's clue (where the bells rang); `content/core/npcs/elder.json` carries
  the question in the giver's line (G1).
- `content/core/quests/herbs-for-pell.json`: a `find` with Pell's clue (where
  the mist is thin at noon); reward adds the herb stew recipe (G4).
- `content/core/quests/a-coin-for-maru.json`: a `riddle` whose props are the
  three ruin stones (the carved marks and the two lantern statues) and whose
  answer is the dig under the statue that faces the hills; reward per the owner's ruling, inside the reward types the schema
  has (items, recipes) unless P-2 added a place.
- `content/core/map.json`: ids on the inscription props a riddle cites; each
  note is at most two lines and reads as a clue (G8, G14). The four notes
  that pay into no riddle are removed (the owner's ruling, 7.10); they come
  back with the arc they seed.
- Every core quest declares its `type`; the chain of six covers at least four
  types of the palette, and no two in a row share one (G17).
- `content/core/npcs/elder.json`, `trader.json`: Maru's first meeting cut to
  three boxes with the rest behind his topics; every box within 80
  characters; Pell's standings at two boxes (G14, G21). The voice sheets in
  GAME_RULES.md section 3 are the measure: a reviewer hides the names and
  tells the two apart.
- `tools/src/play.ts`: `PLAY_LEVEL` becomes `'error'`; the test that pinned it
  to `'warning'` flips.
- `game/e2e/opening.ts`: one riddle solved end to end after the town.
- The pull request carries a Puzzlon chart of the riddle (TOOLKIT.md section
  B) and the owner's phone run of the two quests in Twine or in the preview.

Proving command:
```
pnpm check && pnpm verify && pnpm e2e
```
`pnpm check` ends with "0 errors, 0 warnings. Everything passes."

Decision: [the breach table](../../DECISIONS.md#5-known-breaches-on-2026-10-07), rows 2-5, after the owner's word; closes
the DECISIONS.md entry "The play rules warn until the core content is
rewritten".

### P-4. The day summary and the morning change

Goal: a session ends on a mark and the next one opens on a change (G16, the
last two rungs of the ladder, a comparison study (kept private) gap 6). The change is the
valley's: the morning after a night slept or played through, on the game hour.
A return after time away opens at the hour the valley was left (G28). The day
ends when the player sleeps, or at 05:00 when the night is played through; the
summary comes then, before the morning toast, and waits until the player stands
in a safe place (CR-96).

Files:
- `kernel/`: the day clock emits a day-ended event with the day's counts
  (found, built, learned, coins) if it does not already; a test.
- `game/src/ui/panels.ts`: a day-summary panel from that event: three lines of
  counts, one line naming the next open question from the journal, one
  button. Two lines of text per box (G14).
- `game/src/text.ts`: the morning toast from what respawned overnight ("The
  grove grew back"), from the kernel's respawn data, no new content field.
- `game/e2e/opening.ts`: runs to the first day end and reads the summary.

Proving command:
```
pnpm verify && pnpm e2e
```
Green; the e2e log prints the summary's first line.

Decision: GAME_RULES.md section 2, rows "Session end" and "Day 2".

### P-5. Health, danger and the fall

Goal: the valley has a dangerous hour and a fall that costs the outing (G30-G35).
The food bar is the health bar; a hazard takes health by a rule; at zero the
outing is lost and the player reappears in the last town; nobody falls
unwarned. After P-2, and right after CR-24 and CR-37 (decided 10.10). The
opening ends at the night ruins' entrance, which is a safe area; the danger
starts one step inside.

Files:
- `schema/src/`: `food.satiety` becomes `food.heal`; a `hazard` prop kind on
  map props (`kind`: `pit`, `trap`, `predator`, `bad_herb`, `deep_water`;
  `window`: `night`, `mist`, or `any` for `bad_herb` alone; no field names an item
  as its answer, G34); a `safe`
  reading read from the danger level and a camp's fire, never set by hand (all
  ground at level 0 with the town and the night ruins' entrance, and a camp
  while its fire burns, another player's only for a guest with a deal; CR-88,
  CR-95); a shop or kit item may carry `heal`.
- `content/core/params.json`: `satiety_cap` and `satiety_drain_per_min` become
  `hp_cap` (grows with stamina as before) and `hp_low_pct` (below it, work slows
  as the empty bar did). No drain by the clock (G28).
- `kernel/src/state.ts`, `step.ts`, a new `hazards.ts`: `satiety` and
  `satietyAt` become `hp` (milli-points, no lazy drain); an `outing` record
  (the bag as it was when the player last left a safe area, the quests then in
  progress with their steps, the last town); events `hurt` (hazard, amount), `fall` (where, what was lost), `reappear` (the last town, a
  random tile inside its bounds from the state's random stream); on a fall each
  item keeps the smaller of its count when the outing began and at the fall, so
  a fall gains nothing, each quest goes back to the step it stood at when the
  outing began, the player stands in the last town, the clock does not move;
  the hazard rules of G34 (predator: hunts after dark and
  in the mist, the chase ends at a safe place; pit: damage where the floor is
  broken, lit by day; trap: visible by day; bad herb: raw hurts, cooked heals;
  deep water: the river without its bridge at night). Chance through the state's random stream (R1-R5).
- `game/src/ui/ui.ts`: the meter reads health; `game/src/ui/panels.ts`: `Eat`
  heals, a first-aid kit heals from the bag; `game/src/scenes/world.ts`: the
  countdown to nightfall or to the mist's coming at the screen's edge outside
  a safe area (the first levels: a banner too); the lantern lit and one warning
  box, once per night, when the player enters the mist, the mist arrives,
  the player leaves a safe area after dark or dark arrives outside one (G31,
  G14, CR-94); the lantern is a sign, never a shield; hazard
  sprites shown by day, hidden or moving in the dark; the fall (crosses for
  eyes, the sprite sinks into the ground, one box) and the reappearance in
  town; no pin, no journal line, nothing to go back to.
- `content/core/shops/trader-shop.json`, recipes, the kit: the healing things (a
  first-aid kit to buy, a bandage from herbs to make). No thing answers a
  hazard (G34, decided 10.10).
- `tools/src/play.ts`: the G30 and G34 rows of GAME_RULES.md section 8 become
  checks.
- Tests: a hunting hazard is harmless by day and hurts at night; a bad fruit
  hurts at noon; a fall drops the outing's finds, puts each quest back to
  the step it stood at when the outing began and reappears in the last town inside its bounds; reaching a safe
  place ends the chase; a replay reproduces a fall and its tile; no state change by
  the clock alone.

Proving command:
```
pnpm verify && pnpm e2e
```
Green; the e2e run walks one step past the night ruins' entrance at night,
falls, and reappears in town with the outing's basket gone and the quest at
the step it stood at when the outing began.

Decision: DECISIONS.md 2026-10-08, the falling entry; GAME_RULES.md G30-G35.

### P-6. The expedition container: the night ruins

Goal: a place with a structure (G36-G37): entered under the bells' clock, three
to five problems of different types with hazards among them, a climax, a reward
that opens a place by day, a soft failure. After P-3 and P-5.

Files:
- `schema/src/`: an `expedition` content kind: `place`, `window` (the hours),
  `chain` (quest ids, G17 across them), `climax`, `reward` (the slot that
  opens), `on_miss` (`wait` is the default and the only value in stage 1).
- `kernel/`: the window as a rule (at the last bell the mist walks the player
  to the arch, no damage), the chain's progress kept across nights, the reward
  applied at the climax.
- `content/core/`: the first expedition, the night ruins, with an opening of its
  own: the first ten minutes already use the arch and the three-stones riddle
  and end at the entrance (decided 10.10). Its beats: the gamble at the
  hill-facing statue, the lantern kept lit as light to see by (never a shield,
  G31), the last bell. Written in P-3's
  style, after P-3.
- `game/src/`: the bells as the clock on screen inside the place, the exit at
  the last bell, the climax beat (G13, G25).
- `tools/src/play.ts`: the G36 row of section 8 becomes a check.
- Tests and e2e: enter, miss the last bell, return the next night, finish; the
  reward opens the slot by day.

Proving command:
```
pnpm verify && pnpm e2e
```
Green; the e2e log prints the climax line and the opened slot.

Decision: DECISIONS.md 2026-10-08, the expedition entry; GAME_RULES.md G36-G37.

Designed 2026-10-13 (DECISIONS.md, the entry on the three frames; NEXT.md section 14): the kind
carries `bells` and `exit`, a quest of the chain begins only inside the place inside the window,
the chain of the night ruins is stealth, gamble, tending, riddle (sections 12 and 13 build the
round and the fire it uses), and the climax opens the stair under the hall. Built in two pull
requests: the container, then the ruins.

## S - the story (after the owner's rulings in STORY.md, 2026-10-10)

Read [docs/design/STORY.md](../design/STORY.md) first: the folds, rules S1-S6,
the three beliefs and the lean. The order is fixed: S-1 and S-2 need no belief
and go first, since G21 needs them anyway; S-3 is the belief kind, S-4 the lean
and the choice, S-5 the checks, S-6 the first story content. Every item is
additive, so `FORMAT_VERSION` does not move. A line that breaks a voice sheet
or a rule of STORY.md stops the item and goes to the owner.

### S-1. Lines with conditions

Status: built 10.10 together with S-2 in the pull request `feat/story-lines`; live when the owner merges.

Goal: a character notices that the world changed. A remark waits for its
condition, is said once, and the most specific one wins (salience); a topic
can wait for the world too (G21).

Files:
- `schema/src/index.ts`: a `When` object, every field optional, all must hold,
  at least one given: `done`, `active`, `not_done` (quest ids), `restored`
  (restore ids), `built` (camp ids), `has` (item ids, one in the bag),
  `visited` (slot ids), each 1-4 ids; `time`: `day` or `night`. `NpcBody`
  gains `remarks` (at most 16): `{ when, say: Text[1-2], priority?: 0-9 }`.
  A topic gains an optional `when`; topics go to at most 8, of which the menu
  shows four.
- `kernel/src/story.ts` (new, exported): `holds(bundle, state, when)`,
  `weight(when)` (the number of ids and conditions it names) and
  `pickRemark(bundle, state, npcId, heard)`: of the remarks that hold and are
  not in `heard`, the highest priority, then the highest weight, then the
  first in the file. Pure; it reads the state and changes nothing.
- `tools/src/assemble.ts`: an id in a `when` that names nothing is an error.
- `tools/src/play.ts`: a remark is a standing line (two boxes at most, G21);
  remark boxes count for G14.
- `game/src/session.ts`: the save gains `heard?: string[]`
  (`<npc>#<index>` for a remark, `<npc>?<index>` for a topic asked), next to
  `met`.
- `game/src/ui/ui.ts` (`talk`): after the first meeting, the picked remark is
  said in place of the standing line and marked heard; the topic menu shows
  the topics whose `when` holds, the ones not yet asked first, four at most.
- `content/core/npcs/`: a remark or two per character that proves it, on the
  voice sheets.
- Tests: `kernel/test/story.test.ts` (each field of `When`; priority beats
  weight, weight beats order; a heard remark steps back), the schema
  refusing an empty `when`, `tools/test/play.test.ts` for a three-box remark.

Proving command:
```
pnpm schemas && pnpm verify
```

Decision: DECISIONS.md 2026-10-10, the folds entry; STORY.md section 5.

### S-2. Lines on the quest and the place

Status: built 10.10 together with S-1 in the pull request `feat/story-lines`; live when the owner merges.

Goal: no story line is hardcoded in the client. The giver's offer, the line
while the player is on it and the thanks live in the quest file; the
narrator's line when a place is mended lives in the restore file.

Files:
- `schema/src/index.ts`: `QuestBody` gains `talk?: { offer?: Text[1-3],
  waiting?: Text[1-2], done?: Text[1-3] }`; `RestoreBody` gains
  `done?: Text[1-2]`, the narrator's words. `{name}` in a line is the
  player's name.
- `game/src/ui/ui.ts`: `questTalk` says `offer` (else the summary) before the
  reward, `waiting` (else the summary) before what is still needed;
  `storyBeats` says a quest's `done` in its giver's voice and a restore's
  `done` in the narrator's, and holds no line of its own.
- `content/core/quests/three-fruits.json` and
  `content/core/restores/old-bridge.json`: the two lines that `storyBeats`
  held, cut to boxes of 80 characters (G14).
- `tools/src/play.ts`: `offer` and `done` three boxes at most, `waiting` two,
  every box counted for G14.
- Tests: the play rules on a four-box offer; the e2e opening still reads the
  bridge line.

Proving command:
```
pnpm schemas && pnpm verify && pnpm e2e
```

Decision: as S-1.

### S-3. Beliefs as content

Goal: the three beliefs of STORY.md section 3 are files a creator can read and
cite, and a character names the one it holds.

Files:
- `schema/src/`: a `belief` content kind: `name`, `mist` (what it says the
  mist is), `asks` (what it says to do), `readings` (2-8 of
  `{ bone: Word, text: Text }`). The bones are words, the same in every file
  (S3); the glossary of S-5 lists them. `NpcBody` gains `belief?: Id`.
- `tools/src/load.ts`, `tools/src/assemble.ts`: the kind loads like the
  others; an unknown belief on a character is an error.
- `content/core/beliefs/`: `menders.json`, `wakers.json`, `keepers.json`,
  each reading at least two of the bones of S3.
- `content/core/npcs/elder.json`: `"belief": "core/menders"`. Pell holds none.
- `templates/extension/` and `docs/creators/README.md`: a belief example and
  one paragraph on S1-S6.

Proving command:
```
pnpm schemas && pnpm verify
```

Decision: STORY.md sections 3 and 7.

### S-4. The lean and the choice

Goal: what a player does leans toward a belief, the kernel keeps it, and the
world shows it; no number ever reaches the screen.

Files:
- `kernel/src/state.ts`: `player.lean: Record<string, number>`, whole numbers,
  clamped to a parameter range; nothing changes it by the clock (G28).
- `schema/src/index.ts`: a `choice` step for `dilemma` quests: `ask` (Text) and
  2-3 options `{ say: Text up to 40, lean: { belief: Id, by: -10..10 }[] }`;
  `When` gains `lean: { belief, min }`. A dilemma quest has exactly one
  choice step, and every option leads on (G12).
- `kernel/src/step.ts`: a `choose` action that completes the step and applies
  the option's lean; a test that a replay gives the same lean.
- `game/src/ui/`: the options in the giver's dialogue; nothing that shows a
  lean.
- `tools/src/play.ts`: a dilemma without a choice step, or an option that
  leans nowhere, is an error (G12).
- The world's lean (the sum of a shared world) waits for stage 2.

Proving command:
```
pnpm schemas && pnpm verify
```

Decision: STORY.md section 4.

### S-5. The story checks

Goal: what STORY.md and G22 can test on content is tested.

Files:
- `content/core/glossary.json` (a new `glossary` kind, extensions may add
  their own, prefixed): the valley's names and the bones.
- `tools/src/play.ts` (or `tools/src/story.ts`): a capitalised word in a line
  that is not at the start of a sentence and not in a glossary, a character's
  name or a title is a warning (G22); a narrator's line (a journal summary, a
  clue, a restore's `done`) with "long ago", "ancient", "the old ones" or "in
  the old days" is a warning for a person to read (S1); a bone that fewer
  than two beliefs read is an error (S4).
- Tests in `tools/test/play.test.ts` for each.

Proving command:
```
pnpm check
```
Prints no S line for the core content.

Decision: STORY.md section 5.

### S-6. The first story

Goal: the beliefs are heard in play. After S-3 and S-4.

Files:
- `content/core/npcs/trader.json`: a topic "Rumours" in Pell's voice that sells
  all three tellings; a remark that tells first the one the player leans to.
- `content/core/npcs/elder.json`: Maru's Mender lines behind a `when`.
- `content/core/quests/`: the first `dilemma` quest, from Maru or Pell (a new
  character waits for the owner to approve a voice sheet, G20).
- The opening's text from the recut (DECISIONS.md, option B) when it lands.

Proving command:
```
pnpm verify && pnpm e2e
```

Decision: STORY.md section 7.

## Open ends

What was approved, decided or found and is not finished. One row per item, in the shape of `docs/design/CRAFTING_AUDIT.md`, Appendix D: an id, what is open, where it lives, and the check that closes it. A row leaves the list when its "closes when" is true on `develop`; nothing is closed in conversation.

Closed ends the code still cites: CR-8, CR-16 and CR-22 were closed by DECISIONS 2026-10-09 "Crafting wave 3 as built"; CR-17 and CR-18 by "The crafting economy as built" (2026-10-09); CR-11 by "Crafting wave 4 as built" (2026-10-09).

| Id | What is open | Where | Closes when |
|---|---|---|---|
| CR-2 | A removed item is dropped from a save, not converted (R5). Decided 10.10: demo saves are dropped once when the new opening lands, with one short notice on the title screen; from then on every change only adds and a save always loads (CR-62). | `game/src/session.ts` | a conversion record exists in the schema and `adapt` applies it, before stage 2a saves |
| CR-3 | R12 names min, max, step and cooldown per parameter; the params carry min, max and step, no cooldown, the check reads min and max only, and r is votable though "fixed for good". | `content/core/params.json`, `tools/src/check.ts` | the check reads the step and a cooldown, or the review is amended |
| CR-4 | G3 has no check and no checklist question. | `docs/design/GAME_RULES.md`, `tools/src/play.ts` | a play rule counts visible steps, or section 8 records G3 as reviewed by hand |
| CR-5 | Restores and camp parts carry `active_ms` outside the bounds check. | `tools/src/check.ts` | the `timed` list includes them |
| CR-6 | Stale texts about the check: "!" lines, rules G1 to G16, kernel rules R1 to R11. | `docs/design/GAME_RULES.md`, `AGENTS.md`, `CONTRIBUTING.md`, `docs/design/TOOLKIT.md` | one docs sweep |
| CR-7 | Professions are core-only, against spec 8 and 11; held so by the extension-reach decision for now. | `schema/src/index.ts`, `tools/src/assemble.ts` | the stage that opens professions to extensions, with its own decision |
| CR-10 | Quest gates by profession or character level for the non-crafter's roads; decided 10.10 (the sweep): a quest carries a level band for matching only, never a gate, and the game never says a level is too low. | `schema/src/index.ts` | a quest may name a level band used only to offer it, and a quest outside a player's band can still be taken |
| CR-12 | A weapon slot waits for the combat wave, after the foundation (DECISIONS 2026-10-19, G35 is the demo's rule). | roadmap | the combat wave |
| CR-13 | Metal content waits for its discovery. | roadmap | a vote or an accepted proposal |
| CR-14 | A broad recipe template can pass its bound today and fail on a later merge when another creator adds fitting items; the guide says to keep templates narrow. Decided 10.10 (the sweep): a template fits core items, its own creator's items and items that name its family on purpose. | `tools/src/assemble.ts` | a template fits only core items, its creator's items and items naming its family, and the merge check refuses the joining pull request, never the old template |
| CR-19 | The trader pays one price whatever the supply. Decided 9.10: a free market, a stock per item that moves the trader's and the shop's prices inside R8's band and drains with game time. Timing decided 9.10: the build right after crafting wave 4, one market per world, tuned in the demo; at stage 4 the players of a world share it. | `kernel/src/state.ts`, `kernel/src/step.ts` | the market stock and its prices exist with tests, and the trader shows today's price |
| CR-20 | No upgrade recipe: an item and more materials that give the next tier of the same item, whose miss keeps the item whole. | `schema/src/index.ts`, `kernel/src/step.ts` | such a recipe exists and its miss keeps the item, with a test |
| CR-21 | Worn effects are pluses only, so a set cannot trade one task for another. | `schema/src/index.ts`, `tools/src/check.ts` | a worn effect may carry a minus inside its tier's cap, with a check and a test |
| CR-26 | Bots, AI that plays for an absent player, and cheating: no rule beyond what the kernel review holds (named as a need 9.10; A1 answered 9.10). | the stage 2a design | the stage 2a design holds A1's rules: a program may advise and never act, the signs of a program at play, a first offense burns what it made and blocks two weeks, a second blocks for good, a farm is a loop (CR-43) |
| CR-28 | Every built station is labelled "Cook at the <title>", so the workshop reads "Cook at the Work stone". | `game/src/scenes/world.ts` | only the fire says cook, and the other stations say make |
| CR-29 | The map offers "Build:" only for the first part of an empty slot, never an upgrade; the craft panel's upgrade row covers it for now. | `game/src/scenes/world.ts` | the map offers the upgrade too |
| CR-30 | The thirteen items of crafting wave 3 reuse kit icons: reed as the herb, reed cord and the sandals as the branch, dyed cord as the berry, the woven mat, both baskets and the hat as the basket, flakes as the stone, the blade as the pottery shard, both trowels as the trowel, the charm as the stone idol; the three workshop parts stand as the mossy rock, the stump and the shelf. | `content/core/recipes/`, `content/core/camp/`, `content/core/resources/reed-bank.json`, `content/core/templates/dye-cord.json` | the asset sidecar draws them |
| CR-31 | With the made share (CR-18) the values report puts tier-3 making at 2115.0 to 3802.5 gold an hour (median 2958.8), against 23850.0 to 27600.0 at tier 1, 11221.2 to 18360.0 at tier 2 and 7200.0 to 7920.0 for gathering. The share lifted tier 1 most, because its inputs are raw and the report counts what goes in at the trader's price for it. At its own level and before luck a tier-3 try still pays less than gathering: the miss risk and times close to the average-try bound (CR-16). Each level above the recipe's adds 5 percent to the chance. | the values report (`tools/src/making.ts`), `content/core/recipes/`, `content/core/params.json` | a decision on the tier-3 rate (longer tier-3 times, fewer inputs, a higher tier-3 chance or a larger miss share) is in DECISIONS.md and the report reads it |
| CR-32 | Gear that fits the task counts on the side of skill (decided 9.10 with CR-17), but no worn effect names a task: `craft_chance_pct` rides on the side of luck, under `craft_luck_max_permille`. | `schema/src/index.ts`, `kernel/src/step.ts` | a worn effect that fits a recipe's task adds to the skill side of the chance inside its tier's cap, with a check and a test |
| CR-37 | Each character begins its own way (decided 9.10, C1): a starter holds attributes and a look only, every character wakes at the map's one spawn with an empty bag, and the opening chain is a fixed list. Decided 10.10: three starters, the forager, the digger and the explorer, where the content has two. Superseded in part on 22.10: the starters retired for the races and the wake pockets (DECISIONS 2026-10-22, decisions 9, 43 and 44) and `content/core/starters/` no longer exists; re-keying or closing the row stays with its owner. | `schema/src/index.ts` (the starter's place to wake and kit, a quest's starter), `kernel/src/step.ts` (start), `content/core/starters/`, `content/core/quests/`, `tools/src/check.ts` (the kit band, the attribute total, the effort band), `tools/src/play.ts` (the opening chain from content, a walk per starter), the opening's walk in `game/e2e/` | each starter wakes at its own place with its own kit and first task, every start holds an axe before the first fire (the forager wakes with it, the digger digs it up, the explorer finds it hidden by the bridge with its senses, and the explorer's senses have an animation of their own in place of the dig-site hint circle), and the check refuses a kit outside the band, an attribute total that differs, or a start outside the effort band |
| CR-38 | One internal difficulty scale and danger by area (decided 9.10, S3): no area carries a danger level, and nothing rates areas, quests and recipes on one scale. | `schema/src/index.ts` (an area's `d`), `content/core/params.json` (`difficulty_ratio_permille`, `hazard_bp`, `hazard_hp`), `content/core/map.json`, `kernel/src/` (hazards by area), `tools/src/check.ts` (the scale's band per step) | every area outside the town carries `d`, a hazard's chance and harm follow `d` by the rule, and the check refuses an area or a recipe whose asks fall outside the scale's band |
| CR-39 | Places and areas carry what competition will need (decided 9.10, S4): no place has a controller, no area a protection level, and the ledger counts gold minted and burned with no reason. | `schema/src/index.ts`, `kernel/src/state.ts` (the ledger), `content/core/map.json`, `tools/src/check.ts` | every place has a controller (default public), every area a protection level (safe or wild in the core), every movement of gold a reason from a closed list, and the check refuses an area between players while combat is closed |
| CR-40 | Boards and the mark of the top (decided 9.10, Q4): the verified boards are built (`server/src/boards.ts`, DECISIONS 2026-10-21, NEXT 18 g); what stays open is quest points, exploration, giving, per-profession and character-level boards and the mark of the top. | the stage 2a server (boards from server state only), `kernel/src/state.ts` (the ledger: given to the town, gifts), `content/core/params.json` (`marked_top`), the road thieves (once weapons come, CR-12) | the server ranks worth (gold, plus goods and places at the trader's pay today, places counting nothing while houses and plots are paused, plus what was given to the town; a gift counts to the giver), character level, each profession, quest points (each finished quest's difficulty once), collection, exploration and giving, with filters by season, world, starter and friends; the top `marked_top` of a world's worth board carry the mark, and, once weapons come (CR-12), road thieves come to them outside the towns more often by rank |
| CR-41 | A season adds and nothing leaves (decided 9.10, Q5): content cannot name the season that brought it, and nothing stops content from carrying an end date. | `schema/src/index.ts`, `tools/src/check.ts` | content may name the season that brought it, and the check refuses an end date or a closing window on any content; only a season's board and its titles close; a season runs on the months of a season of the year (a quarter) under its theme's name, with the theme announced a month ahead (decided 10.10: one season, not two) |
| CR-42 | The valley's year is the real year (decided 9.10): the kernel knows the hour but no date, no season of the year and no holiday. | `kernel/src/state.ts` (the date as a recorded input), `schema/src/index.ts` (holidays as data: name, real dates, what they give), `tools/src/check.ts` | the season of the year and the holidays follow the real date given to the kernel as a recorded input, a holiday carries the valley's own name and comes back every year, what it gives is that year's only (decided 10.10: a look or a title marked with the year, G28's one last chance) and the check refuses a holiday that gives anything but a look or a title bound to the character and marked with the year, and a node or find table names the seasons of a thing of its season or a rate per season of the year, while the check refuses a thing of one season without an all-year thing of its class and a quest step that names one; a valley takes its half of the globe from the time zone when the account opens, a shared world holds one half set when it opens, and a holiday tied to a season of the year falls six months later under a southern calendar |
| CR-43 | Gold entering a world (decided 9.10, D4): no daily cap on the trader's pay per account, no automatic step of the trader's shares, and no daily balance of the books. | `content/core/params.json` (`trader_day_cap`, the step of `k_permille` and `k_craft_permille`), `kernel/src/state.ts` (the ledger, double entry), the stage 2a server (the daily balance and the flags) | the trader pays an account at most `trader_day_cap` a day, the shares step by the rule inside their voted bounds, every movement of gold is written twice, the daily sum of balances equals gold minted less gold burned or trade between players holds, and the flags of the entry are raised; starting gold and kit are bound to the account, its first trades open after `new_account_hold` of active play, a suspected loop holds its accounts, a person reads the trail and decides the block, the player is told why in plain words and may appeal once to another person, and a loop found blocks its accounts and burns what it made with the reason `forfeit` |
| CR-44 | The creators' pool (decided 9.10, D5): no rule moves gold to creators. | the stage 4 server (the weekly pool from the action logs), `kernel/src/state.ts` (the ledger, reason `royalty`), `content/core/params.json` (`creator_pool_permille`, the attribution shares) | each week a share of the gold that left the world is split by active seconds in each creator's content, at most 2 hours per account-day, 60, 20 and 20 to the activity, the place and the quest, gear is paid from its sale, and the ledger writes the pool as gold moved, never minted |
| CR-45 | Nodes in a shared world (decided 9.10, Q7): nothing says whose a node's state is once players share a world. | the stage 4 server, `kernel/src/state.ts` (node state per account), `content/core/map.json` (an area's protection level, CR-39) | in a shared world a node's state, a felled tree's included, is kept per player outside the areas between players and shared inside them |
| CR-46 | Bought looks (decided 9.10, Q6): no item knows whether it was bought or found. | `schema/src/index.ts` (a bound flag on an owned look), `kernel/src/step.ts` (trade and sell refuse it), the stage 6 payments | a look bought with money or premium currency is bound to the account and every trade or sale of it is refused, while the same look found in the game trades |
| CR-47 | Players' words (decided 9.10, Q9): no note, no chat, no filter. | the stage 4 server (notes), the stage 7 server (bubbles), `content/core/params.json` (`notes_max`) | a filter reads every note and line before others see it and refuses rude words, links, personal details and money offers; notes can be marked helpful, reported, hidden per player and fade; chat is bubbles over the head seen nearby, with no private channel; notes and chat are accepted only in the game's languages, and each player sees those in their own |
| CR-48 | Player shops (decided 9.10): a player cannot sell to another. | the stage 4 server (listings held by the server), `kernel/src/step.ts` (buy from a listing inside R8's band) | a player lists goods at a price, the server holds them, the shop sells on the town's market board (at the owner's house too, if houses come back; they are paused since 10.10), from stage 7 a sign over the player shows it open too (CR-91), bound items cannot be listed, and every sale is written to the ledger with the reason `price` |
| CR-50 | The sale fee (decided 10.10): a sale between players pays nothing. | `content/core/params.json` (`sale_fee_permille`, bounded), `kernel/src/step.ts` (a sale burns the fee) | every sale between players burns `sale_fee_permille` of its price from the seller's side, counted in milli-gold and rounded up (amended 10.10), with the reason `tax`, and listing, changing a price and taking goods back stay free |
| CR-51 | Prices between players (decided 10.10, the sweep): there is no band, and R8 called them free. | `kernel/src/step.ts` (a listing and a buy inside the band), `content/core/params.json` (`trade_max_permille`, `shop_max_permille`, bounded) | a listing's price below the trader's pay today or above `trade_max_permille` of `r*V` is refused, a worn tool's band follows its uses left, an item with no V cannot be listed, and the shop's price stops at `shop_max_permille` of `r*V` |
| CR-52 | Two funds and the premium currency (decided 10.10, the sweep): nothing keeps money and gold apart. | the stage 4 server (the pool and royalties), the stage 6 payments | royalties are cut from gold already leaving, with the reason `royalty`, and never minted; the money fund and the gold pool never convert; premium currency is bought with money only, is never traded, given or turned into gold, buys only bound things and counts on no board |
| CR-53 | One person, one account in a world (decided 10.10, the sweep): nothing counts accounts per person. | the stage 2a design (sign-up says it), the stage 4 server (loops, inputs) | one person's accounts trading in a world are an exploit loop, trade for money is a loop for both sides, input sent to two accounts at once is flagged as a program, and accounts found to be one person's count as one for every limit |
| CR-54 | Bounds on the flow of gold (decided 10.10, the sweep): the daily cap follows the reference player, refunds count as nothing, the pool and the trader's share can add up to a pump, the step is not per world, and r keeps a range. | `content/core/params.json` (`trader_day_cap`, `creator_pool_permille`, `k_craft_permille`, `r_mg_per_value_ms`), the stage 4 server (the books) | the daily cap is 8 active hours at the kernel's ceiling for the account's level and resets at 00:00 UTC; the pool and the step count burns net of refunds; the check refuses top bounds of `creator_pool_permille` and `k_craft_permille` that reach 1000 together; accounts under `new_account_hold` give no creator seconds; the step is per shared world and never above its start; `r_mg_per_value_ms` has its min and max at its value |
| CR-55 | Starting gold and the kit (decided 10.10, the sweep): the starting gold is a bound balance beside the purse (built in kernel 0.15.0: `player.boundGold`, spent first at the shop, its own `bound` fund in the gold ledger, shown as "starter gold"; the trainers and the settlement spend it when they exist), and kit items trade until the bound-kit part is built. | `kernel/src/state.ts` (a bound balance), `schema/src/index.ts` (bound kit items), `pnpm check` (the kit's band) | starting gold is a bound balance spent first and only at the shop, the trainers and the settlement; kit items are bound to the character; the kit's band is measured at the shop's price, or at V where no shop sells the item |
| CR-56 | The miss table's ceiling (decided 10.10, the sweep): a miss table could pay more per miss than missing costs. | `content/core/params.json` (`miss_value_max_permille`, 500), `pnpm check` | the check refuses a miss table whose expected value per miss reaches `miss_value_max_permille` of the hit's output value |
| CR-57 | The ledger's reasons (decided 10.10, the sweep): mints and some movements have no reason in the closed list. | `kernel/src/state.ts` (the ledger), `docs/design/SETTLEMENT.md` 3.9 | the closed list carries `pay`, `reward` and `find` for mints and `gift`, `donation`, `escrow` and `closed` for movements, and a gift to the town counts in worth at that day's trader pay |
| CR-58 | The store, a full bag and selling offline (decided 10.10, the sweep): nothing says where returns go, what a full bag does, or where a player with no house sells offline. | `kernel/src/step.ts` (an action needs room for its output), the stage 4 server (the store, the town's market board) | a gather or a craft does not start without room for its output, a reward that does not fit waits with its giver, returns go to the one store and may run over it, and a player sells offline from the town's market board (houses are paused since 10.10) |
| CR-59 | The clocks (decided 10.10, the sweep): nothing says which clock a parameter of time runs on, and a shared world cannot pause for one player. | `content/core/params.json` (each parameter of time names its clock), the stage 7 server (one hour for all, `logout_countdown_s`) | every parameter of time names its clock (CR-93); daily caps reset at 00:00 UTC; from stage 7 a world's hour pauses for no window, a quit outside a safe area waits `logout_countdown_s`, and no hazard strikes during a minigame |
| CR-60 | A miss turns up something, never an empty hand (decided 10.10, G15): a miss keeps one unit half the time and otherwise nothing, and no node has a miss table. | `schema/src/index.ts` (a node's `miss` rows, each an item and a weight), `kernel/src/step.ts` (gather), `kernel/src/values.ts` (the rows count in the node's value and the rarity budget), `content/core/resources/`, `tools/src/check.ts` (G15) | every node has a miss table whose rows are things with a value, a miss draws a row through the kernel's random stream, the jackpot strip stays, and a creator adds a surprise by adding a row. **Superseded 20.11: work has no miss (G15, DECISIONS 2026-11-20); a craft's miss is G40's.** |
| CR-61 | First-tier recipes are known from the start, higher tiers are dug up (decided 10.10): all eleven recipes of crafting wave 3 are `known: start`. | `content/core/recipes/`, the find tables of the ruins, `tools/src/check.ts` | every tier-2 and tier-3 recipe is `known: found` and sits in a find table or a dig reward, every tier-1 recipe stays `known: start` except a recipe a quest gives, which stays that quest's reward (decided 10.10 afternoon, the herb stew and the herb tea of the first helps among them), and a test learns one by digging |
| CR-70 | Progress in a shared world (decided 10.10, the sweep): nothing says what is shared, and a character could be in several worlds. | the stage 4 server | the opening, restores, riddles and quests are kept per player; a street that opens plots is a group restore once per town whose sign names its helpers; a tree between players stands on one chop timer; a character is in one shared world at a time, trades through its market, moves free once a content season, and counts its house, its draw entry and a holiday's reward across worlds |
| CR-71 | Freed plots, holds and blocks (decided 10.10, the sweep; the plots are paused with houses since 10.10, the holds and blocks stand): a freed plot goes to the first comer, and a hold has no end. | the stage 4 server, `docs/design/SETTLEMENT.md` 3.2, `content/core/params.json` (`plot_signup_days`, `hold_max_days`) | a freed plot is drawn after `plot_signup_days` of sign-up; a hold lifts after `hold_max_days`; the settlement clocks stop under a hold or a block; a forfeit takes only from the loop's own accounts; a block for good returns places at once and burns holdings with the reason `forfeit` |
| CR-72 | Closing an account, age and keeping data (decided 10.10, the sweep): none is written. | the stage 2a design (sign-up, closing), the stage 4 server | an account closes inside the game after 30 days, its gold and goods burned with the reason `closed` and its name "a traveller"; an account under age closes at once; sign-up keeps only whether the age passed and the country; notes and chat are kept 30 days after fading, action logs 90 days, the ledger without a name |
| CR-73 | Words between players (decided 10.10, the sweep): no ladder, no moderators, no rule for names or blocks. | the stage 4 server, the team | a caught word follows the ladder (hidden with a warning, a week without words, off for good; threats, sexual words or personal details blocked by a person; one appeal); two named people moderate from the first stage where players see each other's words; the filter reads every name and text a player sets; a block hides words and tracks and refuses invites |
| CR-74 | Friends, groups and space (decided 10.10, the sweep): no friends, no group signals, and players could block a way. | the stage 4 and stage 7 servers, `kernel/src/step.ts` (placing) | friendship is mutual with a silent refusal; a group talks in a closed set of signals; each finisher of a group step gets its full reward; players pass through each other; a placed thing keeps `place_clear_tiles` from paths, doors, bridges, plots, signs, riddles, digs, nodes and tents |
| CR-75 | The hunters' board (decided 10.10, the sweep): honor could be farmed between friends. | the combat server (after the foundation, DECISIONS 2026-10-19) | honor counts once per marked player per hunter per day, never between friends, a group or one person's accounts, and only when the fall dropped finds |
| CR-76 | Trade safety (decided 10.10, the sweep): a price could change under a buyer, and a theft cannot be undone. | the stage 4 server (listings, the ledger) | a buy carries the price seen and is refused if it changed, the filter refuses words that ask for a password, and a theft shown within 14 days is taken back from the accounts on its trail while a buyer at the listed price keeps the goods |
| CR-77 | The fall's books, health and sleep (decided 10.10, the sweep): the bag from before the outing could return what was spent, and nothing restores the night. | `kernel/src/step.ts` and `kernel/src/state.ts` (with P-5), `content/core/params.json` (`fall_health_permille`) | after a fall each item keeps the smaller of its two counts and a tool the fewer uses; each quest goes back to its step at the outing's start; places count once brought to a safe area; the player reappears with `fall_health_permille` of health; sleep in the own valley moves the clock to 05:00 and restores health; a test that falls and repeats gains nothing |
| CR-78 | No way back is closed (decided 10.10, the sweep): a player with no tools and no gold could have no road back. | `content/core/shops/` (the stall), `pnpm check` (a walk from an empty character) | the stall always sells the axe, the basket and the trowel, the check walks an empty character in a town back to each tool by an activity that needs none, and a find that comes once returns to its spot after a fall |
| CR-79 | Recipe scraps (decided 10.10, the sweep): a dug-up recipe is not an item. | `schema/src/index.ts`, `kernel/src/step.ts` | a scrap is a bag item until read, reading teaches its recipe and uses it up, a dig draws only among recipes neither known nor carried, and an unread scrap is lost on a fall and sells at its dig's value |
| CR-80 | Waits never shorten (decided 10.10, the sweep): the spec has a skill effect that shortens a wait. | `schema/src/index.ts` (the closed list of effects), `pnpm check` | no effect, skill node, camp part or spell in the closed lists shortens a respawn, a growth or a wait, and the check refuses one |
| CR-81 | Holiday bounds (decided 10.10, the sweep): a holiday has no bound on its length or its effort. | `content/core/` (the calendar), `pnpm check` | a holiday lasts at least 14 days, its reward is earned in one ordinary session inside them and asks no return on several days, its dates start at 00:00 UTC, and the demo gives nothing marked with a year |
| CR-82 | Quest points and exploration (decided 10.10, the sweep): what counts is loose. | the stage 2a server (boards) | only quests with a fixed id count, once per player across worlds, by the work part of difficulty; errands and repeatable quests count nothing; exploration counts once across worlds, and once per world on a world's board |
| CR-83 | Menace with a limit (decided 10.10 by the sweep, changed the same day on the owner's word, G46): the spec leaves the content limit open, and the first answer barred all blood. | `docs/design/GAME_RULES.md` G46, the guides for art and text (`docs/creators/README.md`), a store's rating questionnaire | the guides for art and text carry G46 (blood, a wound or a fallen body small, brief and never for show, none on a person at the moment of harm, no rule or number changed), the review checklist's question 11 is asked on every pull request that adds a hazard, a strike or a fall's look, and a store listing answers its rating questionnaire for ESRB E10+ and PEGI 12 |
| CR-85 | The demo's stamp (decided 10.10, the sweep): the reset of saves would take the demo's title away. Built: the `openfold.demo-since` stamp is kept outside the save (`game/src/session.ts`, `DEMO_SINCE_KEY`) and pinned by the reset test; what stays open is the title of D3 reading it. | `game/src/` (a stamp kept outside the save) | a "played the demo since" stamp with its date survives the reset of saves, and the title of D3 reads it |
| CR-86 | The opening on the clock (decided 10.10, the sweep): a road of the opening could wait on an hour window. | `pnpm check` (the opening walk) | the check walks every order of helping, with each (race, pocket)'s kit, on the clock from the starting hour, and refuses a road that waits on a window the start misses |
| CR-87 | The spec lags (decided 10.10, the sweep): v4.6 still carries lines the decisions changed. | `docs/spec/` | v4.7 lands with a list of what changed, built from the DECISIONS.md entry on which text wins |
| CR-88 | One safe place (decided 10.10, the game read as one line): P-5's `safe` flag is set by hand on the town and every camp, while a camp is safe only while its fire burns and ground at level 0 has no reading of its own. | `schema/src/index.ts`, `kernel/src/hazards.ts` (with P-5), `pnpm check` | the `safe` flag is read from the danger level and a camp's fire (all ground at level 0, and a camp while its fire burns), and the protection level from the danger level alone (`safe` at level 0, `wild` above 0, `contested` only for an area between players once combat opens); an outing ends at any safe place; the check refuses a hunting hazard on ground at level 0; in a shared world the opening's ground and the night ruins' entrance stay at level 0 with no tent on them; and the lantern of G31 changes no state |
| CR-89 | One mist (decided 10.10, the game read as one line): the mist the client draws, the mist the story draws back and the mist the hazards read could be three things. | `kernel/` (with P-5), `game/src/` (the drawing), `pnpm check` | the kernel keeps the mist by area and hour as the content sets it, the client draws only what the kernel keeps, in the plain look and the rich one, the `mist` window reads the same mist, and a hunting hazard inside it acts by day at its area's rate, none at level 0 |
| CR-90 | One unit and one name (decided 10.10, the game read as one line): limits are written per player, per account and per character, and the player's name is asked twice. | the stage 2a sign-up, the stage 4 server | an account plays one character in a shared world and every limit counts that unit, and sign-up offers the name given in the opening, read by the filter then and unique in the world joined |
| CR-91 | The world seen at stage 7 (decided 10.10, the game read as one line): the shop's sign, the night, rest and a fire's light were written before players see each other. | the stage 4 and stage 7 servers, `game/src/` | until stage 7 a player's shop sells only on the market board and sleep skips the night in every valley; from stage 7 the sign over a player shows, nobody skips the night, rest restores health over one game hour, `logout_countdown_s` applies outside a safe place, no hazard strikes during a minigame, a camp's fire keeps the hunting hazards off its owner and a guest with a deal, and its light marks how far the camp reaches (CR-95), and no list or sign shows who is online except to mutual friends |
| CR-92 | Won plots, packed houses and the store's chests (decided 10.10, the game read as one line; the plots and houses are paused since 10.10, the store's chests stand): a won plot's first step had two deadlines, a packed house could be raised "on any free plot" that a draw now gives, and the one store had no place to open. | the stage 4 server (plots, the store), `content/core/` (a chest in each town) | every won plot takes its first step within `plot_signup_days` and then holds `build_hold_days` between steps, a packed house is raised only on a plot its owner wins, as that plot's first step, and the store opens at the opening camp's chest, at one chest in each town (and at a house's, if houses come back), never at a tent |
| CR-93 | Every time names its clock (decided 10.10, the game read as one line): a parameter of time does not say whether it counts game hours, real days or active play. | `content/core/params.json`, `schema/src/index.ts` (the parameters' schema), `pnpm check` | every parameter of time names its clock (the game hour, the server's hour, the real calendar, real seconds while connected, or active play) and its unit, and the check refuses one that does not |
| CR-94 | Warnings before the dark and the mist (decided 10.10, the owner's answers of the afternoon): G31 counts down only to nightfall and warns only for the dark, and a camp's fire goes out without a word. | `kernel/` (the mist's coming as the kernel keeps it, with P-5), `game/src/` (the countdown, the lantern and the box), `content/core/params.json` (`fire_warn_min`, on the game hour; named `fire.warn_min` beside the fire's cap and burn since NEXT 13, 13.10) | outside a safe place the countdown runs to nightfall or to the mist's coming into the player's area, whichever is first; entering the mist, the mist arriving, leaving a safe place after dark or dark arriving outside one lights the lantern with the one warning box, at most once per night; and a burning camp warns its owner and its guests `fire_warn_min` game minutes before its fire goes out |
| CR-95 | Camp deals, rest and a fire's reach (decided 10.10, the owner's answers of the afternoon and evening): a camp is its owner's alone, and nothing says where rest restores health besides the town and one's own fire. | the stage 4 server (the deal, held like a listing), `kernel/src/state.ts` (the ledger, reason `rent`), `content/core/params.json` (`fire.safe_tiles`), `kernel/` (the `safe` reading, CR-88) | a camp's owner sets the price of a stay, a passer-by asks, the owner approves, the price moves with the reason `rent`, and the guest is safe and rests at that camp while its fire burns; without a deal another player's camp is no safe place; the camp reaches `fire.safe_tiles` around its fire; rest restores health in a town, at one's own burning camp and as a guest with a deal, and nowhere else |
| CR-96 | When a valley's day ends (decided 10.10, the owner's answers of the afternoon): no text says it. | `kernel/` (the day-ended event, P-4), `game/src/ui/panels.ts` (the day summary) | the day ends when the player sleeps, or at 05:00 of the game hour when the night is played through; the day-ended event and the day summary come then, before the morning toast, and the summary waits until the player stands in a safe place |
| CR-97 | The dressing panel (the owner, 11.10): when worn items are drawn on the character (stage 6, DECISIONS 2026-10-09 "a look layer on the same slots"), a side panel opens with the character enlarged, in more detail than the field sprite, and each worn place (head, top, legs, outfit, feet, jewelry, hand) is changed on it separately. Not built before stage 6; its questions (how large, how many frames at that size, whether the look layer and the work clothes share the panel) go to the owner when that stage opens. | `game/src/ui/` (the panel), the pixel kit (the enlarged character) | stage 6 opens with a design entry for the panel, or the owner drops it |
| CR-98 | A jump (the owner, 11.10): the character hops one tile over a low obstacle, as in Mario, for obstacle courses, quests and mazes (the "dangerous obstacles" of maze tier 4, DECISIONS 2026-10-11 "Maze difficulty is a ladder of four tiers"). Not built before the maze ladder (NEXT 9) lands. Open for the owner when it opens: which key and button (Space and the A button are the action today, `game/src/input.ts`), what a jump may cross (a log, a gap, water) and what it never crosses (a wall, a sealed doorstep), and whether it costs stamina. Crossing is a walkability rule, so it lives in `kernel/` and is pure and integer-only. | `kernel/src/step.ts` (a hop verb), `game/src/input.ts`, the pixel kit (a jump frame per role, after NEXT 4d) | a design entry for the jump lands in DECISIONS with the maze tier that first uses it, or the owner drops it |
| CR-99 | Improvement and discovery, at or beyond the standard for improving gear and discovering materials in an open-world RPG (the owner, 11.10). Already decided and partly built: rare materials come from capacity and gates, never from simple places (DECISIONS 2026-10-09 "Rare value comes from capacity and gates"), luck tilts a find, tiers 2 and 3 are dug up (CR-61), and the workshop climbs three tiers (wave 3). Open, for a design entry: (1) improving an item you own, the open-world fantasy RPG's tempering: a better grade of the same tool or garment for materials at the workshop, inside the power cap (DECISIONS 2026-10-09 "The upgrade: work clothes with a small capped bonus"); (2) a workshop tier that reveals new combinations, beside digging; (3) a harder quest pays rarer things, a reward table by quest difficulty; (4) a very rare high-tier material found by luck while exploring, inside the rarity budget. Comes after the free market (DECISIONS 2026-10-09 "The free market comes right after crafting wave 4") as crafting wave 5; its questions go to the owner as a short comparison with the open-world fantasy RPG, the player-economy MMO and the skill-based MMO first. | `docs/design/CRAFTING_AUDIT.md` (the comparison), `kernel/` (a grade on an owned item), `content/core/` (the reward tables) | a DECISIONS entry for wave 5 lands, or the owner drops a part |
| CR-101 | A personal area for developers (the owner, 14.10): the developer area (`/hub/`) gains a personal part behind a sign-in. Reading stays open to everyone: the roadmap, the creator guide and the MCP's read-only tools. Signing in is optional and opens what is one's own (one's card, own requests, proposals and votes, notices); it is required only where something is written: a request, a vote or a proposal made from the area, and the write tools of an MCP endpoint that a developer's own AI assistant connects to. The ways in: GitHub first, as it is every creator's identity here, then Google; an assistant (Claude, ChatGPT or another) comes in through the same sign-in, by the one the MCP standard defines for remote servers. Not built before the stage 2a design (DECISIONS 2026-10-08 "Stage 2a after the stage-1 service"); it meets the retry lines of DECISIONS 2026-10-07 "The site is an Astro package", "The creator MCP is read-only" and "The hub shows the loop and never casts". Its questions (one account with the player's or a second, DECISIONS 2026-10-09 "An account asks for little"; which writes the area and the endpoint may make, never one that plays, CR-26; what is kept and how an account closes; the minimum age, CR-49) go to the owner when that stage opens. | `web/src/pages/hub/` (the area; the "Your card" box of `web/src/components/ComingSoon.astro`, issue #57), `mcp/` (the tools an endpoint would serve; stdio only today), the stage 2a server (sign-in, sessions) | a DECISIONS entry for the developer area lands (the ways in, what sits behind them, what may be written), or the owner drops it |
| CR-102 | A campfire anywhere outside the town (the owner, 11.10): "building a campfire should be an option anywhere outside the town". It meets G30 and G34 as they stand: a camp whose fire burns is a safe place (the entry on the game read as one line, "one safe place"), so a fire that makes a camp anywhere would be a safe place built on the spot, wood would answer a hazard (the forbidden "gear answer"), and an outing could end at any fire instead of the run home. The camp outside the town is already decided as a tent the player buys and pitches anywhere off the paths, its fire paying `wood_per_night` times `d` (DECISIONS 2026-10-09, CR-25). Answered 19.10 (DECISIONS 2026-10-19, the entry on a fire anywhere): a fire may be built anywhere outside the town, no tent, and is a safe place while it burns; it is never lit during a chase or inside a predator's round, so it is a stay the player plans and the answer to a hunt stays the run (G34); its wood for the night follows the area's danger, never shown as a number, and the fire is seen to dim and warns before it goes out. Maru's long night moves out of the town onto a fire of the player's own. Built by NEXT 21. | `content/core/camp/`, `kernel/src/step.ts` (build outside a slot), `docs/design/GAME_RULES.md` G30 if the owner changes it | NEXT 21 (a) and (b) are in `develop`; CR-25 folds into it |
| CR-103 | A world without visible borders (the owner, 11.10): "the map without visible borders, and it loads gradually, not all at once, only if that helps the game run smoothly, or other efficient open-world solutions". The map is 48 by 49 tiles and loads with the bundle in one piece, so streaming buys nothing at this size. Recorded for when the world grows: the edge of the map is the mist (soft edges, no tree wall or hard line, the camera never shows past it), which is the receding mist of the hook (DECISIONS 2026-10-10) and polish inside the agreed look; streaming by chunks opens only when a measure asks for it. Since 16.10 the open-world draft (`docs/design/OPEN_WORLD.md`, #128) answers this at full size: region files stitched into one grid, cut into 64-tile chunks and loaded per region (G50-G52, its stage 4), with three kinds of border (G54). Its forest border is a tree wall, which this row's "no tree wall" rules out, so the two go to the owner together with the draft's D1. | `game/src/scenes/world.ts` (the camera's bounds and the edge), `content/core/map.json`, the 3D door's forest border | the edge reads as mist in a capture at 390x844 and 1440x900; streaming has its own row once a map passes 128 by 128 tiles or the first load on a phone passes 3 seconds |
| CR-104 | A map to look at (the owner, 11.10): "a map in the menu that you can look at, and on a computer a small map pinned in one corner of the screen, as in other games". It changes the frame of the UI, so it is a direction: two or three phone-size stills first (a map panel from the menu; a corner map on a desktop; with or without one on a phone), the owner's pick into DECISIONS with its frame. What a map may show is held by the rules: only ground the player has walked or seen, places by their names once found, no hidden find, no answer to a riddle (G5, G8), and no predator or round, since the window is learned by the eyes in the dark and never told (G47). The open-world draft (#128, G66) keeps reveal per region and area, never per tile, and a map screen shows the regions seen. | `game/src/ui/panels.ts` (the menu), `game/src/ui/ui.ts` (the HUD corner), `docs/design/frames/` | the owner picks a still and a DECISIONS entry lands, then the map is built with tests for what it hides |
| CR-105 | A wolf that wanders, and danger that pays (the owner, 11.10): "the wolf should also wander randomly, with areas rated by their exposure to danger (higher levels, areas with good profit): a risk that pays off". Two parts. The wandering meets G47 and G34: a round's place is set by the clock alone, so the window can be learned by watching the eyes; a roll would take that away. Recommendation for the owner: keep the clock and give a predator two or three rounds, the night's round chosen by the night's number, so it looks like wandering and each night's road is still read from its eyes. Danger by area is decided (SETTLEMENT 3.5 and 3.6, CR-38); what is new is that a deeper area pays more, which is stage 3's "harder work that opens at higher levels and pays more": its finds' rare rows and yields rise with `d`, inside the rarity budget (G42) and the bounds on gold. The open-world draft (#128, G64) puts `d` on areas, checked against the walk from town, and keeps hazards authored; a spawned, truly random predator is a kernel model of its own that it leaves for later. **Where it stands (1.11, issue #567):** the wandering of the wild animals has the owner's answer of 30.10 (DECISIONS 2026-10-30, the brain's five questions): routes drawn from a seeded random, rich, per animal and per day, so no player learns a pattern. That answer is about the wild animals' brain; G47's rounding predator still walks its clock-set loop, and whether the night wolf joins the random routes or keeps G47's readable round is the one question left for the owner on this half. Danger by area is in: every area carries `d` and `dangerAt` reads it (#608, M4, landed 1.11). Still open, stage 3: that a deeper area pays more, its finds' rare rows and yields rising with `d` inside G42 and the bounds on gold. | `kernel/src/danger.ts` (rounds by night), `schema/src/index.ts` (a predator's rounds), `content/core/map.json` (`d` per area, with CR-38), `tools/src/check.ts` | the owner answers the wandering, and danger by area (CR-38) lands with a rule for what a deeper area pays |
| CR-106 | The makers (the owner, 11.10): "the signs of who built this should be the developers', at key points such as the town centre and the bridge, a little like worship of whoever gave them all this good: the NPCs recognise the good or are angry at it, with complex feelings toward the developer, as a person deals with God. A cynical, slightly nihilist attitude, at least in this town; each developer is free to choose the character they want. Conversations to match." Today a sign names whoever filled its slot ("Added by ..."), "Mended by <player>" at the bridge, or a place awaiting restoration (DECISIONS 2026-10-07), and Maru says "Every house here was mended by someone. The signs say who." The story's rules hold it: the narrator never states the past and every claim about it has a speaker (STORY.md S1, S2); no belief is evil or a joke (S5); a new belief needs the owner's word (STORY.md section 3). A proposed shape for the owner: the townsfolk speak of "the makers" as an attitude of their own, grateful, resentful or cynical, voiced by a character and never by the narrator; a creator opts in to an in-world persona (a name and a temper, in their creator profile) and the townsfolk's lines about that creator are about the persona; no line names a real person who has not opted in, and no line mocks a real person; a creator can withdraw the persona at any time. Open for the owner: whether "the makers" is a fourth belief or an attitude beside the three; whether the core team takes a persona for the key points; and the wording of the town's cynicism. **Where it stands (1.11, issue #568):** recorded, nothing built. The opt-in persona shape above is the proposal; the owner's word is needed on its three open points (a fourth belief or an attitude beside the three; whether the core team carries a persona for the key points; the wording of the town's cynicism), and STORY.md S1, S2 and S5 bound every line written after it. | `docs/design/STORY.md` (section 3), `content/core/npcs/`, creator profiles (`creators/`), the map's signs | the owner answers, a DECISIONS entry lands, and the signs and lines follow with S-3 |
| CR-107 | No way from inside the game to the developers' pages (the owner, 11.10): "there is no need at all for a referral to the developers' page; it is on the home page." Decided in DECISIONS 2026-10-11 ("No way from inside the game to the developers' pages: the home page holds it") and built in #135: the menu's "Creator guide" button (`openGuide`) and the ruin sign's "Open the creator guide" are gone, the ruin still says the place awaits restoration, and the menu's "Creators" and "Credits" stay, since they send nobody anywhere. **Where it stands (1.11, issue #569):** done; a change back would touch `game/src/ui/panels.ts` (the menu), `game/src/ui/ui.ts` (the ruin's sign) and step 9 of `game/e2e/opening.ts`, and waits for the entry's retry condition (creators arriving from inside the game, or the developer area asking for a way in). | `game/src/ui/panels.ts`, `game/src/ui/ui.ts`, `game/e2e/opening.ts` | built in #135 |
| CR-108 | Found by search and by AI answers (the owner, 16.10): "maximise visibility in search and in AI answers, so that any developer thinking about something in this direction finds us when they start searching, and the same for the rest of the audience" (players, pixel artists, people who like games built together). Stage 2b, opening to developers, which is current since the repo went public. Today the site has a title and a description per page and `llms.txt`; it has no Open Graph or social card, no structured data, no sitemap and no robots file, and the repository has a description and a homepage and no topics. The work: an audit and a plan in `docs/` (the queries to be found for, per audience; titles and descriptions; Open Graph and a card image; structured data for the game and the source code; a sitemap and robots; docs readable by AI crawlers, `llms.txt` and `llms-full.txt`), then the site changes in one pull request. Anything published outward (the repository's topics and description, posts, listings, awesome lists, directories) waits for the owner's yes, one by one. | `web/src/layouts/Site.astro`, `web/public/`, `web/astro.config.*`, the repository's settings | the plan is in `develop`, the site serves a sitemap, Open Graph and structured data, checked by a test, and each outward step has the owner's yes or no |
| CR-109 | Zoom with the mouse wheel (the owner, 18.10): "I want to add a zoom option with the wheel". The default view stays the camera rule of NEXT 15 (zoom 4k, k a whole number), and the wheel moves between whole steps only, so an art pixel at 64 stays a whole block of device pixels. In: up to k + 2, in a short glide, the camera still on the player. Out: back to the default and no further, so the farthest view is the one every player has: the maze's peek stays a help, a predator's eyes are not read from farther off, and below zoom 4 the 64 px art would blur. The hook's close stop on the stone (k', section 16 e) takes the camera for its beat and hands the player's step back after it. A phone's pinch is not in it; it opens if the owner asks. It lands in the `world.ts` window as its own pull request, `feat/wheel-zoom`, right after the engine step of NEXT 15 (`feat/art-density`), since the steps it moves between are that step's. | `game/src/scenes/world.ts` (`fit()` and the input), `game/test` (the steps and the bounds) | on a 1440x900 window the wheel goes k, k + 1, k + 2 and back to k and stops there, each zoom a multiple of 4, the player centred; `pnpm verify` and `pnpm e2e` green |
| CR-110 | A living fire (the owner, 30.10, on the first Gemini-drawn campfire): "we will need a lot of work on the fire in the future, so it has a living, random feel, especially because fires are planned". Today a flame steps through one fixed frame set on one clock (`world.ts`, `FLAME_MS`). To build: several frame sets and a random start per fire, so two fires never move alike; a flicker in the light pool (a small random gain and radius around the lighting ladder's value); embers that drift and a spark now and then; the crackle breathing with the flicker, with a visual twin for a muted player (G24, G27). Its numbers in content params. It is the base the planned fires will build on; a spreading fire itself (where it starts, what burns, how it stops, what it costs a camp) is a later design and goes to the owner first (GAME_RULES section 6). Stage 1 polish, after the rich 64 chain; not before wave 2 lands. | `game/src/scenes/world.ts` (the flame cycle and the light pool), `content/core/params.json`, `game/src/audio` | two campfires in one view never show the same frame sequence; the light pool's radius moves within its band every second; muted, every cue still shows; `pnpm verify` and `pnpm e2e` green |
| CR-110 | The community and the launch (the owner, 28.10): every public word in the game's name comes from one plan, `docs/team/COMMUNITY.md` (#398): the voice, the places (a Discord server, the handles), a listener over public feeds that reads and never posts, and a digest the owner reads. Nothing is published outward without the owner's yes, one item at a time, as CR-108 already holds for search; no undisclosed bot speaks for the game. The operations (the listener, the glossary, the digest) live in a private repository beside this one and never in it. | `docs/team/COMMUNITY.md`, the private operations repository, the repository's settings | the plan is on `develop`, each outward step has the owner's yes or no in its own line of the plan, and the first digest has been read by the owner |
| CR-111 | Fires as a hazard (the owner, 30.10): "check whether fire is developed in the game: fires in the forest, a fire in the city - one can put them out and cannot light them". Today fire is the player's own: a campfire kept by hand (G48), lit anywhere outside the town (DECISIONS 2026-10-09 the camp, #227), safe while it burns; nothing spreads and nothing is put out. A spreading fire in the forest or in the town is a world hazard a player can douse and never start; the campfire rule stays as it is. Filed with the threats that act (NEXT, the telegraph module reads a hazard's kind and position), after the demo's threat set, and built only when the owner orders it. Recorded as a decision (DECISIONS 2026-11-01 "Fires as a hazard", #553): douse yes, light no, the campfire stays. | `kernel/` (a fire state on tiles, its spread per tick, a douse verb), `content/core/` (the hazard and what douses it), `game/src/telegraph.ts` | the owner picks the hazard's stills (where a fire starts, how it reads, what puts it out) and the build lands behind the telegraph pattern |
| CR-112 | Music by state (the owner, 30.10, on the listen page of #446): "nice, but I want something longer for the game, so it does not feel repetitive over a long game; free libraries, like we do in graphics. I want medieval lofi cozy playing in the routine, and other music by task and state: night outside the town, hunting, combat, near death, and so on." The routine is medieval lofi cozy; night outside the town, hunting, combat and near death each have their own music; each is long enough not to repeat over a long game; the source is free libraries with attribution, as the graphics are (CC0 or CC BY, named in `CREDITS.md`), or the synth if it answers all of this ("if B can answer all of this, I prefer it"). G26 holds: the music is the clock and follows the state. | `docs/design/SOUND.md` sections 4 to 6, `game/src/audio/` (the songs and the player that picks them by state) | the owner picks the source after the round 2 listens (SOUND.md section 5), and the game plays a routine piece that does not repeat within its length and one piece per named state, each switched by the state |
| CR-113 | Sound by distance (the owner, 30.10, on the effects cut of #446): "make sure the sounds also take the distance from the character into account, with multiplayer in mind: another player chopping nearby is fine, another player picking up a coin is not relevant, a fight close by off-screen sounds distant accordingly." Every effect's level follows the distance of its cause from the player's own character; with other players, another player's chop nearby is heard, their coin is not, and a fight off-screen near by sounds distant. | `game/src/audio/` (the effect call carries the cause's place and whose it is), `game/src/scenes/world.ts`, `docs/design/SOUND.md` section 1.4 (the curve, written with its build in #448: whole inside 4 tiles, 4 / tiles beyond, silent from 24, off-screen 0.7 through a 1,200 Hz low-pass) | every effect call names its cause's tile and owner, a cause that is not the player's own and has no world beat (a coin, a pickup) is silent, and the level falls with the distance by the curve written in SOUND.md section 1.4, with a test |
| CR-114 | Stray art check (the owner, 30.10, after 541 indexed drafts were lost with two removed worktrees and came back only from his backup): `pnpm art:stray` lists every art file (png, jpg, webp, glb) under a registered worktree's `.scratch`, `assets/gen` or run folder whose hash is not in `tools/kit-gen/drafts.jsonl`, by worktree and folder, with a count; `pnpm check` prints its count as a `!` line, and the worktree-removal helper in the manager's tools refuses a worktree with stray art until `art:drafts push` has run. REUSE.md "Where good material lives". | `tools/src/art/stray.ts` (new), `tools/src/art/drafts.ts` (the hash and index reader it shares), `package.json` (`art:stray`), the check runner, `docs/art/REUSE.md` | `pnpm art:stray` on a worktree with one unpushed PNG names it and exits 1; after `art:drafts push` it exits 0; `pnpm check` shows the `!` line; a test covers both states |
| CR-115 | Secrets in an open game (the owner, 31.10): "is there a way to keep a developer from knowing the game's shortcuts - asking an AI for the solutions, for what pays most, or for ways to cheat, since the code is open?" The answer the open games give (the block-building sandbox servers, the open-source voxel RPG, the open-source turn-based strategy game, the open-source historical RTS): nothing in a public repository is secret, so the repository holds only what a wiki would print anyway, and what must stay unknown lives on the server and in its dice. Three parts. (1) Authority: the server owns the state (gold, the bag, the position, the clock) and every roll (a find, a drop, a predator's sight), so reading the code gives the odds and never the result, and a changed client changes nothing another player sees (stage 2a, NEXT 18, DECISIONS 2026-10-10 "The shared world"). (2) No static solution: a maze laid out per attempt rather than fixed (NEXT 6 and 9), a riddle with variants, the hunt's window learned by the eyes and never told (G47), the map showing only ground walked (G5, G8). (3) The economy is public by design (`content/values.lock.json`, never hardcoded prices); "what pays most" is bounded by the rarity budget (G42) and the bounds on gold, not hidden, and a contributor's knowledge edge is accepted as every game accepts wikis and speedrunners; a cheat that changes shared state is the server's to refuse, a spoiler is the player's own loss. To write: a short section "What is secret and where it lives" in PLATFORM.md section 9, one line in GAME_RULES, and the server's refusal list in NEXT 18 (gold, bag, position, time set by a client are dropped and logged). | `docs/team/PLATFORM.md` section 9, `docs/design/GAME_RULES.md`, NEXT 18 (the server's authority), `kernel/` (every roll takes the server's seed) | the section is on `develop`, and a test on the stage 2a server shows a client-sent gold, bag, position or time change refused and logged |
| CR-116 | No openly locked quests, and a quest session later (the owner, 1.11 23:20, stage: the quest session, after the core; not built now): "חשוב, לא יהיו משימות נעולות באופן גלוי כלומר צריך להתחזק או לעבור משימה מאד קשה כדי להגיע לדוגמא אפשר לומר שאי אפשר לעבור בסירה בלי שיש לך ניסיון בצייד (הצלחת להרוג חיה). צריך לעשות בהמשך סשן משימות כמו שיש באקסבוקס ובמשחקים הגדולים..." The working reading, until he corrects it: no lock on show and no demand to grow stronger or beat a very hard quest first; a small condition from the world's own sense may stand, as his example of having killed an animal before the boat. The later session designs quests at the level of the big games. Hunting is held by the focus of 1.11, so the boat's gate today is the opening's town beat, hidden, and his example can replace it once hunting stands. |
| CR-117 | A race carries a mark of its home into the other worlds (the owner, 2.11, on seeing the slim elf; stage 8, mechanics as code, not built now): (1) an elf in the world of the dead gives off a faint glowing spring of light in the dark places, natural light much weaker than a torch but felt beside a plain human or a skeleton; (2) a skeleton in the elf world leaves traces of decay wherever it goes, and they fade within a few seconds. Both mirror decisions 14 and 18 of 22.10 (each race is weak outside its home) and give each foreign world a visible, readable cost or gift. Open before any build: the glow's radius and brightness against the lighting ladder and the lantern (GAME_RULES, the night), whether it is a perk or only a look, whether the trail only draws or also does something (a slow, a mark a hunter can read), the muted twin of each cue (G24, G27), and its numbers in content params. A rule that changes play goes to the owner first (GAME_RULES section 6). | `game/src/scenes/world.ts` (light pool and trail layer), `content/core/params.json`, STYLE and NATURE for the look | the two effects are drawn in a still at phone size and the owner picks the glow and the trail; the numbers are in params; an elf in the dead world is lit and a skeleton in the elf world leaves a trail that is gone in the stated seconds; `pnpm verify` |
