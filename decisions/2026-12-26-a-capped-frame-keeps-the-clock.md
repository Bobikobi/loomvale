## 2026-12-26 ✅ With a frame cap the world still keeps the wall clock

- What was wrong: under a cap Phaser counts every callback of the screen and calls the game only on some of them, and the game read the time since the last callback. A cap of 60 on a 120 Hz screen moved the world 8.3 ms every 16.7 ms: half speed. Auto caps a phone at 60, so a phone with a 120 Hz screen met it with no setting touched.
- Now: `game/src/frame-time.ts` measures from the game's own last step, once a step, and the world, a held bite and the frame report read the same number. With no cap the value is Phaser's own, unchanged.
- A pause is not played afterwards: focus, resume, a restart of the loop and a change of the cap start the count again.
- The test drives Phaser's own loop with a made clock for two seconds at 120 Hz capped to 60, 240 to 120, 60 to 30, and uncapped.
- Retry when: Phaser gives the time since its last step under a limit by itself, or the game stops capping frames through Phaser.
- Model: gpt-6.2-sol (the mend and its test), Claude Opus 5.6 (reading, this entry).
