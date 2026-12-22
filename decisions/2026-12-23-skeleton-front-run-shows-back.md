## 2026-12-23 ❌ The skeleton's front run showed its back; ✅ every front and back sheet is held to show its own side (corrects 2026-12-07, the elf and the skeleton walk and run)

- **Found:** `skeleton_run_front`, in the game since 07.12 (#1196), was a kept take of its back: running toward the player it showed its nape. The left-sheet check of 22.12 judged side views only.
- **What:** the sheet, its normals and its row leave the kit; both files stay in the drafts store. Running toward the player it plays its front jog at the jog's rate, as the elf does. The skeleton keeps a run of its own from the back only.
- **Rule:** `pnpm check` lays the head of each front and back sheet on the race's other first heads: the mean of the 3 nearest of its own view over the 3 nearest of the other must be under 1.2. The wrong sheet read 1.39, the highest right one 1.08.
- **Not used:** one standing head a view. The elf's back run, a right sheet, read 1.27 there. **Fails on:** a crouch or a head thrown back, about as near to both views, would pass under the wrong one.
- **For later:** the kept take `run-front2` (set `wt-art-elf-slim-set`) shows the face and is a real run toward the viewer. **Retry when:** the owner wants a drawn front run for the skeleton. Model: Claude Opus 5.6. Link: this pull request.
