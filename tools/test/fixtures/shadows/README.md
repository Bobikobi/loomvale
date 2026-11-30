# Shadows check fixtures

Cut from a capture of the valley's engine at `develop`, 30 November 2026, by `tools/src/shadows/fixture.ts` (the frames of 10:00 and 16:00: as drawn, cast pass out, plates alone;
the pieces whose foot lies in the window, re-based). Used by `tools/test/shadows.test.ts`.

| folder | cut from | window (frame px) | what it holds |
|---|---|---|---|
| `pine-cut` | the tall-pine frame (pine 396, frame pt-773-1199) | 560,0 to 1040,340 | the straight 45 degree cut of plate unit 0-1 (a plate join, no cast) and snag 350 of the grade audit's list |
| `figure` | the town door frame (GOLDEN DOOR, painting px 1562,166) | 700,380 to 1300,640 | the figure's own engine cast (the positive control) and house 74 of the grade audit's list |

To cut again: `pnpm exec tsx tools/src/shadows/fixture.ts <capture dir> <view> <x0> <y0> <x1> <y1> <out dir>`.
