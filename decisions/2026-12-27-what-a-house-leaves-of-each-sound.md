## 2026-12-27 ✅ Every sound says how it is heard inside a house, and a bird on the roof is heard there

No sound of the land is heard in a house but what is loud enough for any wall (the bell, thunder, a howl, a falling tree, the axe, the rain on the roof) or touches the house: a bird on its roof, an animal or a person at its wall, dull and from its own side. A songbird farther off is not heard. The rule is a required field of the distance table, so a new sound without it does not compile.

- **How:** `inside` on every row of `DISTANCES` and `NO_PLACE`, answered by `intoHouse` (`game/src/audio/distance.ts`); it was five separate conditions, and the birds were silent in every house because of one of them.
- **Test:** `game/test/audio/inside.test.ts`.
- **Retry when:** a room gets a window that opens, or a house larger than 4 tiles from its doorstep. Model: Claude Opus 5.6.
