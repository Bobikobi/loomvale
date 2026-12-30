# Loomvale on one page

What is decided about the game's design and its look, one line per standing decision, each with its source. It is a summary, not a rule: the pages and entries named here hold the words, and a line changes only when its source does. Where an older page says otherwise, the newer decision wins and the line names the conflict. Written 2026-12-16 from `develop` at f3e3630 (plus the full-resolution pick of #1417, marked); amended the same day with the owner's answers of 16.12 (DECISIONS 2026-12-16, six entries).

Source key: **GR** = [GAME_RULES.md](GAME_RULES.md) (section or rule number), **STYLE** = [STYLE.md](STYLE.md), **DEC** = [DECISIONS.md](../../DECISIONS.md) (date, then a short form of the heading). "Owner" means he said it himself; a line marked *build* is a builder's or manager's ruling.

## 1. Design

**Pillars and loop**
- Five pillars, higher beats lower: every minute pays (something new at least every 90 s); doing beats reading (two lines of text at most before the next input); every task is a question and the next is a different kind; the world is the interface; effort is never wasted. GR 1.
- The loop: notice a cue, act with one verb, get a find not fully expected, spend or build, which opens a place or verb and shows the next cue. The reward lands within seconds with a sound, a name and where it went. GR 2.
- Every action answers within a tenth of a second; two lines to a box, one box to a beat. GR G13, G14.
- Work has no timing, no grade and no miss: one click starts it, it repeats by itself, the kernel gives one unit per interval. A craft is a different action and can miss, keeping part of the inputs. GR G15, G40; DEC 2026-11-20 (owner, 14.11 and 19.11).

**The first ten minutes**
- 0:00-0:15 wake in a random one of three pockets and do its own first task; 0:15-1:00 the keystone in the shallows (level 1, the jingle, a skill point). GR 2 ladder.
- 1-5 min the bridge mends, a tree is felled, the fire is built; 5-8 the town, a real choice of whom to help first (Maru or Pell); 8-10 after dark the broken arch to the night ruins' threshold, nothing hunts. GR 2 ladder; VALLEY_CHARTER 1.
- A session ends on a day summary with one open door; Day 2 opens on a changed morning; the valley waits for a player who is away. GR G16, G28.
- The opening teaches as little as it can: each task puts the player in front of an option they were not told about; a line says where or when, never how. GR G103; DEC 2026-11-20 (owner, 19.11).
- One outing past the town's safe ground, 5 to 8 minutes, to the hunting ground and back, paying meat, hide and bone. VALLEY_CHARTER 6 (the manager's ruling, 28.11; the owner can reopen it).
- Production is one live world, always the latest: no demo. VALLEY_CHARTER (owner, 22.11).

**Quests, choices, fairness**
- Every quest asks a question; after the opening none is repeat-the-verb; no two in a row share a type and the first ten cover five types. GR G1, G2, G17, G18.
- A reward changes what the player can do; a choice is real (neither side strictly better, the difference shown first); a riddle has a catch, one clue in the world, and an action as its answer. GR G4, G12, G6, G7.
- No dark patterns: no punishment for absence, no fake scarcity; the one exception is the year's holiday look or title. Power is never sold; a bought look is bound to the account. GR G28, G39; DEC 2026-10-09 (bought looks).
- Playable by more people: text 16 px or more, colour never the only signal, reduced motion honoured, one hand on a phone. GR G29.

**World and modes**
- One world for everyone, no end, grown ring by ring from authored places stamped on generated ground; a soft misty edge; a split into copies only if a live measurement demands it. The expeditions and the night ruins are private to each group; the list of private places is open and more may join it. DEC 2026-10-23 (the world's structure, owner 19.10); DEC 2026-10-17 (no end); DEC 2026-12-16 (private places, owner 16.12).
- The first map: a 96 x 96 valley floor ringed by snowy mountains with three passes, hard routes found by exploring. DEC 2026-10-28 (the first map, owner picked A).
- The first night is held by size, not by a lock: the walk to another world takes longer than the daylight left at waking. GR G71.
- A rock face blocks both ways and a crossing suits the place; a jump goes up one level and down any height; paths wind (no straight run over 8 tiles). GR G68, G69; DEC 2026-11-22 (the jump and the fall, built 0.34.0).
- The valley is each player's own: nothing one player does changes the shared world for good; other players are met past its edge, silhouettes in the mist until then. DEC 2026-12-05 (the story turns from mending to sight).
- Players can hurt each other only in a marked zone in the wild. DEC 2026-10-23 (world structure, 6).
- The layers of play (solo, then friends in the one world, then everyone) come in the order accounts and server, presence, chat last. DEC 2026-10-17 (the order from here); MODES.md is a recommendation beyond that (see Open).
- Player houses and plots are paused. DEC 2026-10-10. The 3D game at `/play3d/` is locked (the owner, 2026-12-24): nothing is built or carried across there until the owner opens it (decisions/2026-12-24-the-3d-door-is-locked.md). AGENTS.md.

**Danger and combat**
- Town, ground at danger level 0 and a burning camp are safe; the night and the mist hunt; nobody falls unwarned; health is the one bar; a death costs the outing and leaves a pack any player may take for a game day. GR G30-G33, G81.
- A hazard is a rule, not a roll: gear answers a place's condition, a run to a safe place answers a hunter. GR G34.
- The valley has one fight: the axe against the wolf at night, client-local, `combat.enabled` 1, no saved trace. GR G35; DEC 2026-12-15 (the valley has one fight, owner 15.12).
- The full fight frame (answered 20.10, not built): real time on the server's own tick; a foe shows two bars with no number; noise turns every head; a fight reads the build, the attributes and the hand. GR G78, G83, G84, G86; COMBAT.md. A number pops up on each hit; the bar carries none (G83 holds for the bar). DEC 2026-12-16 (owner 16.12); the pop-up is not built, and DEC 2026-11-25's number beside the bar (#866) goes when it is.
- Menace at PEGI 16 and ESRB T: blood and a body may show, small and brief; nothing close up, dwelt on or sexual. GR G46; TONE.md; DEC 2026-10-23.

**Progression and the skill tree**
- A character grows by doing (a school's level rises with the active seconds of its own verb) and by choosing (every level pays a point; points buy nodes). A school's mastery is about 45-55 active hours, 800+ in all. PROGRESSION 1, Q1, Q3; DEC 2026-10-25.
- Six schools on develop (cooking, digging, fishing, foraging, handcraft, woodcutting); Strike, Aim and Guard are reserved with their nodes waiting for the first foes. `content/core/schools/`; PROGRESSION Q2.
- Attributes are bought to 5 with points and worn gear adds on top, no fixed cap; respec is limited; experience comes only from a player's own actions, a group never carries. PROGRESSION Q4, Q5, Q7.
- The body is two bars, health and experience, no hunger, cold or tiredness meter; harsh places slow and drain by grade and gear answers them; food heals, dishes give timed effects, sleep only saves. PROGRESSION Q8, Q8a, Q8b; GR G32.
- Crafting is a road, not the road; rare is capacity and gates, never a timer; worn things help work a little under one power cap. GR G38, G41-G45.
- Tree first: every mechanic a player can grow in takes a place in the tree when it is designed, and every pull request says where. DEC 2026-10-25, 2026-10-27; AGENTS.md.
- The tree screen is a radial map to pan and zoom: the race in the middle, a wing per school, no numbers on it. DEC 2026-10-23 (frame S1).

**Races**
- Three races, human, elf and skeleton, each a returner from a different fold of the valley. STORY 1; DEC 2026-10-22 (decision 9).
- A race changes how, never whether: lines and step variants differ, no door closes; the world's grade moves a race's two home attributes by plus or minus one. GR G70.

**Story and tone**
- The players are returners, never chosen ones; the number of folds is open; the mist shows each returner silhouettes of other ages. STORY 1; DEC 2026-12-05.
- The narrator never states the past and every claim about it has a speaker; three beliefs (Menders, Wakers, Keepers), none the right one; a hidden lean toward each, no number on screen. STORY S1, S2, 3, 4.
- Plain words, the valley's own names, one voice per character, English only (owner, 8.10). GR G19-G22. The game is named Loomvale. DEC 2026-10-26.

**Interface and sound**
- Every window and the HUD wear frame D: lacquer black with antique gold, a hairline frame, Cinzel for titles and Jersey 15 for text, tap targets 48 px or more on a phone (44 px on a desktop window; the phone's action buttons 64 px or more at 360 px high and up, DEC 2026-12-16). DEC 2026-10-28, 2026-10-30. Item names take their rarity's colour. DEC 2026-10-29.
- One narrow right window (outfit over bag, trader over bag); the skill tree full screen over the painted landscape. DEC 2026-12-05 (the windows' layout). Chrome is one warm ramp with dark wells and the world steps back behind an open window. DEC 2026-12-08.
- The world carries play and menus carry information; nothing is built in the world only to open a menu. GR pillar 4, G10.
- Sound rules: every beat has a sound, nothing important lives only in sound. GR G24-G27. Music is sampled instruments by default with the synth a per-player setting. DEC 2026-10-30.

**Audience and scope**
- Loomvale is multiplayer and has no end: it is as long as the community builds it, and its developers extend it ([docs/creators/README.md](../creators/README.md)). DEC 2026-12-16 (owner 16.12), 2026-10-17, 2026-10-26.
- A typical session's length is **open**: no number is set (see Open).
- Out of scope now: the wide world past the valley, the 3D door as a gate, the developers' area as a valley gate, telemetry as a product, houses and plots (VALLEY_CHARTER 5; DEC 2026-10-10); a public provenance page for AI-drawn art is deferred by the owner (16.12) and its record stays in the drafts store. DEC 2026-12-16.

**Devices**
- The measure is the full desktop frame of 1920 x 1080; the phone is an adaptation, landscape only (844 x 390 measured), with the landscape controls skin B. DEC 2026-11-04, 2026-11-20, 2026-11-01; VALLEY_CHARTER.
- Frames stay smooth: no frame over 50 ms and at most 20 over 20 ms in the 40 s walk, measured on the preset Auto picks. VALLEY_CHARTER 6 (the manager's ruling).
- 60 fps is the minimum on every device; there is no 30 fps fallback; weak devices are not considered for now. DEC 2026-12-16 (owner 16.12).
- The normal movement is the light run at 364 ms a tile, a slow walk at 520 ms (T on keys, a gentle stick tilt); a firm push runs. DEC 2026-12-05 (owner, walk-pace-0512), 2026-11-27.
- Sign-in is an external login with no password of the game's own; a caught bot's account is held for review. DEC 2026-10-23 (world structure, 8, 9).

## 2. Look

**Style and scale**
- The valley's base look is the painted new world (still B), built forward by one hand: ground, then the things on it, then their shadows. DEC 2026-11-22 (owner); DEC 2026-11-30 (E1, owner).
- The general experience is 3D and the graphics are pixel art: places and bodies move at the screen's pixel, drawings stay on the art grid. DEC 2026-12-15 (her place is free, owner 15.12).
- A tile is 64 art pixels; at 1080 one art pixel is three screen pixels (zoom 3), 10 tiles across. DEC 2026-11-11 (zoom 3); STYLE 1.
- A camera of 30 degrees, one number for the ground and for what stands on it, allowed range 24 to 36; the camera does not turn. DEC 2026-12-07 (owner); DEC 2026-10-26 (rotation deferred).
- What stands is drawn at full height; only what lies on the ground is compressed by the camera. DEC 2026-12-12 (owner).
- Sprites and ground tiles are whole hard pixels from 32 core colours plus declared ramps, baked light from above, an ink outline on every kit sprite but animals (a figure's outline is by race, see Figures). STYLE 2; DEC 2026-10-23, 2026-10-31.
- What the engine draws over them (grade, light, shadow, night, fog) is continuous. DEC 2026-11-04 (foundations alignment).
- A medium (smoke, fog, light, glow, water's surface, sparks, rings, hits) is drawn smooth at the screen's resolution; a body (leaf, bird, butterfly, the flame's tongues) stays in art pixels. DEC 2026-12-12 (owner), 2026-12-09 (owner).

**Figures**
- The adult figure stands 50 art pixels (155 screen px, 14.4% of the screen's height); animals take the same reduction. DEC 2026-12-16 (figure 50, owner 16.12).
- A figure's drawing reaches the screen at full resolution, smooth sampling, not the art grid. DEC 2026-12-16 (full resolution, owner's pick 3, 16.12 12:4x). Built in #1417, labelled to land; its DECISIONS entry is on that branch.
- The races keep their heights on purpose: elf about 1.13 of the human, skeleton about 0.81. DEC 2026-12-14 (owner).
- The default human looks are the orange-haired woman and the short-bearded man; the figure is the draw-08 dressed figure. DEC 2026-12-14 (owner), 2026-12-12 (owner).
- A figure's outline is by race: the halo is a trait of the race, light for the elf, black for the skeleton, none for the human, round and soft. DEC 2026-11-12, 2026-12-08 (owner). The ink-or-none A/B is closed. DEC 2026-12-16.
- A grey, semi-transparent circle on the ground under each figure, only to mark it: decided (owner 16.12), built later. DEC 2026-12-16.
- Animals wear no outline and are shaded in three tones. DEC 2026-10-31. The three races' looks were picked 2026-10-27 (human A, elf E4-A, skeleton B). DEC 2026-10-27.
- A thing in the hands keeps its world size. STYLE 1b (owner, 26.11).

**Light and atmosphere**
- One sun: every shadow of a moment falls one way and turns with the hour; day pick B is a darker ambient, a longer shade with a warm edge. DEC 2026-12-08 (owner); sun strength is weather times cloud. DEC 2026-12-07.
- A shadow is sharpest where it meets the ground and softer away from it; a thing lit from the left is never mirrored. DEC 2026-12-08, 2026-12-06 (owner's note).
- The colour is one grade pass fitted to three looks the owner picked: bright day, golden afternoon, lamplit evening. DEC 2026-11-29.
- The night is dark and frightening out in the wild, the town lit by lamps and windows; every light is a smooth pool at the camera's slant; houses light their windows from sunset and go dark one by one. STYLE 5; DEC 2026-12-14, 2026-12-12, 2026-12-13.
- The player carries a torch, never a lantern; the ring on the ground shows only in a fight. DEC 2026-12-05, 2026-12-12 (owner).
- Morning haze and mist give the painted valley its daytime air. Fireflies glow after dark, leaves and butterflies are art-pixel bodies, and the grass is fine threads that move. DEC 2026-12-29, 2026-12-15, 2026-12-14.
- One sky per region and day, drawn from the world's seed. DEC 2026-10-19.

**Motion and feel**
- Movement is free, not tile by tile; the camera follows with an ease that feels the same at any frame rate. DEC 2026-10-18, 2026-12-15.
- She turns 45 degrees every 60 ms and stops over 120 ms (a run is at rest 100 ms after the release) ending on a contact pose; clips follow the distance walked so feet do not slide. DEC 2026-12-13; DEC 2026-12-05.
- Feel first: the game's pace and her moves go before the rest of the valley's look and atmosphere. DEC 2026-12-15 (owner, chat 15.12 22:5x, relayed by the manager).
- Effects are drawn at full quality by default; a ring, a slash, a hit are smooth over the pixel world. DEC 2026-12-09 (owner).

**Interface frame**
- Lacquer black and antique gold (frame D); the gear, trader and shop windows add a crest and a painted hall behind the slots, slots are near-black wells, buttons are drawn plates with depth; the journal, map and settings keep the plain frame. DEC 2026-10-28, 2026-12-08 (owner).
- A place names itself with a banner across the top; entering a house opens a larger room behind a short darken, the roof never see-through. DEC 2026-12-08 (owner), 2026-12-13 (owner).
- The see-through behind tall things stays, with a halo that is a trait of the race. DEC 2026-11-12.

## 3. Out of date

Marked in its page with one line "Superseded by DECISIONS ...", nothing deleted (line numbers are those of the pages after this change). The last row waits for #1417 to reach `develop`.

| Page and line | What it still says | Overridden by |
|---|---|---|
| STYLE 46 (1b intro), 50-79 (tables) | The character is the human body at 67 art px | DEC 2026-12-16 figure 50 (the body shows at 50); the table now carries a column at the figure's 50 and the valley as painted, ratios kept (DEC 2026-12-16, the crossing fixes) |
| STYLE 106 (3, grounds) | A ground is fill tiles and scattered motifs | DEC 2026-11-22 base look painted, 2026-11-30 E1 (for the valley) |
| STYLE 139, 141 (4, edge and direction rows) | Cast edge and direction "under A/B" | DEC 2026-12-08 day light B and one sun: a soft warm edge, one way, turns with the hour (the pixel door keeps its flat ink) |
| STYLE 157 (5, the pool) | Two hard steps, then four | DEC 2026-12-14 one smooth curve at screen resolution |
| COMBAT 7 (status paragraph) | The fight tick is switched off (`combat.enabled` 0) | DEC 2026-12-15 the valley has one fight (set to 1, client-local) |
| ART_SYSTEM 18-20 (1, the ladder L0-L3) | The ladder of stills is the next step | DEC 2026-11-22 painted base look, 2026-11-29 grade pass, 2026-12-08 day light B |
| STYLE 39 (1, the frame rule) | The kit is drawn with nearest sampling | DEC 2026-12-16 full resolution (figures only, #1417); to be marked in the page when #1417 lands |

## 4. Open

- **Bush height**, 0.9 or 0.5 of a character (STYLE 1b, A/B since 2026-11-04): no pick recorded.
- **Modes**: of MODES.md's five questions the first is answered (a shared world, private expeditions and night ruins, DEC 2026-12-16); a "solo" switch, group size, where co-op sits and visits while houses are paused have no owner answer recorded.
- **A typical session's length**: the owner has not set one (DEC 2026-12-16); the first ten minutes and the day summary are not read against any.
- **The open world's calls D1, D2, D4, D5** (OPEN_WORLD 4, a draft: the edge's look and landmarks, creators asking for new ground, a safe place far out, walking in prices): only parts are answered (DEC 2026-10-23 items 2, 3, 5; the one far shape, DEC 2026-12-05); no entry found that closes them.
- **Weather and sky looks** that wait for stills: the day haze at the valley's edge, the far shape's look, how "ceramic" the smoke reads (DEC 2026-12-05, 2026-12-12).
- **The HUD's arrangement on the full 1920 x 1080 frame** (tracker, meter, chips, small map): frame D styles them on phone, desktop and landscape and the 2026-12-05 layout covers windows only; no pick of the arrangement was found.
- **The wide world's look** past the valley: nothing is decided on its regions' looks or its landmarks.
