## 2026-12-28 ✅ A fire that goes out leaves one standing thread of smoke

A fire that ends leaves one thread that stands on its ring, leans with the wind and thins until it is gone. Separate puffs were tried twice first: they are born faint and cannot touch, so they showed as three loose blobs and no thread. Rain ends the thread sooner and thins the chimneys with it.

- **How:** `SMOKE_THREAD_LOOK` and `FIRE_ANSWER_LOOK` in `game/src/fire-answer.ts`: up to three overlapping pieces, up to 60 s in dry weather and 4 s in full rain. At night the thread keeps nearly its day colour, since no fire is left to light it: the texture's own pale grey stood at 146 of 255 over ground at 28.
- **Test:** `game/test/fire-answer.test.ts` and `game/test/air-core.test.ts`.
- **Retry when:** the owner's look at the film asks for another shape.
