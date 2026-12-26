## 2026-12-26 ✅ Every voice of the land comes from somewhere: an unseen bird from a tree, a drawn animal from where it stands

A bird that is not drawn calls from a tree on the map, picked once a call, and not at all with none in reach; a drawn animal is heard from where it is drawn, crickets and insects from the nearest meadow. Each has its row in `game/src/audio/distance.ts`, and a voice with no approved recording is silent (`VOICES` in `game/src/audio/recorded.ts`).

The owl, songbird, frog, cricket, crow, sparrow, fawn, hare's thump, purr, howl, snarl and growl are recordings the owner approved. A third frog take (freesound 103049) is out and does not come back: a steady low drone lies under its calls. The loud sparrows are out as well: only the quiet chirps play. The fifth snarl comes about every second leap and the other four share the rest. A wolf's growls stand 3 dB over the heavy rain between 200 and 2000 Hz: the rain gives way by 4 dB and the growl rises with it by up to 7 dB; in a dry night it keeps its approved level. Both numbers are start values, OPEN (`game/src/audio/threat.ts`).

- **Test:** `game/test/audio/wild-voices.test.ts`, `game/test/audio/takes-watch.test.ts`, `game/test/audio/before-the-wake.test.ts`.
- **Retry when:** a kind sounds too often or too seldom; its hours and gaps are one line in `game/src/audio/wild-calls.ts`. Model: Claude Opus 5.6. Record: chat:2026-12-26:0e9946543a, chat:2026-12-26:a6b3542159, chat:2026-12-26:109df25a35, chat:2026-12-26:20d87f8302, chat:2026-12-26:f685bde93f, chat:2026-12-26:e5500135d8.
