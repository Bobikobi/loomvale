# Review rules

What a reviewer of a pull request (a person or `/code-review`) checks in the diff, beside correctness. Each rule is stated in the page it links to; that page decides. Report a breach with its file and line. If the diff alone cannot show it, ask; do not report it as a breach.

## The kernel ([AGENTS.md](AGENTS.md), [ONBOARDING.md](docs/team/ONBOARDING.md))

- `kernel/` stays pure: no clock, timer, randomness, network, file or other I/O.
- `kernel/` counts in integers only: no float literal, no plain `/`; `idiv` and `mulDiv` from `num.ts`.
- The client never decides an outcome. A rule of play written in `game/` or `web/` belongs in the kernel.
- A change to the kernel's State or Action types moves `KERNEL_VERSION`, or the body says `Kernel: no bump: <why>`.

## Content ([docs/creators/README.md](docs/creators/README.md))

- No item price is written by hand, in JSON or in code: prices come from the values.
- World content is declarative JSON under `content/`, not code.
- An extension's files and ids carry the creator's handle prefix.

## Generated files ([docs/team/PARALLEL.md](docs/team/PARALLEL.md))

- `schema/json`, `content/values.lock.json`, `CREDITS.md`, `content/board.json` and bundles are never edited by hand. A change there without a change to its source or generator is a finding.
- `CREDITS.md` and `content/board.json` change only in a release's prep pull request.

## Public text ([AGENTS.md](AGENTS.md), "How work moves")

- Docs, comments, strings and the pull request's text name no other game, studio or publisher. The only exceptions are the credits and licence lines listed in `tools/src/other-games-allow.json`.
- Text a player reads is accurate and has no em dash.

## The frame ([docs/team/PERFORMANCE.md](docs/team/PERFORMANCE.md))

For a new system, visual layer, pass or per-frame loop, the pull request answers four questions:

1. CPU or GPU? No per-pixel loop in JavaScript inside the frame.
2. Every frame or on change? What depends only on the land, the hour's step or a placed piece is not recomputed every frame.
3. Its own pass, or inside the object's draw? No filter or framebuffer per sprite or per ground unit.
4. Main thread or off it? Work that cannot be done on change goes to a worker.

It also names its budget row (B6.1 to B6.8) with the cost before and after. A steady frame allocates nothing, and actors are found through a registry, never by walking the scene's children.
