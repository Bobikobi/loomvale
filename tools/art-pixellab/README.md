# The nightly PixelLab job

The owner's free PixelLab accounts refill a few generations a day (about 5, stored up to 20). Left alone they are lost, so
this job spends them every night on the next small pieces the game names and does not yet draw
(`pixellab/daily-queue.json` of the job files), one generation a piece, and lands the results in the drafts store as
**unreviewed**. Nothing it makes enters the game: a person reviews the drafts first (`docs/art/REUSE.md`).

`docs/art/DRAWERS.md`, "The nightly job", is the reference; this page is the install.

## Where the job files are

The queue, the account pool and the night's log are in `jobs/pixellab/` of the private record repo, or, on a machine without it,
in `.scratch/art-jobs/pixellab/` of the checkout the job runs in (`tools/src/art/jobs-home.ts`). `tools/test/fixtures/pixellab/`
has a sample of each.

## What runs

- `nightly.sh` works in a clean checkout of its own (`~/.cache/art-pixellab/checkout`), never the working copy the owner
  switches branches in. It fetches `origin/develop` and runs `pnpm art:nightly`, which writes the pictures' index rows and the
  night's line in the private record repo and saves it. It opens no pull request: nothing in the public repo changes.
- `art-pixellab-nightly.timer` fires at **02:30 Asia/Jerusalem** with `Persistent=true` (a night the laptop was off runs when
  it is next on). It sets no `WakeSystem`: the laptop is never woken for this. `art-pixellab-nightly.service` runs the script.
- A second run on the same date does nothing (`last-run` in the state folder).

## The accounts

Only the accounts the pool marks `"nightly": true` are used, and only a `"plan": "free"` account can carry it
(`pixellab/pool.json` of the job files; `parsePoolConfig` refuses a paid one marked nightly). The tokens of the other accounts
are never read. A queue piece cannot name an account (`parseQueue` refuses any key but `id`, `what`, `class`, `source`).
Both are tested in `tools/test/art-pixellab-nightly.test.ts`, including a run in which every free account is refused and the
paid account holds 5,000: no call carries the paid token.

## What the server says when an account has nothing left

Found in the API's own description and used as the rule of the loop:

| answer | meaning | what the job does |
|---|---|---|
| **402** "Insufficient credits" | the account has spent its day | "none today": the account's night is over, **not a failure**, the next account runs |
| **429** "Not enough concurrent job slots" | no free slot right now | wait and ask again (`Client.post`: 10, 20, 30 s, up to 30 minutes), then it is a failure |
| 401, 403, 422, any 5xx, a dropped network, an answer with no picture | a real fault | the account's night ends, the failure is recorded, and the manager is told (popup and a line in the pending channel); the other accounts still run |

The balance read of the API is **not trusted**: it read 0 on these accounts at 10:55 on 2.11. Each account is tried until the
server says 402, with a safety stop at 25 generations an account (`--max-per-account`). `/balance` is read once an account for
the log only (`apiBalance`), so the real allowance can be compared with what the server said.

## Install (not done by the pull request)

```
mkdir -p ~/.local/share/art-pixellab ~/.config/systemd/user ~/.config/art-pixellab
cp tools/art-pixellab/nightly.sh ~/.local/share/art-pixellab/
cp tools/art-pixellab/art-pixellab-nightly.service tools/art-pixellab/art-pixellab-nightly.timer ~/.config/systemd/user/
# the line that tells the manager when something really fails: a command that takes one line of text
printf 'ART_PIXELLAB_ALERT=%s\n' "<the manager's pending script>" > ~/.config/art-pixellab/env
systemctl --user daemon-reload
systemctl --user enable --now art-pixellab-nightly.timer
systemctl --user list-timers art-pixellab-nightly.timer     # the next run is 02:30 Israel time
```

`nightly.sh` is copied, not linked, so it keeps working while any branch is checked out; copy it again when it changes.
Needs on the path: `git`, `gh` (logged in as Bobikobi, with push access to the record and the drafts repositories),
`pnpm`, `node`, `flock`, `notify-send`. The pictures are uploaded with `GH_TOKEN` read from `gh auth token --user Bobikobi`
for that one process: the script never runs `gh auth switch`, which would change the active account of every other session.

First run by hand, to see it work before the timer does: `systemctl --user start art-pixellab-nightly.service`, then
`journalctl --user -u art-pixellab-nightly.service -e` and `~/.local/state/art-pixellab/run.log`.

## State and logs (outside the repository)

`~/.local/state/art-pixellab/`: `done.jsonl` (every piece ever made, so a piece whose log line was lost is not
drawn twice), `last-run`, `run.log`. The log of every night, one that gave nothing included, is
`pixellab/nightly-log.jsonl` of the job files. When the record cannot be reached the lines stay on this disk, the job says
so, and the next save carries them.

## Changing the queue

Add pieces at the end of `daily-queue.json`; never reorder or remove one that was made. A piece is `id`, `what`, `class`
(`pickup` or `prop`) and the `source` that names it. Every piece is drawn at the queue's `size`, in the game's camera
(`high top-down`), as a text `fill` at one generation.
