## 2026-12-26 ✅ A light of the night pool lays only the part of its box that its light lies in

- What was wrong: every light's box is a square as large as the widest light needs, and all of it was laid on the map at each drawing. A pool is half as tall as it is wide, and a window's reaches half as far as a lamp's.
- Counted for the town's view with the most lamps: 659 thousand art px laid at each drawing, now at most 212 thousand; with 14 lamps 803 and 290 thousand.
- Now: a stamp takes a frame of the box, from the light's own radius, with one dark texel round it, so the light read between texels ends as before. `game/test/pool-lit-part.test.ts` holds every texel outside it at zero, for every kind of light at every step of its flame, over walls, glass and water and with shadows across the edge. `hold=wholelights` lays the squares whole.
- The milliseconds are owed: no reading of these stamps in the town by night existed.
- **Retry when:** a light lies on the ground in another shape than `poolGroundDistance`. Model: Claude Opus 5.6.
