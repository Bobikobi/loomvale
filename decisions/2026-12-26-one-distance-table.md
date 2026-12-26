## 2026-12-26 ✅ Every sound of the world carries by one table: the loud further than the soft, and none is cut off

`game/src/audio/distance.ts` has one row for each sound of a place, with how far it is whole, where it is gone and why; effects, fires, frogs, the sign and the wolf all read it, and another player's sound has the row of the same thing. Before it there were five rules, by which a small river ended at 6 tiles, a door carried 24 and a wolf's bite had no distance.

- **Changed with it:** the highs go little by little (they fell in one jump at the edge of the view), the side has one rule, the howl is heard to 40 tiles (24 before), and the wide river has no row, as it has no sound.
- **Test:** `game/test/audio/distance.test.ts`; a new effect without a row does not compile.
- **Retry when:** the owner's ear asks for another number; it is one line in the table. Model: Claude Opus 5.6. Record: chat:2026-12-26:0e9946543a.
