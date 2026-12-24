## 2026-12-22 ✅ The woman's side sneak goes at 2.6 steps a second with 22 poses, not 3; her slow walk at 4.2 with 14 (track #62)

- **Tried:** the side sneak at 3 steps a second with 20 poses. The game shows at most 30 poses a second, so a faster cadence leaves fewer of them, and a held pose slides.
- **Result (simulated slip of the planted foot, share of a step, bar .10 at 30 fps):** 3 steps .105; 2.6 steps .066. Slow walk .057, the man's by the same reader .121. At 60 fps: sneak .101, slow walk .124, the man .310.
- **On film (22.12, 60 fps, `step-slip`, which counts the held picture):** sneak .069 median, .118 worst; slow walk .089, .176. These are the numbers excused by name.
- **Retry when:** the limit of 30 poses a second is raised.
- Model: Claude Opus 5.6 · branch `feat/woman-moves`, `tools/anim/woman-trial/`.
