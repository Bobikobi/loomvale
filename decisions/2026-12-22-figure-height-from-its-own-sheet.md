## 2026-12-22 ✅ The figure's height is read at its own sheet's scale: the see-through window no longer shrinks with what is played at the first read

- **Found:** in stills behind the arch, develop's too, stone lay over the head. The window's size (`figScale` in `painted.ts`) took the rows of the race's walk sheet at the scale of whatever sheet played at the first read. The standing and walking sheets are drawn larger and shown smaller (from the front: human 0.698, elf 0.79, skeleton 0.562), so a first read on one left it that much too small for the session.
- **Proof:** two pages of one spot read 0.671 and 0.962, a ratio of 0.698. `fig-scale.test.ts`: 0.70, 0.79 and 0.56 on the old line, 1.00 on the new.
- **Changed:** such sessions get the tuned size (2026-11-12) everywhere, and the hidden rule reads the right body: behind the temple wall (20.59,8.25), head and shoulders clear, a small read opened the window; now it stays shut.
- **Retry when:** a race's walk sheet gets a fit of its own.
- Model: Claude Opus 5.6.
