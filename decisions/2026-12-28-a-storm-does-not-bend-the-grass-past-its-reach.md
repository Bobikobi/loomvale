## 2026-12-28 ❌ A storm does not bend the grass past its drawn reach: the gain cannot be seen

Tried: the stop of every lean grows with the wind's strength, so at 2.5 a blade's tip may go 5 art px instead of 2 (a shear of the blade in the vertex shader), the meadow's plate 5 instead of 3, a bush's clump 2.5 instead of 1. No new texture, no new draw. Trees were left out: following the storm all the way takes their sheets from 48.9 to about 109 MB over the valley (worked out from the scene file).

| lean, art px | wind 1 | storm 2.5, as #2166 has it | storm 2.5, no stop |
|---|---|---|---|
| tall blade's tip, mean | 0.60 | 1.13 | 1.50 |
| the same, 95 of 100 moments under | 1.62 | 2.00 | 3.85 |
| at its stop | 8% | 51% | - |

- **Result:** at 12,20, 13:30, storm rain, wind 2.5 and -2.5, the stills beside #2166's own show no longer lean by eye, at 1:1 and enlarged. The blades were there: 5657 in view in both builds, layer by layer the same, the shader linked and holding the change. Judged on stills, not on a clip.
- **Why:** the mean goes up by 0.37 art px, about one screen px; the long leans are rare moments.
- **On the way:** the first trial hooked onto a comment of the engine's `.vert` file. The shader that runs has none, so no blade was drawn and the ground under them showed as dark specks. A trial of a shader counts what it draws before its picture is judged.
- **Not tried:** the trees moving in gusts between the leans they already have, held to the wind's side; tied to the grass, so it closes with it. Retry when someone sees the storm's wind as too even.
- **Retry when:** a clip shows that storm grass reads as standing still, and then by its rhythm first, not its reach. **Model:** Claude Opus 5.6. Branch `rig/storm-reach` (9efec03b6), beside #2166.
