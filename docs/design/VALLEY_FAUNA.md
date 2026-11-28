# The valley's fauna: eight kinds to add (a proposal)

Status: proposal, 28.11.2026, public #963 (part 2; part 1 is #964, the near-animals count and refill). It builds nothing. No kind below enters the content before its drawn art is in the kit (AGENTS.md, "The whole game is drawn rich"; DECISIONS 2026-10-23: `pnpm check` refuses a new 16 px sprite). The art list is section 5; **colours are OPEN**, judged by the art lane that draws each kind under [PLACE_LOOK.md](../art/PLACE_LOOK.md).

Where a kind already has a row in [BESTIARY.md](BESTIARY.md) section 1 and [BESTIARY_LANDS.md](BESTIARY_LANDS.md) section 2 (ground fowl, wild boar, dust adder), its numbers are used unchanged and this page only says where the kind stands in the valley. Five kinds are **new** to the design (marsh duck is only named in BESTIARY 4): red fox, marsh duck, dragonfly, hedgehog and the ruin bat.

## 1. Where the valley stands

Kinds in the valley's content on develop (`content/core/map.json`, `map.creatures.kinds`), against the targets the manager ruled for #963 from the fauna study of 28.11.2026:

| Group | Today | Target | After this proposal |
|---|---|---|---|
| Ambient (no `hunt`) | 3: sparrow, crow, trout | 4 to 6 | 6 |
| Huntable (danger 0) | 2: hare, roe deer | 5 to 7 | 5 |
| Hostile animals (danger above 0) | 1, declared and with no spot: wolf | 2 to 3 | 3, of which the wolf has no spot |

No monster enters the valley (a standing rule): every kind below is an animal, and an animal answers a hunter by running, bluffing or biting, never by being a thing of the south or the wood.

How many animals stand near the player is a measured number, `pnpm fauna:count` (#964), not a design number. #964 (open, not yet on develop) measured the full frame by day at 9.1 animals before and 11.1 after raising the huntable kinds to their cap (`cap_per_1000` of the habitat: 11 spots of each), and ambient was already above the 3 to 4 asked. What the cap does not allow needs more kinds, which is this page.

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

### 2.3 Hostile animals: two new to the content, so three

| Kind (family) | Size / tier / danger | Niche and where | Hours | Pays (BESTIARY; see below) | Cap | Spots |
|---|---|---|---|---|---|---|
| Wild boar (pigs; BESTIARY 1) | medium / 2 / 1 | Defends its ground in the Tangle's grove (`core/tangle`) | 05-09 and 19-23 | meat 3 (55), hide 1 (30), bone 1 (15, the tusk) | 8 | 3 |
| Dust adder (reptiles; BESTIARY 1) | small / 2 / 1 | Lurks on a warm stone in the same grove and bites what steps on it | 06-20 | hide 1 (70, the scale), meat 1 (30) | 8 | 3 |
| Wolf (canids; in the content today) | medium / 3 / 2 | The bank, at night: a hazard on its round (G34, G47) | 20-05 | hide, fang, meat | 5 | 0 |

Where they live. HUNTING 8 puts defenders at d1 and never at d0, and G64 reads d from the walk from town, 64 steps a level. The code is looser: `dangerAt` in the kernel reads 1 on every tile outside safe ground, and `pnpm check` refuses only a danger-2 spot (`tools/src/wild.ts`); the HUNTING 12 row "a defender placed at d0" is not built. So the generator has to hold a danger-1 kind to d1 by its own rule. Measured on the map with `stepsFromTown` (`tools/src/danger.ts`): the only reachable tiles 64 or more steps from town are 78 grove tiles, x 21 to 37 and y 35 to 47, the Tangle; the reachable ruin tiles are all within 28 steps. So **both the boar and the adder live in the Tangle's grove** (the adder on its warm stone, so its habitat is `grove`, not `ruin`), and the first run says whether three spots each fit in 78 tiles; if not, the count of spots falls and the kind stays.

What a defender does today, read from the kernel. `kernel/src/wild/valley.ts` maps a kind's danger to its tier, and `tierState` in `kernel/src/wild/brain.ts` turns ALERT into DEFEND only when the fight is built; until then it stays in ALERT: it raises its head, takes its pose and never charges. So the boar and the adder are felt as a warning on the way, which is what "hostile animals 2 to 3" can honestly mean today, and no kernel code changes for them. The wolf's content entry already stands this way (`ways: fight, lure`). Nothing is taken from them yet: the kernel takes only small prey at danger 0 (`kernel/src/hunt.ts`, `smallPrey`: the thrown stone and the meadow snare), so even the adder, whose rows in BESTIARY and BESTIARY_LANDS give it `stalk` and `snare`, cannot be taken before the rule that lets a defender be taken exists. The goods in the table are what the kind pays when it can be. The two defaults on contact differ and are the owner's to settle with the fight: HUNTING 11 question 1 says no contact, BESTIARY 4(c) says no damage and the memo's shove only; the kernel has neither today.

The schema holds one hours window (`hours` is `[from, to)` and wraps midnight, as the wolf's 20 to 5). The boar's two windows are BESTIARY_LANDS 1's open proposal; until it lands the content entry takes the one window that holds both, and says so.

## 3. What this does to the count

Not measured, because nothing here exists yet. By the yield #964 measured (about 0.2 to 0.3 of a huntable animal in the phone screen's ring for each spot laid), the 16 new huntable spots add about 3 to the ring and the 6 hostile spots about 1 to 1.5 (they sit in the far Tangle, so less in the near ring). The 9 ambient spots are taken from the 26 the valley holds now, so ambient does not rise by day; the hedgehog and the bat add the first count at night. This is a forecast, and the first pull request that adds a kind puts it in the generator's plan (`tools/src/fauna-spots.ts`) and measures it with `pnpm fauna:count`, in three numbers:

- the full frame and the phone screen with its ring, by day and at night, against the numbers in #964;
- whether `wild.awake_max` binds: it is 24 on develop and 32 in #964, which measured 44 animals in the wake range on the paths; the 22 new huntable and hostile spots raise that, and the cap then cuts animals in frame;
- the step's cost (`--time`: median 0.098 ms, worst 2.5 ms at 32 in #964, on the laptop) against the charter's 50 ms ceiling (VALLEY_CHARTER B3).

If the frame or the step goes past what #964 shows, the generator lays fewer spots of the kinds that raise it; the number of kinds does not change.

## 4. What this touches in the game

- **Quests.** One only: `core/the-south-bank` ("The wolf watches the open meadow", "A wolf walks that bank"). Its wolf is the map prop `core/bank-wolf` (a `hazard` with a `round` on the west bank, x 8 to 11, y 24 to 31), a stealth loop the player learns by its eyes (G47), and not the creature kind `core/wolf`, which has no spot. The moonreed grows at `core/moon-bank` (x 9 to 11, y 31 to 33). The Tangle's d1 grove starts at x 21, y 35: at least ten tiles east of the bank, and the other wolf props (`core/camp-wolf` at 28,18 and `core/ruins-wolf` at 36,25) are at least ten tiles north of it. So no new kind stands on the quest's route. The requirement for the generator, written here because `pnpm quests` does not check it (it checks pairs of task types, not spots): no spot of a new kind within 8 tiles of a hazard prop's round or of a quest step's node. A creature-wolf spot (the hostile question below, answer B) would put a second wolf beside the bank wolf the quest teaches as the one, and so goes to the quest-designer and the story-keeper first. No quest file changes here.
- **Lines a player reads.** None. A search of `content/` (core and extensions, outside the kit's pictures), `docs/design/STORY.md` and `docs/design/story/` finds none of the eight names, and an animal's name on a carcass is not the story (STORY.md S1 to S6 speak of the past and none of these does). The hedgehog and the bat at night say nothing about the past.
- **The tree.** Hunting (PROGRESSION 4.2: `track_read`, `harvest_yield`) is the school these kinds feed, and it is not built yet; their hides feed Leatherwork through the bridge node. No node is added or changed.

## 5. The art list (nothing is drawn here)

**Routes, from [DRAWERS.md](../art/DRAWERS.md).** The free Gemini route is `gemini-web`: Gemini's image tool in the owner's logged-in browser rig, one call at a time, 30 to 60 s a picture, reference images attached. It draws **pictures**, so it takes the eight stills. The `gemini` API is not on the free tier (DRAWERS, 21.10). Gemini draws no motion: the clip sheets are another route. The five small animals' clips were PixMiniMax, eight frames from the still (DECISIONS 2026-11-27), on the PixelLab account; which route and which account draw the 49 sheets of this list is the manager's to name, and nothing here is spent. The lane that draws counts its requests against what its brief allows.

**What was searched first (REUSE.md).** The live kit's creatures hold sparrow, crow, hare, roe, trout and wolf and none of the eight (`content/kit/core/creatures/`). `docs/design/VALLEY_INVENTORY.md` lists none of them. The drafts store (`tools/kit-gen/drafts.jsonl`) holds PixelLab drafts of a fox: a rotation of eight directions (`fox-rot-*`, 64 px), an eight-frame walk template and a v3 walk (`fox-walk-v3-east`, 88 px), and sixteen poses of a two-tailed fox (`two-tailed-fox-poses`); whether the plain one is a red fox or the elf wood's is for the art lane to open and judge. Wave 1 and wave 2 of `tools/kit-gen/pixellab/` ask for hedgehog, boar, dragonfly, duck and a cave bat among many animals in one sheet; nothing in the store is named for them. The open and free search (REUSE 4: OpenGameArt, Kenney, CC0 packs on itch.io) is the first step of the lane that draws, since the pictures must be at the game's angle and in the kit's ramps and an open asset is re-drawn or fitted, never pasted.

| Kind | Still | Clip sheets | Drawn height (NATURE 1; a person is 1) | Reuse candidate | Picture notes |
|---|---|---|---|---|---|
| Ground fowl | 1 | 6 | 0.25 (hare, cat, hen) | none; the hen of wave 1 is not in the store | Speckled hen, runs low, a flutter on the burst |
| Marsh duck | 1 | 6 | 0.25 | none | Mottled body, a long neck; the swim is the walk's own on water, not a seventh sheet |
| Red fox | 1 | 6 | 0.4 (dog, fox: 0.4 to 0.5) | the fox drafts above, a walk already; the wolf's drawn body for the stance and motion, never a recolour | A long brush tail, a pale chest |
| Wild boar | 1 | 6 | 0.5 (sheep, goat, pig) | none | Low head, a heavy front, pale tusks |
| Dust adder | 1 | 6 | a coil, about 0.1 (the fish row, 0.1 to 0.3) | none | A coil on a rock and a slither; a zigzag along the back |
| Dragonfly | 1 | 6 | about 0.1 (the bird row, 0.1 to 0.15) | none | Thin body, four clear wings; a hover is the idle |
| Hedgehog | 1 | 6, and a curl in the front view | about 0.15 | none | Spines; the ball is a clip beside the walk |
| Ruin bat | 1 | 6 | about 0.1 | none; the ash bat (BESTIARY_LANDS 3.2) is not drawn either, and one drawn bat serves both | Small dark wings, wings folded for the hang |

Eight stills and forty-nine clip sheets in all. Per kind, the pictures the game draws today for a valley animal (DECISIONS 2026-11-27): a still at the game's angle, and a walk and an idle clip on three views (left, front, back), eight 128 px frames each, the other side a mirror in game; names follow `content/kit/core/creatures/<animal>_{walk,idle}_{left,front,back}.png`. The dragonfly, the hedgehog and the bat are not in NATURE 1's table: their heights are set by eye here and judged by the art lane. Sizes are measured by `pnpm art:scale` and `fit_permille` (an image model fills its canvas: the five small animals came out about three times too large until fitted), never by eye. Every kind keeps its own colours inside the kit's ramps cap (4 to 24) and none is a recolour of another kind's picture. A reference picture of another species overpowers a tiny base (the hare came out a deer, DECISIONS 2026-11-27), so a still names its own animal. Anything an image model draws on the way is kept whole, with its layers, listed with what it shows, and never called rejected (the standing rule of 14.11).

The stills go first, in the order the owner picks (section 6, question d); each clip follows its still's route.

## 6. Open for the owner

**The hostile question.** The valley has one hostile animal declared (the wolf) and the target is two to three. Three answers, and what each costs:

- **A, recommended.** Keep the wolf rule (no spot of a danger-2 kind until the fight lands: G34, G35 and `tools/src/wild.ts`), and add the boar and the adder as defenders that only bluff, in the Tangle's grove. Costs: drawn art for two kinds (2 stills and 12 clip sheets); the two kinds pay nothing and cannot be taken until the fight, so they are a sight and a warning on the way, which a player reads and walks past; content entries only, with no quest, rule or kernel change. The count reads three declared, two on the map.
- **B.** Also lift the wolf rule, so the wolf may have spots in the valley. Costs: the rule is G34 and G35 (the demo's predator is a hazard, not an enemy), so the owner changes a rule and the fight must exist first, since a wolf at danger 2 hunts; `tools/src/wild.ts` loses its refusal; `core/the-south-bank` teaches the bank-wolf prop as the one wolf on one round, so a creature wolf beside it goes to the quest-designer and the story-keeper before any spot, and may need a new tell. Not recommended before the fight.
- **C.** Add no hostile animal until the fight lands. Costs: nothing now and no art spent, but the target of two to three is missed and the valley stays at one declared hostile animal with no spot; the boar and the adder wait with their art list for the same day.

Smaller questions, each with the default this page was written on:

- **(b) Do the hedgehog and the bat give the night life?** Default: yes, both harmless, night ambient only. A no drops them and the ambient count is four, still in range.
- **(c) The fox at tier 2.** Default: yes, so the fox pays above the hare. A no puts it at tier 1 and its goods drop to the hare's.
- **(d) The order of the art.** Default: the huntable first (ground fowl, marsh duck, red fox), since they raise the count the study found short; then the dragonfly, the hedgehog and the bat; the boar and the adder last, since they only bluff.

## Sources

[BESTIARY.md](BESTIARY.md), [BESTIARY_LANDS.md](BESTIARY_LANDS.md), [HUNTING.md](HUNTING.md) sections 2, 8, 11 and 12, [HUNT_FAMILIES.md](HUNT_FAMILIES.md), [CREATURE_BEHAVIOUR.md](CREATURE_BEHAVIOUR.md), [NATURE.md](NATURE.md) section 1, [GAME_RULES.md](GAME_RULES.md) G34, G35 and G47, [VALLEY_CHARTER.md](VALLEY_CHARTER.md) B3, the fauna study of 28.11.2026 (not kept in the repo), DECISIONS 2026-11-27 "The valley's five small animals", public #963 and #964.
