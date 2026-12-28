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

## One store for all builds of a machine

Two builds of different branches share most of their pictures. With `LOOMVALE_BLOB_DIR=<folder>` in the shell, `pnpm remote` and `pnpm painted:fetch` keep each picture once, in that folder, and every build and checkout on the same disk holds a hard link to it (`tools/src/blob-store.ts`). Without the setting, or where the folder cannot be used, every file is a plain one, as before.

- A linked file is read-only, because a write into it would reach every other build. To lay another picture over one in a build, also in a copy made with `cp -r`: `cp --remove-destination new.png <build>/...`. Never `chmod` one and write.
- `pnpm blobs --sweep [--dry]` removes from the store what no build links to and is older than 7 days.

## Stills

`pnpm remote stills` takes a list of scenes (a tile, an hour, and what differs from a clear still day: the sky, her light, a fire of hers, the map's fires that burn, a built camp, restored places, her race and where she wakes and looks, what she carries, every quest done, a trial's switch in the address, levers); the header of `tools/src/painted-stills.ts` and `tools/stills/scenes/proof.json` show the form. `--phone` or `--size` sets another frame than 1920 x 1080. The branch needs `pnpm stills` in it: merge develop first, or stand on a branch that has it and name the other with `--of BRANCH`, which draws that one alone. A scene of the open land with `moving` may also ask for a `film` (`Still.film` in `tools/src/still-list.ts`): stepped, so it plays at the true pace whatever the machine takes, and `film.out` ends the scene's fire inside it. It costs a picture's time for every picture, about 3 s at 1920 x 1080, and a run of stills is stopped at 48 minutes: keep the films of one run under about 700 pictures together. The machine there has no ffmpeg: a film comes home as its pictures, and `pnpm remote` puts them together as `NAME-film.mp4` and removes them once the film holds every one. The pictures come into `<out>/stills`, with `stills.json`: the renderer and each scene's facts. A fact `corner` is the frame's top left in the world's art pixels (64 a tile); the painting starts one tile in, so a place in the painting's own pixels is that less 64 on each axis. A scene that did not take (the hour, the rain, a light that cannot burn there) has no picture and turns the run red; the others are there.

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

## What runs where

| Work | Where |
|---|---|
| Tests, typecheck, the painted build | GitHub: `pnpm remote test` |
| The whole `pnpm verify` and the opening e2e of a pull request | GitHub: CI, by itself |
| Whole-frame stills of the painted valley | GitHub: `pnpm remote stills` |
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
