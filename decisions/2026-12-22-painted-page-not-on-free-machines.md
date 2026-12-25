## 2026-12-22 ❌ The painted page is not played on GitHub's free machines: no GPU, about a frame a second (track #1661)

**Tried:** groups of `pnpm e2e:local`'s painted run on a standard runner, develop 434fafeb.
**Result:** the opening died at its first long walk after 257 s, the stealth group after 226 s: the scripts wait in real time and software GL draws about one frame a second. Raising every limit would play for hours and prove little about a player's page.
**Instead:** the laptop's GPU plays the painted groups on develop once a night and posts the status `e2e on a GPU`; CI keeps playing the pixel ground.
**Retry when:** a machine with a GPU is affordable. Model: claude-opus-5-6. Link: docs/team/REMOTE_RUNS.md, #919.
