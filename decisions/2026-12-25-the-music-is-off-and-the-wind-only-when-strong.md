## 2026-12-25 ✅ The music is off for now, and the wind is heard only when it is strong

- The owner: the music does not suit the game, so it is silent until we learn how to bring it back; the wind, a hiss like a river on open ground, is heard only when it is strong.
- Music: one switch, `MUSIC_ON` (`game/src/audio/music-on.ts`). Off, no piece plays (title included), no music file is fetched and Settings has no choice of instruments. The pieces, the player and the music by state stay whole; the jingles are cues and still ring. Both doors use this sound module, so both are silent.
- Wind: the bed takes the top of a gust alone, `max(0, (gust - 0.7) / 0.3)`, and only on a strong day: nothing up to a wind strength of 0.9, whole from 1.2 (`windBedOf`). The running air had no wind strength, so `DayAir` now reads the day's own (and a storm's by its dark); the gust under the player ran 0 to 0.92 on every day before.
- What only the music told: near death had a heartbeat in its piece and now shows only on the red health meter. Night keeps its beds, a fight its snarl, howl and prowl.
- Retry when: there is music that suits the game, or a player misses near death without it.
