## 2026-12-24 ✅ Where grass cuts a body's legs, the shades under it lie on the row where the legs go into the grass

- **Rule:** the ring, the day's patch and cast shadow, the night's shadow and contact lie as many art px over the ground as the grass hides of the feet (the mean over the feet's columns, `game/src/grass-rise.ts`). One number a body, under every light and for every race, and for the creatures the grass cuts (sparrow, crow, hare, roe, wolf). In the open it is 0 and nothing changes.
- **Found:** grass cuts a body's picture and lies under its shades, so a shade left at the hidden sole was seen below the last pixel of the legs, and the body read as floating (seen by a lantern beside an oak: about 19 screen px under a skeleton's legs, 24 under an elf's).
- **How it moves:** a whole art px a frame at most, for more than half a px of difference. It is read again only when the body moved an art px, changed its sheet, turned or the grass was made anew, so the wind moves no shade under a body that stands.
- **Not a part of the body's place in the night's pool:** a body is not lit again for it; only its shadow is laid again.
- **A foot in the air:** in a jog or a run the lift is the rows the grass hides, taken off the row the figure stands on (the rule of 23.12), so the shade does not climb after a foot in flight; the gap in a flight is the flight's own, as in the open.
- **Held by:** `game/test/grass-rise.test.ts`, `pool-outline-kept.test.ts`, `cast-layer-reach.test.ts`. The bar (the look lead, 24.12): the shade's upper edge within 2 art px of the last seen pixel of the legs.
- **Retry when:** blades are drawn in front of a body and no longer cut its picture. Model: Claude Opus 5.6. Link: #2004.
