## 2026-12-23 ✅ Every move starts on the standing foot's line, and a turn keeps it (fix desk #40)

- **Found:** the elf's front idle, jog and jump named row 91 as the ground point and the front moves of the same body 102 or 103: at each strike, push or lift he rose about 9 art px, and at a turn to the back about 6. The man rose 2.8 px at his front moves.
- **What:** the elf's front sheets all name row 101 (165 on the tall frames), the man's front moves 99 (163), and his side fell and guard 102. Drawings are untouched.
- **Check:** `tools/test/gait-stands-where-it-stops.test.ts`: every clip's first frame, and every view at rest, within 2 art px of the standing feet; 27 sheets and turns were red.
- **Retry when:** a new sheet comes in: the check reads it by itself.
- Model: Claude Opus 5.6.
