## 2026-12-24 ✅ A find put down on the walk and picked up again is still at stake
- **Found:** the bag's account of a walk (`outing.gained`) lost a find when it was put down and did not get it back when it was picked up, so one drop and one pick up kept everything through a death (G33).
- **The rule:** a pile remembers which of its units are finds not brought home yet (`Player.groundFinds`), also what a dig or a dressed animal gave with no room in the bag. Picked up on a walk they are at stake again, on a later walk too; picked up on safe ground they are home. What was brought from home is picked up first and is never at stake.
- **Limits:** a new content lets the marks go, as it ends the walk (`adaptState`); a stone that was thrown is no find any more.
- **Kernel 0.62.0, a replay break:** an older log with such a death replays to another bag, so `REPLAY_BREAKS` names it. **Model:** Claude Opus 5.6. **Test:** `kernel/test/put-down-find.test.ts`.
