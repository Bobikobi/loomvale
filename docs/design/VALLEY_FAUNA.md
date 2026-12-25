# The valley's fauna: eight kinds to add (a proposal)

> Owner 29.11: the small new kinds are not built now; section 2.3's monsters lead, after the valley stage (the owner, 29.11), priority 3 (#981).

Status: approved by the owner 28.11.2026 (section 6), public #963 (part 2; part 1 is #964, the near-animals count and refill). It builds nothing. No kind below enters the content before its drawn art is in the kit (AGENTS.md, "The whole game is drawn rich"; DECISIONS 2026-10-23: `pnpm check` refuses a new 16 px sprite). The art list is section 5; **colours are OPEN**, judged by the art lane that draws each kind under [PLACE_LOOK.md](../art/PLACE_LOOK.md).

Where a kind already has a row in [BESTIARY.md](BESTIARY.md) section 1 and [BESTIARY_LANDS.md](BESTIARY_LANDS.md) section 2 (ground fowl, bone hound, great eagle), its numbers are used unchanged and this page only says where the kind stands in the valley. Five kinds are **new** to the design (marsh duck is only named in BESTIARY 4): red fox, marsh duck, dragonfly, hedgehog and the ruin bat. The two hostile kinds are monsters of the other worlds at the valley's rims, taken from the paper kinds of BESTIARY_LANDS 3.1 and 3.2 and CREATURES.md; their art is new invented creatures.

## 1. Where the valley stands

Kinds in the valley's content on develop (`content/core/map.json`, `map.creatures.kinds`), against the targets the manager ruled for #963 from the fauna study of 28.11.2026:

| Group | Today | Target | After this proposal |
|---|---|---|---|
| Ambient (no `hunt`) | 3: sparrow, crow, trout | 4 to 6 | 6 |
| Huntable (danger 0) | 2: hare, roe deer | 5 to 7 | 5 |
| Hostile (danger above 0) | 1, declared and with no spot: wolf | 2 to 3 | 3: the wolf (no spot) and two monsters at the rims |

The owner's word of 28.11 turned the hostile group into monsters of the worlds, in the area near each world: one at the north rim toward the elf wood, one at the south rim toward the undead south. Section 2.3 is that.

How many animals stand near the player is a measured number, `pnpm fauna:count` (#964), not a design number. #964 (open, not yet on develop) measured it again on the painted valley (#955): develop alone holds 18.7 on a full frame by day (ambient 13.0, huntable 5.7), and #964's two laid roe spots and its `awake_max` 44 bring it to 19.4 (the study's 8 to 12 was below the content already there, so the test ceiling is what the valley holds). Since 24.12 (#2013) it is 20.1, and 23.3 on the phone with its ring, because an alarm with nothing behind it no longer empties the place and birds land again: the ceilings are 21 and 24. Ambient was already above the 3 to 4 asked. What the cap does not allow needs more kinds, which is this page.

## 2. The kinds

`Cap` is `cap_per_1000` of the kind's habitat tiles (HUNTING 8: 12 at danger 0, 8 at 1, 5 at 2). The valley's tiles by tag are 990 meadow, 984 grove, 579 water, 90 riverbank, 1,135 ruin (read from the map with `tagAt`), so a kind's cap in spots is at most that share: 12 per 1000 of 990 meadow tiles is 11. `Spots` is what the first run of the generator (`pnpm fauna:spots`, #964) would lay: a guess to be measured, not a promise. Family is [HUNT_FAMILIES.md](HUNT_FAMILIES.md) section 2: a new member of a family is a look, a scale and a row of numbers.

### 2.1 Ambient: three new, so six

None is hunted and none pays: no `hunt` block, so no goods, no items and no tier.

| Kind | Niche | Hours | Habitat | Spots |
|---|---|---|---|---|
| Dragonfly (**new**) | The insect and the water's own life: hangs over the reeds, darts off when the player comes near. Solo or a pair | 06-20 | riverbank, water | 3 |
| Hedgehog (**new**) | A ground forager of the meadow and the grove edge that curls into a ball when the player is near and unrolls after. Solitary | 18-05 | meadow, grove | 3 |
| Ruin bat (**new**) | A flier out at dusk that circles the broken walls (a smaller valley cousin of the ash bat, BESTIARY_LANDS 3.2; the same night-fliers family, HUNT_FAMILIES 15). A flock of 2 to 4 | 19-05 | ruin | 3 |

Why these three. The study asks for "2 flying birds, 1 insect or water critter, 1 to 2 non-huntable ground foragers"; the valley has two birds and a fish. The dragonfly is the insect. The hedgehog and the bat are the first living things the valley has at night, which today holds only the wolf (the owner's answer of 30.10, BESTIARY 4(a): "the night brings its own kinds"). Both are harmless, so the night still hunts only by the hazards of G30, and neither is a thing a quest has to mind.

### 2.2 Huntable: three new, so five

All danger 0: an animal that flees (HUNTING 8). Goods are per-kind items in `content/core/items/goods.json` (as `core/hare-meat`), of the classes that exist; the class `core/feather` has no item yet and the two fowl bring the first ones. Their icons are stand-ins from the base kit, as the hare's are, so the goods need no art. The values table prices them and `rarity_budget_permille` is read before they land.

| Kind (family) | Size / tier | Niche and where | Hours | Pays (qty, share) | Take s | Cap | Spots |
|---|---|---|---|---|---|---|---|
| Ground fowl (game birds; BESTIARY 1) | small / 1 | Meadow and grove edge; runs low and flutters up on the burst; a flock of 2 to 4 | 05-20 | meat 1 (60), feather 2 (40) | 30 | 12 | 8 |
| Marsh duck (waterfowl; **new**) | small / 1 | Riverbank and water; swims, takes off when startled; a flock of 2 to 3 | 05-22 | meat 1 (60), feather 2 (40) | 40 | 12 | 4 |
| Red fox (canids; **new**) | small / 2 | Grove and the meadow's edge; shy, watches from cover and slips away; solitary; the hare's neighbour and never a threat | 05-22 | hide 1 (70, the pelt), bone 1 (30); the meat is not eaten, as the silver fox's (BESTIARY_LANDS 3.1) | 60 | 12 | 4 |

The fox pays one tier above the hare because its sight is longer and it leaves sooner, not because it is dangerous. A good never sits above its animal's tier (`pnpm check`). The fox shares the canid body with the wolf, which is already drawn (DECISIONS 2026-11-27), at a small scale (NATURE 1: "dog, fox 0.4 to 0.5").

### 2.3 Hostile: two monsters at the rims (the owner, 28.11)

Instead of hostile animals the owner asked for monsters from the worlds, in the area near each world: one at the valley's north rim, toward the pass to the elf wood, and one at the south rim, toward the undead south. Both far from town, by the distance rule below. The wolf stays as it is (a declared kind with no spot, and the bank wolf the hazard on its round, G34 and G47); nothing here asks to change it.

**The pick, from the paper kinds at d1.** Both are rows that already exist in BESTIARY_LANDS, in the schema's own fields, so a content entry can be written from them, and CREATURES.md lists both as foes of their world at danger 1.

| Rim | Kind (family) | Size / tier / danger | Hours | Pays (BESTIARY_LANDS) | Cap | Spots |
|---|---|---|---|---|---|---|
| South, toward the descent (the undead south) | Bone hound (canids; BESTIARY_LANDS 3.2) | medium / 2 / 1 | 20-05 | bone 2 (60), hide 1 (40, dry hide); no meat | 8 | 3 |
| North, toward the pass to the elf wood | Great eagle (raptors; BESTIARY_LANDS 3.1) | medium / 3 / 1 | 06-19 | feather 4 (65), bone 1 (35) | 8 | 0 until the north question below |

Caps are 8 per 1000 of habitat (HUNTING 8, danger 1); hours and numbers are the papers', unchanged. The hound's habitat is the grove; the eagle's is open ground, set when its spots are laid.

**Why these two.**

- *Bone hound.* The south's d1 beast that has a full row: a hound-shaped beast "at the hall's doors, wild, with no keeper" that bluffs with a rush that stops a tile short and a growl of noise 9. The others at d1 are the cinder imp (small, it throws an ember: a hazard that wants the fight's ranged rules) and the tomb spider (any hour under a roof: it needs a roof and a web, and the rim has neither). The bone walker, the owner's skeleton monster of 1.11, is the look the owner described but has no numbers yet and waits for the `foe` layer (CREATURES STEP 8); the hound belongs to the same dead and can be entered today as the wolf was.
- *Great eagle.* The elf wood's only paper kind at danger 1 that is hostile: it bluffs with a stoop that stops a tile short. The wood lynx is the better monster but is danger 2: `tools/src/wild.ts` refuses it (below) and G34 and G35 keep a hunter off the map until the fight. The weak fit, said plainly: the paper puts the eagle on the bare crest above the wood and "never under the canopy", and the valley's rim is not a crest. Where it may stand is the first thing the owner confirms.

**Where, and the distance rule.** HUNTING 8 puts defenders at d1 and never at d0, and G64 reads d from the walk from town, 64 steps a level. The code is looser: `dangerAt` in the kernel reads 1 on every tile outside safe ground, and `pnpm check` refuses only a danger-2 spot, so the generator has to hold a danger-1 kind to d1 by its own rule. Measured on the map with `stepsFromTown` (`tools/src/danger.ts`):

- **South rim: it holds.** The only reachable tiles 64 or more steps from town are 78 grove tiles, x 21 to 37 and y 35 to 47, the Tangle, which runs south toward the descent gate (45,34). The hound's three spots go on the ones nearest the descent.
- **North rim: nothing qualifies today.** The farthest reachable tile in the north (y under 12) is 36 steps from town, and the north gate tiles (6,0) and (6,1), which the map marks d1 by hand (`core/north-gate`), are not reachable tiles at all (the elf wood is a frame region that opens by its quest). The check tolerates an area one level off the walk's band (`tools/src/danger.ts`), so a rule that took the hand-marked gate area would pass it; but the first wake pockets sit in the north (`core/sun-bank-north`, x 2 to 12, y 2 to 11), and a monster near them is for the owner to see before it is built. The painted valley (#919) also changes the rims. So this page lays no eagle spot; the question goes to the owner in section 6 with the south kind.

**What the kernel does with a kind like these today.**

- *Danger* is a kind's `hunt.danger`; a kind with no `hunt` block reads as danger 0 (`tools/src/wild.ts`), so a monster enters the content as a hunted kind with its `hunt` block, as the wolf does (`ways: fight, lure`).
- *Spots:* a danger-1 kind may have spots now. `wild.ts` refuses only danger 2 ("no spot until the fight lands; the bank wolf stays the hazard on its round"), and both rim kinds are danger 1, so the refusal does not apply to them.
- *Behaviour:* `kernel/src/wild/valley.ts` maps danger 1 to the `defend` tier, and `tierState` (`kernel/src/wild/brain.ts`) turns ALERT into DEFEND only when the fight is built. Until then each stands in ALERT: it sees from afar by its sight cone, takes its pose and never charges. That is a hazard seen from afar and avoided. The paper's rush and stoop that stop a tile short are not in the kernel yet.
- *Taking:* nothing, until the fight. The kernel takes only small prey at danger 0 (`kernel/src/hunt.ts`, `smallPrey`), and both are medium; the goods in the table are what they pay when they can be taken.

**What each needs at the fight.** The `fight` flag of the wild step (`WildView.fight`); DEFEND today only faces the player and holds, so a charge and a harm number are the combat stream's (COMBAT 4.1, the `foe` type after NEXT 18 and 19). CREATURES STEP 8 orders the `role` word and the `fears` list on the creature schema first (additive, format 1), with the check rows of STEP 2. The hound fears light and day and the eagle smoke and the canopy (CREATURES), which the fight's rules read. Each kind owns four things by the owner's word of 1.11 (abilities, an attack pattern with one weakness, a tool or weapon, a death animation of its own), which are written when the fight is.

**Why a monster of the south or the wood stands at the valley's rim** is a fact about the world and is not written here. STORY.md and the story pages say nothing on it (searched), and no line a player reads names these kinds. It is open and goes to the manager as questions, not into this page.
## 3. What this does to the count

Not measured, because nothing here exists yet. By the yield #964 measured (about 0.2 to 0.3 of a huntable animal in the phone screen's ring for each spot laid), the 16 new huntable spots add about 3 to the ring and the 3 hound spots (the eagle has none yet) under 1 (they sit in the far Tangle, so less in the near ring). The 9 ambient spots are taken from the 26 the valley holds now, so ambient does not rise by day; the hedgehog and the bat add the first count at night. This is a forecast, and the first pull request that adds a kind puts it in the generator's plan (`tools/src/fauna-spots.ts`) and measures it with `pnpm fauna:count`, in three numbers:

- the full frame and the phone screen with its ring, by day and at night, against the numbers in #964;
- whether `wild.awake_max` binds: it is 24 on develop and 44 in #964, which measured 43 animals in the wake range on the paths and cuts none; the 19 new huntable and hostile spots raise that, and the cap then cuts animals in frame;
- the step's cost (`--time`: median 0.24 ms, worst 3.9 ms at 44 in #964, on the laptop) against the charter's 50 ms ceiling (VALLEY_CHARTER B3).

If the frame or the step goes past what #964 shows, the generator lays fewer spots of the kinds that raise it; the number of kinds does not change.

## 4. What this touches in the game

- **Quests.** One only names a wolf: `core/the-south-bank` ("The wolf watches the open meadow", "A wolf walks that bank"). Its wolf is the map prop `core/bank-wolf` (a `hazard` with a `round` on the west bank, x 8 to 11, y 24 to 31), a stealth loop the player learns by its eyes (G47), and not the creature kind `core/wolf`, which has no spot. The moonreed grows at `core/moon-bank` (x 9 to 11, y 31 to 33). The south rim's Tangle grove starts at x 21, y 35: at least ten tiles east of the bank. So the hound stands on no quest's route. The requirement for the generator, written here because `pnpm quests` does not check it (it checks pairs of task types, not spots): no spot of a new kind within 8 tiles of a hazard prop's round or of a quest step's node. No quest file changes here.
- **Lines a player reads.** None. A search of `content/` (core and extensions, outside the kit's pictures), `docs/design/STORY.md` and `docs/design/story/` finds none of the eight kinds' names, and no line about why anything of the south or the wood is at the valley's rim. That reason would be a fact about the world, and it is the one thing here that the story-keeper's questions reach (who says it, whether the speaker can know it, whether it fits the three folds); it is held by the manager as questions and written nowhere in this page, so no story review is owed by the page.
- **The tree.** Hunting (PROGRESSION 4.2: `track_read`, `harvest_yield`) is the school these kinds feed, and it is not built yet; their hides feed Leatherwork through the bridge node. No node is added or changed.

## 5. The art list (nothing is drawn here)

**Routes (the manager's ruling of 28.11).** Free first: Gemini frame grids for the pictures and a GPT GIF for motion, in the owner's logged-in rigs (DRAWERS.md: `gemini-web`, one call at a time, 30 to 60 s a picture, reference images attached). The `gemini` API is not on the free tier (DRAWERS, 21.10). PixelLab is used only by a ticket, for what the free route fails, and only after the owner has answered the hostile question below; the five small animals' clips were PixMiniMax on the PixelLab account (DECISIONS 2026-11-27). Nothing is spent by this page, and the lane that draws counts its requests against what its brief allows.

**What was searched first (REUSE.md).** The live kit's creatures hold sparrow, crow, hare, roe, trout and wolf and none of the eight, and no hound or eagle (`content/kit/core/creatures/`). `docs/design/VALLEY_INVENTORY.md` lists none of them. The drafts store (`tools/kit-gen/drafts.jsonl`) holds PixelLab drafts of a fox: a rotation of eight directions (`fox-rot-*`, 64 px), an eight-frame walk template and a v3 walk (`fox-walk-v3-east`, 88 px), and sixteen poses of a two-tailed fox (`two-tailed-fox-poses`); whether the plain one is a red fox or the elf wood's is for the art lane to open and judge. Wave 1 and wave 2 of the paid drawing jobs (kept in the private record) ask for fox, hedgehog, dragonfly, duck, a cave bat and creatures of the dead among many animals in one sheet; `creatures-dead` and `sheet-dead` are the only drafts there that are near the hound, and nothing in the store is named for the others. The open and free search (REUSE 4: OpenGameArt, Kenney, CC0 packs on itch.io) is the first step of the lane that draws, since the pictures must be at the game's angle and in the kit's ramps and an open asset is re-drawn or fitted, never pasted.

| Kind | Still | Clip sheets | Drawn height (NATURE 1; a person is 1) | Reuse candidate | Picture notes |
|---|---|---|---|---|---|
| Ground fowl | 1 | 6 | 0.25 (hare, cat, hen) | none; the hen of wave 1 is not in the store | Speckled hen, runs low, a flutter on the burst |
| Marsh duck | 1 | 6 | 0.25 | none | Mottled body, a long neck; the swim is the walk's own on water, not a seventh sheet |
| Red fox | 1 | 6 | 0.4 (dog, fox: 0.4 to 0.5) | the fox drafts above, a walk already; the wolf's drawn body for the stance and motion, never a recolour | A long brush tail, a pale chest |
| Bone hound (new invented creature; south rim) | 1 | 6 | 0.5 (dog 0.4 to 0.5; the wolf is 0.55, so a hound never stands taller than it) | the wolf's drawn body for the stance and motion, never a recolour; the PixelLab `creatures-dead` and `sheet-dead` drafts of the dead in `tools/kit-gen/drafts.jsonl` for the look, to be opened and judged by the art lane | A long dry body of bone and dry hide, wrong build, ember in the sockets (the dead's three marks, CREATURES STEP 3); a growl clip is the bluff |
| Great eagle (new invented creature; north rim) | 1 | 6 | about 0.3 on the ground, wings spread wider than it is tall; not in NATURE 1's table, set by eye and judged by the art lane | none | A large raptor; the flying idle is a circle, the stoop is the bluff |
| Dragonfly | 1 | 6 | about 0.1 (the bird row, 0.1 to 0.15) | none | Thin body, four clear wings; a hover is the idle |
| Hedgehog | 1 | 6, and a curl in the front view | about 0.15 | none | Spines; the ball is a clip beside the walk |
| Ruin bat | 1 | 6 | about 0.1 | none; the ash bat (BESTIARY_LANDS 3.2) is not drawn either, and one drawn bat serves both | Small dark wings, wings folded for the hang |

Eight stills and forty-nine clip sheets in all. Per kind, the pictures the game draws today for a valley animal (DECISIONS 2026-11-27): a still at the game's angle, and a walk and an idle clip on three views (left, front, back), eight 128 px frames each, the other side a mirror in game; names follow `content/kit/core/creatures/<animal>_{walk,idle}_{left,front,back}.png`. The dragonfly, the hedgehog and the bat are not in NATURE 1's table: their heights are set by eye here and judged by the art lane. Sizes are measured by `pnpm art:scale` and `fit_permille` (an image model fills its canvas: the five small animals came out about three times too large until fitted), never by eye. Every kind keeps its own colours inside the kit's ramps cap (4 to 24) and none is a recolour of another kind's picture. A reference picture of another species overpowers a tiny base (the hare came out a deer, DECISIONS 2026-11-27), so a still names its own animal. Anything an image model draws on the way is kept whole, with its layers, listed with what it shows, and never called rejected (the standing rule of 14.11).

The stills go first, in the order the owner picks (section 6, question d); each clip follows its still's route.

## 6. The owner's answers (28.11.2026)

The owner, in chat (translated): "The animals are approved, and on the monsters' story I go along" (with the manager's recommendation A).

- **The six animals** (ground fowl, marsh duck, red fox, dragonfly, hedgehog, ruin bat): approved as proposed. Each enters the content
  only with its drawn art.
- **The rim monsters, for now one:** the bone hound at the south rim (the Tangle, night only, 20:00 to 05:00), a hazard seen from afar
  and avoided until the fight lands. **The north rim waits** for the painted valley's rims or the first region outside the valley; the
  great eagle is not placed.
- **Why it comes:** spoken in the world, never by the narrator (STORY S1): a townsperson's rumour with two readings (S4), along the lines
  of "on some nights something comes up from the south into the Tangle". The story-keeper writes the line and its speaker; the line
  waits for that review, and the page states no reason itself.

Smaller questions, answered by the defaults this page was written on (the owner's approval covers them):

- **(b) Do the hedgehog and the bat give the night life?** Default: yes, both harmless, night ambient only. A no drops them and the ambient count is four, still in range.
- **(c) The fox at tier 2.** Default: yes, so the fox pays above the hare. A no puts it at tier 1 and its goods drop to the hare's.
- **(d) The order of the art.** Default: the huntable first (ground fowl, marsh duck, red fox), since they raise the count the study found short; then the dragonfly, the hedgehog and the bat; the two rim monsters last, since they only stand and bluff and their art waits for the owner's answer above.

## Sources

[BESTIARY.md](BESTIARY.md), [BESTIARY_LANDS.md](BESTIARY_LANDS.md), [HUNTING.md](HUNTING.md) sections 2, 8, 11 and 12, [HUNT_FAMILIES.md](HUNT_FAMILIES.md), [CREATURE_BEHAVIOUR.md](CREATURE_BEHAVIOUR.md), [NATURE.md](NATURE.md) section 1, [CREATURES.md](CREATURES.md), [GAME_RULES.md](GAME_RULES.md) G34, G35 and G47, [COMBAT.md](COMBAT.md) 4.1, [VALLEY_CHARTER.md](VALLEY_CHARTER.md) B3, the fauna study of 28.11.2026 (not kept in the repo), DECISIONS 2026-11-27 "The valley's five small animals", public #963 and #964.
