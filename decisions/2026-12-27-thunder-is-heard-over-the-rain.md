## 2026-12-27 ✅ Thunder is heard while the rain falls, outside and in a house, at every distance

The owner heard near and far thunder over a storm's rain and chose the louder ones for both places: the rain goes on under the thunder and only dips to 0.75. Every take now stands over the heaviest rain on a small speaker (over 250 Hz), a far one by 10 dB, any nearer one by 11 outside and 14 in a house (what the two approved ones have by the test's measure), without clipping, and all four reaches are heard in a house in the same order as outside, the near ones louder and brighter through the wall. Before, the near and far takes stood at or under the rain.

- **How:** higher levels (`THUNDER_TOP`, `FAR_SHARE`), highs raised in the takes that are nearly all rumble (`clear`), walls by distance (`THROUGH_WALLS`), all in `game/src/audio/thunder.ts`.
- **Test:** `game/test/audio/thunder-over-rain.test.ts`, over all eight takes at both ends of each reach, from the numbers `measure-thunder.ts` takes of the files.
- **Retry when:** a take is added, or the rain's levels change. Model: Claude Opus 5.6. Record: card thunder-over-rain-1227.
