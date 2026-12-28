## 2026-12-28 ✅ Townspeople turn toward a tree or rock that comes down nearby

A townsperson within five tiles of a falling tree or splitting rock briefly faces the sound using their idle sheets. A talk lets it pass, and an action finishes before the turn if the sound is still fresh.

- **How:** `FALL` in `game/src/townsfolk.ts` uses the audio table's full-volume reach for `fall` and gives each turn a four-second pause before the next.
- **Test:** `game/test/townsfolk.test.ts` covers the facings, interruptions, timing and the ordinary idle clock.
