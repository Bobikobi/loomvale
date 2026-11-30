# Shadows check fixtures

Cut from a capture of the valley's engine at `develop`, 30 November 2026, by `tools/src/shadows/fixture.ts` (the frames of 10:00 and 16:00: as drawn, cast pass out, plates alone;
the pieces whose foot lies in the window, re-based). Used by `tools/test/shadows.test.ts`.

| folder | cut from | window (frame px) | what it holds |
|---|---|---|---|
| `pine-cut` | the tall-pine frame (pine 396, frame pt-773-1199) | 560,0 to 1040,340 | the straight 45 degree cut of plate unit 0-1 (a plate join, no cast) and snag 350 of the grade audit's list |
| `figure` | the town door frame (GOLDEN DOOR, painting px 1562,166) | 700,380 to 1300,640 | the figure's own engine cast (the positive control) and house 74 of the grade audit's list |
| `door-signs` | the town door frame | 0,100 to 800,1000 | the reference spot (the owner, 30 November 14:54: "in the town it is the most accurate"): the stalls 52 and 61, the lamp posts 84 and 98, the garden wall's foot strip. Must be marked. Sign post 94 is not in the must-mark list: its cyan ring (L10) needs the whole frame, the cut window does not reproduce it |
| `pine-crown` | the tall-pine frame | 1250,350 to 1800,750 | crop 6 of round 4, a tree with a dark top (the owner: "not a shadow"): the canopy read finds it and must mark nothing |

The bridge and forest rings the owner called "not relevant" (nothing there) could not be told apart from the ones he kept, so only crop 6 is a must-not-mark fixture.

To cut again: `pnpm exec tsx tools/src/shadows/fixture.ts <capture dir> <view> <x0> <y0> <x1> <y1> <out dir>`.
