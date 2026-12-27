## 2026-12-27 ✅ Every sound says how it is heard inside a house, and a bird on the roof is heard there

In a house a player hears, dull, what is loud enough for any wall and what touches the house (its roof, its walls); quiet and far sounds stay outside. Every row of the distance table says which it is, with why, and a row without it does not compile. Record: queue line faces-inside-column (27.12).

- **Loud enough:** the bell, thunder, a howl, a falling tree, the work's iron, the rain, the owl of a quiet night. A songbird off the roof is not.
- **How:** `inside` in `game/src/audio/distance.ts`, answered by `intoHouse`; it was five separate conditions, and by one of them the birds were silent in every house.
- **Test:** `game/test/audio/inside.test.ts`.
- **Retry when:** a room gets a window that opens, or a house reaches more than 4 tiles from its doorstep. Model: Claude Opus 5.6.
