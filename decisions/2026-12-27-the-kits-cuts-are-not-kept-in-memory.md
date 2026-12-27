## 2026-12-27 ❌ The kit's cut sprites are not kept in the page's memory

Tried: `willReadFrequently` on the canvases `kit-atlas.ts` cuts each sprite into, so that a read of one no longer waits for the graphics card. It ends those waits, and costs a phone too much. Software drawing on GitHub, so not a player's numbers.

| run 52100851942, 3 rounds a view | on the card | in memory |
|---|---|---|
| `boot:loaded` to `boot:title` | 3.20-3.35 s | 1.98-2.16 s |
| longest task in the cut, phone | none over 64 ms | 111-143 ms |

| run 52107372177, page + card, MB | on the card | in memory |
|---|---|---|
| phone, highest | 1830 1659 1817 | 2179 2100 2110 |
| phone, at rest | 1710 1617 1680 | 1851 1803 1836 |
| desktop, highest | 1976 2006 | 2232 2209 |

- **Why:** the cuts are 74 MB as pixels, the phone's highest rose by about 290 MB; where the rest comes from is open. The wait itself is one a frame since #2181.
- **Retry when:** the growth beyond the 74 MB is explained, or the cut is made off the main thread, or it keeps no canvas a sprite. Ask first how many canvases live after `boot:title`, and whether one canvas can cut them all. **Model:** Claude Opus 5.6.
