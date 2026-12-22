## 2026-12-22 ✅ A unit's picture is cut to its index size where it is decoded, not in each shader
- **Found:** the valley's right units are 1203 px wide and their ground files 1280, padded with black. The still water, the mist and the meadow each spread the whole file (or their map over it) across the unit, so they read up to 77 px off: noise in the small stream, 19% of the meadow map's px there wrong.
- **Tried:** ❌ the unit's share as a uniform in the water's shader, taken from the index: the index already says 1203, so it changed nothing, and it would have mended one reader of three.
- **Chosen:** `decodeLayer` (painted-stream.ts), the one door every unit picture comes through. The next land's files are not padded; the cut then changes nothing.
- **Retry when:** a reader needs pixels past the unit's edge.
- Model: claude-opus-5-6.
