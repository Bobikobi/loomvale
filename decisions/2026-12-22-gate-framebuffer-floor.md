## 2026-12-22 ✅ The counter gate fails on framebuffers made only from 60 more per 1000 frames (#1646)
- **Found:** the row swings on an unchanged build: three runs of one build read 76, 174 and 185 per 1000 frames at town-night, camp-night 0 or 11 (15 runs a scene, the laptop's GPU). The bar of 10%, about 14 there, is one framebuffer in 90 frames, so a night could go red on nothing.
- **Now:** a rise under 60 passes (`FBO_FLOOR`, `tools/src/counter-gate.ts`). A framebuffer made every tenth frame (100) or every frame (1000) still fails. Draw calls and binds keep their bars.
- **Price:** one made less often than every 17th frame is not seen by the gate.
- **Open:** what makes about 26 of them in 90 frames at town noon.
- **Retry when:** the row repeats from run to run: then the floor goes back to 0. Model: Claude Opus 5.6.
