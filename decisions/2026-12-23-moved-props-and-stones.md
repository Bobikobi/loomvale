## 2026-12-23 ✅ A searched prop or a loose stone that moves leaves its old tile in a list, so an old log still finds it there

**What:** `map.moved_props` (by prop id) and `map.moved_stones` (by the spot's place in the list), beside `map.moved_nodes`. A logged search, take or lift plays from the old tile; a live one is refused. First used for the hollow log (36,6 to 35,5) and a large stone (38,12 to 38,11), which stood over a ledge and on a wall's corner.
**Why:** moving the log alone broke the replay of an opening that searched it.
**Limit:** a fire, a jump or a throw on the newly closed 35,5 in an old log may replay differently; that opening starts fresh.
**Record:** ruling:2026-12-23:384ff39aee. **Model:** Claude Opus 5.6. **Link:** #1828.
