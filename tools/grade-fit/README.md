# Grade fit and look numbers

Tools for the valley's colour grade rows (`game/src/painted-light.json`, `grade`), public #1030.

- `fit_distribution.py NOGRADE.png TARGET.png ROW.json OUT.json` fits a row so the graded frame's colour distribution (Lab L, a, b, C quantiles, covariance, hue histogram) matches a target picture. The first fit (#1035, `tools/src/light/grade-fit.ts`) was a paired least squares: it shrinks every colour toward the mean, which is the washed-out look the owner rejected on 30.11.
- `fit_secondary.py NOGRADE.png TARGET.png PRIMARY_ROW.json OUT.json` fits the secondary on top of a row's primary: a chroma gain and a hue shift for each of three hue bands (`SECOND_CENTRES_DEG` in `game/src/grade-shader.ts`), so the roof, path and grass reach the target's hue and chroma while the distribution stays where the primary put it. `W_AREA` (env, default 3; 6 for the sunset rows) is the weight of the three areas.
- `look_numbers.py FRAME... TARGET` prints the numbers a still is judged by: chroma mean and p90 (Lab C*), lightness p5 to p95 spread, hue spread, local contrast at 33 and 101 px, clarity (9 px high-pass). A frame passes when each is within 10% of the target's. The mean absolute Laplacian is printed too but reads the engine's hard pixel edges against a smooth redraw, so it is not a bar.
- `look_areas.py REF FRAME... TARGET` prints the hue, chroma and lightness of the roof, path and grass areas, so a distribution match can be shown not to have moved a hue family.

Run with a Python that has numpy, scipy, scikit-image and Pillow.
