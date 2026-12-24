## 2026-12-24 ✅ A sleeping house lets its fire go out: the chimney's smoke thins once the windows go dark and rises again at dawn

- **Rule (the owner, #2009 item 12):** when a house's windows go dark, the smoke of its chimney thins and stops; at dawn it rises again.
- **One clock:** the smoke reads the minute the house's own windows go out (`houseMinutes`, `game/src/light.ts`) and the land's dawn. It has no hour of its own. In the valley the three houses go out at 23:19, 23:38 and 01:05.
- **How:** `houseSmoke` goes from 1 to 0 over 30 game minutes (25 s of play) and back over 30 from the dawn (06:30). The puffs grow fainter; at 0 no new one is born, so a night draws less than before.
- **A window lit again after midnight brings no smoke:** it is a candle, the hearth stays cold.
- **Left as it is:** the house in the east (piece 1da67dc20b43) has no window on record, so it has no hour to sleep by and smokes all night.
- **Retry when:** that house gets a window in `valley-v1.openings.json` (it then sleeps by itself), or the 30 minutes read too slow or too quick.
- Model: Claude Opus 5.6. Track: #2009.
