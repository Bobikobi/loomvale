# Valley walk: every frame on time while the figure walks

Part of #1019 (the figure's movement in the valley). The diagonal walk fix is #1021/#1022; this note is the frame
pacing that was still open: does the valley draw every frame on time while the figure walks, and if not, why.

## The bars

Measured on the painted valley's walk (`pnpm perf:valley`), at desktop 1920 x 1080 and phone 844 x 390, after the
first second of the window (the warm-up):

- **p95** at most 1.5x the median frame;
- **no frame over 50 ms** during the walk;
- every hitch that remains is named with its cause.

These are the owner's bars for a real device (charter B2/B3). A software renderer (a headless test runner with no GPU)
inflates every ordinary frame, so on it only the shares and the hitches against the run's own median are read, never the
absolute milliseconds.

## How it is measured

`game/e2e/valley-walk.ts` walks the figure through the painted valley (the wake spot, the mended bridge, the camp fire,
the town square, the ruined house, the night ruins' gate, and round again) with the opening's own planner, and keeps every
`requestAnimationFrame` interval with the feet's tile, the game's clock and the long tasks (`game/e2e/frame-probe.ts`).
`game/e2e/frame-stats.ts` summarizes the window (p50, p95, p99, the count over 50 ms, the freeze); `--systems` also times
each system's methods in the page and prints the ms per frame at p50/p95, so a slow frame can be matched to what ran in it.

## The pace and its guard

`game/e2e/frame-pace.ts` reads the pace of one walk from its own frames: the median, the 95th and 99th percentile, the
hitches (a drawn frame over twice the median) and the p95 share. The bars it checks are `hitches === 0` and `p95Share <= 1.5`,
both against the run's own median, so a slower runner is held to the same share, not the same milliseconds
(the tree pan's lesson, DECISIONS 2026-12-06). `game/test/frame-pace.test.ts` pins it.

## What was mended

- **The shadow pass allocated per frame** (`game/src/cast-layer.ts`): `CastLayer.update` made two Sets, two arrays and a
  rectangle every frame. They are now instance scratch reused across frames (cleared at the start of `update`), so the
  pass allocates nothing a frame. No change to how any shadow looks.

## The numbers

The walk was measured with `pnpm perf:valley --systems` on this laptop. It never produced a usable run: the headless
browser draws WebGL in software (SwiftShader), which inflates every ordinary frame, and under the machine's load the
bridge-mend setup of the walk timed out twice (the mend keeps the player busy longer than the setup's 30 s wait on a
software renderer). The before/after numbers are left for a real-GPU run (`E2E_GPU=1`) on a quiet machine, not written
from the software renderer, because those are "not a pass or a fail" (VALLEY_CHARTER.md section 4).

What the software renderer did show (a 15 s phone smoke run, CPU throttled 4x, machine at load 20): 9 frames in 21.5 s,
p50 2083 ms, p95/max 4733 ms, 9 over 50 ms, 10 long tasks. That is the renderer and the load, not the game, so it is not
a bar.
