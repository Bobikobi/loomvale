## 2026-12-28 ✅ The lamp stays lit on the row under the broken arch, though that row is a safe place

On a way the player opens by work (`restore.work`) the lamp burns on every tile by night, its safe row included, and it goes out on the first tile of the town.

- **Why:** the row (23,15 and 24,15) is safe, and a safe place put the lamp out: a player clearing the way from the south broke the next stones in the dark, with light one step before and one step after. The light is a sign and no shield (G31, G34), so a lit lamp on a safe row changes no danger; the row stays safe.
- **Unchanged:** in the town the torch is hung up by itself (the owner, 2026-12-24), and every other safe place puts it out as before.
- **Held by:** `game/test/unfinished-way.test.ts`, the way walked in both directions, shut and open.
- **Retry when:** a second way opened by work holds a safe place that is meant to be dark. The manager's ruling, 2026-12-28. Model: Claude Opus 5.6. Link: #2159.
