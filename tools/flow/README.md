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

Logs: `<archive>/daily/flow-daily.log` (one line a run), `detail.log`. Alerts: a desktop notice and
`<archive>/ALERT.txt`, on a needed click, or two failed nights in a row (an account, the drafts push, or the run itself).
A run that fails at all also leaves a line in `ALERT.txt` through `OnFailure=`.
A night that brings new items writes one line to the manager's channel, the file `FLOW_PENDING` names
in `service.env` (the job commits nothing); if that cannot be written, the line goes to `ALERT.txt`.

Install: write `<archive>/daily/service.env` with one line, `FLOW_WRAPPER=<full path of the job wrapper>`; make a worktree of its own at `~/Projects/GAME.worktrees/ops-flow-night` with `pnpm install` (the drafts push
writes `tools/kit-gen/drafts.jsonl` there; those lines are committed by pull request), copy the three units to
`~/.config/systemd/user/`, then `systemctl --user daemon-reload && systemctl --user enable --now flow-daily.timer`.
