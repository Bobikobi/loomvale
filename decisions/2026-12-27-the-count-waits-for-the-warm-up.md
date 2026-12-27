## 2026-12-27 ✅ A scene's counters are read once the page makes nothing ahead any more

- **Found:** every scene of `pnpm counter:gate` read 283 to 304 framebuffers made per 1000 frames, whatever it drew. The maker, by reading: the see-through masks' warm-up (`stepSeeTexWarm`, one texture with its framebuffer in every third standing frame, for some hundreds of frames after the land has settled). The game means it: none is then made on a walk.
- **Why it looked new:** while the clear scenes shared one page, only the first ones fell into it (22 to 24.12: town-noon 283, town-night 141 to 228, camp-night 0 to 11). Since #1930 every scene has a fresh page.
- **Now:** the recorder steps until both of the page's lists are done (`madeAhead`) and refuses a scene that still makes textures after 1200 steps. A framebuffer in the count is then the scene's own.
- **Proof:** camp-night on one build (37ff7dffa), the laptop's GPU, one run each: 293.48 framebuffers per 1000 frames before, 0 after 210 more steps; draws 478 and 476, binds 904 and 902.
- **Baseline:** `tools/counter-baseline.json` is not touched here; it is retaken once, on the laptop's GPU. Until then its old framebuffer numbers (141 to 293 in three scenes) hide a rise below them.
- **Retry when:** the page gets another list it makes ahead: it joins `MAKING_AHEAD`. Model: Claude Opus 5.6. Link: #1930, #1461.
