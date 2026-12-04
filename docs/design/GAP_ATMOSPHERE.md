# Loomvale against five reference games: the atmosphere, item by item

Written 2026-12-05 for the owner. The ask: what makes the atmosphere of four or five reference games, set against our
valley, item by item: light and shadow, fog and air, weather, living motion, sound, day and night with the colour grade.
Each cell of the table says what the other game does and whether we have it, with its evidence.

Facts about Loomvale are read from `develop` @ 3c4b543 (05.12), from the code named in each cell and from the DECISIONS
entry named by its date. Facts about the other games come from memory and are marked `(unchecked)`: no page was open and
none of the games was played here, so a feel is quoted and never claimed. The first draft of the table came from a model
read of the three valley pages and our decisions; every "ours" claim in it was then checked against the code, and section 6
lists what that check changed. Costs are rough days of one builder and are proposed, not measured.

One caveat stands over every row. Our look is a painted bright valley (the owner's 22.11 pick) drawn at 64 art pixels a
tile with a 3 px grid for the figure and the kit. A reference's volumetric 3D light or a dark low-key grade is not a gap
against us; section 3 lists the differences that are on purpose.

## 1. The games, one line each

- **Path of Exile 2** (Grinding Gear Games, 2024): the owner's standard for the feel of a fight and for animation
  (19.11, PLAN_REVIEW.md); here it stands for what a dark action game does with light, particles and sound. No picture of
  it is attached to this page.
- **The owner's closest-game clip** (stills of 23.11, in the owner's reference folder, not named on this page). The
  stills show a dense wood at day in muted olive, a dark swamp edge and torch-lit nights. The owner's word on it is that
  its dark shots are night and are not our light, so our bright day is judged only against its day stills.
- **Stardew Valley** (ConcernedApe, 2016), a top-down pixel game with a full day clock, seasons and weather: chosen for
  how much atmosphere a small pixel game gets from a day cycle, weather and ambience beds. `(unchecked)`
- **Eastward** (Pixpil, 2021), a pixel game lit by dynamic lights over flat art: chosen for what a lit pixel scene does
  with bloom, haze and coloured light without leaving the pixel look. `(unchecked)`
- **Hyper Light Drifter** (Heart Machine, 2016): chosen for colour grade and air, saturated fields, drifting
  particles and mist layers over simple shapes. `(unchecked)`

## 2. The table

"Ours" is has, partial or missing, with its evidence. Every cell for the other games is `(unchecked)` unless it is a
description of the stills.

| Item | Path of Exile 2 | Closest-game stills | Stardew Valley | Eastward | Hyper Light Drifter | Loomvale |
|---|---|---|---|---|---|---|
| 1 Light and shadow | Real-time lights from torches and spells cast moving shadows | Day: no hard sun shadow, the dark comes from canopy mass and the ground under the trees. Night: one warm torch pool, the rest near black | Flat day light, lit windows and lamps at night | Dynamic point lights with bloom over flat pixel art | Flat colour fields, soft gradient light, few cast shadows | **has / partial.** An hour table of 16 rows (`game/src/painted-light.json`), cast shadows falling away from the viewer (2026-10-20, 2026-10-21), lamps from 17:00 (2026-10-30), light pools (`painted-pool.ts`). Missing: the pieces' own shine and a shadow matched to the hour (the owner, 30.11, in the 2026-11-30 grade entries), and dappled shade under tall trees (charter G3 is not yet measured). |
| 2 Fog and air | Volumetric fog and drifting particles by zone | Day: air clear but muted. Swamp: low dark air over black water | Little fog, drifting leaves and specks in some seasons | Haze and light shafts in some scenes | Drifting particles and mist layers | **partial.** Classic: cloud shade by day and fog banks at dawn and dusk (`sky.ts`, 2026-10-20). Painted: three drifting fog layers on every preset (`look.ts` `FOG_LAYERS`, `painted.ts`, no `RICH` flag). Missing: all air particles on the painted page are idled (`painted.ts`, 2026-11-30 "does not step the air it hides"), and the sun shaft shows only from 15:30 to 16:30 on a cloudy day (`light.ts` `SHAFT`). |
| 3 Weather | Weather by area, rain and storms | Not shown in the stills | Rain, storm, snow and wind debris tied to seasons | Little | Rain in some areas | **partial.** Three skies: clear, rain, fog (`schema/src/index.ts` `WEATHERS`), one sky per region and day from the seed (2026-10-19, 2026-11-01). Rain streaks with a mark where each lands and a wash (`rain.ts`, 2026-10-21), 0.6 of the drops on medium. Missing: no rain sound, no snow, the fog day's own look. Unsettled: whether the painted page draws the streaks (see section 5). |
| 4 Living motion | Foliage moves, many particles | A bear and wolves, dense tufts and flowers, lily pads, glowing marks on the wolves | Grass and trees sway, critters, falling leaves | Many animated idle props | Grass sways, birds scatter | **has / partial.** Motion is on from medium up (2026-11-28 "The valley moves on medium"): motes, fireflies, butterflies, leaves, dust, embers, smoke and glints by three levels (`ambient.ts`). Painted wind and water layers on every preset (`painted-wind.ts`, `waterlayers.ts`). Creature clips are walk and idle only (`schema/src/index.ts` `CREATURE_CLIP_VERBS`) though behaviour has alert and drink (2026-11-30). Birds are 3 x 2 px silhouettes (VALLEY_GAPS A7). |
| 5 Sound | Dense positional ambience and a score | Not available from stills | Music by season and weather, ambience beds | Score plus scene ambience | Sparse synth score, wind | **partial.** Procedural day and night beds, and four spatial beds: fire, stream, dread, prowl (`audio/ambience.ts`, `audio/beds.ts`, 2026-10-11). 29 effect sounds (`audio/sfx.ts`). Music is the chip synth only (`audio/songs.ts`). Missing: rain and wind beds. Conflict: 2026-10-30 decided sampled instruments as the default music, and no sampler exists in `game/src`. |
| 6 Day, night and grade | Heavy dark desaturated grade | Day: olive, low contrast. Night: near black outside the torch pool | Full day cycle, evening tint, dark night | Strong grade per scene | Strong saturated palette per area | **partial.** One grade pass over the frame (`grade-shader.ts`, `painted-grade.ts`, 2026-11-29): day 08:30 to 17:30, sunset 18:30 and 19:30, evening 20:30 and 21:30 (k 0.85 and 0.6); night rows carry none. The owner's 30.11 word: day and sunset "needs work", evening "none of these" (2026-11-30 ledger entry). 6 of the 16 light rows are marked untuned in the file. |

### Notes by row

**1. Light and shadow.** The stills' day reads dark under the canopy and quiet in the open, with no sun shadow. Ours is
the opposite on purpose: a bright day with the shadow falling away from the viewer. The two things the owner has asked for
and the engine lacks are the shine on reflective pieces and a shadow that matches the hour. The 2026-11-30 sunset entry
says that when the colour is right and the day still reads flat, the missing part is the pieces' own shine.

**2. Fog and air.** Two systems run side by side: the classic scene's cloud shade and banks, and the painted engine's
own fog. The painted page draws no air: 16 px air shows as 8 pixel squares at its camera and the veil is off by the owner's
light rules (`painted.ts`, the comment above `idleUnder`), so motes, fireflies and leaves are idle there. That is a gap
in content: the air needs art at the rich scale.

**3. Weather.** The kernel draws one sky per region and day; the client reads it into a look (`rain.ts`). A fog day only
keeps the existing banks longer. The owner's answer of 19.10 stands: weather never touches a fire.

**4. Living motion.** `ambientOf` gives three levels: full on high, lite on medium (the same life at lower counts, rain at
0.6), still when motion is off. The painted page's grass, wind and water read no preset flag. A perspective lean on the
trees was tried and refused: a 2 px shear reads as no depth (2026-11-30).

**5. Sound.** Sound is code: no audio file ships (none is in the repository, and `audio/` is synth, noise and
scheduling). The score is 4 chip voices (pulse, wave, noise). The 2026-10-30 entry that made sampled FluidR3 instruments
the default has no counterpart in `game/src`; SOUND.md is where the rest of the sound plan lives.

**6. Day, night and grade.** The grade is fitted per row to three picked looks, and the owner has since rejected the
evening and asked more of the day. What a colour pass cannot take, by the 2026-11-29 entry, is the engine's grey mist
and the lamp pools: the evening row waits for a fog row and a lamp pool in the engine, then a refit.

## 3. What we differ on on purpose

- **The bright day of 22.11.** The painted valley's day is the owner's pick ("Bright clear day", 2026-11-29). The closest
  game's olive low-contrast day is not a target, and its dark shots are night, so the day is not darkened toward them.
- **Pixel art and the 3 px grid.** Effects are drawn by code at the game's pixel scale; volumetric 3D fog and real-time
  3D light, as in the dark action game or the lit pixel game, are out of the style and out of the budget.
- **Weather never touches a fire** (2026-10-19), and the night is dark in the wild and lit in town by its own lights
  (2026-10-18).
- **Air hidden on the painted page** is a ruling until air art exists at the rich scale (2026-11-30).
- **No perspective lean on trees** (2026-11-30, refused).
- **The look is judged on the preset Auto picks** for the named mid phone, which is medium (charter section 6).

## 4. The close order

| # | Gap | Why here | Cost (days of one builder) | Touches |
|---|---|---|---|---|
| 1 | The pieces' own shine and a shadow matched to the hour | The one open note on the day the owner picked (30.11); the colour is already fitted | medium, 3 to 5 | the shine proposal, the shadows layer, the grade scorer terms |
| 2 | The evening: a fog row and a lamp pool in the engine, then a grade refit | The owner rejected the evening; the numbers say a colour pass cannot take the rest | medium, 3 to 4 | `painted-light.json`, `painted-pool.ts`, `tools/src/light/grade-fit.ts` |
| 3 | Shade under tall trees: dark pools and dappled shadow | What the closest game's day stills lean on; in the charter's G3 | medium, 3 to 5 | the light block, the painted light layers |
| 4 | Air art at the rich scale for the painted page: motes, leaves, fireflies, birds larger than 3 x 2 px | The painted page's air is empty on every preset | medium to large, 4 to 8, with pictures | `painted.ts` `idleUnder`, `ambient.ts`, VALLEY_GAPS A7 |
| 5 | Rain completed: a rain bed and wind bed, landing by prop kind, and a fog day's own look | Weather is half built and silent | medium, 3 to 4 | `rain.ts`, `audio/beds.ts`, NATURE section 4 |
| 6 | Settle the music source: sampled by default (2026-10-30) or synth only | A decision with no code | small to rule, build unknown | `audio/`, SOUND.md |
| 7 | Animal states: alert and flee clips | Living creatures react; behaviour has them, the clips do not | large, 5 to 10, mostly generation | `CREATURE_CLIP_VERBS`, `scenes/wildlife.ts` |
| 8 | The night: a valley night reference, then its grade rows | Night rows carry no grade; no night picture exists to fit to | medium | `painted-light.json` rows 20:30 to 05:30, the owner's pick card |

## 5. Open

- **Rain on the painted page.** `rain.ts` and the weather read live in `scenes/world.ts`; `painted.ts` names neither and idles
  every `fx-` emitter. Whether a painted-page frame on a rain day shows streaks is not settled here: take a forced rain
  frame with the grade off and look.
- **Six untuned light rows** (`painted-light.json`: 05:30, 08:30, 09:30, 10:30, 11:30, 20:30) are drawn from the rule, not
  tuned; whether the owner sees a difference is the owner's eye.
- **Whether sampled music is wanted at all today** is the owner's to confirm; the 2026-10-30 word is nearly five weeks old.

## 6. How the draft was checked

The draft table came from one model read of VALLEY_GAPS.md, VALLEY_EFFECTS.md, VALLEY_CHARTER.md and the DECISIONS
entries on light, fog, weather, wind, sound, day and night. Every "ours" claim was then read against the code. Changes the
check made:

- **Medium has motion.** The draft, and VALLEY_GAPS section 0 which it read, say medium has no motion group
  (`motion: high && !reducedMotion`). `richOf` today gives `motion: !low && !reducedMotion` and `motionFull` to high only
  (`game/src/settings.ts`, 2026-11-28 "The valley moves on medium", #982). The draft's first-priority gap, "medium is
  nearly still", does not exist and its rain claim (no drops on medium) was wrong: medium draws 0.6 of the drops. VALLEY_GAPS
  section 0 and 1.2 are stale on this point.
- **The music conflict was real in one half only.** The draft read the charter's "no audio file" and the 2026-10-30 sampled
  default as a conflict to be settled in `game/src/audio/`. That folder was read: synth only, no sampler, no file. The
  decision has no code.
- **Cited lines that do not exist.** The draft cited `world.ts:2267` and similar; the file is `game/src/scenes/world.ts`
  and no line was kept on this page: the claims name files and DECISIONS dates instead.
- **Kept after checking:** three weather kinds (`WEATHERS`), no rain sound (`BED_IDS` and the 29 `SfxId`s name none), the
  painted engine's air idled, creature clips walk and idle only, night grade rows k 0, the shaft only 15:30 to 16:30, no
  waterfall in `game/src` or `content/core`.

## Sources

Loomvale: `game/src/` (`ambient.ts`, `settings.ts`, `rain.ts`, `sky.ts`, `light.ts`, `look.ts`, `painted.ts`,
`painted-light.json`, `grade-shader.ts`, `audio/`), `schema/src/index.ts`, `docs/design/VALLEY_GAPS.md`,
`VALLEY_EFFECTS.md`, `VALLEY_CHARTER.md`, `SOUND.md`, DECISIONS.md by date as cited. The closest-game stills are the owner's
reference folder of 23.11 and stay out of git. The other games: from memory, `(unchecked)`.
