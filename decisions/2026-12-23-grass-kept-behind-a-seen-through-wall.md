## 2026-12-23 ❌ Grass kept round a piece while the player is seen through it: its hidden threads cut the leg to the knee (fix desk #40)

- **Found:** at tile 20,8 the open see-through window took away 214 of the 499 threads round the player: the piece's sprite sinks to depth 0.3, and `lookRound` reads it as a thing lying on the ground.
- **Tried:** `lookRound` passes over a sunk piece. The threads stayed, but one leg ended at the knee and the other foot lost its toes; without the change both were whole. Seven other places showed no visible difference.
- **Why (proven in a test):** those threads root at row 527, behind the wall's ground row 529. The wall hides them, and `edge` cuts by them as in the open meadow: the rule of #1821 holds only threads in front of a piece.
- **Retry when:** the window opens at such a spot again after #1779, and then with the hidden threads kept off the player's cut from the start.
- Model: Claude Opus 5.6. PR #1866, tag `attempt/2026-12-grass-through-window` (picture in `attempt/`).
