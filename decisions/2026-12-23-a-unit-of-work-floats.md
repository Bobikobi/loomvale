## 2026-12-23 ✅ Each unit of work rises from the thing worked as its own picture and "+1"; the band keeps the profession's line (amends G14)

- The rule (the owner, 23.12): when work gives a unit, the item's own picture and "+1" rise from the thing worked and fade, one float a unit. It is one rule for all work, as the work itself is (2026-11-20): wood, stone, plants, fish and a dig. Experience never floats.
- The band no longer says the item beside it: it says the profession and what the work taught ("Woodcutting +1"), and gives the item's name to a screen reader alone. A first find still says its name ("New in your journal"), a full bag still says what was left.
- One unit gives one float: the older picture that rose over the figure's head stays only for what no work gave (bought, made, a reward, a pack taken back, picked up or lifted from the ground, taken out of an opened find, a carcass dressed, the first morning's things).
- How: labels of the page over the world, as the fight's words are (`game/src/gain-float.ts`), kept and worn again; no canvas layer and no texture. Both doors use them. With reduced motion a float stands and fades.
- Open: how high, how long and how large (`GAIN_FLOAT`). The owner judges it on a clip of felling one oak.
- Retry when: units come faster than a float lasts (then one float counts up), or a thing whose name matters comes twice from work.
- Model: Claude Opus 5.6. Link: the pull request of `feat/counted-gain`.
