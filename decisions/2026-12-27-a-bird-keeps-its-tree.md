## 2026-12-27 ✅ A bird keeps its tree for a spell, and its call follows her walk

The owner, 27.12: birds are heard from trees and from birds she can see, louder as she walks to them and fading as she leaves. A tree drawn anew for each call broke that: she walked to one and the next call came from elsewhere. Now a bird sings from one tree for 1 to 3 minutes, then moves to another near it; the map's seed and the clock choose, so two players hear the same bird from the same tree (`game/src/audio/singers.ts`). While a call sounds, its level, side and highs follow her four times a second.

- The birds of the trees have no sound made by code any more: a kind with no approved recording (the dove, the woodpecker) is silent.
- **OPEN, start values:** the length of a spell, how many sing at each hour, three small birds and one owl at once.
- **Test:** `game/test/audio/singers.test.ts` (a walk of 12 tiles to a singing tree and past it). **Retry when:** the land sounds crowded or empty. Model: Claude Opus 5.6. Record: sound-by-place-1227.
