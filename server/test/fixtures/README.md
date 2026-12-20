# Fixtures made by the kernel of before the bag's cells were halved (public #1255)

`old-opening-kernel-0.52.0.json` and `old-steps-kernel-0.52.0.json` were produced by kernel 0.52.0, commit `ae0059a55`
(the parent of #1557), never by today's kernel and never by hand. The seed (2026) and the name ("Tess") are made up;
no player's data is in them. Their `madeBy` field says the same.

- `old-opening-kernel-0.52.0.json`: one opening played twice by that kernel, the bag filling to all 12 cells of the old
  4 x 3 grid and one pickup cut short (3 berries on the ground, 2 fit): `phone` (the opening log a phone uploads and
  the state text it ended on) and `account` (a 0.52.0 server's stored record, action log and gold ledger).
- `old-steps-kernel-0.52.0.json`: pickup, takepack (two) and dress, each a state before, an action, a tick and the
  state the old kernel itself reached. A pack needs a fall and a dressing needs a kill, so no opening log reaches them.

To make them again: check out `ae0059a55` in a worktree, copy `make-old-opening.ts.txt` and `make-old-steps.ts.txt`
there as `.scratch/make-fixture.ts` and `.scratch/make-steps.ts`, and run
`pnpm exec tsx .scratch/make-fixture.ts <out.json>`, then `pnpm exec tsx .scratch/make-steps.ts <out.json> <the opening json>`.
