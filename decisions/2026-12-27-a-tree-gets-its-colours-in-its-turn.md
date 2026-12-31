## 2026-12-27 ✅ The oaks get their coloured copies in a line, one a frame at the most
With seven kinds of roots nearly every oak needs a coloured copy of its own, and its stump another: 52 copies in 430 ms at the first scene against 30 in 244 ms before. Made all at once they are one long task, and a copy made in the frame of the felling lengthens that frame.
The copies of the first views are made during the load, one a slice. The rest wait in a line (`game/src/tree-copies.ts`): two a second, the nearest first, standing trees before stumps. A tree within four tiles of the view goes ahead of the line, and so does the stump of the tree under the axe; the frame of the felling makes none. The copies are counted by why they were made, and one made for a tree already on the screen is a fault (`counts.need`).
A run from every waking place to every oak needs none (`game/test/tree-copies.test.ts`). No worker: that is for a single copy over 10 ms.
**Retry when** a single copy takes over 10 ms, or a way of moving is faster than her run.
Model: Opus 5.6.
