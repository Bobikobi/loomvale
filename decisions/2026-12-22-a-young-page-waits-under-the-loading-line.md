## 2026-12-22 ✅ Graphics lost on a page under 30 s old: the loading line covers the view and the page loads again at 30 s (amends #1773)

- **Before:** #1773 left a page under 30 seconds old as it was, so it could not turn in circles. On a real graphics card the whole view stayed black until the player loaded the page by hand.
- **Chosen:** the page waits until it is 30 seconds old, saves and loads again, at most once in 30 seconds. "Loading the valley" covers the black view, and the clock and the buttons wait under it.
- **Kept:** words being typed are finished first; a game the browser cannot save is not thrown away, and the line comes off.
- **Retry when:** the painted land can be put back on the card without a new page.
- Model: Claude Opus 5.6.
