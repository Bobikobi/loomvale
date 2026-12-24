## 2026-12-24 ✅ The valley's grass is soft curved blades that go into the ground at the painted line (replaces the look of 2026-12-14's threads; their layers, sway and sorting stay)

- **Rule:** a blade is wide at the foot, one px at the tip, and bends along its whole length. Past the painted line sprouts of 2 to 12 px lead into the ground, none on sand, walls or a petal. A soft shade lies under the blades.
- **How:** a worker makes the chunks, nearest first, and bakes the shade into a copy of the ground; when it is silent for 20 s the main thread makes them.
- **Measured (night of 23.12, 4 runs a side):** town GPU p90 14.14 ms beside develop's 13.74, frame p99 16.8 on both; one run read worse.
- **Not taken:** at most two chunks a frame while the grass arrives: it filled in over 2.94 s before an awake player.
- **Retry when:** the painted ground is redrawn, or the figure's height changes. Claude Opus 5.6, track #1310, PR #1862.
