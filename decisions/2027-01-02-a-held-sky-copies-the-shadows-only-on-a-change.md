## 2027-01-02 ✅ A held sky copies the shadows only when one moved, and a held-sky number from before is never set beside one from after

- Chosen: the shadows' copies (read by water, grass and the woods' covers) are made again only when a cast shadow or the walls' shade moved, under a held sky as under the game's own. Before, a page with a held sky (every measuring scene, the pixel compare, the stills) made them again each game minute.
- Result, the lake at noon, 60 s, a held sky: 73 copies sent became 16, 335 MB became 73 MB. Under the game's own sky nothing changes (125 and 122).
- Why: proven by count. A tint alone moves no pixel of a copy.
- **The rule:** a held-sky number from before this commit holds that extra work: compare only builds that both have it or both lack it. The night history starts a new series for every scene that holds the sky, by the mark in the measured build's own tree (`HELD_SKY_SINCE`, `tools/src/feel-scenes.ts`), so an older build added later stays in the old series.
- **Retry when:** never. Open: a standing scene under the game's own sky (its own pull request, `town-noon-sky`).
- Model: Fable 5.2. Link: #2396.
