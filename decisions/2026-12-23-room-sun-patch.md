## 2026-12-23 ✅ A room's daylight lies where its window throws it, joined to the sill by a faint beam

- What was wrong: the patch on the floor of Pell's shop and the cottage counted its lean from the floor line, so at noon it lay about 6 units left of where the glass throws it, and nothing joined the two.
- The rule: every side of the patch and the beam lies on a line from the glass (`windowLight`, room-shade.ts); the patch is 18 units deep, was 24. The beam starts at the sill at about half a pane's strength and goes out at the patch's far end.
- The painted house keeps the light of its own picture.
- Retry when: a room's window stands elsewhere; its glass then needs its own numbers.
- Model: Claude Opus 5.6. Link: the pull request of `fix/room-sun-patch`.
