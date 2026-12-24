## 2026-12-24 ✅ The clip gate asks whether the figure is seen and whether the clip stays in one place
- **The rule:** a clip whose meta says `body: "none"` owes `figure_seen` (at three moments or more, 60% of her drawing seen at each) or `no_figure` with the reason; a frame that changes more than 60% of the picture is a jump, and fails unless the meta names it in `cuts` with a reason (`tools/src/clip-gate-seen.ts`).
- **Why:** two takes passed every line of the gate on 23.12: in one a painted crown hid her whole, in the other the first three seconds showed another part of the land. @NUMBERS@
- **Limit:** a clip of a walking body without `figure_seen` is only reported: its recorders do not write it yet. **Model:** Claude Opus 5.6. **Test:** `tools/test/clip-gate-seen.test.ts`.
