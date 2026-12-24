## 2026-12-24 ✅ A street lamp's pool leaves out the lit room behind an open door

- What was wrong: Pell's door stands in a street lamp's pool. The room's own light is drawn in the opening, and the pool then multiplied it by the ground's whole gain: 61% of the opening was one flat yellow at 22:00 on a real card (58% with the door's new light steps, 2026-12-23), against 0% at Maru's, which has no lamp beside it.
- The rule: a lit room has its own light and lies behind the wall, so the pool leaves it out by as much as the room is lit (`PoolRoom`, painted-pool.ts; `litRooms`, painted-doors.ts). The cut lies after the house's own light and before any body nearer than it, so whoever stands in the doorway is still lit. The leaf, the frame, the wall and the threshold keep the lamp. A dark room keeps the ground's light, as before. It holds for every pool on the ground, a held lantern's or torch's too: the lit room keeps its own light whatever stands outside.
- A pale board under the lintel goes down through the lamp's steps to the bars' brown (`lampDim`); the pale colour only made darker was olive (green 0.81 of red against 0.68).
- Not done: the glow drawn over the pool. It would cover the figure standing in the doorway.
- Why: read in code; the stills with and without the cut are the proof.
- Retry when: a room gets a light that is not drawn in the opening, or a window's glass is lit by the pool in the same way.
- Model: Claude Opus 5.6. Link: this pull request.
