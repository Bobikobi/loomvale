## 2026-12-24 ✅ Where grass cuts a body's legs, the shades under it lie on the row where the legs go into the grass

- **Rule:** the ring, day patch, cast shadow and night shades lie as many art px over the ground as the grass hides of the feet (their mean, `game/src/grass-rise.ts`): any light, race or creature the grass cuts. In the open it is 0.
- **Found:** grass lies under the shades, so one left at the hidden sole showed 19 to 24 screen px under the legs, and the body floated.
- **How it moves:** one art px a frame at most, and only for over 1.5 px of difference (each row trembled in a walk). In a jog's flight it stays on the ground row (23.12).
- **Held by:** `game/test/grass-rise.test.ts`. Bar: within 2 art px of the last seen pixel of the legs.
- **Retry when:** blades are drawn in front of a body and no longer cut its picture. Model: Claude Opus 5.6. Link: #2004.
