# Welcome Developers and Creators

Everything in Loomvale - every bush, recipe, quest, shop, and ruin - is an open JSON file in the game's repository. You build the world the same way the core team does: copy a template, tweak declarative fields, run `pnpm check`, and open a pull request. Once merged, the place in the valley shows its name when a player comes near, and its card (a press on it) says "Built by" and your name; your name stands in Menu > Credits too.

### Quick Start with AI

Copy and paste this prompt into your AI coding tool (Claude, Cursor, ChatGPT, Antigravity):

```text
I want to add a new content extension to Loomvale (a community-built 2D RPG).
Repository guidelines:
- Read docs/creators/README.md and templates/extension/.
- Place files in content/extensions/<my-handle>/ (resources, recipes, items, npcs, or quests).
- Validate all IDs start with <my-handle>/ and conform to schema/json/*.
- Values and prices are calculated automatically via relaxation solver (no hardcoded prices).
- Run `pnpm check` and ensure 0 errors.

Please help me create a new extension.
```

---

# Add a townsperson in 15 minutes

This guide walks through adding someone to the valley: a named character who stands in town with their own words for each time you meet them, and whose place's card carries your name. A fruit, a herb or a recipe is the smaller kind of first contribution (see [Smaller things](#smaller-things-a-fruit-a-herb-a-recipe); to add one thing to carry, go to [One item of your own](#one-item-of-your-own)); a townsperson is the one that makes the valley feel lived in.

## What you need

- A GitHub account.
- Node 24 (the version in `.nvmrc`; with nvm, `nvm install` in the checkout reads it; without nvm, install Node 24 from nodejs.org. CI runs Node 24, so check with it) and pnpm 10 (`npm install -g pnpm@10`).
- About 550 MB of download: the clone carries the game's whole history of art.
- No drawing skills. Your character wears one of the core's figures and you can swap in your own later (see [Your own art](#your-own-art-optional)).

## 1. Run the game on your machine (2 minutes)

Fork the repository on GitHub, then:

```bash
git clone https://github.com/<you>/loomvale
cd loomvale
git remote add upstream https://github.com/Bobikobi/loomvale
git fetch upstream
git switch -c feat/my-townsperson upstream/develop   # cloned the main repository itself? use origin/develop
pnpm install
pnpm dev
```

Open the address it prints. You are playing your own copy.

Your branch starts from `develop`, not from `main`. `main` is the default branch because it holds releases (a release is `develop` merged into `main`), and every pull request goes into `develop`: CI refuses any other base, and one aimed at `main` is asked to retarget.

## 2. Copy the template (1 minute)

Your handle is your GitHub name in lowercase: letters, digits, `-` and `_`, up to 39 characters. Copy the template into a folder with that name:

```bash
cp -r templates/extension content/extensions/<your-handle>
```

The template holds a townsperson (`npcs/wren.json`: Wren the mender) and three examples for later: a quest Wren gives (`quests/`), a fruit bush (`resources/`) and a windfall reaction (`reactions/`, see [A world that answers](#a-world-that-answers-reactions)). For a townsperson alone, delete `quests/`, `resources/`, `reactions/` and the template's `README.md`, and keep `npcs/wren.json`. You come back to the quest in [Your next step](#your-next-step).

In every file you keep, replace `your-handle` with your handle (`grep -rn your-handle content/extensions/<your-handle>` lists every place). Everything you add has an id that starts with it, so two creators can never clash.

## 3. Make it yours (7 minutes)

Rename `content/extensions/<your-handle>/npcs/wren.json` to your character's name (`mira.json`), and change the file's `id` to match (`<your-handle>/mira`). The fields worth changing:

- the top-level `title` (up to 40 characters, the character's name and what they do) and `description` (what a reviewer reads first).
- `npc.name` - the name above the dialogue box.
- `npc.sprite` - how they look. It points at a frame of the core art: `core/base-kit:chars/woman_idle_down` is a standing figure, and the other `*_idle_down` frames in `content/kit/core/chars/` are the same kind. `elder` and `trader` belong to Maru and Pell: leave those two to them.
- `npc.place.slot` - where they stand. It must be a slot of the kind `npc` that no one has filled. The template uses the currently free `core/trainers-stall` (in town, between Maru's house and the town fire). If you move them, ask the `slots` tool of the MCP server, or run `pnpm slots --free --kind npc`, for the current list. One extension per slot, so if another townsperson is already waiting for review there, yours competes with it and the vote decides ([CONTRIBUTING.md](../../CONTRIBUTING.md)). A shop is the core's: leave `shop` out.
- `npc.dialogue` - what they say: one list of boxes for each standing the player has with them, which grows as the player comes back.
  - `first`: the first time the player talks to them (at most three boxes).
  - `stranger`, `acquaintance`, `friend`: one box or two each, said as the player returns and the standing grows.

The words follow the valley's rules ("Dialogue and voice" in [GAME_RULES.md](../design/GAME_RULES.md); the check enforces what it can):

- A box holds 80 characters at most, about two lines on a phone. The check refuses a longer one.
- Every line does one job: it asks, gives a clue, shows who is talking, or lands a laugh. Plain words a child of eight reads, English only, and the valley's own names: the mist, the bells, the ruins, the hills, the grove.
- One voice. Two of your character's lines next to two of another's must be tellable apart with the names hidden. Decide how they talk, what they want and what they never say; put it in two sentences in your pull request, because the owner approves a new voice before the character speaks.
- The past has a speaker. The narrator never states the past, and neither does a bare line: a thing about how the valley was is said by someone, as their own memory or hearsay ("my gran said", "I heard"), so a reader can doubt it. Your character is that speaker. Wren's lines are an example: she says what her gran said and what she herself saw, and never what the bells "really" are. See [STORY.md](../design/STORY.md), rules S1 to S6.

- `items` - the file also holds one thing only your character gives, the mended cup that Wren's quest pays (see [Your next step](#your-next-step)). Keep it only with the quest: a townsperson alone deletes the block, because an item nothing gives gets a `!` line from the check. You never set its value: the game works it out, as for a fruit.

A townsperson has no price, stat or reward of their own. What they ask of the player is a quest (below).

## 4. Check it (1 minute)

```bash
pnpm check
```

Each problem names the file, the field and what to do about it. A line that starts with `x` is an error: fix those until none are left. A line that starts with `!` is a warning, and the last line counts yours apart from the core's, for example `129 files checked: 0 errors, 27 warnings (0 in content/extensions)`: read any warning under your `content/extensions/<your-handle>/` folder, and leave the core's. Mend those too: the tests CI runs on your pull request fail on most warnings under your own folders. It is done when the report says "0 errors" and "Everything passes" (a few summary lines print after them). `pnpm check --json` prints the same report for an AI tool to read.

## 5. See it in the game (3 minutes)

Add `content/extensions/<your-handle>/profile.json` (see [Your creator profile](#your-creator-profile); the check passes without it; with it the place's card and the Creators menu show your name). Stop the first `pnpm dev` with Ctrl-C and run it again (it bundles the content when it starts).

A new game starts far from town, and the mist hides everything the player has not opened yet. To meet your character at once, open the printed address with `?debug` on the end (for example `http://localhost:5173/?debug`), start a new game, press F12 for the browser console and paste this one line, with your handle and the character's file name in place of `<your-handle>/<name>`. It lifts the mist around their stall and stands you beside them, in this browser tab only; reloading the page undoes it:

```js
{ const g = window.__game, s = g.session, t = g.bundle.map.slots.find((x) => x.id === g.bundle.npcs['<your-handle>/<name>'].place.slot), p = g.bundle.pockets[s.state.player.pocket]; p.wake = { x: t.x, y: t.y }; p.pocket = p.pocket_grown = 8; s.pos = [t.x, t.y + 1]; s.state.player.at = [t.x, t.y + 1]; s.seeAt(); }
```

Press **Space** (the **A** button on a phone) next to them: "Talk to <name>" appears, and the first thing they say is your first `first` line. Talk again for the `stranger` line, and so on as the standing grows. Press their house and its card says "Built by" and your profile's name (your handle when you have no profile). To reach the town the way a player does, play the opening: fell a tree, cross the bridge, build the first fire and follow the road into town.

## 6. Open a pull request (1 minute)

Commit only your own folders (`content/extensions/<your-handle>/`, and `content/kit/<your-handle>/` when you added art), push your branch to your fork, and open a pull request with **`develop`** as its base (GitHub offers `main` first: change it). The first time, a bot asks you to sign the [contributor agreement](../../CLA.md) with one comment. The pull request template has many lines. A content pull request answers the ones below and deletes the others (Code review, Security review, 3D door, Ceiling, Fails on, Passes on, Kernel). A character's words are story text, so the answers differ from a fruit's:

- `Story review:` one line saying that every claim about the past in your character's lines has a speaker, and who it is. If your AI tool has the repository's story-keeper skill (`.claude/skills/story-keeper`), ask it to read your file and paste its verdict. "No story text changed" is refused for a character.
- `Quest review:` "no quest changed", until you add the quest below.
- `Source:` "no new picture" while you use the core's figures.
- `Player eye:` asked (a notice, not a failed check, for now) when you add a new prop or item picture: one line, `pass`, `fail - ...` or `unsure - ...`, from the repository's player-eye skill (`.claude/skills/player-eye`). It looks at your picture as a player would (does it read as what it is, does it fit beside the same kind of thing). Without the owner's API credit run `python3 tools/player-eye/review.py --print-prompt --image <your picture>.png --role "<name>=an item"` and answer the four questions yourself or with your own AI tool; "no new picture" while you add none.
- `Tree:` `none:` and why, for example "none: a townsperson with words, nothing a player can grow in changes".
- `Privacy review:` asked (a notice, not a failed check) when you add or change `profile.json`, because it puts a name on public pages. With the repository's privacy-keeper skill (`.claude/skills/privacy-keeper`), paste its verdict; without it, write `unsure - no privacy-keeper skill; profile.json holds the public name and signature I chose`. Delete the line if you added no profile.

Before you push, run `pnpm check`: for a pull request that changes only your own `content/` folders that is all your machine needs to run. The tests and the whole of `pnpm verify` run on the pull request by themselves; run one yourself only to find out why it is red. The pull request template lists what reviewers look at.

On a first pull request from a fork, waiting is normal: GitHub holds the workflow runs until a maintainer approves them, the agreement bot comments after the first run, and a preview of the game with your change is built only once a maintainer authorises it.

## Your next step

Read [the standards developers build against today](../STANDARDS.md) before moving from one content file into the fight, weapons, figures or maps.

Once the townsperson stands, the valley can start to need them. Each of these is a small pull request of its own, built on the files you have:

1. **A quest your townsperson gives.** Copy `templates/extension/quests/a-coin-for-the-road.json` into `content/extensions/<your-handle>/quests/`, replace `your-handle`, and set `quest.giver` to your character (`<your-handle>/<name>`; the template already names Wren). It sends the player to dig an old coin out of the gate rubble (a `find` step: the journal shows a clue, never a count), and pays one mended cup, the item defined in the character's file. Rewrite `summary` and `clue` in your character's voice. A reward must give the player something new to do: an item, a recipe or a place opened. Gold and reputation alone fail the check. The check may also warn that your quest's `type` can be open together with a core quest of the same type (G17): choose another of the fourteen kinds in [GAME_RULES.md](../design/GAME_RULES.md) if it does. Step kinds that exist today: `bring`, `make`, `find`, `riddle`, `visit`, `restore`, `build` and `tend`. The quest brings a `Quest review:` into your pull request (the quest-designer skill, `.claude/skills/quest-designer`).
2. **Words that follow the world.** The character's file also takes `remarks` (a line that appears once a quest is done, a place restored or a thing owned) and `topics` (a question the player can ask, which gives a clue). Add one remark that notices your quest being done: coming back should pay. Both sit inside `npc`, beside `dialogue`:

   ```json
   "remarks": [
     {
       "when": { "done": ["<your-handle>/a-coin-for-the-road"] },
       "say": ["A coin, after all that rubble. My gran would have laughed."],
       "priority": 1
     }
   ],
   "topics": [
     {
       "ask": "About your gran",
       "lines": ["My gran mended cups. She said a cup remembers who held it."]
     }
   ]
   ```

   A remark has `when` and `say` (two boxes at most); `priority` decides which is said first when several hold. A topic has `ask` (40 characters at most) and `lines` (six boxes at most), and takes a `when` of its own if it should open later. `when` takes `done`, `active`, `not_done`, `restored`, `built`, `has`, `visited`, `race`, `time` and `day_min`. The core's `content/core/npcs/trader.json` shows both at work.
3. **A tree, a plant or a herb for the valley.** A resource with `node.tool: "axe"` is a tree; it needs a free resource slot (see [Smaller things](#smaller-things-a-fruit-a-herb-a-recipe) and the `slots` tool).
4. **A camp part.** A thing a player builds at their camp, with the inputs it takes ([A camp part and its upgrade](#a-camp-part-and-its-upgrade)).
5. **Your own art** for the character: [Your own art](#your-own-art-optional).

Not yet possible today: a new place on the map, a new ruin to restore (every restore slot is taken), a new resource (every resource slot is taken), anything that needs the core map. For another townsperson, ask the `slots` tool for the current free npc slots. If your idea needs a core slot, open a "Request for the valley" issue: the community votes it into an open call, and the core team adds the slot.

## Smaller things: a fruit, a herb, a recipe

### One item of your own

An item made by a recipe needs no slot on the map, so you can add one today. Do step 1 above, then make the folder (no template to copy):

```bash
mkdir -p content/extensions/<your-handle>/recipes
```

Save this as `content/extensions/<your-handle>/recipes/reed-whistle.json`, with your handle in place of `<your-handle>`. Change the names, the words and the two inputs to make it yours:

```json
{
  "$schema": "../../../../schema/json/recipe.schema.json",
  "format": 1,
  "type": "recipe",
  "id": "<your-handle>/reed-whistle",
  "title": "Reed whistle",
  "creator": "<your-handle>",
  "items": [
    {
      "id": "<your-handle>/reed-whistle",
      "name": "Reed whistle",
      "description": "One clear note, for calling across the water.",
      "kind": "material",
      "rarity": "common",
      "class": "fibre",
      "tier": 1,
      "sprite": "core/base-kit:items/reed",
      "weight": 1
    }
  ],
  "recipe": {
    "station": "workshop",
    "active_ms": 4000,
    "level": 1,
    "inputs": [{ "item": "core/reed-cord", "qty": 1 }, { "item": "core/branch", "qty": 1 }],
    "outputs": [{ "item": "<your-handle>/reed-whistle", "qty": 1, "share_pct": 100 }],
    "known": "start"
  }
}
```

The item ids you can ask for are in the files of `content/core/`. Keep the recipe: an item that no recipe, node, find, quest or shop gives gets a `!` line from the check, because no player can ever hold it, and the tests on your pull request fail on it.

Run `pnpm check`. It passes with the core's reed picture, and a warning says that the whistle still shows another item's picture. For your own picture, on a clear or plain background:

```bash
pnpm kit:import my-whistle.png content/kit/<your-handle>/items/reed-whistle.png 64 64
```

A picture you drew at 64x64 needs no enlarging: the importer keeps it pixel for pixel, and takes a plain background off. A larger picture, from an AI tool or enlarged, is brought down to the grid; put it on a plain white or magenta background, as a dark edge on a clear one can be lost. The importer prints what it took yours for when that was not certain; `--blocks=1` says it is drawn at its own size, `--blocks=8` that it is enlarged and each of its blocks is 8 pixels wide.

Write `content/kit/<your-handle>/kit.json` as in [Your own art](#your-own-art-optional), with the sprite named `items/reed-whistle`, your own `title`, and in `ai_tools` only the AI tools you used (leave the line out if none). Set the item's `sprite` to `<your-handle>/kit:items/reed-whistle`.

Every drawing also says what it sounds like, in `content/kit/<your-handle>/sounds.json` ([SOUNDS.md](SOUNDS.md)). This one is ready to use:

```json
{
  "$schema": "../../../schema/json/sounds.schema.json",
  "format": 1,
  "type": "sounds",
  "id": "<your-handle>/sounds",
  "title": "What the whistle sounds like",
  "creator": "<your-handle>",
  "sounds": { "items/reed-whistle": { "acted": "sfx:pickup", "falls": "sfx:drop" } }
}
```

Then paint the dark edge every sprite wears, and check again:

```bash
pnpm kit:ink content/kit/<your-handle>
pnpm check
```

To see it, run `pnpm dev` again, open the address with `?debug` on the end, start a new game, press F12 for the browser console and paste this line. It puts one in your bag in your local game (a new game clears it). Take a step, then press **I**:

```js
{ const s = window.__game.session; s.state.player.bag['<your-handle>/reed-whistle'] = 1; delete s.state.player.layout; }
```

Open the pull request as in step 6. Its lines for this item read: `Quest review: no quest changed`, `Story review: no story text changed` (a recipe file is not story text), `Source:` where your picture came from and `Player eye:` your verdict (with the core's picture, both read `no new picture`), and `Tree: none: one more recipe, nothing new a player can grow in`.

### A fruit bush

A fruit bush is the smallest useful resource, but every resource slot is filled today. The file below is a starting point for the next resource open call, not a pull request that can pass now. When the `slots` tool lists a free resource slot, follow steps 1, 2, 4, 5 and 6 above; in step 2 keep `resources/wild-plums.json`, delete `npcs/`, `quests/` and `reactions/`, and replace its old slot as well as its handle. The pull request then reads "no quest changed", "no story text changed" and "no new picture".

### The fruit file

Open `content/extensions/<your-handle>/resources/wild-plums.json`. Rename the file and the ids if you grow something else: the file name, the file's `id`, `items[0].id` and `node.output` all name the fruit, so change them together. The picture fields (`sprite`, `sprite_empty`, and `items[0].sprite`) point at core art; leave them as they are, and draw your own later (see [Your own art](#your-own-art-optional)). The fields worth changing:

- the top-level `title` and `description` - what the journal says about the bush.

- `items[0].name` and `items[0].description` - what the player reads.
- `items[0].class`, `family` and `tier` - what the fruit is: `plant`, family `plum`, tier 1. See [Classes and tiers](#classes-and-tiers).
- `items[0].weight` - how heavy one is, a whole number from 0 to 20. Most things weigh 1; a log or a stone 3; a herb or a coin 0. The load sets the player's pace.
- `items[0].size` - optional, the cells one unit takes in the bag grid, `[columns, rows]`, **2 x 2 when left out**. The cells are small ones: since 19.12.2026 (kernel 0.53.0, DECISIONS 2026-12-19) the bare bag is 8 x 6, twice as fine as before in each direction, so every size written before that date reads a quarter of the room it meant: a 1 x 1 coin or key became 2 x 2, and a 1 x 2 log became 2 x 4. Read it as: a coin, a key, a trinket 1 x 1; a strip or a flat piece 2 x 1 or 1 x 2; most small things 2 x 2 (leave it out; for now the check also warns on `[1, 1]` in an extension, so leave a trinket at 2 x 2 too); a small tool or a log 2 x 4; a long tool 2 x 6; a garment or a bag 4 x 4. A thing that fits in 2 x 2 stacks, ten to a footprint; a larger one does not. No larger than 8 x 6, the bare bag.
- `food.satiety` - how much one fruit fills, 1 to 100. A redberry gives 4, a cooked berry mash 15.
- `node.yield` - units the node gives before it is out, 1 to 20. One unit comes each work interval, and the node's `active_ms` is shared out among them, so a node worked to its end takes `active_ms`.
- `node.active_ms` - how long the whole node takes to work to its end, from 1000 to 15000 ms (each unit takes its share). A better tool, a higher level and agility shorten it.
- `node.respawn_ms` - how long before the same bush gives again. Waiting is never paid.
- `node.count` - how many bushes grow in the slot, 1 to 12. Two copies of one drawing knee high or taller may not stand within 11.5 tiles of each other (`pnpm check` refuses the pair), and the copies the core already placed count too. So a bush or a tree has a count of 1, or as many drawings as its count (`sprite_more` below), and none that already stands near: the template's 4 `bush_berry` need both changed. Herbs, small flowers, mushrooms, tall grass and reeds are free.
- `node.find` - optional, a rare find beside what the node surely gives: `{ "item": id, "chance_bp": 150, "share_pct": 8 }`. After each unit the game rolls for it, and the unit is never taken away. `chance_bp` is in basis points (100 is one in a hundred), at most the `find_chance_max_bp` param; `share_pct` is the part of the unit's cost the find carries in the value table. `pnpm check` refuses a find above the node's tier, one that a quest, recipe or camp part cannot do without, a recipe's page, wood on a node that is not felled, and one that raises the chance of finds.
- `node.hours` - optional. `[18, 6]` makes a fruit that only ripens at night.
- `node.tool` - optional: without it the node is picked by hand. `axe` or `rod`: the tool the player must carry to gather it. With `axe` the node is a tree: gathering it is felling, which trains Woodcutting (`core/woodcutting`) instead of Foraging, and `node.level` is the Woodcutting level it asks for. Wood comes only this way: the check refuses an item of class `wood` from any other node, and from a dig spot. With `rod` the node is a fishing spot: gathering it is fishing, which trains Fishing (`core/fishing`), and `node.level` is the Fishing level it asks for. A `pick`, a `hammer` or a `trowel` on a node also needs `node.work: "mine"`, or the check refuses it; and every tool a node asks for must be one a shop sells or a start-known recipe makes at tier 1, so no race is locked out of it.
- `node.work` - optional, `"mine"`: it is mined, broken with blows that run by themselves after one press, as a tree is felled. It trains Digging (`core/digging`), and `node.level` is the Digging level it asks for. With no `tool` bare hands mine, and a pick or a hammer in the bag makes it faster and wears a little each time; with a `pick`, `hammer` or `trowel` that tool is required. The river stones are mined.
- `node.game` - retired: no minigame is played and no timing is read (every work is a click and a repeating animation, one unit each work interval). Still accepted, and ignored, so an older file loads. A node fished with `rod` shows the cast, the wait and the reel.
- `node.solid` - optional. `true` keeps the tile blocked ready or not, as a tree does: the stump stays in the way until the tree is grown again. Left out, the player walks through it.
- `node.sprite_more` - optional, up to 7 more drawings of the same thing, beside `sprite`, which stays the first of them. Each place wears one of them, picked by its tile and kept away from its copies, the same for every player. A new drawing needs only its picture in a kit and its name in this list: on the painted land it takes the size and the colours of `sprite`, and in the 3D game its model. Draw it on a sheet of the same scale, with its light from the same side: a mirrored copy is not a second drawing (its light falls on the wrong side). The check refuses a picture no kit has, one named twice, and one that is already the look of something else.
- `node.sprite_empty_more` - optional, the gathered picture of each further drawing: one for every entry of `sprite_more`, in the same order, so a leaning tree still leans when it is picked. `sprite_empty` stays the one of `sprite`, and one picture may serve several drawings. Each takes the size and the colours of `sprite_empty` on the painted land, and where that land paints its own picture of `sprite_empty` (the empty berry bush), it shows that one instead. Left out, every drawing shows `sprite_empty` when it is gathered. The check refuses a list of another length, a picture no kit has, and one that is already the look of something else.
- `node.growth` - optional, up to 3 sprites between `sprite_empty` and `sprite`. While the node grows back, the game shows them one after the other by how much of `respawn_ms` has passed, so a felled oak goes stump, sapling, young tree, oak. Needs a `sprite_empty`.
- `node.place.water` - optional. `true` puts the node on the slot's water tiles beside the bank, for a fishing spot; the slot needs water in it. Left out, a node stands on the ground.
- `node.place.slot` - where it grows. The template still names `core/west-glade`, now filled by glade figs; replace it with the resource slot named by the open call. One extension per slot, and the `slots` tool of the MCP server (below) is the current list.

You never set a price. The game works out every item's value from the effort it takes to get, and the trader pays from that. A rarer, slower fruit is worth more on its own. The trader pays a share of the value: 75 percent for a thing someone made, an item whose value comes from a recipe (`k_craft_permille`), and 50 percent for anything else (`k_permille`). The shop charges at least the full value.

## Classes and tiers

Every item names a `class` and a `tier`, so recipes can ask for a kind of material instead of one item, and the world can grow new materials without rewriting old recipes.

- `class` - one of the base classes: `plant` (leaves, herbs, berries, fruit, roots, mushrooms), `wood`, `fibre` (reeds, grass, thread, cloth), `stone`, `clay` (clay, sand, pottery, brick), `mineral` (crystals, gems, salt, ore), `metal`, `animal` (feathers, wool, hide, bone), `meal` (cooked food), `tool`, `garment`, `jewelry`, `relic` (old things from the ruins). Metal waits for its discovery: until the world finds it, the check refuses metal items.
- A class of your own sits under one base class. Declare it in `classes` at the top level of any of your files, next to `items`: `"classes": [{ "id": "<your-handle>/stone-fruit", "name": "Stone fruit", "base": "plant" }]`. Every rule for the base class holds for it, and a recipe that asks for `plant` takes it too.
- `family` and `tags` - optional open words: `"family": "plum"`, `"tags": ["sweet", "night"]`.
- `tier` - how advanced it is, from 1; a first material is tier 1, and a tool has the tier of its `tool`. The world has opened tiers 1 to 3 (`open_tiers` in the params). The tier is a different ladder from the rarity: the rarity says how often a thing appears, the tier how far up it is.

Players read these words too. The item detail shows the class, the family and the tier, for example "Plant (plum), tier 1"; the journal lists items under a heading per class, with a row per family; and a recipe shows the class and tier of what it makes. A base class shows as its word and a class of your own by its `name`, so name a family in a word a player would use.

Recipes climb one tier at a time. A recipe's tier is the highest tier among its outputs, and:

- no output is more than one tier above the highest tier among the inputs;
- its `level` sits inside the tier's band: tier 1 from level 1 to 2, tier 2 from 3 to 5, tier 3 from 6 (`tier_min_level` in the params);
- a camp part provides its station at that tier or higher;
- the profession that gates it is the one named in `profession`, or else the one that works its station (cooking works the fire).

From tier 3 up, a thing comes only from a gated source: a node that needs the tier's level or respawns in 5 minutes or more, a dig spot, a quest reward or a recipe. No shop sells it. From tier 2 up, no shop sells a tool, a weapon or ammunition either: a better one is made, found or earned.

### Recipe templates

A template asks for a class instead of an item. The check turns it into one recipe for every item that fits, so a herb added next month works in this recipe without anyone writing it again:

```json
{
  "format": 1,
  "type": "template",
  "id": "<your-handle>/dried-herbs",
  "title": "Dried herbs",
  "creator": "<your-handle>",
  "template": {
    "station": "fire",
    "active_ms": 4000,
    "level": 1,
    "inputs": [{ "class": "plant", "family": "herb", "min_tier": 1, "qty": 2 }],
    "outputs": [{ "item": "<your-handle>/dried-herbs", "qty": 1, "share_pct": 100 }]
  }
}
```

Each recipe it makes is named after the template and the items it took, for example "Dried herbs (Sunleaf)", with the id `<template id>+<item id>` (one item id per class input), and every player knows it from the start. A template that fits more than `template_max_recipes` combinations (12 today) makes none, and the check says so: name a family, a narrower class or a higher `min_tier`. Because the check runs on the whole world, a new item from another creator can push a broad template over the limit, so keep templates narrow.

## Crafting, step by step

Start from the core file that comes closest and copy it into your folder. Set `creator` to your handle and start the file's own ids with it; the items it asks for keep their ids. Run `pnpm check` after each step: it names the field to fix.

### A material

A material you gather comes from a resource, like the fruit above. `content/core/resources/reed-bank.json` is one: a reed of class `fibre` at tier 1, up to two a pick, from three clumps in the meadow.

- `kind` is `material`. Give it a `class`, a `tier` and, if you like, a `family` (see [Classes and tiers](#classes-and-tiers)).
- A first material is tier 1. From tier 3 up, its node asks for the tier's level in `node.level` (6 today) or comes back after `node.respawn_ms` of 300000 (5 minutes) or more.
- You never set its value. The game works it out from the effort, as for the fruit.

### A recipe

`content/core/recipes/stone-blade.json` makes a stone blade from two stone flakes and a branch at the workshop. A recipe file holds the new item in `items` and the recipe in `recipe`:

- `station` - `fire` (cooking) or `workshop` (handcraft). The profession that works the station gates the recipe and is trained by it; name another craft profession in `profession` only if you need one.
- `inputs` (1 to 6) and `outputs` (1 to 4); the outputs' `share_pct` adds up to 100.
- The tier climbs one step at most: the blade may be tier 2 because its flakes are tier 1. A tier 3 output needs a tier 2 input.
- `level` sits in the band of the recipe's tier (`tier_min_level` in the params, `[1, 3, 6]` today): tier 1 at level 1 or 2, tier 2 from 3 to 5, tier 3 from 6. The blade asks for handcraft level 3. The level is where the recipe has its own chance, not a wall: a player below it may still try.
- The station has to reach the tier: a tier 2 recipe needs a camp part that provides its station at tier 2 or higher. At the workshop that is the workbench (see [A camp part and its upgrade](#a-camp-part-and-its-upgrade)).
- `known` - `start` if every player knows it, `found` if a dig or a quest teaches it. A `found` recipe needs a teacher: a found scrap's `unlocks` or a quest reward's `recipes` names it.
- `active_ms` - how long one try takes, 1000 to 15000 ms.
- `family` - optional: the craft family inside the profession, one the profession declares in its `families` (handcraft: `wear`, `tools`; `arms` when the weapons open), named by use (docs/design/SKILL_FAMILIES.md). A skill-tree node with the same `family` helps only these recipes.
- `gate` - optional, `"combat"`: the recipe waits for the fight to open. Nobody knows it and nothing teaches it until then, and it must be `known: "start"`; a player learns it the day the gate opens. For a chain whose first input only a hunt or a fight gives.
- A worn output never weighs more than its inputs together.

From tier 2 a try can miss. At its own level a tier 2 recipe succeeds 80 times in 100 and a tier 3 recipe 65 (`craft_chance_bp`), and each level above the recipe's adds 5 percent to the chance (`craft_level_step_bp`). Each level below takes the same step off, down to nothing, so a tier 1 recipe tried below its level can miss too, and a try at nothing still runs and misses. The game never shows a chance, a word for the difficulty or the level a recipe wants: players learn it by trying. A miss makes nothing and keeps half of each input, rounded down; when that would keep nothing, one unit of the most valuable input comes back. `miss.keep_pct` sets another share, up to 90 percent.

The check then asks one thing more: a try never loses value on average. Take the chance at the recipe's own level, before luck. The chance of a success times the value of the outputs, plus the chance of a miss times the value a miss keeps, has to reach the value of the inputs. When a miss keeps half the inputs' value, the recipe's own work has to be worth about 12.5 percent of its inputs at tier 2 and about 27 percent at tier 3. Rounding down keeps less (one unit of an input keeps none of it), and the bar climbs toward 25 and 54 percent: the core's stone trowel, which keeps one branch on a miss, needs its work to be worth about 52 percent of its inputs. If the check refuses, give the recipe more time or fewer inputs.

### A template

`content/core/templates/dye-cord.json` is the core's template: two berries of one kind, tier 1 or higher, and a reed cord make a dyed cord at the workshop. Today it makes two recipes, one with bellberries and one with redberries, and a berry you add makes another. Every recipe it makes follows the rules above. The fields are in [Recipe templates](#recipe-templates).

### A worn item

`content/core/recipes/reed-hat.json` makes a hat you wear while you gather. An item you wear has `wear`:

- `wear.slot` - `head`, `top`, `legs`, `outfit` (the top and the legs at once), `feet`, `hands` (gloves), `jewelry` (two places), `hand` or `back`. A piece of class `garment` goes on the head, top, legs, outfit, feet, hands or back, a piece of class `jewelry` in a jewelry place, and the hand holds a tool.
- `wear.grid`, `wear.load_bonus` - a bag on the back: its grid in cells, `[columns, rows]` (no bag gives 4 x 3, a satchel 6 x 4, a frame pack 6 x 6), and for a frame bag how much it adds to the weight limit. Only a work piece on the back has them.
- `wear.effects` - one or two small bonuses from a closed list: `gather_speed_pct`, `dig_speed_pct`, `craft_speed_pct`, `craft_chance_pct` and `rare_find_pct`. Each is a percent, each effect once, at most the cap of the item's tier (`wear_effect_max_pct`, `[5, 8, 12]` today: 5 at tier 1, 8 at tier 2, 12 at tier 3). The reed hat is tier 2 and gives 5.
- `wear.set` - optional: an id of your own that two or more of your pieces name, and that fits on the character at once (one piece per place, two jewelry pieces at most). Declare the same id in a `sets/` row with the one worn `effect` and whole-number `value` that wearing every piece adds. The pieces' values plus that bonus cannot exceed the per-piece tier cap. The reed hat and reed sandals make `core/reed-walker`; its row adds 2 gathering points.
- `wear.look` - a look shows and counts for nothing: no effects and no set.
- `wear.req` - optional: a profession and the level of the piece's tier (`wear_req_level`: 1, 6, 11, 16, 21), and base attributes; nothing reads it yet. Once read, below it the piece counts up to what a piece one tier above the wearer's own gives (PROGRESSION 5.6). A look has none.
- `bind` - on the item: `none` for everything found or made; only a look binds, and power is never bound (EQUIPMENT 3.6).
- A `weapon` block, worn attributes (`wear.attrs`) and a garment trait (`wear.trait`) are in the schema and refused for now: each waits for what reads it.

Worn items are work clothes. They help the work and never protect you from a hazard; no effect on the list does that. A worn item stays in your bag and comes off when it leaves. It takes no cell while worn, and neither do two tools: the one in the hand (worn there, or else one from the bag) and one at the belt; every other tool takes its cells, and the weight of all of them still counts. Things of one cell share it, up to `place_stack` (ten) to a cell; a thing larger than one cell never stacks. The bag is a grid: a gain goes to the first free spot, rows top to bottom and cells left to right, and a thing with no spot of its size is refused.

### A tool

`content/core/recipes/flint-trowel.json` makes a trowel that wears out, and `stone-trowel.json` one that lasts. A tool is an item of kind `tool` and class `tool`, with `tool`:

- `tool.kind` - `trowel`, `axe` or `rod`, the kinds the world uses today; `fishing-rod.json` makes the rod. A `torch` does no work: give it `wear` with the slot `hand`; it is lit at a burning fire, thrown while it burns, and burns where it fell for `torch.burn_ms` (`content/core/params.json`). `torch.json` makes the core's.
- `tool.tier` - the same as the item's `tier`. A better tool works faster (`tool_speed_permille` in the core params: nothing at tier 1, then 300 and 500 permille), and the best tool of its kind in your bag does the work. A pick or a hammer on a stone that bare hands also break adds 150, 300 and 500 (`helper_speed_permille`). The game shows a tool's pace in seconds, counted for the player who reads it.
- `tool.uses` - optional: the tool breaks after this many uses. Leave it out and the tool lasts. The core's tier 2 tools wear out and its tier 3 tools last.

The trader buys a made tool for its share of the value. A tool you have been using sells last: only when you sell every unit you hold does it pay just for the share of its uses left. A lasting tool always sells in full. The shop's trowel and axe have no value, and the trader never buys them back.

### A camp part and its upgrade

`content/core/camp/workbench.json` is the workshop's second step. A camp file names:

- `slot` - its place in the camp: `fire`, `storage`, `workshop` or `shelf`. One part stands in a slot at a time.
- `provides` and `tier` - the station it works (`fire` or `workshop`) and at which tier, 1 when left out. A recipe runs at a built part that provides its station at the recipe's tier or higher; when two do, the one you stand next to does the craft.
- `inputs` and `active_ms` - what building it takes; `bag_rows` - optional extra rows in the bag grid.
- `upgrades` - optional: the part it is built over. That part has to stand first, and the new one replaces it. An upgrade stays in the same slot, provides the same station, and keeps at least the tier and the bag rows of the part it replaces.

The core's workshop climbs that way: the work stone (tier 1, four stones), the workbench over it (tier 2) and the workshop over the workbench (tier 3).

## Your creator profile

Add `content/extensions/<your-handle>/profile.json` so a place's card ("Built by <name>") and the Creators menu can introduce you. The profile has:

- `name` - how the game names you.
- `role` - optional short text under your name, such as "World builder".
- `signature.text` - your mark in the Creators menu, up to 24 characters.
- `signature.style` - `carved`, `painted`, `ink`, `gold` or `moss`.
- `signature.glyph` - optional: `none`, `leaf`, `star`, `sun`, `flower`, `key` or `wave`.

```json
{
  "$schema": "../../../schema/json/creator.schema.json",
  "format": 1,
  "type": "creator",
  "id": "<your-handle>/profile",
  "title": "Your name",
  "creator": "<your-handle>",
  "profile": {
    "name": "Your name",
    "role": "World builder",
    "signature": { "text": "Your mark", "style": "painted", "glyph": "leaf" }
  }
}
```

## Creator points and hours

The Creators menu shows points, records and commits for accepted content (`.github/points.json` holds the weights). `content/board.json` is rebuilt from the repository's Git history by each release, so your points appear with the first release after your pull request lands. Leave the file alone: CI refuses a pull request that changes it to anything but what the merged history gives.

## Your own art (optional)

Sprites live in a kit: `content/kit/<your-handle>/kit.json` plus PNG files next to it. What each drawing sounds like goes in `sounds.json` beside it ([SOUNDS.md](SOUNDS.md)): `pnpm check` asks.

- Two grids. A new sprite is drawn at 64 art pixels per tile and says `"density": 4` in its kit entry: items and tiles 64x64, character frames 128x128 (the animation tool's frame, from `tools/anim/anim.json`), props up to 384x384 (six tiles a side). The 16 pixel grid (no `density`, or `"density": 1`: items and tiles 16x16, character frames 16x24, props up to 64x64) is closed to new art: the whole game is drawn rich (DECISIONS.md, 2026-10-23), `pnpm check` refuses a new sprite on it, and only the core kit's sprites still waiting for their redraw keep it, by name in `tools/src/kit/rich.ts`. A size that belongs to the other grid is an error: a 64x64 tile with no `density: 4` is refused, and the message says so.
- Character work poses have two frames, tool raised, then tool down: 128x128 at density 4, 32x32 at density 1.
- A clip of a figure (a `chars/` sprite at density 4 with a `clip`) may have a cell of its own, cut close round the drawing: both sides even, 128 at most, the `anchor` on the middle column, and one clear pixel all round in every frame. The game reads where she stands from the first frame, so the soles may be on any row, and a gait begins on the frame that stands lowest. A sheet that takes the torch (stand, hit, jog, slow walk) keeps 128x128 until the torch's pieces are drawn for its cell. A walk sheet (`stride`) and a still keep 128x128.
- A picture that is a light says so in its kit entry: `"emitters": [{ "row": "lamp", "at": [32, 39], "foot": 192 }]` puts a lamp in the night pool wherever the sprite stands (`at` is the light on the glass and `foot` the row its pool falls on, in pixels of the frame). Where a prop's own pixels glow (a flame, a lit glass, drawn in the core `fire` ramp), `pnpm kit:emissive <sprite name>` writes the mask `<name>_e.png` beside it. A piece with a mask keeps its own colours at night as a whole, so give one to a thing that is a light (a lamp, a flame), not to a house with one lit window.
- A generated sprite may name where it came from: `"source": {"spec": "tools/kit-gen/<spec>.json", "manifest": "<path>/manifest.jsonl:<line>"}`.
- Only the 32 colors of the core palette, and every pixel fully clear or fully solid.
- Every sprite at density 4, except ground tiles and animals, wears a one-pixel edge of the ink colour `#1b1a2e`. `pnpm kit:ink content/kit/<your-handle>` paints it onto your own sprites; always name your folder: with none it stops and changes nothing. In the game a prop or an item wears that edge as one thin line of its own colour; `pnpm bundle` makes it and your file is not touched, so draw the ink line as before, one pixel wide.
- How the world looks (grounds, light and shadow, height): [docs/design/STYLE.md](../design/STYLE.md). Never draw a shadow into a sprite; the game casts it.
- AI images are welcome. Run any image through the importer and it snaps to the grid and the palette: `pnpm kit:import my-plum.png content/kit/<your-handle>/items/plum.png 64 64`.
- Frames, sheets and a prompt-to-sprite path: the `um` tool of universal-modder (free sprite commands; the drawing recipes on your own fal.ai key). The recipe and its limits: [docs/design/ASSET_PATH.md](../design/ASSET_PATH.md) section 2. List it in `ai_tools` like any other tool.

A kit file looks like this:

```json
{
  "format": 1,
  "type": "kit",
  "id": "<your-handle>/kit",
  "title": "Plum art",
  "creator": "<your-handle>",
  "ai_tools": ["Nano Banana (Gemini)"],
  "kit": { "sprites": { "items/plum": { "file": "items/plum.png", "w": 64, "h": 64, "density": 4 } } }
}
```

Then point your item at it: `"sprite": "<your-handle>/kit:items/plum"`.

## Tools and the first morning

A tool is an item with a `tool` block: its `kind` (`trowel`, `axe`, `staff`, `hammer`, `pick`, `rod` or `torch`), a `tier` and the `uses` it has before it wears out. Tools have no value of their own, so a shop prices them: Pell sells the trowel, the axe and the staff. A staff asks for no work: it is worn in the hand for what its `wear` block helps. A hammer and a pick are worn the same way, and in the bag they also break a mined node (`node.work`) faster; a mined node may also require one (`node.tool` with `node.work: "mine"`), but a dig spot never does.

A new game starts with two things. The player chooses a race; the world's seed draws the wake pocket, the same draw for every race. Every character meets the others at the bridge and the first fire.

A wake pocket (`"type": "pocket"`, core only) is one of the places a new game wakes in:

- `wake`: `{ "x", "y" }`, the tile the character wakes on.
- `pocket`, `pocket_grown`: tiles of the mist's clear pocket around the wake tile (left out: 5), and once the pocket's first task is done (left out: 7, never less than `pocket`). The kernel ignores them; the client draws the mist from them.
- `intro`: one to four lines the narrator says as the character wakes.
- `ground`: one to three `{ "item", "qty" }` stacks that lie on the ground by the wake tile, tier 1 only. They are never in the bag at the start: each is the one find of a spot of the pocket's own, picked up by hand.
- A quest with `"pocket": "<id>"` is offered to a character who woke there only: the pocket's own first task. A task with no giver is handed to nobody, so what it asked for stays in the bag.
- A dig spot with `"pocket": "<id>"` is that pocket's own spot: only a character who woke there sees it and digs it, once, and it always gives its one find. Leave out the spot's `tool` and the find is picked up by hand, and the character's senses lead to it with a trail of glints.

### A race

A race (`"type": "race"`) is chosen at the title. It is a fixed profile, never a gate: a quest step, a requirement, a dig spot, a restore, a shop, a recipe or a node never names a race. A line may differ by race (`when.race` on a remark, a topic or a quest's `talk.variants`); the steps and the reward stay the same.

- `name`, `about`: the name and one or two present-tense sentences for the title card.
- `attributes`: six numbers from 0 to 5, `might`, `senses`, `agility`, `luck`, `stamina` and `spirit`, that add up to 7. There are no free points at the title. (`might` was called `carry` before; an old save reads its `carry` as `might`.)
- `home`: the race's two home attributes, each at 1 or more.
- `grades`: how each world takes the race, `weak`, `normal` or `strong`. A world left out is `normal`; the valley is neutral to every race. Where the world under the player is strong, each home attribute rises by one; where it is weak, each drops by one, never below 0. Home is always `strong`. The core names four worlds: `valley`, `north`, `south` and `city`; a map or a region of it names its `world`.
- `outfit`: up to three `{ "item", "qty" }` stacks put in the bag and worn on the first morning, one per place, tier 1, never a weapon and never a tool a wake pocket lays on its ground.
- `body`: optional, one fact about the race's body with one or two effects from a closed list: `rest_mend_permille` (what a rest by a fire mends, against 1000), `food_fill_permille` (what food fills, against 1000), `pace_load_permille` (how heavy the load counts for pace, against 1000) and `bag_columns` (columns added to any bag's grid). Each effect once.
- `sprite`, `sprite_alt`: the figure the race is drawn with, and an optional second look.

The check keeps the starts fair over every pair of a race and a wake pocket. Every pocket gives an axe before the first fire, on its ground or on a spot of its own, because the first fire is built from a felled oak; a shop sells an axe, so a worn-out one can be bought again; and the opening never asks for more logs than the oaks of a new valley give. Every race's attributes add up to 7. The race's outfit with the pocket's own finds is worth about the same for every pair (within 25 percent of the poorest), and every pair reaches the bridge with its axe in about the same time (within 50 percent of the fastest). A pocket's own spot gives one find at 100 percent, needs only a tool the pocket's ground lays, and lies within the senses of the race with the fewest on the road to the bridge, on a tile where x + y is even.

## A world that answers: reactions

A reaction is a rule the world follows, written as data ([REACTIONS.md](../design/REACTIONS.md)). It hangs on one kind of thing, holds while every condition it names holds, and does one thing. The kernel reads it and never runs it, so nothing changes while nobody looks, and a replay gives the same world. `content/core/reactions/` holds the core's five, and `templates/extension/reactions/` drops a plum beside a full bush, on its west side (`at: "left"`).

- `on` - what it hangs on: `{ "resource": "<id>" }` or `{ "treasure": "<id>" }`, either one `"*"` for every one, or a ground tag, `{ "tag": "water" }`.
- `when` - one or more conditions, all of which must hold: `hours` (`[from, to)`, as a node's), `night` (`true` or `false`), `ready_for_ms` (the node has stood ready and untouched that long), `on_tag`, `player_within` (1 to 8 tiles), `unseen` (a find the player cannot see yet), `chance_pct` (a roll of the game day, the same all day) and `weather` (`clear`, `rain` or `fog`: the day's sky over the region, the same for every player there).
- `then` - one effect:
  - `appear`: a node beside the thing, `at` `here`, `above`, `below`, `left` or `right`, written as a resource's node is: `output`, `yield`, `active_ms`, `respawn_ms`, `level`, `sprite`, and `tool` and `game` when it needs them. Its id is `<reaction id>@<node id>`, and once picked it comes back after its own respawn, while the condition holds.
  - `wait`: while the condition holds, the node's respawn takes this many thousandths of its time, 500 to 2000. Two waits multiply. Waiting is never paid, so no value moves.
  - `cue`: a sign the game draws and plays, `birds_lift` or `fish_rise`, with an optional `spread` of up to 2 tiles. A cue starts on the edge, as the player steps inside its reach (`player_within`, 8 when left out), at most three a step. It is a shape and a sound, never a number or a word.

An appear node is priced like any node: if it gives its item for less work than the item's cheapest source, the item's value drops, and the 10 percent rule below holds it. The core's windfall picks one redberry in 1.5 s against the bush's two in 2.5 s, so the bush stays the cheapest source and the value of a redberry does not move.

## What the check enforces

- Files live in `content/extensions/<your-handle>/` and say `"creator": "<your-handle>"`. Ids start with `<your-handle>/`, and an id is never reused once merged.
- One extension per slot, and the slot must be the right kind: a resource goes in a resource slot.
- Active times stay between 1000 and 15000 ms.
- The rarity you declare is within one step of what the data implies. A fruit that grows anywhere at any hour is common; night-only, high-level or slow-to-regrow fruit is rarer.
- Everything a recipe or quest asks for can be found somewhere in the world.
- Wood comes only from felling a tree: a node that gives an item of class `wood` needs `"tool": "axe"`, and digging never gives wood. A tree stands in the way (`solid`) without cutting any place of the map off from where the player wakes up.
- Every item has a `class` and a `tier`; the tier is open (1 to 3 today); a class of your own sits under a base class; no metal yet. A recipe climbs one tier at most, asks for a level inside its tier's band, has a profession that works its station and a camp part of its tier. From tier 3 up, nothing is sold, and from tier 2 up no shop sells a tool, a weapon or ammunition. A dug-up recipe (`known: found`) has a teacher. A recipe template stays within `template_max_recipes`. Together these make a long recipe a chain of short steps, each one behind its station and surest from its level up. See [Classes and tiers](#classes-and-tiers).
- The rarity bonuses of the whole world stay inside the rarity budget (10% today): a rare node with many copies or a fast respawn uses more of it.
- A garment or jewelry piece names where it is worn (`wear`), with at most two small effects under its tier's cap; a look (`wear.look`) has no effect, and only a look may carry `premium_later`, while staying obtainable in the game. A recipe's `miss` names the share of each input a miss keeps (up to 90 percent, half when left out); a miss makes nothing else and is worth less than a success.
- A try never loses value on average: at the recipe's own level and before luck, the chance of a success times the value of the outputs, plus the chance of a miss times what a miss keeps, reaches the value of the inputs. A recipe that loses value would make crafting worth less than selling its materials. The fix is more time or fewer inputs; see [A recipe](#a-recipe).
- A tool is of class `tool` and has the tier of its `tool`; only a tool is of class `tool`, and a `meal` is always food. A class means the same thing in every recipe that asks for it.
- A worn piece fits its place: a garment on the head, top, legs, outfit, feet or hands, jewelry in a jewelry place, a tool in the hand. It names each effect once. A set belongs to one creator, has two pieces or more and fits on the character at once, because a set that cannot be worn whole promises a bonus nobody gets.
- No weapon, no attribute bonus and no garment trait yet; a worn piece's `req` asks its tier's level; only a look binds.
- A camp part's tier is open (1 to 3 today). An upgrade stands in the slot of the part it replaces, provides the same station, keeps at least its tier and its `bag_rows` ([camp upgrade rule](#a-camp-part-and-its-upgrade), DECISIONS 2026-12-12), and the upgrades never go round in a circle: building up never takes away what you had.
- A recipe never asks for a level its profession does not reach.
- A `find` step names an item that is found, not farmed: one that only digging gives, or that exactly one timed plant (a resource with `hours`) gives, never made or sold. It carries a clue; the journal shows the clue, not a count. With a giver, the hand-in takes one; with no giver, the step counts once the item has been in the bag, so a later step may use it up. A `riddle` step cites map props by id and names its answer, a dig spot or a place by day or by night; an id that is not on the map is refused. `templates/extension/quests/` has a find.
- A `maze` quest may name its rung of help on the ladder of four (`maze.tier`) and the map area that frames the whole maze (`maze.area`). Stepping into that area from outside shows the maze from above for three seconds: at tier 1 with a faint line of the route and its landmarks lit (the props drawn with `maze.landmark`), at tier 2 with the landmarks lit a moment, at tier 3 the shape alone, and at tier 4 nothing. The check refuses the block on a quest of another type, a frame that is not an area or does not hold the heart, and a landmark drawn nowhere inside it.
- A dig spot may leave out `tool`: its find is then picked up by hand, with nothing worn. A restore may have no `inputs`: it then never opens by hand, and a quest opens it as its reward (`reward.opens`, a place reward, up to two restores). Or it is opened by the player's own work (`work`): the things in its way, in order from one end to the other, leave one at a time from the player's side and stay gone, at any hour or only by day or by night, with a line for the other time. The check refuses an `opens` that names no restore, and a restore with no inputs and no work that no quest opens.
- A restore may carry `mist`: the tiles around its place that the mist leaves clear once it is open (the old bridge: 14, so the three wake pockets join). The kernel ignores it; the client draws it.
- No reward repeats a pocket's tool. A quest's reward item that a wake pocket lays on its ground names `instead`: an item that ground lacks, which a character who woke there gets in its place. The check refuses a reward item a pocket's ground lays with no `instead`, and an `instead` that the same ground lays too.
- No quest is gated by race: `race` appears only inside a `when`, on a remark, a topic or a quest's `talk.variants`.
- Your change may not move the value of anything that already exists by more than 10%. If it has to, a core maintainer re-anchors the values.
- A reaction hangs on something that is on the map, and its conditions fit it: `ready_for_ms` only on a node or a spot, `unseen` only on a find, `on_tag` never on a ground tag. An appear node stands beside a resource node only, on the map, on open ground, on a tile no node, spot or other appear node takes, and outside the camp; its item and sprite exist and its active time is in range. A wait is never on a tile, and never under 1000 on a node with a rarity bonus, because a quicker respawn would spend the rarity budget. No cue shows within two tiles of a riddle's answer: a riddle is read, never pointed at. A node that shows in one weather only gives a thing whose class is found in every weather too (G45), so a dry week costs a wait, never a way forward.
- Every sprite exists, has the right size and uses the core palette.

## AI tools

Using them is fine, and so is saying so. List every tool you used for the file or its art in `ai_tools`. The game credits them in Menu > Credits.

## Your AI tool and the project

The repository carries an MCP server: nine tools your AI tool can ask while you build. They answer from your checkout, write nothing, need no token and never talk to GitHub. Claude Code and Cursor find it on their own through `.mcp.json` and `.cursor/mcp.json` once you open the folder. For a tool that does not read those files, add it once from the checkout:

```sh
claude mcp add loomvale -- pnpm -s mcp
```

Codex reads TOML, in `~/.codex/config.toml`; start Codex from the checkout:

```toml
[mcp_servers.loomvale]
command = "pnpm"
args = ["-s", "mcp"]
```

What the tools answer:

- `schema`: the JSON schema of one record type, or the list of types.
- `check`: the same check CI runs, on the whole checkout or on your files only.
- `slots`: every slot of the map, filled or waiting for a creator. The same list from the command line: `pnpm slots`, with `--free` and `--kind <kind>` to narrow it.
- `requests`: what players asked for, with their support and the open calls.
- `template`: a starting file for one record type, with your handle and name filled in. It is returned, not written.
- `value`: the value the game computes for your draft files, against the anchored values and the drift budget.
- `preview`: the state of one proposal: its preview link, the merge checklist, approvals and competitors.
- `guide`: this guide, with its sections.
- `rules`: the numbers the loop and the boards run on, the licence, and the lines the project never crosses.

## License

Content you contribute is published under CC BY-SA 4.0 (see `content/LICENSE`), and code under the AGPL-3.0. Before your first pull request is merged you sign the [contributor agreement](../../CLA.md) once, by a comment the bot asks for: you keep your copyright, and the project may publish your work and move it to another licence later. The game's name and logo are not licensed by either licence; see [TRADEMARKS.md](../../TRADEMARKS.md).
