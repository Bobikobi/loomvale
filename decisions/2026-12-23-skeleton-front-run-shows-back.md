## 2026-12-23 ❌ The skeleton's front run showed its back; ✅ every front and back sheet is held to show its own side (corrects 2026-12-07, the elf and the skeleton walk and run)

- **Found:** `skeleton_run_front` (#1196) was a take of its back; the 22.12 check judged left sheets only.
- **What:** the sheet leaves the kit, kept in the drafts store. Toward the player it plays its front jog, as the elf does.
- **Rule:** `pnpm check`: a head's mean distance to the 3 nearest of its own view, over the other view's, stays under 1.2. Wrong sheet 1.39, highest right one 1.08.
- **Fails on:** a crouch or a head thrown back, near to both views.
- **Retry when:** the owner wants a drawn front run: take `run-front2` (`wt-art-elf-slim-set`) shows the face. Model: Claude Opus 5.6. Link: this pull request.
