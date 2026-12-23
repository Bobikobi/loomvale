## 2026-12-23 ✅ The axe is in the hand while the elf and the skeleton fell a tree, and a tool holds the mark of the drawn frame (corrects 2026-12-20, tool-in-hand-overlay)

- **Built:** `hand` and `hand_tool` on six fell sheets (elf and skeleton; front, back, left), 189 frames read by eye from the drawing. No pixel of a sheet is redrawn. The human's sheets get theirs with the figure of #1817.
- **Corrected:** the tool glided to the next frame's mark while the drawing stood still. Worked out from the marks, it was more than 4 sheet px off the drawn hand for 50% of the skeleton's front loop, by up to 67 screen px. `toolHandAt` now holds the point and the lean of the frame that shows; a stone (`handAt`) still glides.
- **Layer:** behind the body as a rule, so the fingers cover the handle; in front only where the hands cross the chest, the hips or the thighs in a front view, and behind the head where the handle would cross the face.
- **Size:** the axe keeps its ground size (28.5 art px): about half of the elf's height and 71 to 76% of the skeleton's, who is the short one on purpose (2026-12-14).
- **Test:** `tools/test/work-hand-data.test.ts` holds every fell frame's point to drawn, lit skin or bone.
- **Open:** how it sits in motion, and the skeleton's axe at its true size, on the moving clip.
- **Retry when:** a fell sheet is redrawn, or a tool is to be drawn at another size for a race. Model: Claude Opus 5.6 (axe-hand). Tree: none.
