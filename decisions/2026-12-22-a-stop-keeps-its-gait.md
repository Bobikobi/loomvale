## 2026-12-22 ✅ A slow walk and a sneak come to rest in their own gait, in the picture and in what the animals hear

**Seen:** with nothing pushed the hands name a walk, and the speed takes 120 ms to fall. So the last frames of a slow walk showed the big jog poses before she stood (recorded at 60 fps, 22.12), and by the code a tile entered as a sneak ended was reported to the kernel as a walk, which carries further.
**Chosen:** the speed ramp remembers the gait the body was in on the last pushed frame (`SpeedRamp.walked`, `gaitFor` in `game/src/walkfeel.ts`) and gives it to the frames after the release while speed is left. A window, a pause and a fall reset it with the speed.
**Unchanged:** the stop's distance and time (slow walk 6.38 art px, sneak 4.56, 8 frames at 60 fps, before and after: `game/test/walkfeel.test.ts`); a walk's and a run's stop, also when the thumb slides back through the gentler bands. `?walk=old` has no ramp.
**The 3D door:** no ramp there; the body stops with the key and fades to its standing clip, so by the code the flash does not exist.
**Retry when:** the run gets a stop of its own (today it comes down through the walk). Model: Claude Opus 5.6. Link: this pull request.
