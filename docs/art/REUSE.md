# Art reuse procedure for every agent

Owner instruction, 2026-10-26: drafts must remain available for reuse across sessions,
including alternate character designs as future NPCs. This procedure applies to
characters, props, terrain, textures, layers and animation sources.

## Before creating art

1. Name the missing asset or reusable part. Search the live kit, `docs/art/`,
   `docs/design/frames/`, generation manifests and the current task's draft folders.
   Check relevant available branches and registered worktrees read-only when the
   asset may already exist there. Do not repeat a full repository inventory for
   every image; use an existing index and inspect relevant changes.
2. Open plausible candidates. For animation, inspect motion, not only a still.
   Compare style, scale, camera angle, lighting and layers with the approved direction.
3. Reuse a suitable asset or part before requesting generation. If none fits,
   briefly record the missing quality and the sources checked in the task's review
   notes. Do not draw organic art in code to fill the gap.
4. **Open and free before drawing** (owner, 2026-10-30). When nothing in our own
   material fits, look for a finished asset under an open licence before asking a
   model to draw: OpenGameArt, Kenney, itch.io packs marked CC0, Wikimedia Commons
   for photographs and references, and the model libraries already named in
   `docs/3d/character-experiments.md`. Read the provider's index or API first and
   check the size before downloading (AGENTS.md). The licence must allow commercial
   use and changes and fit the content licence of this game (CC BY-SA): CC0 and
   CC BY are fine with the credit line, CC BY-NC and "free for personal use" are not,
   and an asset whose licence page cannot be found is not free. Record the source
   URL, author and licence in the task's `reuse-review.json` and in the credit the
   build generates; an open asset is then re-drawn or fitted to the 64 px grid and
   palette like any import, never pasted as is. Draw with a model only when the
   search found nothing fit for the look, and say in the review notes what was
   searched.

## Preserve and describe drafts

- Keep distinct originals and useful variants, even when they fail the initial
  brief. Preserve raw art separately from crops, imports, palette conversions and
  animation derivatives. Never overwrite the sole original or delete another
  session's material. Exact duplicate bytes may share one indexed asset while
  retaining every source location.
- Keep the existing generation manifest/provenance format. Add a companion
  `reuse-review.json` beside the task's art when it has no place for review data;
  do not change kit schemas or generated manifests to add these fields.
- For each candidate record a stable ID or content hash; source file and branch/
  commit when available; family/variant relationship; intended subject; what it
  actually depicts; useful parts or alternate roles; review status and reason.
  Reference the original prompt, model/tool, references and licence information
  where available. Mark missing provenance as unknown; never invent it.
- Use review statuses `unreviewed`, `keep`, `reuse-parts`, `rework`, or `archive`.
  Record who made the decision. Agent suggestions remain suggestions; do not label
  them owner-approved. Tags such as `future-npc`, `equipment`, `terrain`,
  `vegetation` and `animation` describe potential uses, not game content decisions.
- A rejected protagonist can be a future NPC; a rejected tree can contain useful
  foliage; an unsuccessful scene can contain a useful material. Describe the
  specific reuse opportunity. A `future-npc` tag creates no lore or runtime NPC.

Example companion record (replace placeholders with actual evidence):

```json
{
  "assets": [{
    "id": "creator-character-variant-b",
    "source": "sources/character-b.png",
    "provenance": "provenance.json",
    "family": "creator-character-study",
    "intendedSubject": "main character",
    "depicts": "alternate character with a travel pack",
    "tags": ["future-npc", "equipment"],
    "reuse": ["whole character", "travel pack"],
    "status": "unreviewed",
    "suggestedBy": "agent",
    "reason": "Different silhouette; retain for owner review"
  }]
}
```

## Where good material lives

The owner's rule (2026-10-30): the world is large and every good drawing is kept for
it, in one place that no session's clean-up can lose. That place is the drafts
store, `Bobikobi/GAME-art-drafts` (private, releases only) with its index: a new row goes to the private record repo,
the rows of before are in `tools/kit-gen/drafts.jsonl` here ([DRAWERS.md](DRAWERS.md),
"Drafts are kept"). Outside the team your rows stay in your own `.scratch`.

- **A `.scratch` folder is a workbench, not a shelf.** Before a task hands back,
  every distinct draft it made or found is pushed with `pnpm art:drafts push` and
  has its line in the index; a run folder that was never pushed counts as not kept.
  Removing a worktree whose `.scratch` holds unpushed art destroys the only copy:
  on 2026-10-30 two worktrees went that way with 541 indexed drafts and came back
  only from a backup the owner had made. Nobody removes a worktree with art in it
  before `art:drafts verify` shows its reusable drafts in the store.
  `pnpm art:stray` lists every art file under a registered worktree's `.scratch`,
  `assets/gen` or run folder whose hash is not in the index (exit 1 when any, 0 when
  none). `pnpm check` looks only in the worktree it runs in and prints that count as a `!` line. Build output (`dist*`, `*-dist`) and captures
  (`e2e*`, `shots*`, and those taken for a pick or a review: `refs`, `ref-*`,
  `stills*`, `owner-*`, `*-pick`) are regenerable and are not listed.

  Use `pnpm wt:retire <path> [<path>...] [--dry] [--no-tar] [--owner-ok <lane>]` to remove landed worktrees. `--owner-ok` applies to one path only. It checks for
  tracked changes and remote branch reachability (a HEAD inside the head of a merged pull
  request counts when the branch was deleted after the merge: `gh` names the pull request, and
  its head is fetched from `refs/pull/N/head` if this clone lacks it), scans that worktree with
  the same stray rules, and lists the files and backfill command if any drafts need pushing.
  Before it removes anything it writes the folder's untracked and ignored files (not
  `node_modules`, `dist`, `dist-*`, `build`, test caches) into a restore tar at
  `<archive>/wt-retire-<month><day>/<folder>.tar`, lists it and compares it with the folder, and
  refuses over 1 GiB or when a tar of that name exists; it also refuses (dry run too) a folder holding a `STATE*.md` or `HANDOVER*.md` under `.scratch` written in the last 24 hours, because a lane is still working there, unless `--owner-ok <lane>` names the lane that agreed; `--no-tar` skips the tar, after the
  folder was archived by hand. `<archive>` is `/mnt/data/archive/<repo>` when that disk exists,
  else `~/archive/<repo>` (`WT_RETIRE_ARCHIVE_DIR` sets it). Use `--dry` to preview removal and
  the tar. A successful retirement also clears a registered symlink and keeps the local branch.
  For landed worktrees' screenshots, `--archive-strays [<absolute folder>]` writes and checks a separate `<folder-name>-pictures.tar` by SHA-256 before removal.
  Use an existing folder outside all worktrees, or omit the folder to use the restore archive directory. `--no-tar` skips only the restore tar.
  Push drafts worth reusing to the drafts store with `pnpm art:drafts push`.

- **Review states are the sorting.** `keep` is the library of good material;
  `reuse-parts` names the part worth cutting out; `rework` and `archive` stay
  retrievable. A drawing that fails its brief but is clean keeps a tag for its
  other use (`future-npc`, `landmark`, `vegetation`, `equipment`). The owner's
  like or no is recorded as his; an agent's sort is marked as the agent's.
- **What is not drawn by us is also kept here**: an open asset (step 4 above)
  enters the store with its source, author and licence in the line, so its credit
  can be generated and its licence checked before it reaches the live kit.
- **The index is the only catalogue.** Galleries, contact sheets and audit folders
  are views; a draft that is only in a view is not kept. Material found outside
  the index (an old worktree, a model's own output folder) is back-filled under a
  `run-backfill-<source>` release with its provenance, `unknown` where it is
  unknown, never invented.

## Review and handoff

- Group variants and animation frames by family/action. A gallery showing only
  the latest image per name does not cover the earlier drafts. Keep review
  decisions in versioned files or an exported file that can be re-imported, not
  only in browser storage or chat.
- Before handoff, ensure reusable sources and their review records have a durable
  location: committed task art, or an agreed asset archive with a retrievable
  reference. Ignored `.scratch` files and absolute paths are discovery aids, not
  a shared archive. Do not bulk-commit large raw outputs; report any archive gap.
- Report what was reused, what new candidates were retained, where they live and
  what still needs owner review. Do not claim automatic collection or complete
  coverage when the indexing/review tooling does not provide it.
- Library acceptance does not authorize insertion into the live game. Use the
  existing import pipeline, visual review and applicable checks for integration.
  Preserve source attribution and comply with the asset's licence.

## Finding a draft: tags, status and the anim index

Before drawing a pose, ask the store. Every draft can carry flat fields beside its row, written by code from what the row already
holds, never from the prompt's prose and never guessed:

| Field | Values |
|---|---|
| `subject` | a body (`human`, `elf`, `skeleton`, a valley creature, an NPC) or an object id (`core/props/tree_oak`) |
| `verb` | `idle`, `walk`, `run`, `jump`, `hit`, `die`... or `still` for a picture of an object |
| `view` | `front`, `back`, `side`, `three-quarter`, `top`, `none` |
| `in_game` | the kit files that are this draft: same bytes, a manifest line naming it, or a creature pack's frame |
| `group` | the id of its near-duplicate group; similar takes are kept as variants, never merged |
| `tag_by` | `code` (the tagger), `push` (given at the push). A review (`review`, `review_by`) is never touched by tagging |

Unknown stays unknown: a field no rule can read is left out, so it never reads as a wrong answer. The rules are one table in
`tools/src/art/tags.ts`; each carries a fixture that must tag and one that must not, and two sources that disagree leave the field
unknown. A word counts as a pose only when two of body, verb and view meet in one source (so a fish or a door is not a verb or a view).

**Status, one word:** `in-game` (a kit file is this draft) > its review state (`keep`, `reuse-parts`, `rework`, `archive`) >
`candidate` (not reviewed, but tagged) > `untagged`.

- `pnpm art:drafts find --subject elf --verb idle --view front --status keep [--group G] [--json] [--sheet out.png]` prints id,
  status, group, store asset and kit file; it reads the index alone and answers in about a second.
- `pnpm art:drafts tag --dry` shows what the tagger would write (share each rule filled, groups, leftovers); without `--dry` it
  appends amendment lines, once; a second run adds nothing. `--leftovers DIR` writes one contact sheet per source label and run
  for the drafts code cannot tag, to be sorted by eye. `--set-cutover` records the index size in `tools/art/tags-cutover.json`.
- `pnpm art:drafts pages` writes ANIM_INDEX (`.md`, `.json`: bodies by verb and view, each cell `in game`, `draft only` or `missing`) and DRAFTS_SUMMARY
  (counts by subject, status, pool, route and the leftovers) beside the private rows, or in `--out DIR`. [ANIM_INDEX.md](ANIM_INDEX.md) and
  [DRAFTS_SUMMARY.md](DRAFTS_SUMMARY.md) here are as of 22.12.2026.
- **A new draft enters tagged.** `pnpm art:drafts push ... --subject elf --verb idle --view front` (for every picture of the push)
  and the same three keys on a `kit:gen` spec entry record the tags (`tag_by: push`); what they leave out the rules fill. `pnpm
  check` prints a `!` for a draft added after the cutover with no subject, verb or view. It is a warning for now; it can become
  an error once the tagger runs inside every route's push.

## The image library

A view of the index for the owner: one page of every draft in the index, with amendments folded in, in
sections by tool (PixelLab, Blender, Kaggle, Codex, and the rest), chips with counts, search, review states, and a filter by
creation date (from/to, today, 7 and 30 days, one button per month, and "no date" for drafts no fallback can date). The
lightbox shows the prompt, seed, review, its note and who gave it. It is a view like any gallery here: the index stays the
catalogue.

- `pnpm art:library [--out DIR]` builds it (default `.scratch/art-library/`). Thumbnails are fetched once from the private
  store and kept in `DIR/thumb/`; a run fetches only what is missing, and a model file or a failed fetch gets a placeholder
  and a line in the log. It prints how many dates each fallback filled (`at`, a source's `at`, a timestamp in a source's
  file name, the store tag's day) and how many stay undated.
- `tools/art-library/` holds the `systemd --user` units that keep the page current: a 10 minute timer that rebuilds only when
  the index (or the owner's `reviews.jsonl`) changed, from a clean checkout of its own, and `serve.py`, a server on
  `127.0.0.1:8741` that also saves the owner's choices. Its README says how they are installed.
- **Filters from the tags.** Four selects (subject, verb, view, status) read the same fields as `art:drafts find`, each listing
  the values the others leave, with counts.
- **Sorting by hand.** Each card and the lightbox carry buttons for the five review states and a note; keys 1-4 in the lightbox
  save and move on; many cards can be ticked (shift-click a range, select all that the filters show) and given one state in one
  request. A state is the owner's own when it came from a click on the page or from an amendment stamped `owner` or `elad`; the
  agents' sort of 30.10 is shown as an agent's, "לא מוין ידנית" lists what he has not decided, and "מיינת X מתוך N" counts his.
  Choices are appended to `reviews.jsonl` in the page's folder and win over any agent's state on a rebuild. `pnpm art:library:land`
  carries them into the index as amendment lines (`--apply`; without it, it counts).
  Archive only sets a state. Files leave the store only through `pnpm art:prune` (see "Pruning the drafts store"); the page skips a removed draft.

### Manager rules: tags the name rules could not read (public #968 part 2)

A draft whose name says nothing can still be tagged from what its lane recorded. Two kinds of rule, both written by the tool as amendment lines stamped
`tag_by: "manager-rule"` with `tag_rule` (the rule ids, comma-separated), never touching `review` or `review_by`; a tag a person gave (`push`) is never overwritten.

- **An id map** (`tools/art/tags-maps/*.json`): `{rule, note, tags: {"subject|verb|view": [draft ids]}}`, an empty part of the key meaning that field stays unknown.
  Made by hashing a lane's local pictures and reading the folder name the lane gave them (`tools/art/tags-maps/generators/README.md`). Tier 0, so it wins over the
  name rules; it must agree with them where both speak (2,836 of 2,837 existing work-clip verbs agree; the one that did not is `chop` against `fell`).
- **A label row** (`tools/src/art/tags-manager-rows.ts`): "all of source label L (optionally run R, names N) = subject S, verb V, view W", with the evidence in `doc`
  and a `yes` and a `no` fixture that `pnpm test` runs. Tier 2: the name rules win where they speak.

Adding one: look at a contact sheet of the label (`pnpm art:drafts tag --dry --leftovers DIR` writes one per big label) and at the lane's own records (run folders, its STATE,
the DECISIONS entry); write only what a sheet or a record settles. A field the evidence does not settle stays unknown; a mixed label stays unknown.

What stays unknown, and why (read off the sheets, 28.11):
- whole-game phone screenshots (`grass-tufts`, `wt-feat-grass-tufts-tufts`, `iso`, `light-bench`, the review frames): no one subject;
- mixed contact sheets and sheets of unrelated objects (`art-rich-wave-3`, `3d-trial`, `branch-trial-3d`, the `promote-2-*` labels, `work-art-wave-run-lora`);
- cut fragments and failed draws (`valley-animals` sp-e and tr-c; hare-a came out as a deer);
- (settled 30.11, `figure-moves-contacts.json`: the 76 contact sheets of the figure-move jobs are tagged from the job name over each sheet, so none stays unknown);
- frames shared by two clips (10 work-clip and 12 figure-move drafts sit in folders of different verbs, so the verb is unknown; the 12 stance frames `p00` every figure-move clip starts from are listed with their clips under `shared_frames` in `figure-moves-contacts.json`, a record only);
- the elf-slim lanes' pictures where no folder word names a race, and every `effect`, `buildings` and `city` picture there;
- frame numbers with no record of their pose (most of `figure-moves-pixminimax` outside the job folders).

## Pruning the drafts store

The drafts store (`Bobikobi/GAME-art-drafts`) holds only material that is decided and usable (the owner, 22.11). Only `pnpm art:prune` removes
files from it, and only by a written rule with a reason code. `tools/src/art/prune.ts` holds the rules, `pnpm test tools/test/art-prune.test.ts` a
must-remove and a must-keep fixture for each.

| Rule | Removes | Never when |
|---|---|---|
| R1 `owner-archive` | a draft the owner archived by hand (the page's `reviews.jsonl`, or an index archive stamped `owner`/`elad`) | his page says keep, or it is reviewed keep/rework/reuse-parts in the index |
| R2 `pick-lost` | a draft whose every source is an option of a closed owner pick that lost (`prune/pick-closes.json` of the job files, [DRAWERS.md](DRAWERS.md)) | a source is in the close's `keep` list (every bite, the R2b wolf, the R3 poses) |
| R3 `old-era` | a draft made for the 16 px or 32 px game, dated on or before 2026-10-18 (the 64 px decision), or named as one | a file uses it; it is undated and the name does not say 16/32 px |
| R4 `retired-subject` | a draft of a pool entry marked `retired` that no file of `content/` or `docs/design/` still names (a word-bounded grep) | any hit, however old |
| R5 `duplicate` | a draft whose every file lives on in another draft that is not removed | the other draft is itself removed |
| R6 `broken` | errors set, an empty file, or a file missing from the store | a reviewed or young draft |
| R7 `not-art` | a screenshot of the game or of a review page: no route, prompt, model or seed, in one of six labels (`grass-tufts`, `wt-feat-grass-tufts-tufts`, `rich-opening-review`, `light-bench`, `iso`, `iso-before`), and either a phone-upright shape (0.44 to 0.48 wide over high, at least 390 wide) or a capture run folder (`*-review-*`, `frames`) at least 390 wide | a drawn picture, a crop, close-up, tile or wide strip (they fit neither signal), a size that is not known |
| R8 `failed-eval` | a draw of a training-eval run (a source run `eval`) with the key colour bled into the object: at least 15% of the object's pixels are key colour the background cannot reach, in at least 20 separate patches (`prune-pixels.ts`) | a clean eval draw, one whose only enclosed key colour is a ring or a hollow mouth (few big patches), one not measured |

R7 and R8 look at the picture, so they read measured facts (`pixelFacts` in `prune-cli.ts`): the size of a picture the index has no canvas for, and the key colour leak of an eval draw. They are measured from the store's own file (checked by sha256), cached by sha256 in `.scratch/prune/facts.json`, so an `--apply` reads the numbers the dry run showed; no fact, no removal. A draft with no date of its own is dated by its upload to the store for these two rules.

Never removed by any rule: reviewed keep, rework or reuse-parts; a draft a file of the repo uses (by id, by file hash, or by identical bytes); a wrong
draw kept for another role (`looks_like`); the 3D door's drafts; a draft under 7 days old that no closed pick names. When unsure, keep.

The steps, in order: `pnpm art:prune --dry` writes `.scratch/prune/report.md`, `remove.jsonl` and one contact sheet per rule; the manager reads them and
approves a list by its sha256; `pnpm art:prune --apply --list FILE --go SHA256` checks every row still holds, makes a cold copy of every file under
`~/Projects/GAME/.scratch/drafts-pruned-2211/` (each checked by sha256 against the index; one failure stops before any delete), deletes the assets
from the releases (an empty release too) and appends `{"id","amend":true,"removed":"<code>","at"}` per draft. The cold copy is deleted 30 days later,
on the manager's word.

**When an owner pick closes**, add its entry to `jobs/prune/pick-closes.json` in the private record when the pick is recorded (the hub answer, the
DECISIONS heading, the losing options as regular expressions on a source's label, run and file), then run `pnpm art:prune --dry --only R2`: the report
names the losers and shows them on a sheet. The run that applies it waits for the manager's word like any other. The kit picks flow (`pnpm art:pick`)
prints this step when it applies a pick. A weekly dry run is proposed in the pull request that brought this tool, and is not installed.

## Parallel sessions

Each session writes only its own task's records and sources. Read other worktrees
without modifying them; reference or copy identified assets into the authorized
worktree with provenance. Integrate this shared procedure as a small independent
documentation change before other streams adopt it, following
[PARALLEL.md](../team/PARALLEL.md). Existing sessions must read this procedure
after it reaches their checkout; changing one worktree does not update them.
