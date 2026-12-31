# When the map moves or grows: what a builder owes

Read this before a pull request that raises `map.frame`, changes `carryLog` (`kernel/src/adapt.ts`), or adds a rule that reads a tile's own number. The rules in short: `decisions/2026-12-26-a-log-moves-with-the-map.md` and `decisions/2026-12-26-a-save-crosses-any-number-of-frames.md` (in `DECISIONS.md` after a release folds them, under the same titles).

## What happens at a load

- The phone moves the tiles of its opening log when it loads the save: `carryLog`, beside `moveTiles` in `kernel/src/adapt.ts`, one arithmetic for both.
- The server's `adapt` row holds the state whenever `map.frame` changed, so an account's proof restarts there, as at the crossing of a kernel.

## What the pull request that grows the map brings

- **Its own rows of old tiles, moved.** `moved_nodes`, `moved_props`, `moved_stones` and `retired_fires` move with the map, because a carried log names those tiles in the new frame. Either one alone leaves old logs refused.
- **The round a predator walks.** `hazard.round` of a prop is a list of tiles too, and moves with its den.
- **A raised `KERNEL_VERSION`.** An older image refuses a state of a newer kernel (503) and leaves it. Under the same kernel it plays on with tiles of a map it does not have, no crossing row is written on the way back up, and an honest account's books may stop proving. A new check in the server would not help: the image rolled back to does not hold it. Test: "a server rolled back to the map of before" in `server/test/logs-cross-a-shift.test.ts`. The release's side of it is step 2 of `deploy/RUNBOOK.md`.

## A rule that reads a tile's own number

It counts from where the ground began, never from the map's corner: `gridOrigin` (`kernel/src/world.ts`), the `moved` steps since the last `remap`. Four rules do:

1. the checkerboard the nodes are laid on;
2. the 16-tile squares of the cap on loose stones;
3. the draw of the spot a taken animal comes back to;
4. the draw of a sign that hangs on a ground tile (the fish at dusk).

It is 0,0 on the map of frame 2, so nothing changed there and no replay broke.

## Left as it was

- A log with a redrawn map (`map.remap`) between, or with a tile the new edge would hold back, is not carried at that load, and the account starts fresh with its reason (DECISIONS 2026-12-20, "A guest's opening outlives a release").
- The save does not mark such a log, so a later shift moves its tiles by the later step alone. Nothing wrong is kept by that, because the server plays the log from its first step and compares the end with the phone's state.
- A `remap` carries slots, not paths, so a walk between two slots has no exact answer.
- A new action, or a new pair of numbers in one, does not compile until `PAIRS` (`kernel/src/adapt.ts`) says whether it is a tile.

## Known gap: a tab left open over a release

The sign-up reads no content tag. The form opens on a page load, which runs the load above, so the gap is only a release that lands between that load and the press of the button. The copy then names other content, the compare fails and the account starts fresh. This holds for any release, not only for a map that moves.

The mend is the server refusing a copy of other content with "reload", and the page loading again into the path above. It is not built.
