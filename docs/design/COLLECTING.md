# Collecting in the valley: four rules, with numbers

A plan. Nothing here is built. The rules are the owner's, decided 27.12 (records `chat:2026-12-27:4646e579ed` and `chat:2026-12-27:1c613d1e7d`; the entry is in `decisions/`):

1. **The player's level opens the better tree or stone. The tool only makes the work faster** (sections 3 and 6).
2. **Every source has a small separate chance of a rare find** (sections 1 and 2).
3. **What has opened is said when a level is gained, in the skill tree** (6). **The thing itself says only what can be done with it** (4).
4. **A rare find with a way of its own is part of the picture, and the way answers the land** (section 9; records `chat:2026-12-27:3b748b6ad5` and `chat:2026-12-27:3507c44871`).

Terms: an **act** is one unit taken, as built since 20.11 (GAME_RULES G15). An oak of 3 logs is 3 acts. The **sure thing** is that unit.

Numbers marked **(est.)** are worked out from what the recipes, camp parts and quests ask for. No play has been counted. `pnpm play:first-hour` (#2142) can count acts once it lands, and then this column is replaced.

## 1. The twelve sources

| Source (`core/`) | Today, surely | Rare find | Chance an act | Acts, first hour (est.) | One comes in about | Opens later beside it |
|---|---|---|---|---|---|---|
| `oak-trees` | 3 logs, 3.0 s, axe | honeycomb | 2% | 20 | 2.5 h | old oak |
| `fallen-logs` | 1 log, 2.0 s, axe | honeycomb | 4% | 4 | 6 h | - |
| `bank-herbs` | 2 herbs, 3.0 s | sweet root | 2% | 4 | 12 h | - |
| `wild-herbs` | 2 herbs, 3.0 s | sweet root | 2% | 8 | 6 h | - |
| `sun-herbs` | 2 sunleaf, 3.0 s, 12-20h | sweet root | 2% | 2 | 25 h | - |
| `berry-bushes` | 2 berries, 2.5 s | speckled egg | 2% | 10 | 5 h | - |
| `bell-bushes` | 3 bellberries, 2.5 s, 5-20h | speckled egg | 1.5% | 4 | 17 h | - |
| `reed-bank` | 2 reeds, 2.5 s | speckled egg | 2% | 12 | 4 h | - |
| `moon-reeds` | 1 moonreed, 2.5 s, 20-24h | speckled egg | 4% | 1 | 25 h | - |
| `forest-mushrooms` | 2 mushrooms, 3.5 s, 17-10h, Foraging 2 | none: the truffle is in a mound nearby (9) | - | 4 | - | - |
| `river-fish` | 1 fish, 3.0 s, rod | old coin | 1.5% | 5 | 13 h | deep pool |
| `river-stones` | 1 stone, 2.5 s | old coin | 1.25% | 14 | 6 h | big stone |
| **The valley** | | **4 kinds, and the truffle** | | **88** | **37 min** | |

The rare find never changes what a source surely gives, how long it takes, or when it returns.

**An evening meets one.** The table gives 1.63 finds an hour, the mound not counted. By the roll alone 80% of players meet one in the first hour and 96% in two hours. The last 4% are closed by one rule: **a character's first find comes by act 150 at the latest** (about 1 h 45 min, est.; section 2, point 6).

**Nobody needs one.** No quest, recipe, camp part or gate may ask for a find that has no other source. The check in section 2 refuses it. The old coin has another source already (the digs) and nothing asks for it.

| Find | State | Use on the day it is found | A trader pays |
|---|---|---|---|
| Honeycomb, sweet root, speckled egg | missing | eat: +10 health (a berry gives 4); each has its own way (9) | 8, 12, 9.8 gold |
| Truffle | missing | eat: +10 health; it is dug, never rolled (9) | 15 gold |
| Old coin | exists, uncommon | sell | 31.5 gold, as today |

- The honeycomb, the root and the egg are declared rare: a chance under 3% reads as legendary in the check, and one rank of difference is allowed. The valley's items go from 3 rare to 6. The truffle's rank waits for how the check counts a mound (9). The old coin stays uncommon, because a dig gives it more easily.
- Four pictures are missing. No finished item picture of them was found by name in `content/kit`; the drafts index has ground pictures of a honeycomb and a nest with eggs, to be looked at first.
- No find for the five nodes that a reaction makes appear (mushrooms after rain and the like): they are already a gift of the weather. The extension's figs get one only if their author adds the row.

## 2. The roll

QUARRYING 4.2 designed side finds for stone. This page takes that design and changes three things: the chance is in basis points, there is one find a source, and it covers eleven of the twelve sources.

1. **Content.** A resource gets an optional row `find: { item, chance_bp, share_pct }`. Whole percents, as a dig's `chance_pct` has, cannot say 1.5%.
2. **Place.** `gather` in `kernel/src/step.ts`, after `take(ctx, r.output, 1)` and before the last-unit branch. The sure thing is in the bag before the roll is read, so the roll can only add. Slice 1 puts a find in the bag; for a find with its own way, slice 3 shows it in its place instead, and the player takes it or walks on. The roll is the same.
3. **Draw.** `drawBasisPoints(s.seed, nodeId, node.draws)`, then `node.draws += 1`. One draw an act, always, hit or miss, so the order is fixed. The counter exists in `NodeState`; `gather` does not use it today. All integers.
4. **No second try.** Walking away before the act ends puts the state back, the counter with it, so the same act draws the same number again.
5. **No room.** A find that does not fit lies at the player's feet, as a dig's does (`layRest`, `markFinds`). A full bag never costs it.
6. **The first one is sure.** `player.dry` counts acts without a find. At the param `first_find_acts` (150) the act gives its source's find whatever the roll says. A find that is shown counts as come, taken or not. After a character's first find the counter is set to -1 and never runs again, so it cannot be farmed: it is worth one find, once. An old save starts it at 0.
7. **Luck** tilts a find of rank rare or better, as in a dig (`rareFindPermille`, inside the power cap). The coin is uncommon and is not tilted. The param `find_chance_max_bp` (1000) is the ceiling after every tilt.
8. **Replay.** An old log played on the new kernel would draw finds it never had. So the kernel version that brings the content is one new entry in `REPLAY_BREAKS` (`server/src/ledger.ts`).
9. **Sound.** The found jingle plays, as G25 asks. Today only a solved riddle plays it (`game/src/ui/feedback.ts`).

**What it is worth.** The solver gives the find 8% of the act's cost and the sure thing 92%. An hour of work is worth the same as before on average, and none of the eleven sources gets a rarity bonus for its find, so the world's rarity budget does not move.

**What the check refuses:** a find above its node's tier; a find that is the only source of something a quest, recipe or camp part asks for; a find that carries, or is made into, anything that raises a find chance (PROGRESSION 4.7 (a)); a chance over the ceiling.

## 3. Tools

**Before kernel 0.72.0.** A grade added 150 permille of speed, written into the code twice (`gather` and `dig`). On an oak that is 3.00 s, then 2.61 s, then 2.31 s. The game draws 6 blows for all three, because a log never takes fewer than 2 blows (`swingsFor`, `game/src/work.ts`). A gain of 0.39 s in the same 6 blows is not felt.

**Built in kernel 0.72.0 (slice 2).** Two params: `tool_speed_permille` [0, 300, 500] for a tool the work asks for, and `helper_speed_permille` [150, 300, 500] for a pick or hammer on stone, which bare hands also break. `swingsFor` may go down to one blow a unit.

| The same work | Hands | Grade 1 | Grade 2, today's rule | Grade 2, new | Grade 3, today's rule | Grade 3, new |
|---|---|---|---|---|---|---|
| An oak, 3 logs | - | 3.00 s, 6 blows | 2.61 s, 6 | **2.31 s, 3 blows** | 2.31 s, 6 | **2.00 s, 3 blows** |
| A fallen log | - | 2.00 s, 4 | 1.74 s, 3 | **1.54 s, 3** | 1.54 s, 3 | **1.33 s, 3** |
| A fish | - | 3.00 s | 2.61 s | **2.31 s** | 2.31 s | **2.00 s** |
| A river stone | 2.50 s, 5 | 2.17 s, 4 | 1.92 s, 4 | **1.92 s, 4** | 1.72 s, 3 | **1.67 s, 3** |
| A ruins dig, 5 s | - | 5.00 s | 4.35 s | **3.85 s** | 3.85 s | **3.33 s** |

- **What is felt is the blows:** a tree falls in 3, not 6. The clock gain is small and the page says so: over the 20 logs of a first hour, a grade 2 axe saves 5 seconds. The walk between trees is the long part. The other gain is uses: 80 against 50, and grade 3 lasts. One blow a log is a look, judged by eye on a clip before it lands (`pnpm clip:gate`).
- The power cap (R9) lets grade 2 through whole from character level 4 and grade 3 from level 6. Handcraft 6 alone makes level 6. Handcraft 3 alone makes level 3, so one more level anywhere is needed.
- Grade 2 takes 23% off the time, grade 3 33%. The proposed ceilings for `work` (PROGRESSION 4.7) are 25% and 35% in the first two bands, all sources together, so a tool would fill most of its band and a school's speed nodes would pass it. The balance proof does not count a tool's grade today; the power cap is the guard that is built.

**Which grades are missing.** The trowel has all three. The axe, the pick and the rod have only the first. Six recipes, on the trowels' pattern (known from the start, workshop, `tools` family, never in a shop). Handcraft 3 is 40 s of making, Handcraft 6 is 720 s:

| New tool | Grade | Handcraft | Made from | Time | Uses |
|---|---|---|---|---|---|
| `core/flint-axe` | 2 | 3 | 2 stone flakes, 1 branch, 1 reed cord | 4 s | 80 |
| `core/flint-pick` | 2 | 3 | 3 stone flakes, 1 branch, 1 reed cord | 4 s | 120 |
| `core/bone-rod` | 2 | 3 | 1 hare bone, 2 branches, 2 reed cords | 4 s | 80 |
| `core/stone-axe` | 3 | 6 | 1 stone blade, 2 branches, 1 reed cord | 12 s | lasts |
| `core/stone-pick` | 3 | 6 | 2 stone blades, 2 branches, 1 reed cord | 12 s | lasts |
| `core/long-rod` | 3 | 6 | 1 stone blade, 1 roe bone, 2 branches, 2 reed cords | 12 s | lasts |

- `flint-pick` is QUARRYING 6's tool with stone flakes in place of flint, which does not exist yet. Its greenstone pick waits, as there.
- The rods give the two bones their first use. Today nothing is made from either.
- **The staff stays at one grade.** No work asks for it. It is worn, and its 5% on rare finds is already the `find` ceiling of the second band.
- Six pictures at 64 px. The flint axe is already in the queue (SYSTEMS_ALIGNMENT 3.6).

## 4. What a thing says

**The item card today** (`itemDetail`, `game/src/ui/panels.ts`): name, rarity, class and tier, what it does when worn, the set, one line of description, a tool's uses left, the trader's price, who added it. Eating shows on the button. **Missing: what it is for.** The log and the reed say it by luck of their description.

**The source today** has no card. It has one prompt: "Fell tree", "Fish", "Mine Stone", "Gather Herb", or the lock, "Forest mushroom: Foraging level 2". **Missing: the tool, the count, and that something else may turn up.**

One new line on each. **The rule writes it from the content** (`useLine`, `sourceLine` in `game/src/text.ts`), so it cannot go stale and an extension gets it free. It names only recipes the player knows. The copy the rule gives:

| Item | The missing line |
|---|---|
| Log | Lay two logs one at a time with **Put here** and **Put a log**, then **Light the fire**. Feed a fire, split a log into 2 branches, or build a storage chest. |
| Herb | Make: Bellberry broth, Dried herbs. |
| Sunleaf | Make: Dried herbs, Sunleaf mushrooms. |
| Berry | Eat: +4 health. Make: Berry mash, Dyed cord. |
| Bellberry | Eat: +5 health. Make: Bellberry broth, Dyed cord. |
| Mushroom | Eat: +3 health. Make: Mushroom skewer, Sunleaf mushrooms. |
| Reed | Make: Reed cord, Traveller's cap, Wayfarer's scarf. |
| River fish | Make: Grilled fish. |
| Stone | Make: Hammerstone, Stone flakes. Build: Storage chest, Work stone. |
| Honeycomb, sweet root, egg, truffle | Eat: +10 health. |
| Moonreed, old coin | Sell it. Nothing is made from it yet. |
| The flint axe, pick; the bone rod | Fell trees: an oak in 2.3 s. / Break stone: a river stone in 1.9 s. / Catch fish: one in 2.3 s. |

| Source | The missing line, under the prompt |
|---|---|
| Oak; fallen log | Use an axe: 3 logs. / Use an axe: 1 log. |
| Bank herbs, wild herbs | Pick by hand: 2 herbs. |
| Sun herbs | Pick from 12:00 to 20:00: 2 sunleaf. |
| Redberry bush | Pick by hand: 2 berries. |
| Bell bush | Pick from 5:00 to 20:00: 3 bellberries. |
| Forest mushrooms | Pick from 17:00 to 10:00: 2 mushrooms. |
| Reed bank | Cut by hand: 2 reeds. |
| Moon reeds | Cut from 20:00 to 24:00: 1 moonreed. |
| River fish | Use a rod: 1 fish. |
| River stones | Break by hand: 1 stone. A pick is faster. |

- After it, on the eleven sources that roll: "Rarely: something else." Once the player has found it, its name: "Rarely: honeycomb." Words and never a number (DECISIONS 2026-10-22, QUARRYING 5).
- The tool line loses its percentage. "+15% gathering speed" stands on the card today against the same decision; the seconds replace it. The seconds shown are the player's own, skills and cap counted.
- All of this is player text and goes through the story-keeper.

## 5. The tree

- **Rare finds** serve `woodcutting`, `foraging`, `fishing` and `digging`: each source's own verb.
- **Tools** serve `handcraft/deft-grip` and `handcraft/sure-edge`: the `tools` family holds one recipe at grade 2 and one at grade 3, and would hold four at each. **Words** serve no node.

**The seven woodcutting nodes** all give `gather_speed_pct`. Proposed: two of them read the roll, and five stay.

| Node | Today | Proposed |
|---|---|---|
| `woodcutting/clean-cut` (small) | speed 5 | `side_find_pct` 50: honeycomb 2% to 3% of logs |
| `woodcutting/tree-speaker` (elf corner) | speed 15 | `side_find_pct` 100: 2% to 4%; with clean-cut 5% |
| `sure-swing`, `felling-line`, `heartwood`, `saw-wise`, `tireless-swing` | speed 5, 15, 15, 10, 10 | unchanged |

- **Why not the `rare_find_pct` that exists.** It is global, so a woodcutter would raise the ruins' digs too. And its ceiling is +3 in the first band: on a 2% chance that is one more find in 1,700 logs. Nobody would feel it.
- **So a new effect** reads only the side finds of its own school's verb. It needs its own row in the ceilings of PROGRESSION 4.7: +50, +150, +200, +250, +300 by band. That row is this section's one real decision. **If it is refused, no node reads the roll** and the rest of the page stands.
- **Not stronger, and no loop.** The find is 8% of an act's worth, so half as many again is +4%, against the +5% of the speed it replaces; tree-speaker is +8% against +15%. A find gives no experience and may not feed any find chance (section 2). Speed and find chance multiply each other once, and each has its own ceiling. The power cap holds both: the full 5% opens at character level 12.
- **Old saves.** Foraging and fishing (seven speed nodes each) stay as they are in this step. Whoever holds one of the two nodes gets its point back once and may take it again.

## 6. What the player's level opens

**Nothing that is open today closes.** All twelve sources stay as they are, so a valley quest loses nothing and an old save can do all it could. What opens is **three new stands beside them**: the same good at the same seconds a unit, more of it in one place, so less walking. No value moves.

| New stand | Beside | Opens at | One stand gives | Time, grade 1 | Returns in |
|---|---|---|---|---|---|
| An old oak | `oak-trees` | Woodcutting 3 | 5 logs (an oak gives 3) | 5.0 s | 300 s |
| A big stone | `river-stones` | Digging 3 | 3 stones (a river stone gives 1) | 7.5 s by hand | 300 s |
| A deep pool | `river-fish` | Fishing 3 | 3 fish (a fishing spot gives 1) | 9.0 s | 300 s |

**Why level 3.** It is the first level of grade 2 (`tier_min_level` 1, 3, 6), so the stand and the better tool come together. Any tool of the right kind works there; no grade is asked.

| To level 3 | Curve of PROGRESSION 3.2 | As built | In acts, as built | At it steadily (est.) | By ordinary play (est.) |
|---|---|---|---|---|---|
| Woodcutting | 70 s of work | 80 s | 80 logs | 5 min | 3 h |
| Digging | 70 s | 90 s | 36 stones, or 18 digs of 5 s | 6 min | 1 h 40 min |
| Fishing | 70 s | 80 s | 27 fish | 7 min | 5 h |

**What the level-up says.** Today its window offers a skill point and names nothing that opened. One line there, and the same line on the school's page of the skill tree, written by the rule from each source's `level`: "Foraging 2: forest mushrooms open." (true today, and nothing says it) "Woodcutting 3: old oaks open. 5 logs a tree." "Digging 3: big stones open. 3 stones each." "Fishing 3: deep pools open. 3 fish each."

The kernel already refuses a node above the player's level, so this is content and text, with no replay entry. The big stone can use the kit's standing rocks. The old oak and the pool need a look at what exists: two pictures at most.

## 7. The price

- **Values (`content/values.lock.json`).** Nine gathered goods fall by the find's 8%: log 400 to 368, herb 600 to 552, stone 1000 to 920, fish 1200 to 1104. Made goods follow (branch, reed cord, stone flakes, the trowels, the dishes), each by less: 28 of the file's rows move, none by over 10%, and the mushroom keeps its price. The check allows 10% against the anchor, so slice 3 passes, but it leaves 2% for whoever comes next: slice 3 therefore re-anchors (`pnpm values`, a core maintainer). The old coin keeps its 6300, because its two chances were set so that river work prices it at 6400, above the digs. Four finds and six tools get new rows. The solver was run on these rows on 27.12 and gave these figures; the six tools were not in that run.
- **The five seldom sources stay seldom.** Bank herbs, sun herbs, the bell bush, moon reeds and river fish give a find once in 12 to 25 hours. Chances that bring each to 8 hours were tried in the solver (3.25%, 6.5%, 3.25%, 12.5%, 2.5%) and they break the price, because the cheapest source sets it: the sweet root falls from 12 gold to 4, the egg from 9.8 to 3.5, and the old coin from 31.5 to 19, which is 39% under its anchor where 10% is allowed. Moon reeds would also pass the 10% ceiling. The other sources give the same finds every 2.5 to 6 hours, so no find is out of reach.
- **Tests whose expectations change:** `kernel/test/tools`, `mining`, `felling` and `family-nodes`, `game/test/work` (it pins 2 blows as the least), `game/test/text` (it pins "+30% gathering speed"), `tools/test/crafting` and `equipment-check`. No test is renamed and no id changes.
- **Pictures:** 10 item icons, and at most 2 for the new stands. No region, no new body motion, no quest file.

## 8. The build, in slices

Each is one pull request on `develop` and leaves the game whole. File counts include tests and generated files, about.

| # | What lands | Files | Tree nodes | Waits for |
|---|---|---|---|---|
| 1 | **The roll.** Schema row, kernel draw, first find, solver, checks. No content uses it yet, so nothing changes for a player | 12: `schema/src/index.ts`, `kernel/src/` `step.ts`, `state.ts`, `values.ts`, `bundle.ts`, new `finds.ts`; `tools/src/assemble.ts`, `check.ts`; `params.json` | none yet: it opens the way for 3 and 7 | - |
| 2 | **Tool speed.** Two params, one blow a unit, the tool line in seconds, a replay entry | 10: `kernel/src/step.ts`, `state.ts`; `game/src/work.ts`, `text.ts`, `ui/panels.ts`; `server/src/ledger.ts`; `params.json` | `woodcutting/sure-swing`, `fishing/still-water`, `digging/steady`, `digging/stone-breaker` | 1 (both touch `gather`); a clip judged by eye |
| 3a | **The finds.** Four items, eleven `find` rows, a find shown in its place and taken by hand, a replay entry, the new value anchor, the jingle, a full-bag line of its own | 20: `content/core/items/`, 11 of `content/core/resources/`, `kernel/src/step.ts`, `state.ts`, `values.lock.json`, `server/src/ledger.ts`, `game/src/ui/feedback.ts`, 4 pictures | none: it pays the work of all four gathering schools | 1; the pictures; a yes to the film |
| 3b | **The bees.** The swarm, the stings, the smoke, the growing buzz | 9: `kernel/src/danger.ts`, `step.ts`, `state.ts`, `params.json`, the swarm's drawing and its recording in `game/src/` | none | 3a; a film the owner has seen |
| 3c | **The mound.** One place a player at a time, dug once, then elsewhere; the solver's row for it | 9: `schema/src/index.ts`, `kernel/src/step.ts`, `state.ts`, `values.ts`, `tools/src/check.ts`, one picture | `digging/steady` | 3a; a still the owner has seen |
| 4 | **Six tools** and their recipes; the waiting row for the flint axe goes | 15: `items/tools.json`, 6 in `content/core/recipes/`, `tools/src/families.ts`, 6 pictures | `handcraft/deft-grip`, `handcraft/sure-edge` | 2; the pictures |
| 5 | **What the level opens.** Three stands, the line at the level-up and in the tree | 10: 3 in `content/core/resources/`, `map.json`, `game/src/ui/levelup.ts`, `ui/tree.ts`, `text.ts` | `woodcutting/felling-line`, `digging/rock-grain`, `fishing/deep-pool` | nothing; may go beside 1 |
| 6 | **What a thing says.** The two lines of section 4 | 7: `game/src/text.ts`, `ui/panels.ts`, `scenes/world.ts` | none: words | 3 and 5; story-keeper |
| 7 | **Two nodes read the roll.** The effect, its ceiling row, the points given back | 9: `schema/src/index.ts`, `kernel/src/step.ts`, `schools/woodcutting.json`, `tools/src/balance/catalogue.ts`, `game/src/ui/tree.ts` | `woodcutting/clean-cut`, `woodcutting/tree-speaker` | 3; a yes to the ceiling row |

Slice 1 goes out first. Slices 2 and 3a to 3c in one release share one replay entry. Slices 2 to 7 change words a player reads, so each also passes the story-keeper.

## 9. A find with its own way

**The rule, two halves.**

1. **Part of the picture.** No glow, no name, no pin on the map and no line about it from afar. Whoever looks can see it, and whoever notices it gains. No quest ever needs one.
2. **The way answers the land.** In the valley it is a light nuisance: take it and run a little. Beyond the valley the same kind of find has a real guard, and it is worth more. The step is the danger `d` the area already carries (DECISIONS 2026-11-01, "Danger reads from the world"), so no land gets a number of its own for this.

Everything below is **open until the owner has seen a film** of the bees and a still of the mound.

| Find | Its way in the valley | What it costs | Connects: |
|---|---|---|---|
| Honeycomb | the fallen tree shows it; the hand takes it, and only then the bees wake | up to 4 health, or a short run | felling, health, fire, the hour |
| Truffle | a mound near the mushrooms, dug with the trowel | 5 s and an eye for the ground | digging, foraging |
| Speckled egg | it lies in a nest; when it is taken the bird flies up and cries, as loud as a run (`gait.noise_run`, 8 tiles) | the hares and roe that hear it flee, and at night the wolf hears it too | hunting, sneaking, the hour |
| Sweet root | it shows half out of the ground, and a hare that is near comes to eat it: take the root, or wait beside it for the hare | one of the two | herbs, hunting, the snare |

**A find that is not taken** stays in its place until its source grows back, and then it is gone.

### The bees

| | In the valley (d 1) | Why |
|---|---|---|
| The warning (G31) | 0.8 s from the taking: the buzz grows and the first dots are seen; the first sting can come 0.8 s after that | one think of the wild creatures (`wild.think_ms`) |
| The swarm's pace | 300 ms a tile | a walk is 364 to 520 ms by load, a run 182 to 260: it catches a walk and never a run |
| A sting | 1 health, at most one each 0.8 s, only within 1 tile | the owner's number; a think again |
| At most | 4 stings | the honey gives 10 back, so the worst case is still +6 |
| They tire after | 8 tiles | a run of 1.5 to 2.1 s |
| They never bring the player down | the last point of health is not theirs | the valley's way is a nuisance |

| What the player does (worked out step by step, not played) | Stings in the valley |
|---|---|
| Runs when the buzz starts | 0 |
| Runs 0.8 s late, then 1.6 s late | 1, then 2 |
| Walks away | 1 or 2 |
| Stands still | 4 |

- **Smoke:** a fire of the player's own that burns within 2 tiles of the tree keeps the bees in. It costs a log.
- **Night:** from 20:00 to 05:00 they sleep and the comb is free of them. The price then is the night itself.
- **Beside a safe place** they turn back, as every hunt does (G30).

### The mound

- **What is seen:** a swell of cracked earth in the colours of the ground round it. Up close the prompt is the ordinary one of a dig.
- **Where:** one mound a player at a time, on one of about 12 tiles within 3 tiles of a mushroom, picked by the player's own keyed draw. This is the random site of DECISIONS 2026-11-22 (digging, point 3) at its smallest: it closes after one dig and comes up elsewhere three dawns later, so at most one an hour.
- **What it gives:** one truffle, surely, for one dig of 5 s with any trowel. The eye is the chance, so there is no roll on top.
- **The mushrooms roll nothing.** A pick of a mushroom gives mushrooms, and the truffle comes from the mound alone. The mushrooms are the sign that one may be near.
- **The price, from the solver:** 15 gold. A mound of three digs would make it 45. Read as an ordinary uncommon dig it would take the world's rarity budget from 87,697 to 117,697 of 100,000, so slice 3c prices it as section 2 prices a side find: no rarity bonus.

### Beyond the valley

One rule for every land, read from the area's `d`. The valley is its first row; the rest is built with the lands.

| d | A sting | At most | They tire after | Standing still costs | A loaded run costs | The comb there gives |
|---|---|---|---|---|---|---|
| 1 | 1 | 4 | 8 tiles | 4 | 0 | +10 |
| 2 | 2 | 8 | 16 tiles | 16 | 4 | +20 |
| 3 | 3 | 12 | 24 tiles | 36 | 12 | +30 |
| 4 | 4 | 16 | 32 tiles | 64 | 24 | +40 |

- From d 2 the bees are bigger and fly at 203 ms a tile: a light run gets away, a full bag does not. From there they can also bring a player down (G33), so the warning is never shorter than here.
- From d 3 standing still costs more than the comb gives. That is where it stops being a nuisance.
- **Other guards, by the same `d`:** a bigger bird that dives at whoever takes its egg, and a boar at the sweet root in the hare's place. Each is planned with its land.
- The find of a harder land is an item of that land's tier. The solver prices it from the work, as it does everything.
