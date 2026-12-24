## 2026-12-25 ✅ A lamp lights still water by a colour table of its own, so the river stays blue by a flame
- **Found:** a flame gives next to no blue. Blue water by a torch or a lantern came out green, and the night's grade then took more of its blue away.
- **Chosen:** on still water the light a lamp adds is held against its own green: red at most 1.4 of it, blue at least 0.9 (`WATER_LAMP`, `waterGain` in `light.ts`). The standing mask says where the water is, and the box's colour table has one more row for it. Ground and pieces keep their light.
- **Evidence:** 22:00, both banks, beside #1898: median hue of the lit water nearest the feet 73-74 before, 174-175 after by the torch; 142 before, 178-182 after by the lantern (unlit water is 207).
- **Tried:** ❌ red 1.7, blue 0.75: the pale shallows by the bank stayed green (hue 122 by the torch, 143 by the lantern).
- **Needs:** the weaker night hold of #1898 under it; by a model, on the hold before it the water stays at a hue of 117-146.
- **Retry when:** a lamp's colour, the night's grade or the water's night colour changes.
- Model: claude-opus-5-6.
