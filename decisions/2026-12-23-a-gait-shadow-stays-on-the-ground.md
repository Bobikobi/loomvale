## 2026-12-23 ✅ While she walks, her ring, contact patch and shadow lie on the row of the foot that lands

- **Rule:** on a gait's sheet (jog, slow walk, run, sneak; every race and view) the ground under her is one row: the lowest sole of the whole sheet, with the walk's bob taken out. The night's shade and contact take the same row. A leap's lift, a bite's flinch and every other sheet are as before, and so is the drawing.
- **Found:** each pose's own lowest foot was the row. A side jog with a flight in it moved the ring and the shadow 18 screen px in one frame, a side run 12. On sheets with every foot on one row the bob alone moved them by up to 4 art px.
- **Not the held light's row:** `standSole` is the middle of the poses' soles, and on a sheet with a flight that is a pose in the air.
- **Held by:** `game/test/gait-shadow-row.test.ts`, every gait sheet of the game within 1 art px under a 4 px bob.
- **Retry when:** a figure reads as floating at the top of its bob; then the bob is the question, not the shadow. Model: Claude Opus 5.6.
