## 2026-12-23 ✅ The glade's figs are three small trees, each with its own picked picture, and stand in the way

**What:** three drawings (round, leaning, forked low) replace the fig bushes; each names its picked twin (`sprite_empty_more`). They take the painting's leaf and bark colours and the shade under a crown; the figs stay purple.
**Size:** 2.8 m, 80 art px, drawn one to one. A small fruit tree has a floor of its own (1.2); no other tree's floor moved.
**Solid:** `solid: true` shuts their three tiles and one nook, 1,12, for a rule that counts whole tiles. The loose stone there lies at 2,14 now, under its old number (`map.moved_stones`).
**Limit:** a fire, a jump or a throw on a newly shut fig tile in an old log may replay differently, as for the moved props of the same day.
**Held by:** `tools/test/glade-figs.test.ts`, `tools/test/kit-scale.test.ts`.
**Retry when:** the glade takes a fourth tree. **Model:** Claude Opus 5.6.
