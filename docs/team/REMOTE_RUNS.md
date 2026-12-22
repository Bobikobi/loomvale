# Heavy work on GitHub's machines

The laptop lets one or two heavy jobs through at a time. This repository is public, so GitHub's standard runners cost nothing and several run side by side. `pnpm remote` sends a named job for a pushed branch there and brings the result files back; the laptop computes nothing.

## The command

```
pnpm remote test --wait                                   this branch: typecheck, painted build, pnpm test:changed --stage handover
pnpm remote test --files tools/test/remote.test.ts --wait only these test files (with the typecheck and the build)
pnpm remote test --steps build --wait                     only the painted build
pnpm remote test --ref develop --steps build --wait       develop's painted build, to put beside yours
pnpm remote get <run id> --wait                           the result of a run sent without --wait
```

The first line says how many runs wait on GitHub now: remote jobs and pull requests share its machines. Commit and push first: the job runs the commit that is on `origin`. With `--wait` run it in the background; it asks GitHub every 30 seconds. The files land in `.scratch/remote/<job>` (`--out DIR` for another, new folder): `result.json`, one log a step, and the game's build with the painted ground in `game-dist/`, ready for any tool that takes a `<dist>`. The build is about 50 MB to bring: a run that needs only the answer says `--steps typecheck,test`.

Measured on 2026-12-22: 38 seconds from the machine's start to the first step, a minute for the bundle, the typecheck and the builds, and 17 minutes for every test of the repository, the widest `test:changed` there is (CI spreads the same tests over four machines).

| Exit | Meaning |
|---|---|
| 0 | every step passed (without `--wait`: the job was sent, which is no verdict) |
| 90 | could not run: refused, never started, stopped, timed out, or no result came back. Never a pass, never a red test |
| any other | the code of the first step that failed; the end of its log is printed |

## What runs where

| Work | Where |
|---|---|
| Tests, typecheck, the painted build | GitHub: `pnpm remote test` |
| The whole `pnpm verify` and the opening e2e of a pull request | GitHub: CI, by itself |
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
