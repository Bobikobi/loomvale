## 2026-12-23 ❌ Grass kept round a piece while the player is seen through it: its hidden threads cut the leg to the knee (fix desk #40)

- **Found:** at tile 20,8 the open see-through window took away 214 of the 499 threads round the player: the piece's sprite sinks to depth 0.3, and `lookRound` reads it as a thing lying on the ground.
- **Tried:** `lookRound` passes over a sunk piece. One leg then ended at the knee and the other foot lost its toes; without it both are whole. Seven other places: no visible difference.
- **Why (proven in a test):** those threads root at row 527, behind the wall's ground row 529. The wall hides them, and `edge` cuts by them as in the open meadow.
- **Retry when:** the window opens at such a spot again after #1779, and then with the hidden threads kept off the player's cut from the start.
- Model: Claude Opus 5.6. PR #1866, tag `attempt/2026-12-grass-through-window` (picture in `attempt/`).
