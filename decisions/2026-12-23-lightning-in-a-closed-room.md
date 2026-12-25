## 2026-12-23 ✅ A closed room takes no lightning: a storm seen inside stopped the game at the next door

- What was tried: Maru's room was entered, a storm's flash was seen in it, the player walked out by the door and in again. The game stopped for good in the dark of the door: the clock stood, no key answered.
- Why (proven from the code, and by a test that throws without the mend): `WorldScene.enter` names the room again in the frame it asks for it, and the scene is built only a step later. In that frame `setFlash` found the last visit's `ready` and its storm tint, a destroyed rectangle; giving it a size throws, and an error inside a frame ends Phaser's loop. Every room shares it, since #1323 (2026-12-13), in the public game too.
- The mend: a room's shutdown puts both down, so it takes nothing until it is built again.
- Retry when: another call of the valley reaches the room by `this.room` each frame: it must ask `ready` first.
- Model: Claude Opus 5.6. Link: the pull request of `fix/room-storm-reentry`; found on #1848's stills.
