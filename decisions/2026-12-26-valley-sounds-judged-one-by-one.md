## 2026-12-26 ❌ The valley's sounds are no longer judged inside the game's mix: `valley-sounds` cards of whole scenes hid which sound was at fault

Cards that played a scene as the game mixes it (`valley-sounds`, twice) were refused for a noise under the sound asked about, so the sound itself got no verdict.

- **Measured:** with the hearth off, the house and the shop are silent; with it on, a floor of -34 to -39 dB stands under everything, about 95% of it below 200 Hz, and the shop's steps lie level with it.
- **Instead:** a sound is judged as one take of a recording, alone, and the row says what is really heard. The floor of a scene is mended and measured (`docs/design/SOUND.md` 1.6) before a scene is shown again.
- **Retry when:** the scene passes that measure in every room it is heard in. Model: Claude Opus 5.6. Record: hub:valley-sounds-1225:river, hub:valley-sounds-2-1225:hearth.
