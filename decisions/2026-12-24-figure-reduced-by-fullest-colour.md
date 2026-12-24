## 2026-12-24 ❌ The new elf and skeleton stands lost their faces to an averaged reduction; ✅ a small pixel takes the colour that fills most of its place, and gate (j) reads the finished stand

- **Tried:** drawings of 130 rows averaged down to 67, then ramps, then ink over the edge. The owner refused them.
- **Cause (proven on one source):** the average smears eyes, mouth and ribs; the ramps had no step for eyes (0 pixels left); ink ate the edge; taking off the skeleton's purple flame took his eyes.
- **Chosen:** each pixel takes the larger colour group of its place, the ink goes one pixel outside, the head keeps its own shades. Ribs: 3.9 changes a column against 1.4.
- **Check:** `sheet.py --stand`. The skeleton's bar is 3 rib changes, not 14 colours (the manager). A pass is not a yes: it passes an elf front sent back by eye.
- **Retry when:** a figure is reduced by a whole factor. Claude Opus 5.6, #2034.
