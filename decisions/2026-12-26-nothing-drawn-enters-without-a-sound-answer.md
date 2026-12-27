## 2026-12-26 ✅ Nothing drawn enters the game before the code has asked what it sounds like

Every drawn kind has a row in its kit's `sounds.json`, with a sound the game plays for it or `silent` and why, and `pnpm check` refuses one without (a creator's kit is warned until the next format step). What is silent today waits by name in `tools/src/sound/owed.ts`, which only gets shorter (the owner's order, record `chat:2026-12-26:827cca2b1f`; test `tools/test/sound-check.test.ts`).
