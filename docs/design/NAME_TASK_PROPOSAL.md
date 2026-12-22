# The player's name in the first task, and a board of who is here (proposal, 22.12)

The owner, 21.12: no carving; a small task in the first task sets the name, and all players see who signed up and where they stand. Nothing here is built.

## 1. Today

- **Where and when.** The first fire (`core/first-fire`, the ladder's 1-5 minutes) opens `core/old-bridge`. The camera glides to the stone, the purse is told, and a box asks for a name to carve: `stoneBeat` (`game/src/ui/ui.ts`), `carveName` (`game/src/ui/carve.ts`), the kernel's `carve`. "Leave it to the stone" writes Wanderer.
- **A guest** gets the same box. The name stays in the browser's save (LC-1). No account, no board.
- **Signing up comes later,** after the night threshold (the ladder's 8-10 minutes), and asks for the name again (`game/src/ui/signup.ts`). So "who signed up" cannot be known when the name is set: a row appears at sign-up.
- **A trap.** Names are unique. A player whose name is taken must choose another, and then loses the opening just played (`server/src/handover.ts`, `takeOpening`). Everyone who accepted Wanderer, after the first, meets this.

## 2. Three pitches

| | **A. Whose fire is this?** | **B. A line in Pell's book** | **C. Room for one more** |
|---|---|---|---|
| Her hands | Fells the tree, builds the fire (`build`), writes on the camp's sign with a burnt stick from it | Hands Pell the sunleaf (`turnin`) | Lifts a loose stone (`lift`), sets it in the gap of a row by the bridge |
| Why a name there | A burning camp is somebody's safe place (G30), and its sign already reads "(name)'s camp" | Pell counts everything (G20) and writes down who sold to her | Six stones, six names in charcoal, one gap |
| Time | One box, no walk added | One box, no walk added, at 5-8 minutes | One more errand; not timed |
| School | Woodcutting (`sure-swing`) | Foraging (`quick-fingers`) | None today; Travel's carrying is not built |
| At the end | The sign carries her name | Her name in the book | Her stone in the row |
| Type · card | `mastery`, a beat of `core/first-fire` · The world remembers small things | `investigation`, a beat of `core/herbs-for-pell` · What the player wants, what the valley needs | `riddle`, a new quest before `core/into-town` · The key is understanding |
| Hand (G17) | Unchanged | Unchanged | Clean only if `into-town` waits for it (tried on a scratch copy) |
| Story | Clear: the sign asks, nobody states a past (S1, S2) | Gap: a player who helps only Maru reaches sign-up with no name | Open: a name on a stone is close to what was cancelled |
| Against it | The least new play | Not the first task | A new step kind, and a longer opening |

**What comes out of the opening.** With A, the carve box and the "You cut ... into the last line" box go and one name box comes in: one box fewer, no new walk. The glide and the purse stay. The rung does not move (GAME_RULES 2, pillar 1's 90 seconds, G14). C would need something else cut. In all three, "Later" leaves the name empty instead of writing Wanderer; the stone keeps its six names and loses its empty line.

## 3. The board

- **Where.** A slate at Pell's shop in the town. Pell repeats what travellers say, so she can know names from outside the valley. It is read in place, two lines (G8, G14); the full list is information, so it sits behind a menu button and the slate never opens it (pillar 4).
- **A row:** place, name, race. "12. Tess, human."
- **The one rank:** the collection, how many different things she has found. It suits Pell, and selling or spending never lowers it. Exploration fits the owner's "explore the world" better, but the valley has only seven named areas, so nearly everyone would tie. Equal scores share a place; today the code splits ties by account id.
- **A new row** is written at sign-up, once the server has proved the log. Others see it the next time they read the slate: its first line is the newest name, its second her own row. No pop-up. Nobody drops off for being away (G28).
- **A guest** sees her own name with no place, and the number of accounts (already public at `/stats`). Other players' names show only to signed-in players. The six written names never appear as players.
- **Not listed.** Sign-up asks "Show my name on the board?", yes or no, with neither chosen for her; settings can change it. "No" removes the row at once, and only she sees her place.
- **The name filter.** Today only the characters are checked (1-16 letters, digits, spaces, `_`, `-`). Needed at sign-up, on the server: rude words, runs of six or more digits (a phone number), and reserved names (Maru, Pell, the team). Also a report button, and a person who can hide a row (DECISIONS 2026-10-09, "Players' words").
- **The privacy page must say,** when the server opens: signed-in players see your name, race and place; listing is your choice and how to undo it; do not use your real name; the row goes when you unlist or close the account; how long the action record keeps the name. That last one is not settled: **finding F3**, the record is never deleted and holds the name. Rows SV-1, SV-7, SV-8; law lines IL-3, IL-5, US-1, UK-3.

## 4. What exists, what is missing

| File | Exists | Missing | Size |
|---|---|---|---|
| `game/src/ui/ui.ts`, `carve.ts`, `game/src/stone.ts` | The name box, at the stone | Ask at the fire; "Later"; drop the two carve boxes and the empty line | small |
| `game/src/scenes/world.ts`, `game/src/play3d/world3d.ts` | The camp sign's words, in both doors | Nothing for the words; whether a drawn sign is needed is for the stills | small |
| `kernel/src/step.ts` | `carve` sets an empty name once | Nothing: the action keeps its old name so logs replay | none |
| `server/src/handover.ts` | Keeps an opening only if the names match | Keep it under a new name: rename in the log's own naming step, replay again | medium |
| `server/src/boards.ts` | Proof, four scores, weekly rows | Nothing calls it outside tests: run it at sign-up and daily; shared places; one standing board, not a new one each week | medium |
| `server/src/api.ts` | `/stats` | A signed-in read of the board: name, race, place | medium |
| `server/migrations/`, `server/src/auth/`, `game/src/ui/signup.ts` | Unique names; closing an account clears its rows | The listing choice, stored and changeable | medium |
| A name filter (new, server) | The character rule | Word list with a licence, reserved names, report, hide | medium |
| The slate and the list (`content/core/map.json`, `game/src/ui/panels.ts`) | Pell's shop, sign cards | The object, its two lines, the menu list, both doors | medium |
| `docs/legal/`, `/privacy/` | SV rows and a draft | Race, the choice, retention, F3 | small, after F3 |
| `web/src/components/KeyArt.astro` | "Carve your name on the returners' stone" | A line that is still true | small |

The name task can ship alone. The board needs the game server open to players, and it is on staging only.

## 5. Recommendation

**Pitch A, then the slate at Pell's shop.** A gives the name a reason the world already has, adds no walk, and makes the opening one box shorter.

**The question for the owner:** the valley is each player's own and no other player is seen in it (DECISIONS 2026-12-05). May real players' names stand on a slate there? **Yes:** build as above. **No:** pitch A still ships, and the list lives only behind the menu button until the shared world opens. My recommendation is yes: a name on a slate changes nothing in anyone's valley, though it does tell the player early that others are real.
