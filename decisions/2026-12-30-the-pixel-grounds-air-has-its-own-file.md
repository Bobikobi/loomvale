## 2026-12-30 ✅ The pixel ground's air has its own file

The pixel ground's fog, clouds, sun dust and mist live in `game/src/world-air.ts`.
The scene gives them the same place in the build and each frame. The painted page still reads the air through the scene.
**Retry when** a pixel comparison differs or a frame clock loses the mist.
