## 2026-12-30 ✅ A blade of the valley's meadow bends from its tip, and short grass is stiff

- **Rule:** in an everyday wind the upper half of a blade moves and the lower half stands; as the wind grows the bend works its way down, and only in a gale does the blade lean from its foot. The shorter a blade, the less of the wind it takes, down to nearly nothing for the shortest: the ground never seems to crawl.
- **How:** `REAL_CURVE` and `REAL_STIFF` in `game/src/real-grass.ts`. A tuft has a joint at half its height, so six corners and not four; a slot with no tuft in it leaves the shader at once, before the wind is read, which pays for it. The fronts, their pace and how far a tall blade's tip goes are as they were.
- **Retry when:** the meadow's heights change, or a wind between an everyday one and a gale looks broken at the joint.
- Model: Claude Opus 5.6.
