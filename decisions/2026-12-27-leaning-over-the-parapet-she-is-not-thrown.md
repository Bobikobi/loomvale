## 2026-12-27 ✅ Leaning over the bridge's north parapet she stays where she is

- Tried: the parapet's line moved north (#2211), so her body's point comes over the water tiles behind it while she is told on the deck. The scene took her for someone the session had put elsewhere, and threw her 70 px, onto 7,11.
- Now: `holds` (body-ground.ts) adds the open tiles she leans from (the deck, and the bank tile at its end), and `besideTold` (world.ts) asks it. Whoever the session puts elsewhere still goes there at once.
- Evidence: 29,288 held walks over the valley: five pairs of tiles by the old rule, all at this parapet, none by the new (no-throw*.test.ts).
- Why it was missed (proven): the older test excused the leaning tiles.
- **Retry when** a `lean` row is added: these tests read the list themselves.
- Model: Opus 5.6.
