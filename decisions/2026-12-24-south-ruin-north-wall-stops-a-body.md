## 2026-12-24 ✅ The south ruin's north wall stops a body; the stair is the way in from the north

- What was wrong: the drawn wall and the stair's two posts had no foot line, so a body walked through the wall anywhere along it.
- The rule: `ruin-gate-w`, `ruin-gate-e` and `ruin-north-wall` run along the drawn base, joined to the ring `rock-506` and the shut cell 26,21. The stair between the posts stays open over its whole width.
- Evidence: 3608 one-second walks crossed the wall over 1000 times, now none does. Behind the wall's middle the court is 6.0 tiles away instead of 1.8; from the heather 7.1 instead of 5.6, with the corner's beams shut too.
- The sliding test's bounds move to the measured values: 47 starts (40), 15 judged (13), 24 past a line's end (19). The wall's long segments are judged and none sticks. The kernel's walk map is unchanged.
- Retry when: the wall is redrawn with a gap.
- Model: Claude Opus 5.6. Link: the pull request of `fix/ruin-north-wall`.
