## 2026-12-22 ✅ A tree the stand file reads stands still and is drawn by its trunk's row (fix desk #40)

- **Found:** the terrace edge's trunk ends are cut with a skirt of ferns up to 40 px under the trunk. Each covered a body down to the skirt's end.
- **What:** 547, 556, 558, 559, 560, 567 are read at the trunk's row: drawn row by row, no lean (`leanFor`; their ferns stop swaying, 1 to 2 px). A blade rooted on their ferns stays under them (`skirt`).
- **Tried:** 559 at row 1465: the oak of tile 15,23 (foot row 1472) stood over it. At 1472 it does not; 11 covered spots stay of 110. A test holds it.
- **Light:** the night lights them from their foot row (`LIT_FROM_FOOT`): from the trunk's row 559 outshone its neighbours by a torch.
- **Retry when:** the still ferns show beside their neighbours: the skirt becomes a swaying piece.
- Model: Claude Opus 5.6.
