## 2026-12-24 ✅ A character may give each player one free dish: eaten beside them, remembered by the save, never in the bag
- **The rule:** `npc.treat` names a food and three lines. The action `treat` heals as eating the same dish does; no item and no gold moves, so it cannot be sold, stored or carried off.
- **The memory:** `player.treated`, the ids of the characters who gave theirs. A save with no such field reads as none given.
- **At full health:** refused and kept for later, never wasted.
- **Not taken:** a free offer in the shop list (it would enter the bag and be sold), a quest (a gift asks nothing).
- **Retry when:** a character must give again, each day or after a quest. **Model:** Claude Opus 5.6. **Test:** `kernel/test/treat.test.ts`.
