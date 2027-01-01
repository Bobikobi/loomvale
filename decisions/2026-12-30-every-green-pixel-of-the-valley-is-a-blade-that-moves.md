## 2026-12-30 ✅ Every green pixel of the valley's meadow is a blade that moves

- **Rule:** the grass painted into the valley's ground is replaced by plain earth-green, and blades of mixed heights, each with its own light, grow over all of it: shorter and calmer along a path, short and sparse under the woods, close round a stone, none on a path, on paving, in water or inside the camp fire's stones. They bend by the one wind's own vector and keep their length as they bend.
- **Why:** 40% of the valley's floor is grass-coloured and a third of that had no blade over it, so most of the grass one saw stood still in any wind.
- **How:** `tools/art/read-real-grass.py` reads the ground, the heights and the places off the finished painting; its files are in `game/public/real-grass/` and are read again when the painted ground changes. A member of the layer is a tuft of up to four blades, so the count in a view stays near what it was. `?grass=old` shows the grass before it.
- **Replaces:** the look of `2026-12-24` (soft curved blades scattered over the painted grass) in the valley.
- **Record:** chat:2026-12-29:884e043cc9.
- Model: GPT 6.2 (Codex), Claude Opus 5.6.
