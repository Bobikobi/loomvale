## 2026-12-24 ✅ By night a painted plant is lit to its last pixel; only what is built keeps the ground's light on its rim
- **Seen:** on a walk through the wood by night, bright lines on dark crowns, some of them straight slants across the leaves.
- **Cause (proven):** the rim rule of 2026-12-13 leaves two rings of every painted piece to the ground's light. The wood's trees are cut from the painting along straight lines where two of them meet. Frames of a recording were laid on the land: every long straight line at a crown's edge lay on such a cut (99 to 100% of its pixels) and stayed there while the player walked.
- **Not it:** the border of a tree's shadow in the light the player carries. Those lines would turn with the player.
- **Chosen:** `hasRim` (pool-casters.ts) answers once for the CPU's fill, the card's and their check: a lamp, a house, a stone keep the rim, a plant has none.
- **Check:** `game/test/crown-edge-by-night.test.ts`, the two trees of that place with their real cut (fixture `grove-cut-trees.json`).
- **Retry when:** a pale line shows round a plant beside a light. Then the rim takes the darker of the two lights. Model: Claude Opus 5.6. Link: #2051.
