## 2026-12-28 ✅ The check for straight cuts reads all four sides of a built piece

**Tried:** the check read the bottom of a piece alone. The lake hut kept the grass up to its lamp post, and that grass ended in an upright line beside the post: the check passed it, and the line showed in the game.
**Now:** `tools/art/straight_edges.py` turns the land by quarter turns and reads each side with the same measure and the same bars (12 px, share 0.55).
**Result:** the hut as it shipped is refused on its right side (17 px, share 0.90 to 0.91); the parted hut has no failing side. On the valley 30 more sides fail: 15 are the things' own edges, 15 are cuts. Each has a row with its reason in `straight_edges.exceptions.json`: the 15 cuts are a list of work (the arch's bed, the redrawn town, the ruins), and a new one is refused.
**Retry when:** a mend parts one of the 15; its row then fails as unused and comes out. **Model:** Claude Opus 5.6. **Link:** #1804.
