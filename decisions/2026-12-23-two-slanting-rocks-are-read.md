## 2026-12-23 ✅ Two standing rocks are read along their slope; ❌ no reading for a rock that lies (fix desk #40)

- **Found:** rocks 133 and 401 were sorted by their lowest corner, so the high end covered a player before it.
- **What:** steps by eye in `valley-v1.stand.json`. Spots a walk can reach with that fault: 65 to 5, none new.
- **Tried:** the same for 286, 291, 335, 601 and 603. These lie: `stepLow` sorts them by their foot line, and skips a piece with a reading, so she was covered where she had stood over them. My count had missed that rule. A test keeps lying pieces out.
- **Not mended:** ruin 161 (tile 24.6,9.3) covers her by her depth's cap beside a block's foot (`sortPlayer`), not by its reading. No cap for ruins: 138 spots to 48, and 47 new ones where she is drawn over the stone.
- **Retry when:** the cap knows where each stone's foot is drawn. Model: Claude Opus 5.6.
