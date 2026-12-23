## 2026-12-23 ✅ While she walks, her ring, contact patch and shadow lie on the row she stands on

- **Rule:** on a gait's sheet (jog, slow walk, run, sneak; every race and view) the ground under her is one row: the drawn sole of the sheet she rests on in that view. The walk's bob is not in it. The night's shade and contact take the same row. A leap's lift, a bite's flinch and every other sheet are as before, and so is the drawing.
- **Found:** each pose's own lowest foot was the row. A side jog with a flight in it moved the ring and the shadow 18 screen px in one frame, a side run 12. On sheets with every foot on one row the bob alone moved them by up to 4 art px.
- ❌ **Tried first, the sheet's lowest sole:** in front and back views a planted foot travels along the screen, so its lowest row is one end of its path. The ring then lay 3 art px too low in the jogs and 6 in the front run, and jumped by as much at every start and stop.
- ❌ **The held light's row (`standSole`):** it is the middle of the poses' soles, and on a sheet with a flight that is a pose in the air.
- **Held by:** `game/test/gait-shadow-row.test.ts`.
- **Retry when:** a figure reads as floating at the top of its bob; then the bob is the question, not the shadow. Model: Claude Opus 5.6.
