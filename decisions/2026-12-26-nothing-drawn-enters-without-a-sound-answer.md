## 2026-12-26 ✅ Nothing drawn enters the game before the code has asked what it sounds like

The owner's order of 26.12. Every drawn kind (creature, prop, item, walked tile, body move, painted piece, room object) has a row in its kit's `sounds.json`, a new content file beside `kit.json`; `pnpm check` refuses a kind without one and an answer no code plays. A creator's kit is warned until the next format step. What is silent today waits by name in `tools/src/sound/owed.ts`, a list that only gets shorter.
A row inside `kit.json` was passed over: drawing changes and the importer write that file.
**Test:** `tools/test/sound-check.test.ts`. **Retry when:** the check passes a thing a player finds silent; then the way it read the code is mended. Model: Claude Sonnet 5.6.
