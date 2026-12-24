## 2026-12-24 ✅ A person's skin by a room's fire stays under white: they are drawn darker by what the glow would lift past it

The fire's glow multiplies all it lights by up to 1.22 with no limit at white, and the player's skin is drawn at red 237 of 255: within a tile of the fire 45-63% of it stood at full red, one flat yellow.
Everyone in a room (the player and its keeper) is now drawn in one share for all three channels, read where the light on their body is strongest (`game/src/room-skin.ts`): 0.86 at Maru's fire, 1 from about 30 units away. Computed on the drawn sheets: 0% at full red, and a person still grows brighter all the way to the fire.
Why not a limit in the glow itself: the blend has none, and a weaker glow would take the light off the wood and the stones too. A share a person costs no draw, pass or framebuffer.
A room with several glows takes the stronger at each place, never the sum. Records: chat:2026-12-24:1a3b9afc41, chat:2026-12-24:40c7cdd75a.
**Retry when** the glow is drawn under the people, or people take the room's light by their own shader.
model: Claude Opus 5.6
