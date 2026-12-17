# Google Flow pull

Brings new videos and pictures down from the Google Flow accounts into a local archive (`/mnt/data/flow-assets`),
keeps `INVENTORY.md` and `inventory.json` there, and pushes new pictures to the drafts store
([docs/art/REUSE.md](../../docs/art/REUSE.md)). Videos stay in the archive only.

It downloads through Flow's own menu, "Original size" only. It never generates, upscales, restores or buys: a
window that asks for consent, a plan or an upgrade stops that account and raises "owner's click needed".

| File | What it does |
|---|---|
| `flow_daily.py` | the nightly run over every account; `--dry` lists only |
| `flowdl.py` | one account on one already open browser |
| `inventory.py` | rebuilds the inventory from the per-account listings |
| `flow-daily.service`, `.timer`, `-failed.service` | systemd user units, 05:00; a failed run leaves a line in `ALERT.txt` |

Accounts are named in `<archive>/daily/accounts.json`, outside git; git sees only their aliases. The format is in
the header of `flow_daily.py`.

Each account has its own time allowance: `"minutes"` in its `accounts.json` entry (default 50). `flowdl.py --deadline` stops between two items past it, says
`RESULT ... stopped on <item>` and exits 5 (the night calls it `partial`, not a failure): everything saved stays saved and the next run resumes, because a held item
is never fetched again. The wall clock is 10 minutes past the allowance; a run killed there is a failure that names the account. A run that fails exits with the
failed accounts in its message, and the same picture pulled by two accounts (one drafts id) becomes one index line: the first push's fields, every account's entry under `sources`. Flow's "Welcome to the new Flow homepage" tour is
skipped (its Skip button, only on a window with that text); any other window still stops the account for the owner.

Logs: `<archive>/daily/flow-daily.log` (one line a run), `detail.log`. Alerts: a desktop notice and
`<archive>/ALERT.txt`, on a needed click, or two failed nights in a row (an account, the drafts push, or the run itself).
A run that fails at all also leaves a line in `ALERT.txt` through `OnFailure=`.
A night that brings new items writes one line to the manager's channel, the file `FLOW_PENDING` names
in `service.env`; if that cannot be written, the line goes to `ALERT.txt`.

The index lines the drafts push appends to `tools/kit-gen/drafts.jsonl` in the job's checkout are committed by the job itself (`commit_index_lines`):
in a throwaway worktree off a fresh `origin/develop` it appends only the new lines (ids already on develop skipped), regenerates the pages
(`pnpm art:drafts pages`), pushes `ops/flow-night-index-<stamp>` and opens a pull request into develop (`Tree: none: art provenance`), and only
then puts the checkout's file back to its committed text. The line to the manager names the PR. It needs `gh` logged in as Bobikobi (the job never
switches accounts). A copy of each night's lines is kept in `<archive>/daily/index-lines-<stamp>.jsonl`. An earlier night's index PR still open holds
the new lines back (two PRs appending to the same end of the file would conflict): they wait in the checkout and go in the next PR once it landed.
A failure leaves the lines in the checkout and counts as the night's `index PR` failure (the second night in a row raises the alert).
Test: `python3 -m unittest tools/flow/test_flow_daily.py` (CI does not run Python tests).

Install: write `<archive>/daily/service.env` with one line, `FLOW_WRAPPER=<full path of the job wrapper>`; make a worktree of its own at `~/Projects/GAME.worktrees/ops-flow-night` with `pnpm install` (the drafts push
writes `tools/kit-gen/drafts.jsonl` there; the commit step turns those lines into a pull request), copy the three units to
`~/.config/systemd/user/`, then `systemctl --user daemon-reload && systemctl --user enable --now flow-daily.timer`.
