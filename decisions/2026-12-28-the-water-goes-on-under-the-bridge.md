## 2026-12-28 ✅ The still water goes on under what hangs over it: no foam, shallows or wet band along the bridge's arch or a jetty's planks

- **Found (the owner, 28.12):** the foam of the shore ran along the inside of the bridge's stone arch. The bridge is painted into the ground and joined to both banks, so `waterFieldOf` takes its outline for a shore; the shader reads foam, shallows and depth from that distance.
- **Chosen:** the land names what hangs over its water (`game/painted/valley-v1.overhangs.json`), and `water-overhang.ts` works the distance and the depth out again round it once, as the pictures load. Feet and posts stay a shore. The baked files do not change. At the stone the shader ends the water by the plate's own colour, so nothing is drawn on the arch.
- **Counted:** the 2,176 dry texels at the valley's waterline were read by colour, and every place that could be stone or wood was looked at: two things hang over the water, the bridge and the broken jetty. Grass cliffs, rocks and posts stand in it and keep their foam.
- **Open:** whether the water under the arch is also darker, in its shade.
- **Retry when:** a new land has a bridge or a jetty over still water: it needs its own row. The whole-picture page (`?whole`) bakes its own water and is not mended.
- Model: claude-opus-5-6.
