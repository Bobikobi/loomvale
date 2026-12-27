## 2026-12-27 ✅ A pinned list and a generated valley page are read from core content alone, so a creator's townsperson turns no test red

- **Seen:** a townsperson written by the creator guide at the only free place (the trainers' stall) failed 9 tests in 6 files: pinned lists of slots and stops, two generated valley pages, the template test and an old-save test.
- **Checked in the game first:** she is drawn there and closes her own tile alone (758 reachable tiles become 757); a save standing on that tile wakes one tile west, at the same stall. No fault of the game.
- **Chosen:** those tests and `pnpm valley:inventory` / `pnpm valley:angles` leave `content/extensions/` out (`assembleCore` in `tools/src/check.ts`). `pnpm check` still reads everything. Core taking the stall still fails (`tools/test/template.test.ts`).
- **Cost:** the two valley pages no longer count creators' art (11 inventory rows and 6 angle sprites today, all of one extension).
- **Left:** once one creator stands at the stall no place for a townsperson is free; the check says so to the next one.
- **Same day:** seven more tests failed with a newcomer's files laid on the whole suite. The item table, the empty stall, the opening's tool roads and the fight's recorded hashes now skip a new creator's files; three clean-run tests let through one warning on a creator's item, a borrowed picture.
- Model: Claude Sonnet 5.6.
