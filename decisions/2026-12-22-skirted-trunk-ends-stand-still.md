## 2026-12-22 ✅ A tree the stand file reads stands still and is drawn by its trunk's row (fix desk #40)

- **Found:** the terrace edge's trunk ends are cut with a skirt of ferns up to 40 px under the trunk. Each covered a body down to the skirt's end (tile 14,23).
- **What:** `leanFor` (painted.ts): a piece with a reading leans 0 and is drawn row by row; every other tree is as before. Six are read: 547, 556, 558, 559, 560, 567, at the trunk's row.
- **Tried:** 559 at its trunk's row, 1465 to 1470: the oak of tile 15,23 (foot row 1472) stood over it, a twisted trunk across a clean one. At 1472 it is as before; 11 covered spots stay of 110, not 2. A test holds it.
- **Grass:** a blade rooted on their ferns stays under them (`skirt`, painted-threads.ts), or pale blades stand over them.
- **Price:** their ferns stop swaying (1 to 2 px).
- **Retry when:** the still ferns show beside their neighbours: the skirt becomes a swaying piece of its own. Model: Claude Opus 5.6.
