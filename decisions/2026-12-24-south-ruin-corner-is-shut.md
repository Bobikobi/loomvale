## 2026-12-24 ✅ The south ruin's north-east corner is shut: the fallen beams and rubble stop a body at their base

- What was wrong: the drawn wall breaks at its corner, and beams and rubble fill the break (the ruin piece 570, scene x1703-1757, y1408-1465). No foot line was there, so a body ran through the stones.
- The rule: the break counts as closed. One line, `ruin-corner-beam`, runs round the base, ends in the middle so no spot inside is free, and shares a corner with `ruin-south-arc`.
- Evidence: of 976 one-second walks round the corner 118 crossed the stones; now none does, and no start is left in a pocket. The court is 5.6 tiles from the heather beside the corner instead of 2.6.
- Unchanged: the kernel's walk map, so no quest, resource or creature moves.
- Retry when: the corner is redrawn as an opening.
- Model: Claude Opus 5.6. Link: the pull request of `fix/ruin-corner-feet`.
