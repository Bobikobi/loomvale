# The valley's three unplanned rows: what exists against what is required

Status: planning audit, 28.11.2026, public #967. It builds nothing and changes no rule, no content and no number of
[VALLEY_CHARTER.md](VALLEY_CHARTER.md). Every count below is read from the repo at `dd0586b4` (develop), and "How counted" at the end
gives the command for each one. Where a number is an estimate it says what it rests on. Nothing in it is a look direction: the
atmosphere list in section 1.6 is a draft for the owner's pick card (charter section 6, G4).

The three rows are the valley stage's rows that have a goal and no work plan: **atmosphere in the valley**, **animations in the
valley**, and **two of each new kind with each one's cost recorded** (two quests, two creatures, two garments).

## 0. Read this first

### Two things the brief said that the repo does not

1. "Beyond #793's walk and stand." #793 is the art lane's clip-route umbrella, and the figure's walk in the B body is not done. DECISIONS
   2026-11-28 "A drawn walk cycle holds the feet only up to about 140 px/s" records that the standing body is B and the walking one is
   still the old jog of the retired body A, and that the drawn walk stays open. It is the first gap of row 2 and is owned by #929.
2. "PixelLab only for animation, never for still objects." The five small animals' stills and the ruins of #917 were drawn with PixelLab
   (DECISIONS 2026-11-27). The manager confirmed the rule was set on 27.11, the same day, so those stills were made at or before it.
   This page's work plan follows the rule: Gemini free for stills, PixelLab only for motion.

### What the engine shows a player today, which decides how every "exists" line reads

- **The classic pixel valley is what ships.** The painted engine (the owner's 22.11 pick for the base look) mounts only behind
  `?preview` or `?debug&painted=` (`game/src/main.ts`), and public #919 (the painted valley becomes the first place) is open. The
  world scene runs on both, so its atmosphere layers draw on both; the painted engine adds its own mist, wind, water and lights.
- **The preset Auto picks for the named phone is medium, and medium has no motion group.** `qualityOfTier('mid')` is `medium`, and
  `richOf` gives `motion: high && !reducedMotion` (`game/src/settings.ts:105-138`). `RICH.motion` is read at 55 sites of
  `game/src/scenes/world.ts` (and in `motion.ts` and `room.ts`). Charter section 6 rules that the look is judged on the preset Auto
  picks, and that a valley moving thing that is off there is listed in that row's pull request. Section 1.2 is that list. The
  painted engine (`painted.ts`) and the effect layer read no `RICH` flag: the painted mist, wind and water run on every preset, and a
  moment's burst, ground bits and ring are skipped with the motion group off (`effect-layer.ts:223`).

### The totals and the order

| | Row 1 atmosphere | Row 2 animations | Row 3 two of each | Total |
|---|---:|---:|---:|---:|
| New pictures (clip sheets, effect sheets, stills, icons) | 3 sheets, plus 1 reused from the drafts store | 130 (128 clip sheets, 2 stills) | 18 (14 creature, 4 icons), 0 for garments | **151** |
| Lines of code, estimated (source + test) | 780 + 330 | 500 + 230 | 0 | 1,280 + 560 = 1,840 |
| Content JSON lines (from section 3.4) | 0 | 0 | about 282 | about 282 |
| Sessions | OPEN: no record of sessions exists in the repo (section 3.2) | OPEN | OPEN | OPEN |

The picture total counts only what no open track owns. Owned work (the figure's walk in B, the elf and skeleton moves, the animal's
end, the new animal kinds, the clothing route) is listed per row and not counted here, because it is paid on its own track.

**Recommended order across the rows** (reason in section 4): measure before building, price before bulk, and keep the owner's two
decisions (the atmosphere pick card, how Maru and Pell are drawn) running in parallel with it.

1. Row 1 steps 1.1 and 1.2 (the three counters, and the preset list with its decision) and row 3 step 3.1 (the cost ledger). All three
   are small, build no picture, and make every later number measurable.
2. Row 3 step 3.2 (the pilot: two quests, two creatures, two garments, each into the ledger) and row 2 step 2.2 (the moves the route needs,
   human first), which use the same drawing routes.
3. Row 2 step 2.3 (the animals' states, the alert and flee clips first) once the pilot has priced one creature end to end.
4. Row 1 step 1.4 (the picked atmosphere moments), which waits on the owner's pick from step 1.3 and on the counters of step 1.1.
5. Row 2 step 2.4 (the two townspeople) when the owner has ruled how they are drawn (charter R4).

## 1. Row 1: atmosphere in the valley

### 1.1 Required

| Bar | Source | Status |
|---|---|---|
| "What makes the valley feel alive beyond light and wind; its content is set against the references before building" | The plan's row, copied into the brief for #967 | The plan's words |
| Before the whole world enters, the valley gets more stages (atmosphere, effects, animations, his accuracy notes, a final comparison against the references), polished to the highest level we can realistically reach | The owner, 24.11, charter "standing words" table | GIVEN |
| G4: a written list of atmosphere moments, each with a reference crop, then each judged on a still or a short clip beside it | Charter section 2 (G4) and section 6 | The manager writes the list from the references and the owner picks once, with "none of these"; it is the bar after that. The look rows pass on the owner's word only |
| The look is judged on the preset Auto picks for the named phone; a moving thing that is off there is listed in the row's pull request | Charter section 6 "The preset" | RULED |
| B6.3 light at most 2.0 ms, B6.4 wind 1.0 ms, B6.5 effects (one-shot effects, fire, rain, mist, fog banks) 1.5 ms of the 16.7 ms frame | Charter section 3 | PROPOSED, no phone measured yet |
| B14 lights in view, B16 full-screen transparent layers at once | Charter section 3 | OPEN until a counter exists; until then each new full-screen layer shows its before and after frame time in its pull request |
| B15 particles: at most 600 rain drops (`RAIN_MAX`), other sources OPEN | Charter section 3, `game/src/rain.ts:30` | WRITTEN for rain only |
| The temperate valley's light and air: soft sun, morning mist by water; never sand, palms or snow | `docs/art/PLACE_LOOK.md` section 5 | WRITTEN, the starting card |
| The decided light numbers (hour tint, cast shadows, the night's 92 percent) | `docs/design/LIGHTING.md` section 1 | WRITTEN |
| Audio is in the exit, from the in-page synthesiser: no cue above -3 dBFS, every loop closes without a click | Charter section 6 (G7) | RULED |
| A claim about the past has a speaker; a sight states nothing about it | `docs/design/STORY.md` S1 to S6 | WRITTEN |

Nothing is written for how often an atmosphere moment shows, how many layers a frame may carry, or which moments a medium phone must
keep. The first two are B14 to B16 (OPEN, owner); the last is section 1.2.

### 1.2 Exists

Counted from `game/src/scenes/world.ts`, `sky.ts`, `rain.ts`, `light.ts`, `cues.ts`, `audio/ambience.ts`, `painted.ts` and `painted-wind.ts`.
"Medium" is the preset Auto gives the named phone (`RICH.motion` false, `RICH.light` true). "Painted" is the dark engine.

| Thing | Classic valley (ships) | Painted engine (dark) | On the medium preset |
|---|---|---|---|
| The hour's tint, shade, lantern and fire pools, cast shadows | Built (LIGHTING C; `light-layer.ts`, `cast-layer.ts`) | Built (`painted-pool.ts`, `her-shadow.ts`) | On (light group) |
| Fog banks, gathering before dawn and after dusk | 2 pale banks (`sky.ts`); a bank drifts only with motion (`world.ts:2277`) | Valley mist, three drifting layers (`painted-mist.ts`, `mist-form.ts`) | Banks stand still; painted mist runs |
| Cloud shade by day | 1 repeated patch, 4 weights (`CLOUD_BUCKETS` 0, 0.3, 0.55, 0.8); drift needs motion (`world.ts:2267`) | Not separate | Patch stands still |
| Rain | Streaks and landing marks need motion; the cool wash is the light group (`world.ts:3019-3029`); `RAIN_MAX` 600 | The same scene's rain | The wash only, no drops |
| Weather kinds | 3: clear, rain, fog (`WEATHERS`, `schema/src/index.ts:1212`); NATURE.md rows for overcast and snow are design only | Same | Same |
| Dust along the sun's line | On a dry, cloudy late afternoon from 15:30 (`sunDustAt`, `light.ts`); needs motion. The band of light under it is off since 23.12 | None since 29.12 | No |
| Drifting motes, fireflies | `fx-mote` 1 x 1 px, at most 14 alive in view; `fx-fly` 2 x 2 px, at most 8, after dark (`world.ts:2076-2106`) | No motes since 29.12; fireflies the same | **Different, see below** |
| Butterflies, falling leaves | 6 and 10 at most, over the meadow and grove zones; both need motion (`world.ts:2107`) | Same | Off |
| Birds crossing the sky | 1 or 2 silhouettes of 3 x 2 px every 20 to 40 s by day (`flyBirds`, `world.ts:3107`); motion only | Same | Off |
| The birds' cue over a find, the fish's rise at dusk | 2 cues (`CUES`); birds are 3 sprites, a still shape without motion | Same | A still shape |
| Chimney smoke | Puffs from the `house_small` prop (`world.ts`), motion only | Smooth air (`air-core.ts`, `painted-air.ts`) | Classic: off. Painted: on |
| Wind on trees, grass and flowers | Sway of the two lightest greens by a mask (`motion.ts`), classic door only and motion only | Pieces lean and the figure parts the cover (`painted-wind.ts`, no preset flag) | Classic: off. Painted: on |
| Water: ripples, glints, reflections | Layered water (`waterlayers.ts`) | Shader: two ripple layers, depth, mirror, glitter (`painted.ts`) | Painted: on |
| Fire: flicker, embers, the flame's lick | `flicker.ts`, `fires.ts`; the campfire effect loop needs motion (`world.ts:2932`) | Same scene | Flicker on, loop off |
| Effects of moments (#924) | 56 of 57 moments (`docs/design/VALLEY_EFFECTS.md`); 4 sheets in `EFFECTS` (`effects.ts:40`) and code-drawn bursts | Same | Only the light and the flash play |
| Sound beds | Day: wind and a bird call every 8 to 20 s; night: crickets every 2 to 6 s (`audio/ambience.ts`); `BED_IDS` fire, stream, prowl (`audio/beds.ts`); 43 sound rows in the inventory | Same | Same |

**One odd line to check, not a finding.** With motion off, `world.ts:2081-2103` gives the motes and fireflies an emit every 70 and
120 ms over the whole map and no live cap, against 400 and 600 ms and caps of 14 and 8 in the view with motion on. It may be a
deliberate sparse fallback or a leftover; the B15 counter of step 1.1 would show how many particles that is.

The in-repo reference for this row is the site's key art, `web/public/keyart/hero-poster.jpg` (FIRST_MAP.md "The picture is the
map", DECISIONS 2026-10-23): low gold sun, fog banks in the hollows, chimney smoke over the town, mist at the falls, river glints, birds,
clouds and drifting specks over a flower meadow. `tools/stills/refs/refs.json` holds 6 rows, all of them frames of that key art. No
other reference is in the repo: the G12 reference map does not exist, and the owner's library is outside git.

### 1.3 Gap

Each line is something a player would see missing or static. Size is in new pictures (sheets) and estimated lines.

| # | What a player misses | Size |
|---|---|---|
| A1 | On the medium phone the classic fog banks and clouds stand still, rain falls as a wash with no drops, butterflies, leaves, birds, sway, chimney smoke, the campfire loop and every burst or ground bit of a moment are off: the valley is nearly still on the phone the charter measures | 0 pictures, about 150 + 80 lines (step 1.2) |
| A2 | No counter says how many lights, particles or full-screen layers a frame holds, so B14 to B16 cannot be checked and no new layer can show its cost | 0 pictures, about 200 + 100 lines (step 1.1) |
| A3 | The sun is never seen; the shaft is off since 23.12 and only its dust drifts on dry cloudy late afternoons | 0 pictures, about 60 lines |
| A4 | Chimney smoke comes from one prop kind only; the town's other roofs and the tower have none | 0 new pictures (the drafts store holds the CC0 `fx-chimney-smoke` sheet), about 80 lines |
| A5 | There are no falls in the valley at all: `waterfall` appears nowhere in `game/src` or `content/core`, while the key art and FIRST_MAP's plan have them | the falls are a place (#919); their spray and mist 1 effect sheet, about 120 lines |
| A6 | A fish never leaps; the rise at dusk is a ring and a sound | 1 trout clip, about 70 lines |
| A7 | Birds crossing are 3 x 2 px silhouettes against 64 px tiles and sparrow and crow have no flying clip | 1 flap sheet for the sky, about 60 lines; the creature clips are row 2 |
| A8 | The specks (1 x 1 px motes, 2 x 2 px flies) are sized for the old grid; whether they read at the rich scale is a look for the owner | 0 pictures, about 40 lines |
| A9 | No atmosphere list has been picked, so no moment is at a bar | the pick card of 1.6 |
| A10 | No reference exists for dusk and night, and none of the games named in VALLEY_EFFECTS section 2 is checked | the G12 manifest (charter section 6) |

### 1.4 Already owned by a track

| Gap | Track |
|---|---|
| Effects of every action and encounter (G5) | #918, merged as #924: 56 of 57 moments; row 44 and the hare's and roe's flight wait for the animals' art |
| Light: the shadow per tree, houses as pieces, dappled shadow, dark pools under trees (G3) | The plan's light block (charter G3 "in work"), not a numbered track in this audit |
| Fog, water and the painted valley's own look | #919 (the painted valley), #902 (the engine, dark) |
| The dragonfly over the reeds, the hedgehog and the ruin bat at night | #963 part 2 (the fauna proposal on branch `docs/valley-fauna`) |
| An animal's flight and end | #916 (stepped, merged), #930 (open) |

### 1.5 Work plan for the rest

Lines are source plus test, estimated from the comparable merged pull requests named in each step (insertions only, counted from
`git show --numstat`; "How counted"). Pictures use the brief's routes: Gemini free for stills, GPT GIF for a loop that is not
pose-keyed, PixelLab for animation only.

| Step | What | Pictures | Lines | Waits on |
|---|---|---|---|---|
| 1.1 | Counters for lights, particles and full-screen layers in view (B14 to B16), read by a dev query and by the frame-time walk of `game/e2e/west-stutter.ts`; the oddity above is measured here | 0 | about 200 + 100. Basis: #959 (a small client module) 168 + 100; `perf.ts` is 68 lines today | nothing |
| 1.2 | The list of moving things off on medium, in the pull request as charter section 6 asks, and one decision: which cheap items (fog drift, cloud drift, rain drops, birds, motes) a medium phone keeps, measured against B6.4 and B6.5 by step 1.1's counters | 0 | about 150 + 80. Basis: #238 (fog and cloud shade) 290 + 169 wrote the drawing; this one only moves flags | The manager's ruling, by the counters. The owner only if the answer changes how the valley looks |
| 1.3 | The pick card: section 1.6, with "none of these" | 0 | docs only | **The owner's pick** |
| 1.4 | Build the moments picked, each by its row of 1.3 (A3 to A8) | 3 new sheets (A5 spray, A6 leap, A7 flap) + 1 reused (A4 smoke). Generations: 1 to 2 a clip first take (DECISIONS 2026-11-22), and up to 5 takes seen on the animals (15 of 30 clips passed after up to five takes, 2026-11-27) | about 430 + 150. Basis: #924 effects layer 461 + 217 for all of its moments | 1.1 (B16 before and after frame times), 1.3 (the pick); A5 also waits on the falls existing in #919 |

Row 1 total: 3 new sheets, about 780 + 330 lines.

### 1.6 The atmosphere moments, a DRAFT for the owner's pick card (charter G4)

Written by a builder for the manager, from the references named in the repo (the key art and FIRST_MAP's coordinates for it, in key
art pixels, 1920 x 1080; "by eye" means read off an 800 px copy of the poster and not measured). Each is a sight and says nothing
about the past (STORY S1 to S6). The card offers all twelve as a set with "none of these". The owner judges each on a full-frame still
at 1920 x 1080 and a clip beside its reference crop; a builder cannot sign one.

| # | Moment (a sight) | Set against | Exists | Gap |
|---|---|---|---|---|
| M1 | Dawn fog lies in the hollows and on the river, thins as the sun climbs | The poster's banks in the hollows between the hilltop hall and the town (by eye); the river, FIRST_MAP x 650 to 850, y 400 to 540 | Banks (`sky.ts`), valley mist (painted) | Still on medium (A1) |
| M2 | A low gold sun, warm light across the meadow, one shaft through the clouds | The poster's sun at the right edge (by eye) | Hour tint; the shaft is off since 23.12 | A3 |
| M3 | Chimney smoke over the red roofs and from the tower's top | FIRST_MAP rows "the town" (x 240 to 720, y 440 to 640) and "tall tower" (x 278 to 342, y 445 to 550) | One prop kind | A4 |
| M4 | Mist and spray at the falls on the west heights | FIRST_MAP row "the waterfall" (x 40 to 130, y 640 to 760) | No falls | A5 |
| M5 | Glints on the river and a fish leaping | DECISIONS 2026-10-23: the key art clip bakes in river glints and two small fish jumps | Glints, glitter, a ring at dusk | A6 |
| M6 | Birds crossing the sky and lifting from cover | The same clip's baked-in birds | 3 x 2 px silhouettes, the cue | A7 |
| M7 | Specks drifting in the light | The poster's drifting specks at the upper left (by eye) | 1 x 1 px motes, 2 x 2 px flies | A8 |
| M8 | The meadow bends in the wind and parts around the figure | The poster's foreground meadow of flowers and grass (by eye) | Classic sway; painted cover lean | Off on medium classic |
| M9 | Cloud shade crossing the valley by day | The poster's clouds and light patches (by eye) | `sky.ts` | Still on medium (A1) |
| M10 | A rain day, drops falling and landing, the world shining | DECISIONS 2026-10-21 (the owner's pick of the rain) | Streaks and marks | Wash only on medium (A1) |
| M11 | Dusk and night: lantern pools, lit windows, the hill lantern at 19:00, fireflies, crickets, the fire's flame and embers | No reference in the repo for night: OPEN, the G12 manifest | LIGHTING C, flicker, beds | A10 |
| M12 | Living things at the day's edges: birds at dawn, a dragonfly over the reeds, a hedgehog and a bat at dusk | The fauna proposal's niches (#963 part 2) | Birds, no insect, no night animal | #963 part 2 |

## 2. Row 2: animations in the valley

### 2.1 Required

| Bar | Source | Status |
|---|---|---|
| "Every movement a player sees in the valley (figures, creatures, actions) at final quality, beyond #793's walk and stand" | The plan's row, copied into the brief for #967 | The plan's words (see section 0, fact 1) |
| G6: every moving thing in R1 to R8 has its clips; each passes `pnpm anim check`: palette 100 percent, foot slide at most 1 px, silhouette within 10 percent, at most 30 poses a second; a held object keeps its size (`pnpm art:held`); each judged at game speed on a clip beside a reference | Charter G6; `tools/anim/anim.json` `limits` (palette_pct 100, foot_slide_px 1, silhouette_dev_pct 10, poses_per_s_max 30); ANIMATION.md section 5.3 | WRITTEN for the numbers; PROPOSED for the list of moving things and the reference pairing; the look is the owner's eye |
| A walking clip holds its feet only at or above pace / 30 art px a pose: walk 11.2, run 22.5, sneak 5.6; aim 19 | DECISIONS 2026-11-28 "A drawn walk cycle holds the feet only up to about 140 px/s", gate (g) | WRITTEN (`tools/anim/prod/footspeed.py`) |
| A player never sees the figure lose its clothes | The manager's ruling 28.11 03:36, DECISIONS 2026-11-28 "figure's new moves are drawn dressed" | RULED |
| Each race has one base body, B; clips are drawn from it | DECISIONS 2026-11-28 "Each race has ONE base body" (`tools/kit-gen/bases/bases.json`, checked by `pnpm check`) | WRITTEN, enforced |
| A creature clip: 8 frames at 128 px, three views, the other side a mirror; its bars B1 to B3 | DECISIONS 2026-11-27 "five small animals"; `tools/anim/creature/bars.py` | WRITTEN; on front and back views the bars are reported, not gates |
| The list of moving things in R1 to R8 | Charter G6 "NOT YET" | OPEN; section 2.3 is a first draft of it for the manager |
| Reduced motion: a player who asked for it sees no one-shot effect | G29, `game/src/config.ts` | WRITTEN |

### 2.2 Exists

From `docs/design/VALLEY_INVENTORY.json` (regenerated at `dd0586b4`: 931 rows, 561 rich, 230 drawn clip, 67 code-drawn, 14 16px, 0
missing; `pnpm valley:inventory` gives the same bytes). The inventory says it does not judge quality, so "drawn clip" below is
"a clip exists", not "final quality".

**The figure** (`CLIP_VERBS`: 23 verbs, `schema/src/index.ts:2052`; 74 rows a race at most):

| Race | Verbs with a drawn clip (3 views each) | Verbs with none (code-drawn, 3 views each) |
|---|---:|---:|
| Human | 24 verb names: carry, die, dig, dodge, down, fell, guard, hit, hit_behind, hit_heavy, idle, jump, land, land_hard, lift, pickup, push, quarry, run, sneak, strike, throw, walk, walk-alt | fish, back view only (1 row) |
| Elf | 14: carry, dodge, fell, fish, guard, hit, lift, pickup, push, quarry, strike, throw, walk, walk-alt | 11: die, dig, down, hit_behind, hit_heavy, idle, jump, land, land_hard, run, sneak (33 rows) |
| Skeleton | 13: carry, dodge, fell, fish, guard, hit, lift, pickup, push, quarry, strike, throw, walk | 11, the same (33 rows) |

That is 155 drawn rows and 67 code-drawn (222 figure-clip rows). Of the 66 elf and skeleton rows, 18 are deferred on purpose until the
fight opens (hit_heavy, hit_behind, down; `bases.json` `deferred`), which leaves 48 rows (die, dig, idle, jump, land, land_hard, run,
sneak, two races, three views) that the valley's route can reach.

What the numbers hide (DECISIONS 2026-11-28, #929):

- The **walk** that moves the figure is still the retired body A's jog for all three races; the standing body is B (the known gap).
  A drawn walk from B skates at the game's pace and failed gate (g).
- The human's 12 older work clips (`legacy_verbs` in `bases.json`: strike, guard, dodge, hit, fell, quarry, fish, pickup, carry, throw,
  push, lift) are the bare B body by eye on 28.11, and the entry calls their redraw "a later redraw item". The elf's and skeleton's
  left and back views of those 12 "were not looked at": 12 verbs x 2 views x 2 races = 48 views unchecked.
- `jump`, `land` and `land_hard` are the bare figure on purpose (one short moment).
- The skeleton's lift and carry (6 clips) are on `HELD_WAIVERS` and wait for a redraw.
- `run` is wired by distance with a constant cycle; its stride is not measurable and the owner judges it live.
- `pnpm anim check` was **not run** for this page: the clip sheets are built locally and are not in git (as the charter noted).

**Actions with no clip verb.** `CLIP_VERBS` has no verb for these kernel actions (`kernel/src/step.ts` `Action`): gather (the work
pose of the walk sheet, `game/src/work.ts` `POSES`), kindle and feed (fire), craft, eat, restore (the mend), set_snare, dress,
accept and turn-in (talk). With no clip the figure keeps the walk sheet or a code-drawn motion (`game/src/clips.ts` header).

**Creatures.** 6 kinds in the valley (sparrow, crow, trout, hare, roe, wolf; `map.creatures.kinds`) on 41 spots. The kit holds 43 sheets:
walk and idle, 3 views, 6 kinds, and since 05.12 the roe's graze and drink (side, front) and alert (3 views) (+ the roe's still). `CREATURE_CLIP_VERBS` is `walk`, `idle`, `graze`, `drink`, `alert` and `run` (`schema/src/index.ts`;
graze, drink and alert since 05.12, public #1027; run since public #1118), and the client plays each sheet the kit has for a pose (`game/src/wild-view.ts` `wildSheet`). The kernel steps 10 states (SLEEP, IDLE, GRAZE,
WANDER, ALERT, FLEE, DEFEND, STALK, CHASE, RETURN; `kernel/src/wild/types.ts:11`) and the client shows every one as a walk or an
idle, but for the roe's grazing, drinking and standing on guard (its graze and drink from behind keep the code dip). The carcass has a stand-in (the animal's front pose turned a quarter, shrinking in quarter steps, #959).

**Townspeople.** Two, both still on `SIXTEEN_PX_LEFT`: the elder (Maru) and the trader (Pell), each with a 16 px blink clip. They walk
rounds (`core/maru-round-east`, `core/maru-round-west`, `core/pell-ferry` in `map.json`) with no walk clip. How they are drawn on
the painted ground is not decided (charter R4).

**Drawn but not in the kit** (drafts index, `tools/kit-gen/drafts.jsonl`, 18,807 drawn rows, 17,957 unreviewed): the wolf's Gemini
takes for death (4 frames), hurt (2), run (4), bite (several takes), a leap with 11 final frames and a threat pose (8), all
`unreviewed`; PixelLab fox drafts (an eight-direction rotation, an 8-frame walk and a v3 walk); the `fx-*` effect pack sheets
beyond the 4 in `EFFECTS`. Counted before anything below is called missing; whether they pass the owner's eye is his call.

### 2.3 Gap

The first draft of the list of moving things G6 asks for. A moment's moving things are those the route makes a player watch.

| Moment | What moves | State today |
|---|---|---|
| R1 Wake | The figure stands and walks; picks herbs; digs the axe out; takes the tool; animals walk and stand | Stand B, walk A (open); gather has no verb; dig and pickup drawn; animals drawn |
| R2 First work | The hands work the keystone; the stone sinks | quarry drawn (bare B); rings by code |
| R3 Mend, tree, fire | The mend, the felling, the fire built, cooking and eating | restore, kindle, feed, craft, eat have no verb; fell drawn; the mend's stages are 6 rich node stages |
| R4 Town | Maru and Pell stand and walk their rounds; talk; a coin dug | Two 16 px bodies with a blink; no walk or talk; dig drawn |
| R5 Night arch | The figure walks in the dark, may sneak, may jump | sneak and jump drawn (human); walk A |
| R6 and R7 Day summary and Day 2 | The figure rests or sleeps; the morning | No rest clip (#929 names it a candidate) |
| R8 Outing | Throw a stone; the animal notices, flees, is hit, dies; the carcass; dressing; a snare; a fall | throw and die drawn; alert and flee show as walk and idle; hit and death none (#930); carcass stand-in; dressing and set_snare none |

The gap, one line per thing a player would see missing. A sheet is one kit PNG (one verb, one view).

| # | What a player misses | Size |
|---|---|---|
| B1 | The figure's walk in the B body | 9 sheets (3 views, 3 races), human 3 first |
| B2 | Elf and skeleton moves the route can reach | 48 sheets (8 verbs, 3 views, 2 races) |
| B3 | The human's 12 older work clips are not in the dressed B look; the elf's and skeleton's side and back views unchecked | 36 sheets (12 verbs, 3 views), plus 48 views to check |
| B4 | Figure verbs the route needs and no clip exists for: kindle (and feed), craft, eat, restore (the mend), set_snare, talk | 6 verbs x 3 views = 18 human sheets; 54 with elf and skeleton |
| B5 | Gather (crouch to pick) and rest | Named candidates in #929 |
| B6 | Dress a carcass; an animal hit, dying, lying and shrinking | #930 |
| B7 | An animal that grazes, looks up (alert), runs or flies, sleeps, drinks: shown today as a walk or an idle | Alert 6 kinds x 3 views = 18; run 3 kinds (hare, roe, wolf) x 3 = 9; flee 2 kinds (sparrow, crow: they fly) x 3 = 6; graze 6 x 3 = 18; sleep 3 kinds (wolf, hare, roe) x 1 view = 3; drink 2 kinds (roe, wolf) x 1 view = 2. 56 sheets |
| B8 | The two townspeople have no walk, talk or idle, and their bodies are 16 px | 2 stills and 18 sheets (2 bodies x idle, walk, talk x 3 views), after the owner's ruling |
| B9 | No list of moving things and no CI step that checks each has a clip or a waiver | The list above as data, with a check |
| B10 | The wolf's bite, leap and threat exist only in the drafts store | 3 takes to review, 0 new pictures |

### 2.4 Already owned by a track

| Gap | Track |
|---|---|
| B1, B2, B3, B5 | #929 (the figure's moves, human first, then elf and skeleton; "basic moves still missing (run, jump and landing, rest, crouch to gather are candidates)") and #793 (the art lane's clip route). B1 is blocked on a long-stride clip that passes gate (g) |
| B6 | #930 (an animal's end: hit, death, the carcass, dressing, a return from another place); its code half, the carcass and the return seat, is merged (#959, #958) |
| New animal kinds and their walk and idle | #963 part 2 (8 kinds, 8 stills and 49 clip sheets) |
| The skeleton's lift and carry held-size redraw | The art-lane item under #793 (6 clips on `HELD_WAIVERS`), ruled on 26.11 |
| B10 | Nobody; a review pass |

### 2.5 Work plan for the rest

| Step | What | Pictures | Lines | Waits on |
|---|---|---|---|---|
| 2.1 | Review the wolf's drafts-store takes (B10) and the fox drafts before drawing anything for them | 0 | 0 | the owner's eye on keep or reject |
| 2.2 | The figure's route verbs (B4): add `kindle`, `craft`, `eat`, `restore`, `set_snare`, `talk` to `CLIP_VERBS`, map each kernel action to its verb, add the `bases.json` record and the check rows; draw the human first, then the elf and skeleton | 18 human sheets, then 36. PixelLab PixMiniMax from B's stand frame, 2 to 3 generations a clip and view (DECISIONS 2026-11-28); 91 generations were spent on wave 1 and the first takes of wave 2 | about 150 + 60. Basis: #957 (12 verbs, the gate) 192 source lines | nothing for the human. The rest of #929's order for elf and skeleton |
| 2.3 | The animals' states (B7): widen `CREATURE_CLIP_VERBS` (graze, drink, alert and run are in), map the 10 states to verbs in `wildlife.ts` `dress`, draw alert and flee first (33 sheets, the hook of R8), graze, sleep and drink after (23). Same route as the five animals: PixelLab still repaint, then PixMiniMax 8 frames | 56 sheets; 1 to 2 generations a clip first take; up to 5 takes seen (15 of 30 clips passed after up to five takes each) | about 120 + 80. Basis: #927 (the animals drawn from the kernel's step) 208 + 28, #904 (the creature clip shape) 68 + 169 | the pilot of row 3 prices one creature first |
| 2.4 | The townspeople (B8): two rich stills (Gemini free), then idle, walk and talk, 3 views | 2 stills and 18 sheets | about 80 + 30 | **The owner's ruling on how Maru and Pell are drawn on the painted ground** (charter R4, DECISIONS 2026-11-22) |
| 2.5 | The list as data (B9): one JSON of moving things per moment, a `pnpm check` row that each has a clip or a named waiver, and a CI job that runs `pnpm anim check` where the sheets are built | 0 | about 150 + 60. Basis: `held.ts` 184 and `bases.ts` 111 lines, the two guards of the same kind | nothing |

Row 2 total (the part no track owns): 128 sheets (54 + 56 + 18) and 2 stills; about 500 + 230 lines. A smaller slice that keeps the
route readable is the human's 18 sheets plus alert and flee for the animals (33): 51 sheets.

## 3. Row 3: two of each new kind, each one's cost recorded

### 3.1 Required

| Bar | Source | Status |
|---|---|---|
| "Two quests, two creatures, two garments: lines, pictures and sessions per item, written before any matrix emits content" | The plan's row, copied into the brief for #967 | The plan's words |
| One item is its own name, its own numbers and an icon a player can tell apart; one animation is one drawn movement of one body, and a variant creature plays its family's movements | DECISIONS 2026-11-21 "What the content targets count", public #794 | WRITTEN |
| Content is expanded from tables by rule; nothing is emitted into content before combat opens | DECISIONS 2026-11-21 "Content by matrix", #789 stage 6; G35 | WRITTEN |
| The art budget is not fixed before the price is measured | #789, #793 | WRITTEN |
| A quest's pull request carries `Quest review:` and `Story review:`, and a `Tree:` line | `AGENTS.md`, quest-designer and story-keeper skills | WRITTEN, CI refuses without |
| Content volume and the matrix tables are their own plan blocks | Charter section 5 | Out of the valley's gates |

### 3.2 Exists

No per-item ledger exists. Nothing in the repo records the sessions a quest, a creature or a garment took; the manager's launch log
is outside git. What exists is cost evidence scattered through DECISIONS, in three different units:

| Kind | What it cost, where recorded |
|---|---|
| A creature clip | PixMiniMax 8 frames, 1 to 2 generations and about 1 minute a clip, 0 Codex requests (2026-11-22, #793); one body's six movements about 9 to 10 generations in one view and 27 to 30 in three, a floor and not a forecast. The five animals: `edit-images-v2` costs 10 generations a call whatever the canvas; 15 of 30 clips passed the bars after up to five takes each (2026-11-27) |
| A figure clip | 2 to 3 generations a clip and view; 91 generations spent on wave 1 and the first takes of wave 2 (2026-11-28, #929); about 32 generations a delivered 45-frame clip earlier (#771: 1,808 for 56 clips) |
| A garment | A whole outfit drawn on all 418 frames about 420 generations; one layered piece on all frames about 2,500; a colour swap through a per-frame mask 0 (2026-11-20). The lookup route of #952: 0 generations and 69 s for a 45-frame clip, which reads dressed at the game's scale but fails L2, L3 and L4 on the bars (2026-11-28, ruled 🔁). The nine Gemini outfits and their pieces were drawn free on the owner's accounts |
| A quest | 15 quests, 619 JSON lines, median 35 and range 22 to 86; 1 to 7 commits touch each quest file (`git log --follow`), counting sweeping edits, so an upper bound and not a count of sessions |

Quest text, by a heuristic (strings under the keys title, summary, clue, done, accept, talk, line, text, hint): 57 strings, median 4 a
quest, 3,520 characters in all. A quest introduces its own props and items, but the pictures may be the kit's: `core/maru-house-key`
shows `items/old-coin`. The ten wear items in `content/core/items` (8 outfits, the frame pack, the walking staff) all show
stand-in icons from the base kit (branch, axe, basket, herb, trowel, old coin); the worn sheets exist for 5 sets
(`human_reed-walker`, `human_hardened-leathers`, `human_digger-leathers`, `elf_reed-walker`, `skeleton_reed-walker`). A creature kind's content
entry is 44 to 123 JSON lines (hare 84, roe 88, wolf 123); a garment item 15 to 24 lines (median 20).

### 3.3 Gap

| # | What is missing | Size |
|---|---|---|
| C1 | A ledger with one row per item and the same columns for every kind: lines, pictures, generations by route and account, takes, machine minutes, sessions, review verdicts | 1 page and 6 rows |
| C2 | Sessions are not measured anywhere; the repo cannot say what a quest cost in sessions | OPEN: what would measure it is a count of builder lanes per item from the manager's launch log, written into the ledger by the lane's report; no number is given here |
| C3 | No quest, creature or garment has been made end to end with its costs written as it went | 6 items |
| C4 | The three kinds' costs are in different units (generations, lines, commits) | C1 fixes the units |

### 3.4 Already owned by a track

| Gap | Track |
|---|---|
| The creature kinds and their art list | #963 part 2: 8 kinds, 8 stills and 49 clip sheets, the order set by the owner (huntable first) |
| The clothing route | #754 (closed) and #952 (closed), the nine reference outfits, the lookup trial |
| The matrix tables for weapons, armour and creatures | #789, stages 2 to 5; emit waits for combat |
| The R8 outing quest | The quest-designer writes the pitch (charter section 6); the owner sees it as a pick card |

### 3.5 Work plan for the rest

| Step | What | Pictures | Lines | Waits on |
|---|---|---|---|---|
| 3.1 | The ledger page and its columns (C1, C4), with every figure above entered as its first rows | 0 | docs only | nothing |
| 3.2 | The pilot, each item entered in the ledger while it is made. **Two quests**: the R8 outing and one more, by the quest-designer then the story-keeper, about 35 JSON lines and 4 text strings each by the median of the 15. **Two creatures** from #963's list, chosen to price two cases: the red fox, which has drafts to reuse, and the ground fowl, which has none; each a still and 6 clip sheets (14 pictures). **Two garments** on the valley's clips by two routes, the colour swap and the lookup trial, so the ledger holds one of each; the pieces already exist from the Gemini split, so 0 new generations is the expectation to confirm | 14 creature pictures; 2 quest icons and 2 garment icons if the pair of each is to meet the #794 rule (stand-ins allowed by the kit today); 0 for garment sheets. 18 in all | 0 code. About 282 JSON lines: 2 x 35 (quest median) + 2 x 86 (a huntable kind: hare 84, roe 88) + 2 x 20 (garment item median) | the owner's pick of the two quests' pitches; the manager names the PixelLab account and the Gemini account |
| 3.3 | Close the ledger with a per-kind table (lines, pictures, generations, sessions) the matrix stages read before they emit anything | 0 | docs only | 3.2 |

The sessions column stays OPEN until C2 has a measure; the ledger writes `n/a` and the reason in that cell and never an estimate.

Row 3 total: 18 pictures, 0 code lines, about 282 content lines, sessions OPEN.

## 4. Totals and the order

| | Pictures | Source lines | Test lines | Content lines |
|---|---:|---:|---:|---:|
| Row 1 | 3 (+1 reused) | 780 | 330 | 0 |
| Row 2 | 130 (128 sheets + 2 stills) | 500 | 230 | 0 |
| Row 3 | 18 (14 creature, 4 icons) | 0 | 0 | 282 |
| **All** | **151** | **1,280** | **560** | **282** |

Pictures: 3 + 130 + 18 = 151. Generations are not summed: the repo's own record shows between 1 and 5 takes a clip, so a total would
be a guess; the ledger of step 3.1 is where it becomes a measured number.

**Why this order.** The counters and the ledger cost about 300 lines and no picture, and without them the atmosphere layers cannot be
held to B6 and no price can be written. The pilot prices one creature, one figure verb and one garment before 128 sheets are
commissioned, which is the plan's own rule for the matrix ("the price of a creature clip is measured first"). The owner's two
decisions (the atmosphere pick card, how Maru and Pell are drawn) are the long poles, so they go to him first and the builds that
need them come last.

**What waits on the owner, one line each.**
- The atmosphere pick card of 1.6 (charter G4).
- How Maru and Pell are drawn on the painted ground (charter R4), before 2.4.
- The pitches of the two pilot quests.
- Whether a medium phone's preset may carry cheap atmosphere motion, if the manager's ruling on step 1.2 changes how the valley looks.

## How counted

Base commit `dd0586b4` (origin/develop at the time of writing). Commands run from the repo root.

- Inventory counts: `pnpm valley:inventory` (output identical to the committed `docs/design/VALLEY_INVENTORY.json`), then a read of its
  `rows` by `kind` and `state`.
- Figure verbs per race: the `figure clip` rows of that JSON grouped by the id `<race>:<verb>:<view>`. `CLIP_VERBS`:
  `schema/src/index.ts:2052`. Deferred and legacy verbs: `tools/kit-gen/bases/bases.json`.
- Creature kinds, spots and entry lengths: `content/core/map.json` `map.creatures`. Kit sheets: `ls content/kit/core/creatures`. States:
  `kernel/src/wild/types.ts:11`.
- Preset and motion: `game/src/settings.ts` `qualityOfTier`, `richOf`; `grep -c "RICH.motion" game/src/scenes/world.ts` gives 55;
  `grep -n "RICH" game/src/painted.ts game/src/effect-layer.ts` gives none.
- Quests: `content/core/quests/*.json` (`wc -l`, a script over the text keys named in 3.2, `git log --follow --oneline -- <file>`).
- Wear items: a script over `content/core/items/*.json` for entries with a `wear` block (10).
- Drafts: `tools/kit-gen/drafts.jsonl`, rows with a `name` field (18,807), review values from the `review` rows.
- Comparable pull requests, insertions only and split into source, test and other by path: `git show --numstat --format= <sha>` for
  `ee71d12d` (#924: 461 source, 217 test), `bf98e6fc` (#959: 168, 100), `15da2af3` (#927: 208, 28), `92f604c2` (#904: 68, 169),
  `8624807d` (#238: 290, 169), `cb2a6bf5` (#449, the lighting ladder: 1,273, 231), `0b54dc02` (#957: 192, 1).
- Costs in DECISIONS: headings "Creature walks and plain attacks are made by PixelLab's PixMiniMax", "The valley's five small animals at
  the game's angle", "The figure's new moves are drawn dressed", "Clothes on the figure: layers by place", "A piece placed once on the B
  stand frame" and "A drawn walk cycle holds the feet only up to about 140 px/s".
- Not run: `pnpm anim check` (sheets are not in git), any frame-time walk (no phone), and `pnpm fauna:count` (on #964, not on develop).
  The fauna proposal's file is on branch `docs/valley-fauna` and is cited by issue number only.
