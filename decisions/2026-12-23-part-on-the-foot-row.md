## 2026-12-23 ✅ A part on the piece's own foot row is lit as one body with the walls beside it, foot line or none

- **What was wrong:** a part joined the walls only beside a drawn foot line. Where none runs, the walls stand on the one foot row, and a part on that row was still lit alone, with a step in the light at the join.
- **What:** beside a part, a wall's pixel with no foot line is read on the one foot row (`lightRowSteps`); past the picture's edge or on baked ground there is no wall.
- **Evidence:** seven pieces change. Mean step at the join (before #1825, with it, mended): 242 .137, .180, .130; 180 .187, .289, .199; 150 .144, .134, .132; 192 .187, .201, .218. In 167, 177 and 224 nothing drawn touches; their light moves .007 at most in the mean.
- **Retry when:** a part on the foot row is meant to stand apart. Model: Claude Opus 5.6. Link: #1903.
