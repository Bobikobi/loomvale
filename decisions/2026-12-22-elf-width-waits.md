## 2026-12-22 ⏸ The elf's width is no longer measured against the human; no elf walk sheet may grow (amends 2026-10-27, the three races)

- **What:** the rule "an elf is at most 80 % as wide as the human" set the old elf beside the old clothed man (39.5 px, front view). The human is now the bare woman, 28 px; the elves are 31 and 29 px, unchanged.
- **Chosen (the manager's ruling):** the pairs in `tools/anim/anim.json` `clothed_width` are empty; `max_px` holds each elf walk sheet to today's width in each view.
- **Cost:** no test guards that the elf looks slimmer than the human. Today it does not.
- **Retry when:** the new elf's walk (s2elf-v04) lands: put the pairs back, measured against the woman, both bare or both dressed. The test is "the clothed width of the races" in `tools/test/anim-sheets.test.ts`.
- Model: Claude Opus 5.6 · branch `swap/woman`.
