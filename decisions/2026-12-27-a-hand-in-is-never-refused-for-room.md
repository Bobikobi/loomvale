## 2026-12-27 ✅ A task's hand-in is never refused for the reward's room: a bag is hung on a bare back, the rest lies at her feet

A giver's reward that is a bag goes straight onto an empty back and takes no place; anything else that finds no room lies on her tile with the full bag's alert. This replaces "a quest's reward that does not fit waits with its giver" (2026-10-10, "A full bag"), for tasks.

- **Why:** the satchel takes 4 by 4 places of the 8 by 6 in the hands, so the task that gives it could not be handed in by a player carrying a first day's things.
- **Stored players:** nothing changes. A refused hand-in was never logged, and the satchel reward has not been released.
- **Held by:** `kernel/test/reward-room.test.ts` hands in every task with a reward with no room left.
- **Retry when:** a reward left on the ground is lost or missed in play. Model: Claude Sonnet 5.6.
