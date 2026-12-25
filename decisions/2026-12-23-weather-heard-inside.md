## 2026-12-23 ✅ The weather outside is heard inside every house, softer and duller than in the open

- What was wrong: rain inside a house was already a third as loud and cut at 900 Hz, and thunder a quarter as loud. The wind took no notice of the walls (the same loudness and the same whistle as on the street), and thunder kept its bright crack.
- The rule: one cut for the walls (`INDOOR_CUTOFF`, 1,300 Hz) for rain and thunder; rain and wind keep half their gain and thunder 0.4 of it, and the wind's band stays under 680 Hz, where outside it climbs to 1,200. Birds, frogs, insects and leaves stay out, as before.
- How loud: of three strengths, 10, 15 and 21 dB under the open, the first was taken: as loud inside as the game was before, only through walls (worked out from the game's own numbers with rain, gusts and one thunder, not recorded in the game). The night's crickets are part of the night's bed and still sound the same inside.
- The 3D door has no room to walk into: the sounds are shared, so a room there gets this by passing `sheltered`.
- Retry when: a house is meant to be draughty or a cellar silent; then the walls need a number per room.
- Model: Claude Opus 5.6. Link: the pull request of `feat/weather-heard-inside`.
