# Loomvale open-world launch requirements

- **M1. The sea passage to the far bank**. The owner named it on 28.10 and it is in no NEXT section. Build it as
  [SEA_CROSSING.md](SEA_CROSSING.md) proposes: a `passage` file, a server roll from a weighted event table, the first content on the
  bay. Cost: medium (a file type, a kernel state, one client scene).
- **M2. Entering a region names it and counts it**. A region title on first entry, kept in a per-player seen list (G66),
  counted on the exploration board when brought home (G63). Cost: small (a state list, a banner within frame D, a board row).
- **M3. The map screen covers the first map**. The valley chart grows to 192 by 192 and shows the regions seen (M2's list),
  never tiles. Cost: small to medium; it needs M2.
- **M4. Danger reads from the world**. Every area of the first map carries d from the reckoning (CR-38), checked by G64,
  and each d1 and d2 border has a cue the eye catches (tracks, bones, thicker mist). Cost: medium; the reckoning exists.
- **M5. A save keeps its place when the valley block moves**. A2 moves the authored valley by (+66, +84) inside the 192 by
  192 map (FIRST_MAP.md, "Frame"). `kernel/src/adapt.ts` keeps a saved tile if it is still reachable (line 59) and the server adapts
  the same way on read (#490), but neither knows the block moved. Today's bridge (`core/old-bridge`) is at (13-15, 17-18) in the
  64 by 64 map and lands at (79-81, 101-102) after the move. A save standing on the bridge keeps (13, 17), which on the new map is
  the mountain ring at level 7 (`mountain_level_a2` in `docs/design/first-map/plan.py`); the reach check then drops the player on the
  nearest reachable tile of the ring's foot, about 35 tiles from the bridge, outside the valley.
  The fix: the map change carries its offset (a `moved: {dx, dy}` on the map or a one-off adapt step keyed on the content tag), and
  adapt adds it before the reach check. It is the owner's call whether old saves move or reset (DECISIONS 2026-10-31 "The server
  brings a stored state to new content" assumes they move). Cost: small, but it must land with 19 e, not after.
- **M6. The world lock**. A file of the opening's legs and pays that `pnpm check` reads, written when 19 e re-anchors them,
  before any creator edits ground (19 h). Cost: small.
- **M7. Each region of the first map sounds and weathers like itself**. One bed and one weather look per region card
  (6 in FIRST_MAP), rain you can hear. Cost: medium (sound sourcing waits for the owner's sound pick).
- **M8. Quests and pays beyond the valley**. The forge binds the first map's regions; G62's check passes on the whole
  map. Cost: large; it is 19 e's content and the forge's first land.
