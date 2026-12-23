## 2026-12-23 ✅ What stands before a lit body is listed again only when something near it changed (track #1204)

- **Rule:** one table of the scene's things by place lives across frames (`game/src/cover-field.ts`), and a body's list is made again only when the body moved or a change touches it. Code that gives a thing a picture of another size at one stroke tells the table (`pictureChanged` in world.ts).
- **Not the two dropped tries:** 2026-12-18 kept strings and still read everything each frame; 2026-12-20 shared a table within one frame only.
- **Retry when:** `poolCasters` stays over 0.9 ms or the judge (`verifyCovers`) counts a difference: then this is taken out. Numbers, the judge's runs and the known limit: #1885. Model: Claude Opus 5.6.
