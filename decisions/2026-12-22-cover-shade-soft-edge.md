## 2026-12-22 ✅ The woods' shade is read linear, the filter named in its one upload (track #1204)

**Seen:** the cover shade is baked at half the painting's size and showed as hard 2 art px steps on light ground (tile 14,23; gone with `hold=nocovershade`).
**Failed:** `setFilter(LINEAR)` once at creation changed nothing: with antialias off every `refresh()` of a canvas sets nearest back.
**Chosen (the manager; the way, the speed desk):** `uploadCover` calls the texture's own `update` with LINEAR in place of `refresh()`: one upload a bake as before. Not `setTextureFilter` after `refresh()` (two uploads), not a bare `texParameteri` (lost at the next upload).
Model: Claude Sonnet 5.6.
