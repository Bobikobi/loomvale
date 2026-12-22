## 2026-12-22 ✅ A tab whose save another tab changed loads the page again; the game is not swapped in place (public #1732)

**Seen:** two tabs on one save. The tab shown again wrote its older game over the newer one within 5 seconds.
**Chosen:** a tab shown again compares the stored save with the one it last read or wrote. Where they differ, also when the other tab erased it, the tab stops saving at once and loads the page again. A window holding words the player typed is waited for; what is sent from that window in the meantime belongs to the older game and is not kept on this device.
**Not chosen:** putting the newer save into the running game. The other tab may run a newer build, and an old bundle cuts a save down to the things it knows.
**Not covered:** two windows side by side, both on the screen: neither is ever shown again.
**Proof:** `game/test/hunt-saves.test.ts`, "a tab shown again". **Retry when:** a save can be read by an older build without loss. Model: Claude Opus 5.6. Link: #1732.
