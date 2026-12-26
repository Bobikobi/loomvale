## 2026-12-26 ✅ An old opening is replayed with the townspeople where they stood when it was played

A map that moves a person leaves old openings refused: a trade beside the old place and a search at the old door are "too far away" in the replay. The new town moves Pell and Maru, and the opening kept in `server/test/replay-small-cells.test.ts` holds a trade with Pell.

- **Chosen:** `map.moved_people`, a row a person: `npc`, the old tile, the old `door` and `last_content`, beside `moved_props`, `moved_nodes` and `moved_stones`. The kernel takes the old place too, only under `replay: true`; a live step sees today's place alone. The rows change no state: the hash is the same with them and without them (`kernel/test/moved-people.test.ts`).
- **Belongs to kernel 0.67.0.** The kernel and the schema come with the five rows, where nobody moves and the map carries no row; the change that moves a person brings the rows.
- **Not taken:** leaving people where they stood when their house moves, and letting a replay skip the check of reach (it would accept a trade from anywhere).
- **Retry when:** no log from before the move is replayed any more; the rows then go.
- Model: Opus 5.6.
