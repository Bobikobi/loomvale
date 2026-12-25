# World reactions: a world that answers by rules

Status: a design written 19.10.2026 by game-1b. On 19.10 the owner approved planning "a table of reactions" as the logic step toward a richer world: things carry tags, rows in content connect them, and the kernel judges. The same day he answered the two questions of section 9, each of which bends a rule on his page, and gave his word on fire in a shared world (section 10). Phase A landed in #207 and #214. Phase B reads the weather: its schema is #215, and its kernel, check and two core rows follow; the drawing of rain and fog waits for the owner's pick of the stills.

Facts are read from `origin/develop` @ 2932f334.

## 1. Why rules, and why now

The world has no end (DECISIONS 2026-10-17). A thing placed by hand makes one screen richer. A rule works on every screen, the generated ones included, and it costs nothing more as the world grows. Loomvale has to be rich in a world nobody can fill by hand, so this is the logic step that most closes the distance to the open-world pixel-art reference's depth.

Three games show the method:
- **The open-world adventure with physics puzzles** calls it a "chemistry engine", in a GDC 2017 talk by the developers. Elements change materials, elements change each other, and materials do not change each other. A few rules give thousands of situations the designers never placed.
- **The farming RPG** keys forage, fish and crops to season, weather and hour as data. The next day's weather is decided ahead and shown on the TV, so a player can plan on it.
- **The colony simulation** keeps its reactions in plain-text data files that players mod. The community grows the rules, not only the content.

Loomvale takes all three: rules as data, keyed on tags, grown by the community through the loop.

**Why before the first ring (NEXT 19).** The generator writes tile tags. If reactions key on those tags (`meadow`, `riverbank`, `grove`), every generated chunk reacts from the day it exists, with nothing placed. If the ring is built first, its richness has to be placed by hand and later replaced.

## 2. The one design choice: a reaction is read, never run

The kernel has no world loop. R1 says step "touches only the acting player and the entities the action names", and state stores absolute ticks, never countdowns. What looks like time passing is computed when it is asked for:
- a predator stands where the clock puts it (`predatorAt`, kernel/src/danger.ts);
- a fire burns until a stored tick (`fireBurns`);
- a quest window opens and closes by the hour it is asked at (health has no clock: it is a stored value, `player.hp`, G28).

A reaction follows the same pattern. It is a pure function of:
- the content;
- the state of the one entity it hangs on;
- the tick;
- the seed.

Its answer is what is true at that place now. Nothing is written to a neighbour, and nothing runs while nobody looks.

What follows from that choice:
- **R1 holds unchanged.** An action still writes only the player and the entities it names.
- **An endless world costs nothing off screen.** Only what is asked about is computed: what the client shows, and what an action names.
- **The server replays it for free.** The same function gives the same answer for the same tick and seed (#187).
- **G28 holds by construction.** Game ticks advance only while the player plays, so no reaction runs while they are away.

**Where we differ from Breath of the Wild, and the cost.** BotW simulates in real time, inside a radius around the player. A grass fire there spreads by itself, tile after tile. A reaction here cannot set off another reaction that writes, so in the first phases nothing spreads by itself. A spread can still be read later: a front moving at a fixed pace from the tick and the tile where it was lit is a pure function too. Section 8 leaves it for later.

## 3. The vocabulary: tags, conditions and effects

Every list below is closed, in the schema. A creator combines the entries as data. A new condition or effect is code: it comes as a kernel pull request, or at stage 8 as a mechanic in code.

### 3.1 Tags: what a thing is

Most tags exist already:
- **Ground:** the 8 tile tags (grove, meadow, riverbank, ruin, town, water, path, interior; `TILE_TAGS` in schema/src/index.ts).
- **Items:** their class (plant, wood, fibre and the rest), and an extension's classes under them.
- **Nodes:** ready, or empty since a tick (`NodeState.readyAt`).
- **Time:** the hour and night (`hourOf`, `isNight`). Seasons are decided but not built (DECISIONS 2026-10-09). The weather of a day is read from phase B (`weatherOf`).

New tags come only with a phase that needs them (section 8). The names `wet`, `burning` and `chilled` are reserved now for weather and later for combat's status stacks, so the two meet on the same words (gap page, section 3).

### 3.2 Conditions: when a reaction holds

All conditions of a reaction must hold at once.

| Condition | Holds when | Reads |
|---|---|---|
| `hours: [a, b]` | the game hour is in [a, b), as nodes' `hours` already work | the tick |
| `night` | 20:00 to 05:00, as `isNight` | the tick |
| `ready_for_ms: n` | the node it hangs on has been ready, untouched, for at least n game ms | that node's `readyAt` |
| `on_tag: t` | the tile it hangs on carries tile tag t | the map |
| `player_within: r` | the player stands within r tiles, with r at most 8 | the player's tile |
| `unseen` | the hidden thing it hangs on lies beyond the player's sense reach (`senseReach`), so the find does not show yet | the player's senses |
| `chance_pct: p` | a roll of the day comes under p percent, the same all day on every replay (R4) | the seed and the day |
| `weather: kind` | the day's weather over the region of the thing is `clear`, `rain` or `fog` (phase B) | the world's public key, the region and the day of the sky (`kernel/src/sky.ts`) |
| `player_doing: verb` | the player is busy with that verb | `busyUntil`, plus the verb the player is busy with (a new field in the player's state) |
| `player_has: node` | the player has that skill-tree node, once the tree exists (W3) | the player |

`empty_for_ms` (the node has been empty for n) waits until a node's state keeps the tick it was emptied; today it keeps only the tick it is ready again (`readyAt`).

### 3.3 Effects: what a reaction does

| Effect | What it does | Its guard |
|---|---|---|
| `appear` | A node that exists only while the condition holds, at the tile it hangs on or a neighbour. Its id is `<reaction id>@<parent id>`. It is written inline in the reaction, as a node is in a resource file (its item, yield, active time, respawn, level and sprite), because a resource file needs a place of its own on the map. | V prices it like any node (R6, R7). It must come back whenever the condition holds again, so it is a gate and never a last chance (G42, G28). |
| `wait` | Scales the respawn of the node it hangs on, in permille, clamped to 500-2000. | Waiting is never paid (R6), so no V moves. |
| `cue` | Sends the client an event at a tile, with no change to the state: birds lift, fish rise, a glint. | Each cue has a shape and a sound, never colour alone, and reduced motion gets a still shape (G29). It never shows a number (CR-17). It never speaks: a cue has no text (STORY S1). |
| `open` / `close` | Makes a tile passable while the condition holds (a felled trunk across a stream), or blocked (a ford under high water). | In every combination of states, the map stays connected and G62 still holds. `close` never touches a path tile or a town tile. Phase C only. |
| `sight` | Changes how far a predator's eyes reach (fog), or the player's sense reach. | Fog only, from phase B: the owner said yes (section 9, Q1). |

What no effect may do:
- change the yield or the active time of an activity outside R9's one calculator;
- harm the player, since harm stays with the hazards (G35);
- make a fire burn longer or shorter, and weather never touches a fire (G48; Q2, the owner's no);
- act as gear against a hazard, which is the owner's 9.10 word "no stronger lantern";
- move a predator off the place its clock sets (G47).

## 4. The file

A reaction is one content file of a new type, `reaction`, under the creator's handle (`content/<handle>/reactions/`). It hangs on one kind of thing: a resource, or a tile tag.

Two examples for phase A:

```json
{
  "type": "reaction",
  "id": "core/windfall-berries",
  "title": "Windfall under a full bush",
  "creator": "core",
  "reaction": {
    "on": { "resource": "core/berry-bushes" },
    "when": { "ready_for_ms": 240000 },
    "then": {
      "appear": {
        "output": "core/berry", "yield": 1, "active_ms": 1500, "respawn_ms": 240000,
        "level": 1, "game": "pick", "sprite": "core/base-kit:props/berries_fallen", "at": "below"
      }
    }
  }
}
```

A bush left full for four game minutes drops a berry on the tile below it. Picking it is a quicker, smaller pick of the same redberry. V prices it as a source of its own; it costs no less than the bush, so the bush stays the cheapest source and V(berry) does not move. When the bush is picked, it is no longer full, so the windfall stops coming until it is full again.

```json
{
  "type": "reaction",
  "id": "core/birds-over-a-find",
  "title": "Birds lift where something lies hidden",
  "creator": "core",
  "reaction": {
    "on": { "treasure": "*" },
    "when": { "player_within": 8, "unseen": true, "night": false },
    "then": { "cue": "birds_lift", "spread": 2 }
  }
}
```

When the player steps inside eight tiles of a hidden find they cannot see yet, birds lift from a tile drawn within two of it, by day. This is a hint with no number in it. The birds mark the area, not the tile. Keen eyes (`senseReach`, 4 tiles at senses 1 and 6 at senses 2) still show the find itself first, so the explorer's edge stays. No cue shows within two tiles of a riddle's answer: a riddle is read from the world, never pointed at (G6).

The third core reaction, fish rising at dusk, hangs on the `water` tag: from 18:00 to 21:00 a fish rises on a water tile when the player comes within five of it, on 6 percent of the tiles each day.

The `on` field takes a resource id, a treasure id or `*`, or a tile tag (`{ "tag": "riverbank" }`). A tile-tag reaction is the kind that scales to the generated rings with no placement.

## 5. How the kernel and the client read it

- **On a step.** An action that names a derived node, such as `gather` on `core/windfall-berries@core/berry-bushes#2`, is accepted only if the reaction's condition holds at that tick. Otherwise it is refused in words ("Nothing is there now."). Once touched, the derived node keeps a `NodeState` like any node, under its own id, which R1 already covers.
- **Cues.** A cue changes no state, so the kernel never emits one. The client runs the shared function each time the player crosses into a tile, through a tile index (radius at most 8). A cue fires on the edge, from outside its radius to inside it, which needs only the player's previous and new tile and no memory.
- **In the client.** The same pure functions, shared as `world.ts` is today, run for the chunks in view. Their answers are cached until the state changes or the game minute turns.
- **Order (R3).** Reactions are walked in sorted id order.
- **When two effects meet**, a fixed rule combines them:
  - two `wait`s multiply, then clamp;
  - `close` wins over `open`, for safety;
  - each `appear` is its own node under its own id.
- **Depth 1.** A condition reads only base state, never another reaction's answer. A chain of two may come later, with a cycle check, if play asks for it.
- **Draws (R4).** A reaction that rolls (do fish rise at this dusk?) draws from `draw(seed, "<reaction id>@<parent id>", day index)`, so the same day gives the same answer on every replay.
- **Cost.** A reaction hangs on one entity, reads only a fixed set of fields, and reaches at most 8 tiles. Measured target: under 0.5 ms a frame for a phone screen of reactions.

## 6. The check in `pnpm check`

The check refuses:
- an unknown condition or effect, a radius above 8, or a condition that reads another reaction's answer;
- an `appear` whose resource fails the resource rules: V, level, miss table (G15), and pays (G62);
- an `appear` whose condition cannot hold again once it has held (G42: a gate, never a last chance);
- an `open` or `close` that disconnects the map in any combination of states, or a `close` on a path or a town tile;
- a cue with no shape or no sound (G29);
- a `sight` effect, until phase B builds fog (Q1 a).

It also warns: game-ba's richness check (the "something reacts" count, 1 or more a screen) counts reaction tiles, so a creator sees which screens a new reaction makes richer.

## 7. Where it meets the other streams

- **The creatures (game-41, feat/creatures-react).** They are cosmetic now. In phase A, "birds lift over a hidden find" becomes the core `cue` reaction above, and "deer at the forest edge at dawn" can become a cosmetic appear on `grove` tiles by hours. The creature sprites and their animations stay game-41's.
- **The richness check (game-ba).** Its third count reads reaction tiles.
- **Schedules for Maru and Pell (R4, after W5).** Same pattern: where a character stands is a pure function of the hour. A reaction may read it ("the stall is open"), and a schedule never writes the world.
- **The open world (NEXT 19).** The generator writes tile tags, and tag reactions work on every chunk. A region file may add its own reactions as data.
- **The skill tree (W3).** Its major nodes "change a verb". Many of those are reactions gated by `player_has`: ripe plants glow after dark for a forager with that node, and a felled tree falls the way the player faces. The tree and the reactions share one vocabulary.
- **Combat (W2).** `wet`, `burning` and `chilled` are reserved as tags now. the open-world pixel-art reference's status stacks are reactions of the fight.
- **Free movement (W7).** It gives the player a facing between tiles, which phase C's "the trunk falls the way you face" reads.
- **The 3D door.** It reads none of this yet: it draws no appear node, plays no cue and shows no sky. Its kernel is the same one, so an action there is judged as in the pixel game, and a node it does not draw cannot be named. Its twin follows the pixel game's look, once the owner has picked it (pixel first, DECISIONS 2026-10-18).

## 8. Phases, with their sizes and measures

| Phase | What it builds | Size | Measure that proves it |
|---|---|---|---|
| **A: read reactions** | The `reaction` type in the schema; the conditions `hours`, `night`, `ready_for_ms`, `on_tag`, `player_within`, `unseen`, `chance_pct`; the effects `appear`, `wait` and `cue`; the check of section 6; the shared client read with its cache. Core content: windfall berries, birds over a find, and fish rising at dusk on `water` tiles. | Kernel and schema about 400-600 lines, the client about 200, plus tests | A replay of a recorded session gives the same state hash on the client and in a server-style run. The richness check's "reacts" share rises; the number is reported. Under 0.5 ms a frame for the reactions on a phone screen. `pnpm verify` green. |
| **B: weather by day** | `weather(day)` as a pure function of the world's public key, the region and the day index: clear, rain or fog, decided a day ahead and shown in the morning toast (the farming RPG's forecast). The condition `weather`. Core content: mushrooms after rain in the grove (`appear`), reeds regrowing faster by water in rain (`wait`). Fog draws as mist the player can see, and it shortens a predator's sight (`sight`, Q1 a). | About 300 lines, plus art for rain and fog | The same day gives the same weather on every replay. Every rain-only node shares its class with an all-year one (the season rule of 9.10, applied to weather). |
| **C: marks the player leaves** | A felled tree falls the way the player faces, and across a stream it is a bridge until it rots back (`open`, after free movement). Tracks in mud after rain. | About 300 lines | The map stays connected in every combination of states (the check). An e2e crosses on a trunk. |
| **Later, by the owner's word** | The world fire: a front the seed lights in the wild, which players put out together (section 10). A fire set on purpose by a player only in the future. A predator that turns to noise waits for combat (Q1 b). | Not sized | - |

Phase B is built in two parts. The read comes first: the condition in the schema (#215); then `weatherOf(key, region, day)` with fixed odds (clear 70, rain 20, fog 10 in a hundred days), one region for the hand-made map, the check that a node of one weather gives a class found in every weather, and the two core rows. The drawing follows the owner's pick of stills: rain, fog as mist, the morning's forecast, and fog's shorter sight for a predator. Until then, a day of rain shows only by its mushrooms and its reeds.

Phase A lands after `pnpm streams` shows no other session on `kernel/src/step.ts` and schema/src/index.ts. The schema part goes first, as its own small pull request (PARALLEL.md). Phase A needs no art beyond game-41's birds, plus one fish and one windfall sprite.

## 9. The owner's two questions

Each of these bends a rule on the owner's page, so it is his (GAME_RULES section 6). The morning's proposal to him named both as examples, before they were checked against the rules.

**Q1. May a predator answer the world?** G47 says a predator's place is "set by the clock alone" and that it sees "a cone ahead of it". Two ideas bend it:
- (a) fog shortens its eyes on a foggy night;
- (b) noise, such as felling or running, turns its head toward the sound for a beat.

Recommended: (a) yes, from phase B. Fog is drawn, so the shorter cone is still a rule the eyes can read. (b) no, inside the demo: a head that turns on noise is a rule the player cannot learn by watching, which is what G47 protects. Revisit (b) with combat (W2), where reading a foe's attention is part of the fight.

**Q2. May weather touch a fire?** G48 says a fire is kept by hand and nothing makes it burn longer. Rain putting out an open fire would cut the other way, and would cost a vigil (`tend`) through no act of the player's. Recommended: no. Weather does not touch fires, and a lit fire is the player's one sure thing at night. A rain-out could come later for fires the player did not light, which would need a prop flag.

**The owner's answers, 19.10.** Both as recommended:
- Q1 (a) yes: fog shortens a predator's sight, and it lands with weather in phase B. G47 carries it.
- Q1 (b) no in the demo: noise never turns a predator's head. It comes back with combat, if at all.
- Q2 no: weather never touches a fire, neither to put it out nor to make it burn longer. G48 carries it.

## 10. In a shared world

Reactions meet the shared-world rules of 10.10 (DECISIONS, "The shared world: whose progress, one world per character, one hour for all").
- Progress and nodes are each player's own, except in the areas between players.
- From stage 7, a world has one hour for everyone.
- Players pass through each other, and nobody blocks a way.

**Why the frame fits many players.** A reaction is a pure function of inputs that every player shares: the content, the seed, the world's hour, and a few stored facts. Every client and the server compute the same answer from the same inputs. So the network carries only those facts, never the state of a thousand tiles. This is deterministic lockstep, which Age of Empires used to run 1,500 archers over a 28.8k modem (Bettner and Terrano, 2001).

**Whose reaction it is:**

| Reaction | In a shared world | Why |
|---|---|---|
| Weather, the hour, the season | One per world, the same for all | A function of the world's public key, the region and the sky's day (`State.sky`; the same day for all once the server keeps the world's clock) |
| `appear` on a node (the windfall) | Each player's own, as the node is (9.10). First come in the areas between players. | It hangs on the node's state, which is per player |
| `cue` (the birds lift) | Each client draws it for the players it sees | It changes no state |
| A mark that opens a way (a trunk over a stream, tracks in mud) | Shared: everyone sees it and may cross | It helps and never blocks |
| A mark that closes a way | Only the world makes one (high water from weather), never a player | "Nobody blocks a way" (10.10) |
| Fire | Below | |

**Fire.** The owner, 19.10: a wildfire and putting it out are rewarding; several players may fight one at once; a fire set on purpose comes only in the future (amended 2026-11-12: the owner's pick on the torch card lets a thrown torch light a fire that spreads slowly, DECISIONS.md the entry on the torch; its rules are a later page). So:
- A spreading fire is a world event. The seed lights it in the wild, in an area between players, never in a town and never on a plot, a house, a tent or a path. It runs as a front from its tick and its tile, so every client draws the same burn with no messages. It burns shared nodes and grass, which grow back, and never takes from a player's bag.
- Putting it out pays, and many hands work on one front at once. Each player's work is their own act and is paid as their own (R6), and nobody waits on another to start. What it pays is designed with the fire itself.
- A fire a player lights burns only what it was lit in: a campfire, a hearth, a torch. Setting a fire on purpose waits for the future, with its own rules then.
- The block-building sandbox servers often turn fire spread off (the `doFireTick` game rule), because one player's spark burns another's work. That is why spread stays the world's for now.

The rule this page proposed under these, that a player's act may open things for others but never close or destroy them, is an open question for the rules session (the owner, 19.10: "I don't know").

**Noise and predators (Q1 b).** In a shared world, one player's noise would turn a predator onto another player's stealth. That is one more reason for the owner's no.

## Sources

- Hidemaro Fujibayashi, Satoru Takizawa and Takuhiro Dohta, "Breaking Conventions with the open-world adventure with physics puzzles", GDC 2017: the chemistry engine and its three rules.
- The farming RPG Wiki, "Weather" and "Foraging": weather decided a day ahead and shown on the TV, and forage and fish by season, weather and hour.
- The colony simulation Wiki, "Reaction" (raw files): reactions as moddable plain-text data.
- Paul Bettner and Mark Terrano, "1500 Archers on a 28.8: Network Programming in the historical RTS series and Beyond", Gamasutra, 2001: deterministic lockstep.
- The block-building sandbox Wiki, "Game rule": `doFireTick` turns fire spread off.
- In this repository: kernel/src/state.ts, kernel/src/danger.ts, kernel/src/world.ts and kernel/src/values.ts at 2932f334; docs/kernel-review-v1.md (R1-R12); docs/design/GAME_RULES.md (G15, G28, G29, G35, G42, G47, G48, G62); docs/design/OPEN_WORLD.md (G51, G67); a comparison study (kept private) (sections 3 and 4).
