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

- **The walls' strips read every actor frame back from the GPU** (`game/src/painted.ts` `opaqueBox`, #1163 follow-up). The
  strips ask for the box of each actor frame's opaque pixels. Each frame was read on its own, the first time it showed, with a
  `drawImage` + `getImageData` that stalls the frame: 293 reads in a 40 s desktop walk, 3.6 s in all, 12 to 51 ms each, in 194
  frames (one in eight). The CPU profile of that walk put `getImageData` top of the game's own self time (2.8 s), and 90% of it under
  `opaqueBox`. Now a sheet is read once for all its frames, and the read is the shadow pass's own read of the same sheet
  (`game/src/sheet-alpha.ts`, shared by `cast-layer.ts` `solidOf` and the strips); the boxes are cut from it by a pure function
  (`game/src/opaque-box.ts`, tested). A sheet nobody has read yet is read at once for the figure (her footing reads the strips over
  her) and in idle time for any other actor, whose frame counts as whole until then. A strip over nothing behind it draws the
  plate's pixels over the same pixels of the painting, so the look does not change. After, the same walk: the strips' reads inside
  frames 59 ms in all (worst frame 9.4 ms), and 77 sheet reads in idle time, 0.97 s in all. Most of those cost nothing, because the
  shadow pass already holds the sheet.

## The numbers

The walk was measured with `pnpm perf:valley --systems` on this laptop. It never produced a usable run: the headless
browser draws WebGL in software (SwiftShader), which inflates every ordinary frame, and under the machine's load the
bridge-mend setup of the walk timed out twice (the mend keeps the player busy longer than the setup's 30 s wait on a
software renderer). The before/after numbers are left for a real-GPU run (`E2E_GPU=1`) on a quiet machine, not written
from the software renderer, because those are "not a pass or a fail" (VALLEY_CHARTER.md section 4).

What the software renderer did show (a 15 s phone smoke run, CPU throttled 4x, machine at load 20): 9 frames in 21.5 s,
p50 2083 ms, p95/max 4733 ms, 9 over 50 ms, 10 long tasks. That is the renderer and the load, not the game, so it is not
a bar.


### GPU walk of 06.12 (E2E_GPU=1, the laptop's integrated GPU, not a quiet machine)

`pnpm perf:valley --systems --profile`, desktop at `--cpu 1`, phone at `--cpu 4`, the first of two runs each, on the branch with #1167, before the strips' mend:

| viewport | frames | p50 | p95 | p99 | over 50 ms | hitches (> 2x p50) | p95 share | freeze |
|---|---|---|---|---|---|---|---|---|
| desktop 1920 x 1080 | 1803 | 16.7 | 49.9 | 66.7 | 44 | 94 | 2.99x | 317 ms at 0.4 s |
| phone 844 x 390 (CPU 4x) | 1726 | 33.4 | 66.7 | 83.5 | 255 | 53 | 2x | 1083 ms at 1.3 s |

These are a baseline, not a bar. The machine carried other work (load 4 to 8 on 12 cores) and its frame rate swung between
runs: one desktop run after the strips' mend sat at p50 33.3, so it was throttled to 30 Hz. They show where the time goes,
not what a quiet device draws. In the systems table the frame's update leads (`game.step` p95 35 ms desktop, 63 ms phone;
`painted.budgeted` p95 25.5 ms on the phone). The frame also makes about 650 draw calls and 1200 texture binds, the same on both
viewports.

**The walk does not walk its route.** In every run of 06.12 the leg to the camp fire timed out with the feet held near
(12.2, 11.7), short of the stop at (12, 14), and the next leg (the town square) timed out too. So most of each window was
measured standing near the camp, not walking. This needs mending before the after numbers can bear on the bars. It
looks like the planner walking into something that blocks the body on the painted ground (see #975); the berry bushes'
new slot (x10 y8 w3 h4, #1162) sits on that path.
