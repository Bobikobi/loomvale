## 2026-12-26 ✅ The line round every figure is finer: one pixel of the figure's own drawing wide, and half the ground's colour

- **Rule:** the dark line that stands a figure or a townsperson off the ground is `EDGE_PX` pixels of its own drawing wide (1: about 2 screen px at 1920 x 1080) in half of the ground's colour. Before, it was one art pixel of the land (3 screen px) in a quarter of it, and it read as too coarse. The same for every race.
- **Open:** the owner looks at the line in four widths (as it was, 2 px, 1 px, none). The pick changes `EDGE_PX` in `game/src/painted-sun-edge.ts` and nothing else; 0 is no line.
- **Record:** hub:elf-light-2-1225. Model: Claude Opus 5.6.
