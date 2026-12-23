## 2026-12-23 ✅ Seven slanting rocks stand on their own slope, not on their lowest corner (fix desk #40)

- **Found:** a rock whose foot runs slantwise was sorted by its lowest corner, so its high end covered a player standing before it, with her feet out under the stone.
- **What:** readings by eye for rocks 133, 286, 291, 335, 401, 601 and 603 in `valley-v1.stand.json`, no code. Spots a walk can reach with that fault: 212 to 37, none new, and none where she is drawn over a stone she stands behind.
- **Not mended:** ruin 161 (tile 24.6,9.3) shows the same, but its reading is right: 65 of its 67 spots come from her depth's cap beside a block's foot (`sortPlayer`). Lifting that cap for every ruin and rock: 161 spots to 65, and 47 new ones where she is drawn over the stone.
- **Retry when:** the cap is told where each stone's foot is drawn. Model: Claude Opus 5.6.
