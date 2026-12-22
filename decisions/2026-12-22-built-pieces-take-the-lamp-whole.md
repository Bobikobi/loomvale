## 2026-12-22 ✅ Built and lying pieces of the painting take the lamp whole again; a crown, a bush, people and kit things keep half (amends #1618, track #1204)

- **Found:** #1618 set the half share (`CASTER_LIGHT.mean` 0.5, cap 1.5) on every body a lamp lights. That ruling (the manager's) was too wide: measured on people and a bush, it darkened the town's fronts.
- **Proof:** town front at tile 28,2, 22:00: 68,47,29 on develop, 93,58,31 with that rule alone switched off, 92,57,31 on the build before it, 93,58,31 now. The bush and the tree by the lamp at tile 33,18 did not move.
- **What:** `CASTER_LIGHT.built` (mean 1, cap 2) for every painted kind outside `GROWN` (painted-wind.ts): houses, stalls, posts, logs, boulders.
- **Retry when:** a boulder glows beside a lamp: split the kind `rock`, not the rule.
- Model: Claude Opus 5.6. Link: #1745.
