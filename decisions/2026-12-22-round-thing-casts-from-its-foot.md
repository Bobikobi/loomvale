## 2026-12-22 ✅ A round thing casts from its own curved foot, at the size it is shown: the loose stones and the square's green bush (track #1204)

- **Found:** the boulders the owner circled had no shade: `StoneLayer` never told the cast layer. The green bush's shade began on one straight row, so its side hung in the air.
- **Tried:** stones as standing casters: the big one is shown at 0.7 of its picture and its shade was cut whole, with a ruled edge. `lying` made a halo over the top.
- **What:** `round` (cast.ts ROUND): each column casts from its own lowest pixel, up to 0.4 of the height, with a thin seam along the foot. `Caster.share` is the size shown.
- **Cost:** the layer changes only when a stone does (0 changes in 50 idle frames, a test).
- **Retry when:** another painted bush or boulder floats: add its id to `valley-v1.rests.json` `round`.
