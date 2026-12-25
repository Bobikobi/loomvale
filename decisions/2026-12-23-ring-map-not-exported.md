## 2026-12-23 ❌ The ring map plan (A2) is not exported: the painted valley is the map (tried 2026-11-03)

- **Tried:** the plan exported as the valley's map, everything moved by (+66,+84).
- **Result:** `pnpm check` refused it: the opening's north leg was cut off, the first legs were unequal in effort, the exits and the long runs of one ground broke their rules. The world lock was not regenerated, since that needs the owner's yes.
- **Why closed:** the first valley is the painted world since 2026-11-22, and the plan was never drawn for it.
- **Retry when:** a second land needs a layout; the plan's open conflicts are in `docs/team/proposals/ring-map-conflicts.md` on the tag. Model: claude-opus-5-6.
- Link: `attempt/2026-11-ring-map`.
