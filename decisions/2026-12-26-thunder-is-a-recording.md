## 2026-12-26 ✅ Thunder sounds from real recordings, chosen by the strike's distance, never the same twice in a row

A strike draws one of eight takes by its distance, each playing with its own side, dullness, pace and length of roll, and the thunder made by code is out. The tearing strike belongs to the nearest lightning: its usual thunder, now and then another in its place, and rare because such a strike is rare. A new take is one row in `THUNDER_TAKES` (`game/src/audio/thunder.ts`), after the owner's yes to its recording.

The rain gives way under a near blow: in the first film the nearest thunder stood 2 dB over the heavy rain's peaks and was lost in it. The bar is 10 dB over the rain's usual level and 6 over its peaks. Measured in the built game, one of the three close takes was too short a clap to reach it, so it is no longer among the nearest strike's; two had their tallest spikes held, as one clipped.

- **Sources:** eight recordings, CC BY 3.0 and CC0, in `game/public/sounds/LICENSE.txt`.
- **Test:** `game/test/audio/thunder.test.ts` counts the takes of a long storm.
- **Retry when:** a storm still sounds repeated; then with more recordings. Model: Claude Opus 5.6. Record: chat:2026-12-26:0e9946543a.
