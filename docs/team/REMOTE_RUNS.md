# Heavy work on GitHub's machines

The laptop lets one or two heavy jobs through at a time. This repository is public, so GitHub's standard runners cost nothing and several run side by side. `pnpm remote` sends a named job for a pushed branch there and brings the result files back; the laptop computes nothing.

## The command

```
pnpm remote test --wait                                   this branch: typecheck, painted build, pnpm test:changed --stage handover
pnpm remote test --files tools/test/remote.test.ts --wait only these test files (with the typecheck and the build)
pnpm remote test --steps build --wait                     only the painted build
pnpm remote test --ref develop --steps build --wait       develop's painted build, to put beside yours
pnpm remote stills --scenes list.json --wait               whole-frame stills of this branch's painted valley
pnpm remote stills --scenes list.json --beside develop --wait   the same scenes from develop's build too, on the same machine
pnpm remote get <run id> --wait                           the result of a run sent without --wait
```

The first line says how many runs wait on GitHub now: remote jobs and pull requests share its machines. Commit and push first: the job runs the commit that is on `origin`. With `--wait` run it in the background; it asks GitHub every 30 seconds. The files land in `.scratch/remote/<job>` (`--out DIR` for another, new folder; without it only the two results of a branch that were brought last are kept, and a folder named with `--out` is never removed): `result.json`, one log a step, and the game's build with the painted ground in `game-dist/`, ready for any tool that takes a `<dist>`. The build is about 50 MB to bring: a run that needs only the answer says `--steps typecheck,test`.

Measured on 2026-12-22: 38 seconds from the machine's start to the first step, a minute for the bundle, the typecheck and the builds, and 17 minutes for every test of the repository, the widest `test:changed` there is (CI spreads the same tests over four machines).

| Exit | Meaning |
|---|---|
| 0 | every step passed (without `--wait`: the job was sent, which is no verdict) |
| 90 | could not run: refused, never started, stopped, timed out, or no result came back. Never a pass, never a red test |
| any other | the code of the first step that failed; the end of its log is printed |

## Stills

`pnpm remote stills` takes a list of scenes (a tile, an hour, and what differs from a clear still day: the sky, her light, a fire of hers, the map's fires that burn, a built camp, restored places, her race and where she wakes and looks, what she carries, every quest done, a trial's switch in the address, levers); the header of `tools/src/painted-stills.ts` and `tools/stills/scenes/proof.json` show the form. `--phone` or `--size` sets another frame than 1920 x 1080. The branch needs `pnpm stills` in it: merge develop first, or stand on a branch that has it and name the other with `--of BRANCH`, which draws that one alone. The pictures come into `<out>/stills`, with `stills.json`: the renderer and each scene's facts. A fact `corner` is the frame's top left in the world's art pixels (64 a tile); the painting starts one tile in, so a place in the painting's own pixels is that less 64 on each axis. A scene that did not take (the hour, the rain, a light that cannot burn there) has no picture and turns the run red; the others are there.

A machine's pace varies a lot (measured on 2026-12-22): the first picture of a page cost up to 13 minutes and each next one 2 to 6. Send one list rather than many jobs of one, of up to about 10 scenes, or 3 with `--beside`, which draws each twice. The drawing is stopped in time to bring back what was taken by then; the run then ends with 90. The laptop's GPU draws the same five in under a minute, once the heavy door opens.

**What such a picture is good for.** The machine has no GPU and draws with SwiftShader. One build, five scenes, against the laptop's GPU (2026-12-22):

| Scene | Pixels that differ by more than 16 of 255 | Mean colour, GPU and software |
|---|---|---|
| Town, noon | 7.3% | 129.2 116.9 51.0 and 129.2 116.9 51.0 |
| Town, night | 1.5% | 56.5 44.9 29.6 and 56.4 44.8 29.5 |
| Fire at night | 1.1% | 22.8 29.5 18.5 and 22.7 29.4 18.4 |
| Woods, her lantern | 2.6% | 28.4 33.3 18.3 and 28.1 33.1 18.2 |
| Town, rain | 5.6% | 82.6 77.8 36.8 and 82.6 77.8 36.8 |

What differs is where the grass blades stand, her breath and the flicker of a flame: two software runs of one build differ as much (noon: 6.8%). Two differences are real: two GPU runs agree with each other and not with software (2026-12-22, same commit, the mean colour of 24 x 24 px blocks, the worst block, of 255). Beside her lantern in the woods the light reaches the tree crowns differently (software against GPU 70 and 70, GPU against GPU 18), and beside the built camp's fire a log is lit much brighter in software (112 and 112, GPU against GPU 8). Why is not looked into. A large block difference at a flame is chance (the two GPU runs differ there by 129). So:

- **Good for** what stands where, depth and overlap, a seam, a shadow's place and shape, colour and light (but not how strongly one crown or log is lit by a lantern or a fire: look at that on a GPU), what reads at night, a composition for the owner.
- **Not good for** speed, anything that moves, the exact place of a blade or a flame, and a claim that two builds draw the same picture (that is `pnpm pixel:compare`).
- **Two pictures that are compared come from one machine**: `--beside`. The share of differing pixels it prints includes the moving grass, so look at the pictures.

## A rented card

`pnpm remote card` sends the same work to a rented machine with a graphics card: what needs a card or many cores at once. It costs money, so GitHub comes first: tests, the typecheck and builds go to `pnpm remote` unless its line is long.

```
pnpm remote card stills --scenes list.json --beside develop --cap 0.07     whole-frame stills, drawn on a card
pnpm remote card pixels --controls 3 --freeze --cap 0.07                   pixel:compare: develop against this branch
pnpm remote card counters --beside develop --cap 0.07                      counter:gate on this branch, and on develop's build
pnpm remote card test --files tools/test/x.test.ts --cap 0.07              the words of `pnpm remote test`
pnpm remote card run --cap 0.07 -- tools/src/x.ts {dist} --out {out}       a file of the repository, run with tsx
pnpm remote card --jobs jobs.json --cap 0.07                               many jobs on one machine
```

- **One machine, many jobs.** `jobs.json` is a list of word lists, each what would follow `pnpm remote card` (`[["counters","--ref","feat/x"],["pixels","--ref","feat/y","--scenes","a,b"]]`). Each commit is built once, however many jobs read it. Collect what waits and send it together.
- **The machine fetches the named commits alone**, without history (on 2026-12-23 a whole clone took over 4 minutes there; the two commits tried came from GitHub to the owner's laptop in about 25 seconds). A run with a `test` job fetches the history too, without old files. A `run` file sees no history.
- **`run` takes only a file that is committed and pushed.** A rig in `.scratch` does not travel: put it on a branch first, or ask the card lane. `{dist}` is the build of the job's commit, `{beside}` of `--beside`, `{out}` the folder whose files come back.
- `--minutes` (35) is how long the machine is rented; about five go to setting it up and bringing the files back. `--cap` is the most this machine may cost in USD. `--dry` prices it and rents nothing. `--side-by-side N` runs that many jobs of stills, pixels and counters at once; a test or a `run` job takes the machine alone unless it says `--shared`.
- **How many at once** (2026-12-23, one run: RTX 2080 Ti, 15 cores' worth). 1, 2, 4 and 6 browsers drawing the same stills gave 5.9, 8.5, 9.0 and 8.5 pictures a minute, so `--side-by-side 2` has nearly all the gain. `pixel:compare` runs that shared the machine with other browser jobs read 0 wrong pixels with their controls. Stills are not held still (two solo runs of one scene already differ), so whether two pictures are equal is asked of `pixels`, never of stills. Counter jobs and tests beside other work: not measured.
- **The renting is not in the repository.** `LOOMVALE_CARD_TOOL` names a command on your machine, called as `<tool> <script.py> --out DIR --cap USD --minutes N [--dry]`: it rents, runs the one script, brings `/root/out` back and destroys the machine. No account and no key is in the repository or in the script. Who may spend is that tool's to hold, not this command's. Without it the command is refused (90).
- **The files.** `.scratch/remote/card-<first job>` (`--out DIR` for another, new folder): `card.json`, `builds/<commit>/` with a log a step, and a folder a job (`1-pixels`, `2-counters`) with its logs, its pictures and a `result.json` in the shape of `pnpm remote`. A job cut off by the time reads 90 and keeps what it had.
- **What the machine refuses.** It asks its browser what it draws with and runs no job unless that is the card; a build without painted pictures is red.
- **What never goes there** is the list below, and a speed number. A rented card gives pictures, counts and a ranking; the game's speed bars are measured on the owner's laptop alone, and a rented card's milliseconds are never quoted as the game's.

## What runs where

| Work | Where |
|---|---|
| Tests, typecheck, the painted build | GitHub: `pnpm remote test` |
| The whole `pnpm verify` and the opening e2e of a pull request | GitHub: CI, by itself |
| Whole-frame stills of the painted valley | GitHub: `pnpm remote stills` |
| Pictures and counts that need a graphics card, when the laptop's is taken | a rented card: `pnpm remote card` |
| Speed: `frame:gate`, `feel:record`, `feel:split` | the laptop only: they measure its GPU |
| The painted page played in real time (`pnpm e2e:local`) | the laptop only: software GL draws it at about one frame a second |

## What never goes there

- **Anything not already public.** Any signed-in person can download a result. The command refuses a dirty tree, a commit that is not on `origin` and an `origin` that is not public. Drafts, research, the private tracker and private branches stay home.
- **Secrets.** The job holds a read token and nothing else. Do not add a secret to `.github/workflows/remote.yml`.
- **A fork's code.** Only a push to this repository starts a job; there is no pull request trigger.

## How it works

`pnpm remote` pushes a branch `run/<slot>/<lane>-<time>-<4 hex>` with one commit and no history: the workflow, the runner's script and the job as data (`job.json`). GitHub reads the workflow from that branch, so it need not be on `main`, and the lane's branch need not hold it. The machine checks out the lane's commit beside it, runs the steps and uploads the result. A last job, the only one that may write and one that runs no lane code, deletes the branch, with any run branch over two days old.

Limits, read in GitHub's documents on 2026-12-22 ([limits](https://docs.github.com/en/actions/reference/limits), [runners](https://docs.github.com/en/actions/reference/runners/github-hosted-runners)):

- 20 standard machines side by side on the Free plan. Pull requests go first: remote jobs have ten slots of one machine each. A job whose slot is taken waits its turn; none is dropped.
- A standard machine has 4 cores and 16 GB. GitHub allows a job 6 hours; ours ends at 60 minutes and then reads as could not run.
- Results are kept for 3 days.
