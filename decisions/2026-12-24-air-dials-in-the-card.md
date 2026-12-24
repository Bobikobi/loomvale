## 2026-12-24 ✅ The air's dials live in the region card, in thousandths; the card the map names is the base and holds every one

- **Rule:** a region's air is content: the optional `air` of a region card (`schema/src/index.ts`), read by `airCard` in `game/src/air.ts`. The card the map itself names writes every dial and `pnpm check` refuses it otherwise; another region writes only what differs. This moves the dials of 2026-12-23 ("One state of the air") out of the code.
- **Whole numbers:** the bundle holds integers only, so every dial is in thousandths (a share, a game hour, a strength, a radian). Against the numbers in the code before, over 60,000 moments, the air is the same to 1e-12; the wind's direction moves by under 0.0005 radian from the rounding.
- **Not taken:** a second copy of the odds and the look of rain and fog: they stay the card's `weather` and `look`.
- **Retry when:** a dial needs a finer step than a thousandth. Model: Opus 5.6. Link: track #121.
