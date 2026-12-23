## 2026-12-22 ✅ The jog's bob tops the sheet's own head travel up to a share of the body's height, not added whole under a 3 px cliff (supersedes the cutoff of 2026-12-16)

- **Before:** a jog sheet whose own head travelled under 3 art px (`jogBobBelow`) got the whole 4 px on top. The new side jog travels 2.98 by itself, so it got about 7 px = 0.14 H, against 0.06-0.10 H in the walk study.
- **Chosen (20.12):** the code adds `round(4 * bodyH / 50 - own)`, zero when negative; `jogBobBelow` is gone. A flat 4 px target failed the band on the elf's side jog (0.058 H) and on the skeleton (0.106 H), hence the share of the body's height.
- **Evidence:** `game/test/jog-bob-sheets.test.ts` holds every shipped jog sheet in 0.06-0.10 H. Filmed 22.12, before and after: the man's front 0.114 to 0.074, the skeleton's side 0.131 to 0.082.
- **Retry when:** the study's band changes.
- Model: Sonnet 5.5, the film Claude Opus 5.6 · PR #1604.
