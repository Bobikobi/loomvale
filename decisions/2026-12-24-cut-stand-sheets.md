## 2026-12-24 ❌ The skeleton's front idle was seven figures cut apart through their arms; ✅ he stands on his whole drawing, the elf's back idle keeps its three whole ones
- What was wrong: the painting of 30.11 (draft `df92495c995eeee1`) has seven figures shoulder to shoulder, and straight cuts took a part of an arm in all seven cells, up to 59 rows on one edge. The elf's back idle had it in three of six.
- Now: `skeleton_idle_front` is one drawing, frame 0 of `skeleton_hit_front`. The elf plays drawings 0, 4, 5 over the same 720 ms.
- ❌ No idle sheet at all: the waking then waits for the 128 KB hit sheet, not 25 KB, and `raceTall` loses his height in a painted house (1.43 for .81).
- Retry when: a new front idle is drawn with a gap between the figures; it comes with his front and back walks.
- Model: Opus 5.6.
