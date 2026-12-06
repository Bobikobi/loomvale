# The angle ruler

Tells the camera pitch a drawing was made at, from a flat round feature in it. Pitch is from the horizon: 0 level, 90 straight down.

## What it measures

A flat circle on the ground (a ring of stones, a pit, a disc) seen at pitch p is an ellipse whose short axis over long axis is sin(p). The ruler fits the ellipse to the opaque pixels and reads p. Checked on renders of known pitch (a stone ring at 15, 35, 50, 70) it read 20, 38, 51, 68: within 5 degrees, so the band is 6.

`pnpm valley:angles --measure <png> [--frames N]` reads one picture. `pnpm valley:angles` writes [the valley's index](../design/VALLEY_ANGLES.md): every sprite the valley shows, its class, and a reading only where the ruler can give one.

## What it does not measure

Anything with height or no round part: a tree, a rock, a box, a body. Their outline has no ground circle, and a tall rim reads up to about 14 degrees high. Those rows say `not measured`; the class (`tools/src/angles/classes.json`) is set by hand, never guessed from a fit.

Tried and dropped (evidence kept in the private research repo): a zero-shot orientation model, a silhouette-arc baseline, a vision-model judge, and a probe learned on pixelised renders. None held on this game's art.

## Test card for a generator

To learn what a generator drew when asked for 35 or 50 degrees, ask for a flat stone ring on bare ground (a plain disc works too), one object, nothing else, then run `--measure` on the result. A reading far from the asked angle is the generator's, not the ruler's, when `fit` is 0.9 or more and no warning prints.

## The range

`tools/src/angles/range.json` holds the accepted range. It is provisional (25 to 45, around the 35 degrees of the figure camera) until the owner sets it.
