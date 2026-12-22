## 2026-12-22 ✅ The figure's height is read at its own sheet's scale: the see-through window no longer shrinks with what is played at the first read

- **Found:** in stills behind the temple wall and the arch, develop's too, stone still lay over the head. The window's size (`figScale` in `painted.ts`) took the rows of the race's walk sheet at the scale of whatever sheet played at the first read. The walking sheets are shown smaller (human 0.698, elf 0.79, skeleton 0.562), so a first read in mid-walk left the window that much too small for the session, ending at the neck.
- **Proof:** the thinning measured in a still starts 13 art px under the head's top, as a scale of 0.67 gives. `fig-scale.test.ts`: 0.70, 0.79 and 0.56 on the old line, 1.00 on the new.
- **Changed:** such sessions get the size the window was tuned at (2026-11-12), behind trees and houses too.
- **Retry when:** a race's walk sheet gets a fit of its own.
- Model: Claude Opus 5.6.
