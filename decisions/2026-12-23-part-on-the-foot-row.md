## 2026-12-23 ✅ A part on the piece's own foot row is lit as one body with the walls beside it, foot line or none

- **What was wrong:** a part joined the walls only beside a drawn foot line. Where none runs, a part on the walls' one foot row was lit alone, with a step at the join.
- **What:** a wall's pixel with no foot line is read on the one foot row (`lightRowSteps`); past the picture's edge there is no wall.
- **Evidence:** seven pieces change. Mean step at the join (before #1825, with it, mended): 242 .137, .180, .130; 180 .187, .289, .199; 150 .144, .134, .132; 192 .187, .201, .218. In 167, 177 and 224 nothing drawn touches (mean change .007 or less).
- **Retry when:** a part on the foot row is meant to stand apart. Model: Claude Opus 5.6. Link: #1903.
