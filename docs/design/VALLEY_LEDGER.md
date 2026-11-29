# The valley cost ledger: one row per item, the same columns for every kind

Status: 29.11.2026, public #999 (row 3, step 3.1 of [VALLEY_GAPS.md](VALLEY_GAPS.md)). It builds nothing, changes no rule, no content and no
number of [VALLEY_CHARTER.md](VALLEY_CHARTER.md). Its first rows are the figures VALLEY_GAPS.md section 3.2 already collected, entered
unchanged; every later row is written by the lane that makes the item, while it makes it (step 3.2).

Why it exists. "Two quests, two creatures, two garments: lines, pictures and sessions per item, written before any matrix emits content"
(the plan's row). Until now the costs of a quest, a creature and a garment sat in three different units (generations, lines, commits)
scattered through DECISIONS.md (gap C4), and no row said what one item cost end to end (gap C1). The matrix stages (#789) read this page
before they emit anything, so a price is a row here and not a guess in a brief.

## 1. The columns, and the unit of each (C4)

One unit per column, the same for every kind. A cell holds a number in that unit, a range with its source, or `n/a` and the reason.

| Column | Unit | How it is counted |
|---|---|---|
| Item | an id | the quest id, the creature kind and clip id (`<kind>:<state>:<view>`), the garment item id and the route, as the content and the clip index name them |
| Kind | one of: quest, creature clip, figure clip, garment, creature entry, garment item | the kinds of VALLEY_GAPS.md section 3.2 |
| Lines | JSON lines in the item's content files, and code lines beside them | insertions only, split `content` / `code` / `test`: `git show --numstat --format= <sha>` over the item's pull request |
| Pictures | delivered pictures: a clip sheet, a still, an icon, one each | the files the pull request adds under `content/kit/`; a stand-in icon from the base kit is a reuse, counted 0 |
| Generations | billed generation calls, by route and account | one call to the route is one generation, whatever the canvas, written as `n (route, account)`: PixelLab's `PixMiniMax` and `edit-images-v2`, `GPT GIF`, `Gemini free` (the owner's accounts, no bill). A route that costs 0 says `0` |
| Takes | attempts at one result until it passes its bars | 1 is a first-take pass; a clip passes when its gates pass (ANIMATION.md), a quest when its reviews pass |
| Machine minutes | wall-clock minutes the machines ran for the item | what the route's own log says (a clip's generation, a lookup run); never a person's time |
| Sessions | builder lanes that worked on the item | `n/a` for every row today, with the reason in section 2 |
| Review verdicts | the verdict lines the pull request carries | `Quest review:`, `Story review:`, `Player eye:`, the clothing bars L1 to L7, `/code-review`; the verdict as written, not a summary of it |
| Source | where the figure is recorded | a DECISIONS heading and date, an issue, a command |

## 2. Rules

1. **An estimate is never written as a count.** A figure the source gives as "about" stays "about"; a range stays a range; a floor says
   floor. A cell no source records is `n/a` with a few words on why.
2. **Sessions stay `n/a`.** Nothing in the repo records the sessions a quest, a creature or a garment took; the manager's launch log is
   outside git (VALLEY_GAPS.md C2). What would measure it is a count of builder lanes per item from that log, written into the row by the
   lane's own report. Until that count exists the cell says `n/a: not recorded in the repo` and never an estimate. The commits that touch
   a quest file are an upper bound on edits, not a count of sessions, and are kept in the Source column only.
3. **A row is written when the item is made**, by the lane that makes it, in the same pull request as the item. A pilot row of step 3.2
   that is empty at the pull request's close is a failed delivery of that item.
4. **A route that fails its bars still gets its row.** The lookup route of #952 costs 0 generations and fails three bars; both are written.
5. **Money is not a column.** Usage elsewhere in the project is reported as generations and as the share of an allowance, never as dollars.

## 3. The first rows

Entered unchanged from VALLEY_GAPS.md section 3.2 (read there at `dd0586b4`). `n/a` in Lines and Pictures means the source does not give
the number for that row, not that it is zero.

### 3.1 Creature clips

| # | Item | Lines | Pictures | Generations (route, account) | Takes | Machine min | Sessions | Review verdicts | Source |
|---|---|---|---|---|---|---|---|---|---|
| L1 | creature clip, 8 frames, one view | n/a | 1 sheet | 1 to 2 (PixelLab, PixMiniMax); 0 Codex requests; account n/a: not recorded | first take | about 1 | n/a: not recorded in the repo | n/a | DECISIONS 2026-11-22, #793 |
| L2 | one creature body's six movements, one view | n/a | 6 clips | about 9 to 10 (PixelLab, PixMiniMax; a floor, not a forecast) | n/a | n/a | n/a: not recorded in the repo | n/a | DECISIONS 2026-11-22, #793 |
| L3 | one creature body's six movements, three views | n/a | 18 clips | 27 to 30 (PixelLab, PixMiniMax; a floor, not a forecast) | n/a | n/a | n/a: not recorded in the repo | n/a | DECISIONS 2026-11-22, #793 |
| L4 | the five small animals' clips, 30 asked | n/a | 15 passed of 30 | 10 a call whatever the canvas (PixelLab, `edit-images-v2`); calls in all n/a | up to 5 a clip | n/a | n/a: not recorded in the repo | 15 of 30 clips passed the bars | DECISIONS 2026-11-27, "The valley's five small animals at the game's angle" |

### 3.2 Figure clips

| # | Item | Lines | Pictures | Generations (route, account) | Takes | Machine min | Sessions | Review verdicts | Source |
|---|---|---|---|---|---|---|---|---|---|
| F1 | figure clip, dressed, one view | n/a | 1 sheet | 2 to 3 (PixelLab, `/animate-pixminimax`; account n/a: not recorded) | n/a | n/a | n/a: not recorded in the repo | n/a | DECISIONS 2026-11-28, #929 |
| F2 | figure's new moves, wave 1 and the first takes of wave 2 | n/a | n/a | 91 spent (PixelLab) | first takes of wave 2 | n/a | n/a: not recorded in the repo | n/a | DECISIONS 2026-11-28, #929 |
| F3 | figure clip of 45 frames, delivered (the earlier route) | n/a | 1 sheet of 45 frames | about 32 a delivered clip (PixelLab; 1,808 for 56 clips) | n/a | n/a | n/a: not recorded in the repo | n/a | #771 |

### 3.3 Garments

| # | Item | Lines | Pictures | Generations (route, account) | Takes | Machine min | Sessions | Review verdicts | Source |
|---|---|---|---|---|---|---|---|---|---|
| G1 | a whole outfit drawn on all 418 frames | n/a | 418 frames | about 420 (PixelLab, the cheap edit) | n/a | n/a | n/a: not recorded in the repo | n/a | DECISIONS 2026-11-20, "Clothes on the figure: layers by place" |
| G2 | one layered piece on all 418 frames | n/a | 418 frames | about 2,500 (PixelLab) | n/a | n/a | n/a: not recorded in the repo | n/a | DECISIONS 2026-11-20 |
| G3 | a colour swap through a per-frame mask | n/a | 0 new | 0 | n/a | n/a | n/a: not recorded in the repo | n/a | DECISIONS 2026-11-20 |
| G4 | the lookup route, one 45-frame clip (#952) | n/a | 45 frames | 0 | n/a | about 1.15 (69 s) | n/a: not recorded in the repo | reads dressed at the game's scale; fails L2, L3 and L4 (ruled 🔁) | DECISIONS 2026-11-28, "A piece placed once on the B stand frame" |
| G5 | the nine reference outfits and their wear-place pieces | n/a | 9 outfits, split into pieces; count of pieces n/a | Gemini free, the owner's accounts; calls n/a: not recorded | n/a | n/a | n/a: not recorded in the repo | the owner's like (DECISIONS 2026-11-28) | DECISIONS 2026-11-28, the clothing reference |

### 3.4 Content entries (lines only)

| # | Item | Lines | Pictures | Generations (route, account) | Takes | Machine min | Sessions | Review verdicts | Source |
|---|---|---|---|---|---|---|---|---|---|
| E1 | a quest, the 15 on develop | median 35, range 22 to 86 JSON lines; 619 in all (`cat content/core/quests/*.json \| wc -l` gives 620 on `d89b4a1e`: the file ends count one more) | the kit's own pictures; a quest's props and items may reuse them | 0 | n/a | n/a | n/a: not recorded in the repo | n/a | VALLEY_GAPS.md 3.2; edits: 1 to 7 commits touch each file (`git log --follow`), an upper bound on edits and not on sessions |
| E2 | a quest's text | median 4 strings a quest, 57 strings and 3,520 characters in all (a heuristic over the keys title, summary, clue, done, accept, talk, line, text, hint) | 0 | 0 | n/a | n/a | n/a: not recorded in the repo | n/a | VALLEY_GAPS.md 3.2 |
| E3 | a creature kind's content entry | 44 to 123 JSON lines (hare 84, roe 88, wolf 123) | n/a | 0 | n/a | n/a | n/a: not recorded in the repo | n/a | VALLEY_GAPS.md 3.2, `content/core/map.json` |
| E4 | a garment item | 15 to 24 JSON lines, median 20 | the ten wear items all show stand-in icons from the base kit: 0 own | 0 | n/a | n/a | n/a: not recorded in the repo | n/a | VALLEY_GAPS.md 3.2, `content/core/items` |

## 4. The pilot rows (step 3.2) and the close (step 3.3)

Step 3.2 fills the six rows below while the items are made; each is empty until its lane writes it, and each waits on what VALLEY_GAPS.md
3.5 names (the owner's pick of the quests' pitches, the accounts the manager names).

| # | Item | Route | State |
|---|---|---|---|
| P1 | quest: the R8 outing | quest-designer, then story-keeper | open |
| P2 | quest: one more | quest-designer, then story-keeper | open |
| P3 | creature: red fox (drafts to reuse): a still and 6 clip sheets | PixelLab for the clips, Gemini free for the still | open |
| P4 | creature: ground fowl (no drafts): a still and 6 clip sheets | PixelLab for the clips, Gemini free for the still | open |
| P5 | garment: the colour swap on the valley's clips | the per-frame mask route | open |
| P6 | garment: the lookup trial on the valley's clips | the #952 route | open |

Step 3.3 closes the ledger with a per-kind table (lines, pictures, generations, sessions) built from these rows; the matrix stages read
that table. The sessions cell of that table is `n/a` until a measure for it exists (rule 2).

## How counted

- The first rows are VALLEY_GAPS.md section 3.2, read at its base commit `dd0586b4`; the one figure re-checked here is the quests', on
  `d89b4a1e`: `ls content/core/quests | wc -l` gives 15; `wc -l` over each file gives min 22, median 35, max 86; `cat content/core/quests/*.json | wc -l`
  gives 620 where the gaps doc says 619.
- #771's 32 generations a delivered clip is 1,808 / 56 = 32.3.
- G4's 69 s is 1.15 minutes.
