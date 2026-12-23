## 2026-12-23 ✅ A hidden find comes once and is a bonus: nothing in the content may ask for it (G104)

- **Chosen:** a searchable may come `once` a player (`search.once`): drawn at the first search, never again, what is left stays inside. A home may hold one searchable to each piece of its room (`place.piece`), so a basket can hold a find beside the desk. The check takes only a piece the room offers a search at (`SEARCHED_PIECES`, empty today): a room adds its piece in the same change.
- **The rule (G104):** a hidden find is a bonus and never a condition, and no text says it was missed. The check finds by itself what only such a find leads to (the page, its recipe, what the recipe makes) and refuses any quest, camp, node, trade, door, line or other recipe that names it.
- **What gave way:** SEARCH.md rule 6 asks a value of every row, since a daily search is a faucet. A find that comes once is none, and the value solver does not read searchables, so its row needs no value.
- **Rows are certain:** under 100% some players would look and find nothing for good.
- **Kernel 0.57.0:** no logged searchable comes once, so every older log replays the same. Rows remember that they were drawn as a find that comes once, so a log emptied while it still refilled gives its find when it becomes one.
- **Retry when:** a find must come once an account or a season. Model: Opus 5.6. Link: this pull request.
