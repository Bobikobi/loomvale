## 2026-12-24 ✅ A painted piece with no pixel is no body of the night's light

- **Found:** at 22:00 in the town 360 painted pieces were lit in 180 frames with nothing changed, and over 1,600 turns were waited for. The painted well and sign were taken out of the painting on 22.12 and keep their place in the list. A piece that shows nothing is never marked as lit, so each took one of the two turns of every frame, and the pieces behind them were never lit.
- **The rule:** a piece whose pixels are all under half clear gets no maps (`pieceMaps`), so it is no body, casts nothing and takes no turn. It is asked again when its sheet is made anew. The pool holds the same rule for any body it is given: no pixel, no turn.
- **Still two a frame:** the turns are not raised to catch up.
- **Held by** `game/test/pool-steady-turns.test.ts`. **Retry when:** a steady piece waits at rest again; the pool's counters say which and why (`whyOther`).
- Model: Claude Opus 5.6.
