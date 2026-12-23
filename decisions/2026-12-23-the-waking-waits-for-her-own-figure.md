## 2026-12-23 ✅ The waking stays dark until the figure's own standing sheet is here, 2 s at most, and a room shows her on the valley's sheets

- **Found:** a race's clip sheets were asked for only when its player woke, and until they landed the standing figure fell back to the race's retired walk sheet: for the first second or two a person in other clothes, seen from above. In the shop and in the cottage that old sheet was the only one ever drawn.
- **Rule:** the sheets she stands and walks on (`figureSheets`) are asked for first, when a race card is picked and again before every other clip at the waking. The fade out of the dark starts when the standing sheet is here, or after 2 s whatever happened to it (`WAKE_HOLD_MS`). A room draws her by the valley's own rule (`roomFigure`), at the sheets' native size; the walk sheet stays for a look with no such sheet.
- **Why:** proven by reading and by a test that fails on the old scene (`game/test/wake-figure.test.ts`). No new drawing.
- **Retry when:** the first figure seen is in other clothes again, or the hold is felt as a wait on a slow line. Model: Claude Opus 5.6.
