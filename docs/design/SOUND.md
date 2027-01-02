# Sound: the effects measured, three town-theme listens, and the source question (2026-10-30)

**Status:** 22.12. The effects cut and the sound by distance of section 1 are built (section 1.4). The music by state of section 5 ships, sampled by default with the synth as the player's switch (section 5.4; the owner, 30.10). Sections 2 to 4 are the record of how that was chosen.

A design page. The owner, 30.10: "the sound effects need to be reduced, and the soundtrack will need enriching". The music direction step filed on 21.10 (DECISIONS 2026-10-21, "Three gaps of 21.10", the music gap) is current from today. The rules are in [GAME_RULES.md](GAME_RULES.md), "Sound and music" (G24 to G27), and are not repeated here; the beds by place are DECISIONS 2026-10-11. On 30.10 every sound was the synthesizer's (`game/src/audio/`) and the game shipped no audio file.

## 1. The effects, measured

### 1.1 How it was measured

The phone opening of the e2e harness (`game/e2e/opening.ts`, `E2E_ONLY=phone`: the elf on the west bank, touch only, 390 by 844) was played headless on 30.10 from the title screen to the wake in town, with every `sound.sfx` and `sound.jingle` call logged in the page with its time and options. The whole opening took 521 s; the effects ran from 3.7 s to 508.6 s, so the window is the first 8.5 minutes, the whole opening (it ends before the tenth minute). Headless Chromium runs the audio context suspended, so the counts are the effects the game asked for, which is what a player with sound on hears (`sfx()` plays every ask once the context runs and the mute is off). The night bed's ruin bell, the birds of the day bed and the fire's pops are ambience, not effects, and are not counted.

The scripted player is quicker than a person: it walks the shortest way, never waits and reads no line. The counts per minute are therefore an upper bound; the before and after ratio is what holds.

Peak and length come from rendering each effect alone with `playSfx` at gain 1 and no detune in an `OfflineAudioContext` at 44.1 kHz. "At the speaker" multiplies by the effects bus (0.8) and the master (0.8) before the compressor (`audio/index.ts`), and by the call's own gain where the call passes one. For scale: one lead note of the valley song reaches about -20 dBFS at the speaker (lead 0.22 times the music bus 0.45 and the master), and the song's loudest moment about -7 dBFS.

### 1.2 The table

| Effect | Its cause (the beat on screen) | Played in 8.5 min | Repeats inside 1 s | Peak at the speaker | Length |
|---|---|---|---|---|---|
| `click` | a press the dialogue answers; the name carved | 116 | 91 | -24.5 dBFS | 0.04 s |
| `voice` | a named speaker's syllable, one per 4 letters typed, at gain 0.8 | 107 | 97 | -27.4 dBFS | 0.09 s |
| `dig` | a blow of a dig (the arm lands, dirt flies) | 100 | 90 | -21.1 dBFS | 0.22 s |
| `wings` | birds lift over a find the mist hides (cue `birds_lift`), by its row of the distance table (1.4) | 47 | 33 | -25.6 dBFS at most | 0.90 s |
| `pluck` | a pick graded (berries, herbs); eating | 45 | 20 | -21.1 dBFS | 0.08 s |
| `pickup` | an item gained (toast) | 24 | 0 | -11.6 dBFS | 0.16 s |
| `jingle:found` | a first-of-kind item in the journal (17), the riddle solved (1) | 18 | 0 | -5.8 dBFS | 0.75 s |
| `thud` | a blow on a tree; the tree lands; hurt | 17 | 11 | -13.4 dBFS | 0.18 s |
| `perfect` | a perfect grade; an attribute point; a recipe or a tree node learnt | 11 | 0 | -11.3 dBFS | 0.15 s |
| `jingle:quest` | a task done; a place restored or built | 10 | 0 | -5.2 dBFS | 2.31 s |
| `ui` | a task opened | 8 | 0 | -17.2 dBFS | 0.07 s |
| `crack` | a blow past the middle of a felling (0.5 to 0.75); the tree falls (0.9); a tool breaks | 8 | 5 | -17.7 to -14.3 dBFS | 0.25 s |
| `strike` | a blow on stone; the strike game's hit | 7 | 4 | -14.5 dBFS | 0.12 s |
| `coin` | gold in or out (toast); the coins reach the purse | 6 | 3 | -22.2 dBFS | 0.25 s |
| `step` | walking in at a shop's door | 4 | 0 | -46.0 dBFS | 0.02 s |
| `jingle:level` | a profession's level | 3 | 0 | -4.0 dBFS | 2.40 s |
| `bell` | the far bell of the first mend (0.18, low-passed); a fall | 2 | 0 | -25.4 dBFS or less (far) to -10.5 dBFS | 3.0 s |
| `whisper` | the ruin's whisper near a ruin slot | 1 | 0 | -28.6 dBFS | 1.5 s |
| `growl` | a predator has seen the player | 1 | 0 | -10.6 dBFS | 0.75 s |
| **All** | | **535** | **452 gaps under 1 s** | | |

Not heard in this run: `snap`, `tug`, `rustle`, `hammer`, `sizzle`, `douse`, `back`, `miss`, `good`, `safe`, `plop`. Their peaks at the speaker, for the proposal below: `douse` -13.6 dBFS over 0.85 s, `sizzle` -14.8 over 0.5 s, `safe` -21.0 over 0.59 s, `miss` -23.2, `back` -17.3, `snap` -11.9, `plop` -18.2, `rustle` -18.2, `hammer` -16.3, `good` -17.2, `tug` -29.7.

**63.1 effects a minute** over the opening; 36.8 a minute without the dialogue's click and voice. The busiest minute (the fifth, the dig loop at the ruins) had 106.

What the numbers show:
- **The found jingle is not rare.** It rang 18 times in 8.5 minutes, 17 of them for the first of a kind of item reaching the journal (the kernel's `discover` event, `ui/feedback.ts`), once for the riddle. G25 means it for a find the player could not count on; a first berry is not one. G24 asks for a journal entry to have its own short effect, and today it borrows the jingle.
- **One batch stacks up to six cues in 0.7 s.** At 25 s one pick played `pluck`, `pickup`, `perfect`, `found`, `level` and `quest`, two of them jingles that each duck the music. `feedback.ts` already says "a jingle carries a batch on its own", but still plays the small cues first.
- **Birds lift in flocks of sounds.** One step that starts the cue on several tiles played `wings` up to ten times in two seconds (at 155 s and at 228 s), each 0.9 s long, so they lay on top of each other.
- **The talk is the densest sound.** Click and voice are 223 of the 535; a voice syllable every four letters is about seven a second while a line types.
- **The effects sit 9 dB over the tune.** `pickup` and `perfect` reach -11 dBFS and the jingles -4 to -6 against a lead note at -20, so the effects, not the music, are what a player hears.

### 1.3 The proposal, in numbers

Every visible beat keeps a sound (G24) and the found jingle becomes rare again (G25). Nothing here is built; the same numbers go to the 3D door (`play3d/world3d.ts` calls the same effects for the same beats). (The 3D door is locked, 2026-12-24: nothing there is owed.)

Quieter (the target is the peak at the speaker):

| Effect | Today | Target | How |
|---|---|---|---|
| all jingles | -4.0 to -5.8 dBFS | -9 to -11 dBFS | the jingle voices' gains times 0.55 (lead 0.24 to 0.13) |
| `pickup` / `pickup-tool` | −22.4 dBFS material, −19.0 dBFS tool | Owner judges the level on a film | Both approved gains doubled (+6 dB). Peaks measured at the speaker with nominal take gain and default effects and master levels, before the stereo panner. |
| `journal` | −22.4 dBFS material, −19.0 dBFS tool | Owner judges the level on a film | The same recording at the same gain, followed by the page tick (−33.1 dBFS in an offline render). |
| `perfect` | -11.3 | -17 | base gain 0.5 |
| `thud` (a blow) | -13.4 | -18 | gain 0.6 on a blow; the tree's landing keeps 1 |
| `strike` (a blow) | -14.5 | -18 | gain 0.65 |
| `dig` | -21.1 | -24 | gain 0.7 |
| `voice` | -27.4 | -30 | gain 0.8 to 0.6 |
| `snap`, `douse`, `sizzle` | -11.9, -13.6, -14.8 | -17 | gain 0.55 |

Shorter:

| Effect | Today | Target |
|---|---|---|
| `wings` | 0.90 s, eight beats | 0.50 s, four beats |
| `douse` | 0.85 s | 0.50 s |
| `sizzle` | 0.50 s | 0.35 s |
| `dig` | 0.22 s | 0.14 s |

Merged into one:
- **A batch speaks once.** A batch with a jingle plays that jingle alone (level, then found, then quest); a batch without one plays at most two small cues, in the order journal, coin, task, perfect, pickup. Tools, weapons, torches and wearables use the leather recording. Other items use the grab. When a batch includes both kinds, only the tool pickup sounds. Every toast still shows.
- **The journal gets its own sound, and it is short.** A first-of-kind item plays its own pickup recording followed by a soft page tick. When both kinds are gained together, the batch plays the tool recording and adds the tick if the tool is a first-of-kind item. The found jingle stays for a rare dig, a recipe scrap and a riddle solved: 18 in this run becomes 1.
- **One coin per gold.** The coin of the toast and the coin of the purse landing are one sound: the landing's, when coins fly.
- **One sound per blow.** On stone, a blow past the middle plays the crack in place of the strike, not both. On wood every blow is the axe (26.12).

Stopped where the cause repeats inside a second:
- **`wings` once in 1.5 s.** The flocks of one step are still drawn; they share one sound.
- **`voice` every 8 letters, not 4** (`VOICE_EVERY` in `ui/dialog.ts`). The text still types; the speaker's pitch still says who talks.

The result on the same run, counted by replaying the log under these rules:

| | Before | After |
|---|---|---|
| Effects in 8.5 min | 535 | 410 |
| Effects a minute | 63.1 | 48.4 (-23 %) |
| Effects a minute without click and voice | 36.8 | 28.3 |
| Jingles | 31 (found 18) | 12 (found 1) |
| Gaps under 1 s between two effects | 452 | 324 |
| Peak of the loudest common effect | -11.3 dBFS | -17 dBFS |

What stays as it is: `click` (one per press; the e2e asserts it), `growl`, the fall's bell, `whisper`, `step`, `ui` and the beds. The night bell keeps its sound; in the 2D world it has hours (2027-01-02): one stroke at 20:00, at midnight and at 04:00 (`BELL_HOURS`, `game/src/audio/night-bell.ts`), the same moment for every player at that hour, and none when the hour was slept through. The two old lanterns' flames dip as it rings, and the crickets hold their breath for 3 s.

### 1.4 As built, and the sound by distance

Built in `feat/sound-effects-cut` (30.10) as section 1.3 wrote it, with one addition the batch rule needed: a danger cue (seen, a fall, hurt) ranks before the earned cues, so a growl is never the cue a batch drops. The rules live in `game/src/audio/heard.ts`, tested in `game/test/audio/heard.test.ts`; the 3D door's blows follow the same rule (`play3d/world3d.ts`).

**The distance table** (CR-113; the owner, 26.12: sounds carry by common sense). `game/src/audio/distance.ts` has one row for each sound of a place, and everything reads it: effects, fires, the brook, frogs, the shop sign, a wolf's calls. One source, one row, whoever makes it. Each effect call says where its cause is, `heard: { owner, tiles, dx, as }`, and `as` names a row when it is not the effect's own: a thud is a blow, a wolf's paws or a tree coming down.

| Sound | Whole up to, tiles | Gone at, tiles | Why |
|---|---|---|---|
| the bell of a mended place | 8 | 60 | rung to call a valley |
| a wolf's far howl | 6 | 40 | made to carry at night |
| a tree coming down, a stone splitting | 5 | 30 | a tree or stone gives |
| axe, pick, hammer | 4 | 24 | iron on wood or stone |
| a wolf's growl and snarl | 4 | 24 | a warning, kept as was |
| a roe's fawn | 4 | 28 | a fawn, thin and shrill |
| the owl | 4 | 26 | a hoot over quiet night |
| a crow | 3 | 22 | a harsh, loud caw |
| a woodpecker | 3 | 20 | a beak on hollow wood |
| a dove | 2.5 | 17 | low and soft, carries |
| an unseen songbird | 2.5 | 15 | small, but sings from height |
| the camp's fire, the town's | 2 | 14 | logs, a camp around it |
| a large stone into water, or landing | 2 | 14 | a heavy stone comes down |
| frogs | 2 | 13 | small but shrill, many |
| a wolf's bite | 2 | 12 | jaws snapping shut, sharp |
| birds lifting | 2 | 12 | three birds at once |
| a sparrow | 1.5 | 10 | a thin chirp, near ground |
| the crickets of the night | 2 | 10 | tiny but shrill, many |
| a wolf's landing, a small stone's on land | 2 | 10 | paws, a small stone |
| a brook, up to 2 tiles wide | 1.5 | 8 | narrow water over stones |
| a fire the player kindles | 1.5 | 8 | a few sticks burning |
| a trowel | 1.5 | 8 | a trowel in earth |
| a house door | 1.5 | 8 | a house door shutting |
| the ruin's whisper | 1.5 | 8 | a secret, found close |
| a fish rising, a small stone into water | 1.5 | 7 | one plop in water |
| the shop sign | 1.5 | 6 | a board on its hook |
| the insects at noon | 1.5 | 6 | a hum in the grass |
| a hare running | 1 | 6 | a thump, light paws |
| a stone fire bowl | 1 | 5 | a flame, no logs |
| the float of a line | 1 | 5 | a cork on the water |
| steps, plucking, the bag | 1 | 5 | steps, cloth, a stem |
| the cat in the shop | 1 | 3 | a small cat, asleep |

- **Level**: whole up to the first number, then half for each doubling of the distance (6 dB), and over the last third it also fades to nothing, so no sound is cut off as she walks away.
- **Highs**: they go little by little, from 14 kHz where the sound stops being whole to 1.2 kHz where it is gone. The edge of the view changes nothing.
- **Side**: one rule, `sideOf`: in the middle beside her, toward its side as it is farther, never in one ear alone. Distance is as the crow flies.
- **Walls**: every row of the table says what a house leaves of its sound (`inside`, with why), and a row without it does not compile. `dull`: half its level and nothing over 1300 Hz, from as far as it carries (the bell, a howl, a falling tree, the work's iron, the owl, the rain). `near`: the same, but only from the roof or beside the walls, within `HOUSE_NEAR` (4 tiles) of the doorstep; farther off it is not heard (the birds, the animals, a door). `shut`: not heard (fires, water, frogs, crickets, a sign, a whisper). `same`: it is in the room. One function answers for them (`intoHouse`, distance.ts), but for the wind, the thunder and the music. The wind keeps half its level and a low band (`windBedOf`, beds.ts). Thunder has walls of its own: 0.65 of its level and nothing over 1300 Hz when far, 0.85 and 3000 Hz when it falls near (`THROUGH_WALLS`, thunder.ts). The room's own fire is never quite gone within its four walls.
- **Thunder** goes by metres, 50 to 2200, and is heard everywhere.
- **No place** (`NO_PLACE`, each with its reason): rain, wind, leaves, music, and the wolf's rising layer, a warning that keeps its own curve. The wide river is calm and has no sound.

`game/test/audio/distance.test.ts` holds it: an effect without a row does not compile, nearer is never quieter, past its end a sound is silent, and the loud carry further than the soft. The howl's end is also `howl_tiles` in the params, and a test keeps the two equal.

**Whose cause it is.** `owner` is `self` (the default), `world` (a wolf, a ruin, birds) or `other` (another player). Another player's own cues are silent by rule whatever the distance: `coin`, `pickup`, `pickup-tool`, `journal`, `ui`, `back`, `perfect`, `good`, `miss`, `click`, `safe` and `bag`, the sounds of a purse, a bag, a page or a press. Their work in the world (`axe`, `shovel`, `thud`, `strike`, `dig`, `crack`) has the rows the player's own has: a chop nearby is heard, one 24 tiles away is not. No call passes `other` yet; it waits for the server to send other players' beats.

**Today's cases.** The wolf's growl when it sees the player is placed at the wolf (`hazardHeard`, in both doors), its snarl, bite and landing where it stands, the whisper at its ruin tile, the birds and the fish at theirs. The far bell rings 42 tiles off. The player's own axe and pick are placed too, and stand within the near range. No NPC makes a blow sound today; when one does, its call passes `owner: 'world'` and its place, and the table does the rest.

**Measured.** The same phone opening played headless on the new build, every call logged with whether the rules silenced it (524 s, the effects from the title to the wake):

| | Before (develop) | After (built) | Section 1.3 projected |
|---|---|---|---|
| Effects that sounded | 535 in 8.48 min | 406 in 8.54 min | 410 |
| Effects a minute | 63.1 | 47.6 (-25 %) | 48.4 |
| Without click and voice, a minute | 36.8 | 27.9 | 28.3 |
| Jingles (found) | 31 (18) | 13 (2, both the kernel's riddle event) | 12 (1) |
| `voice` | 107 | 52 | 54 |
| `wings` | 47 | 14 (33 inside the 1.5 s gap) | 15 |
| `pickup` / `journal` | 24 / 0 | 6 / 11 | 6 / 12 |
| `coin` | 6 | 3 | 3 |
| `thud` / `strike` / `crack` | 17 / 7 / 8 | 11 / 7 / 8 | 11 / 7 / 8 |
| Gaps under 1 s between two effects | 452 | 317 | 324 |

**Every voice of the land comes from somewhere** (26.12). A bird that is not drawn (songbird, owl, later a dove and a woodpecker) keeps a tree of its own (27.12, `game/src/audio/singers.ts`): the map's trees are shared out among grounds of 12 tiles (an owl's: 24), one bird a ground, and it sings from one tree for a spell of 1 to 3 minutes (an owl 1.5 to 4.5), then from another tree of its ground. The tree, the bird and whether it sings at all come from the map's seed and the clock, so two players hear the same bird from the same tree; the tree is picked as a spell begins and at no other look. Which birds a tree may have is said by the ground it stands on (28.12, `areas` in the distance table, `game/src/audio/areas.ts`): a songbird sings in the wood and the meadow, an owl also at the ruins, a woodpecker in the wood, a dove in the town. An area whose birds have no approved recording yet (the shore, the ruins by day, the town) has no unseen bird. At most three small birds and one owl are heard at once, more of them sing at dawn than at noon, and none begins a call with her under its tree. While any call sounds, its level, its side and its highs follow her walk, four times a second. All its numbers are start values (OPEN). Crickets and insects are heard from the nearest meadow and fade as she walks out of the grass. An animal that is drawn is heard from where it is drawn (`game/src/audio/wild-calls.ts`): the sparrow, the crow and the roe call at uneven times in hours of their own, and those and the hare are heard when they run or lift off, once for all that go together. At most two of them call within two seconds, a wolf near silences the calls, and an animal out of reach is not looked at. The cat on the counter of Pell's shop purrs a while and then lies still, heard only close by. As she steps out, the purr and the hearth end: nothing of a room is heard on the street. A voice is silent until its recording is approved: it is then one row in `VOICES` (`game/src/audio/recorded.ts`).

**The voices that are recordings** (26.12): the owl (four takes), the songbirds (three), the frogs, the crickets and the fawn (two each), the crow (six), the sparrow (six, the quiet chirps alone), the hare's thump (two) and the cat's purr (one loop in two halves) in `VOICES`, and the wolf's howl (three), snarl (five) and warning growl (one) in `RECORDED`. Of the snarls the fifth, the owner's pick, comes about every second leap (`lastOften`), at the measured loudness of the other four. A growl and a snarl warn, so the rain gives way under them by 4 dB for their length, and in a heavy rain they are up to 7 dB louder (`threat.ts`, start values): beside the player at least 3 dB over the rain between 200 and 2000 Hz. Each file is asked for when its voice may soon be heard, and the owl, the frogs, the crickets and the wolf are made by code until it has come; a bird of the trees is silent until then. The frogs stand level with the crickets (27.12): the loudest 50 ms of a call is near -35 dB A-weighted at the speaker, 14 dB over the made frogs the owner found too soft and 7 to 8 dB under the owl. The woodpecker, the dove, and the running and lifting off of the animals have no recording yet and are silent. No recording is asked for before the player wakes (`game/test/audio/before-the-wake.test.ts`).

**What falls silent at night** (24.12, `NightHush` in `game/src/audio/nature-schedule.ts`, both doors). A step within 4 tiles of the water silences the frogs until 3 s after the last one: the player stands still, or has gone. A wolf that is out within 6 tiles silences the frogs, the owl and the crickets until it has been farther for 4 s. Out in about 1 s, back in about 2.5. The wolf's eyes are its visible twin (G27). When the sound of a blow up to 800 m off arrives (`BLOW_NEAR`), the frogs, the owl and the crickets are silent for 8 s; then one dares, the frogs where their water is near and else the crickets, and 8 s later the rest. In a pouring rain (from 0.6 of the drawn rain until it is under 0.5) the crickets and the owl rest and the frogs go on.

**By a burning fire** (24.12, `game/src/fireside.ts`, both doors). On safe ground within 6 tiles of a fire that burns, the night's music plays at 0.3 of its level, no whisper comes, no eyes open within those 6 tiles, and a wolf that only keeps its post has no prowl layer and does not silence the crickets. A hunt, a strike at the wolf, a step off the safe ground or the fire's end gives it all back: the prowl and the silence within about a second, the music in about 1.5.

**Thunder is a recording** (26.12, `game/src/audio/thunder.ts`, both doors). `THUNDER_TAKES` is the table of takes, one row a file, with how often each reach draws it. One strike in fourteen is a nearest one, 50 to 150 m off; up to 700 m is close, up to 1400 m near, and beyond that far. The tearing take is the nearest strike's usual thunder and no other's. No take comes again within the next three strikes, and each playing has its own side, level and highs by distance, pace (12% either way) and length of roll. The blow comes after the flash by the distance over the speed of sound, as before; the tearing take crackles for 1.3 s before its blow, so the nearest strike is led up to: two faint flickers with the crackle, then the bright flash and the blow almost together. The flickers count in the limit on flashes a second, and a player who asks for less motion has the sound alone. The files are asked for when a storm is charged, and until they have come a strike is silent. Inside a house it is the same strike, take and delay through the walls. Under ground, in a home's cellar, a strike beyond 800 m is not heard, a nearer one is a low roll (half its level, nothing over 400 Hz, `CELLAR`), and no rain sounds, for there is no roof for it to fall on. **Thunder is heard while the heaviest rain falls**, on a small speaker (over 250 Hz), at every distance a take is drawn for: a far one stands 10 dB over the rain, any nearer one 11 outside and 14 in a house, as the two the owner approved do by the same measure, and nearest, close, near and far stand one over the other in both places (`game/test/audio/thunder-over-rain.test.ts`). The rain goes on under it and only dips, to 0.75 (`RAIN_DIP`); under a blow up to 150 m off it gives way by 9 dB within a tenth of a second and comes back over two to three seconds (`RAIN_UNDER`), less and less out to 800 m. A new take is measured with `measure-thunder.ts`, then its `gain` and `clear` are set until that test passes, which also holds its peak under full level at full volume.

**A burning fire is a recording** (26.12, `game/src/audio/fire.ts`, both doors), with no loop (29.12). Its ticks, snaps and pops are cuts of one real fire (`game/public/sounds/fire.mp3`, CC0), each at the moment its sparks fly, by the wood, the stage, the wind and the rain (`fire-cracks.ts`). Under them lies a low, slow roar: takes of 4 to 7 s of the same recording under 450 Hz, each laid into the next over 1.5 s, at a level that follows the flame's heat over about a second. Roar and crackle stand to each other as in the recording, within 3 dB, and the roar beats no quicker than it (`game/test/audio/fire-recording.test.ts`). The nearest burning fire and the camp's are one voice, at the louder of the two; a room's hearth is another, without the recording's rumble under 180 Hz, and without its highs behind iron. The file is fetched after a fire was heard for 8 seconds; until it has come, and when it does not, a fire is silent.

**What falls into water is a recording** (26.12, `game/src/audio/plops.ts`). A small stone that sinks has four takes, a large one five, with the low thump of its weight and about 6 dB louder than the small (27.12), a fish that rises three; the float of a line comes down as the smallest stone, quieter. No kind plays one take twice in a row. A stone that sinks has no other sound under it; one that comes down on land has the recording of what it met (1.4, the table of recordings). The file (`game/public/sounds/plops.mp3`) is asked for at the first throw or cast, or by the first of them to sound; until it has come the plop made by code stands in. A boat keeps that one.

**Steps and the blows of the work are recordings** (26.12, `game/src/audio/recorded.ts`, played by `takes.ts`): six grounds, water among them, the axe, a breaking branch, a falling tree, the shovel, a house door and clothes, three to ten takes each and never one twice in a row. A file is asked for when its kind is first near the player: the grounds of the map one after the other once the entry has settled, or 10 s into play (`steps-ahead.ts`), and a ground at the first step on it if that comes sooner, a room's boards within 8 tiles of its door, the axe and the tree (or the branch) when a felling begins, the shovel when a dig begins, a door when its label shows, clothes when the gear window opens. A door and clothes are silent until their file has come, or wait a breath for it. Of a door's five takes three shut and two creak long, a slow old door: one of the two comes about one time in ten, never two running. Until it has come the axe, the shovel, a branch and a tree are the sound made by code, and a step is silent. A step is heard when the drawn walk sets a foot down, twice in one round of its poses. Every blow on a tree is the axe. A tree breaks and creaks as it goes over and hits the ground, boughs and all, on the frame it lands; a lying log, which never grew up from a sapling (its resource has no `growth`), only cracks and drops.

**The house, the work, the food and the fight are recordings too** (27.12; `RECORDED_ONLY` in `game/src/audio/sfx.ts`, their rows in `recorded.ts`, which moment asks for which in `game/src/work-sounds.ts`). No sound made by code stands behind them: a moment waits up to 0.6 s for its file and is silent after that. A kind of one or two takes wanders wider in pace and level.

| Moment | Recording |
|---|---|
| A night in a bed; Maru's desk is searched; the map on a wall is read | `bed`, `drawer`, `papers` |
| The map opens, in place of the window's `ui` | `map` |
| A stem or a berry is taken | `gather` |
| Solid food by its texture; a drink, a stew and a bandage keep the made `pluck` | `eat-soft`, `eat-crisp` |
| A thing is put down; a tool breaks | `drop`, `tool-break` |
| A build or a mend: boards; a chest or a campfire; stone | `hammer`, `hammer-light`, `mallet` |
| Every blow on a rock, and its split | `pick`, `stone-split` |
| A lying log drops | `log-drop` |
| A thrown stone comes down on wood, on stone, on any other ground; a small one 3 dB under a large one | `stone-wood`, `stone-stone`, `stone-ground` |
| A fire that was out takes (a log on a burning one keeps `sizzle`); a fire goes out | `fire-lit`, `douse` |
| Small birds lift | `wings` |
| A fish on the line, and drawn out | `tug`, `fishout` |
| The bag is full | `bag` |
| A swing, a blow that lands, a wolf's bite | `swing`, `blow`, `snap` |
| The click of a skeleton's foot, over the ground's step | `bone-click` |

### 1.5 The moments that had none (22.12)

| Moment | Voice | Level |
|---|---|---|
| Gear, Skills, Journal, Map or Settings opens; a tab changes; a button or a race card of the title | `ui` | gain 0.3 |
| One of those windows closes | `back` | gain 0.3 |
| A house door, in and out | `latch`, five recordings of a door, in place of `step` | as approved |
| A blow of a build or a mend, on the beat of the felling | `hammer`, `hammer-light` or `mallet` (1.4) | as recorded |
| The float goes under | `tug`, then the catch's `fishout` | whole |
| The bag becomes full, or something finds no room in it | `bag`: a leather bag or a packed backpack, six takes, in place of `back`; once per filling, never at a step | as loud as the made one before it |
| She puts a piece of clothing on or takes one off | `cloth`, three recordings of a jacket; a jewel and what a hand holds are silent | as approved |
| A sneaking step | the ground's own step | 0.2 of the walking step, open until the owner has heard it |
| A step in water | `step-water`, one take whose pace and level wander wide | as recorded |

A volume slider stands beside the Sound switch, in the settings and in the phone's menu; it is kept with the mute in one stored value. The 3D door has the windows, the title, the water and the volume from the shared code; its door, its building and its float have no new sound yet. `game/test/audio/sfx.test.ts` fails on a voice nothing calls.

### 1.6 The watch: what is let in

The owner, 26.12: no harsh noise, like a river or a wind. Two things hold it.

- **Steady sounds wait for a recording.** `game/src/audio/steady-on.ts` has one switch for each sound that goes on without an end and is made by code: the river, the wind, the rain's hiss on a fire, the hush under a fire, the leaves, the bees, a wolf's breath. All are off (DECISIONS 2026-12-26). The rain is a recording now, three of them on one scale (`game/src/audio/rain.ts`).
- **A wolf nearby breaks a recorded twig** now and then (27.12), and its paws make no sound: no recording of one is at hand. Its howl and its growl stay.
- **Every sound is measured** in `game/test/audio/sounds.test.ts`: the game's own code is rendered without a browser and `ear.ts` marks it GOOD, HARSH or NOISE. A sound that fails is refused, or stands by name with its reason in `OWED`, a list that only gets shorter. A new effect, step, call, jingle, thunder or place bed is measured by itself, and a new file that starts a sound turns the test red; a new kind of sound inside a file already there is added to the list by hand.
- **Every recorded take of `recorded.ts` is measured** by `game/test/audio/measure-takes.ts`, run by hand after a file is added or changed (it needs ffmpeg), and `takes-watch.test.ts` holds its numbers to the same bars; a file that changed without new numbers turns the test red. Four are let in by name, each approved by the owner by ear: the howl, the growl and the fifth snarl are one held note by nature, and the quiet sparrows live in the band that is called harsh. The name frees each of its own mark and of no other.

| Mark | When | Where the bar comes from |
|---|---|---|
| NOISE | a steady line 12 dB over its neighbours for 3 s | the hums taken out on 26.12: 55 Hz at night, 43 Hz by the ruins |
| NOISE | 1.2 s or more without a fall of 12 dB, noise 0.5 or more, and octaves that move less than 2.5 times what still noise moves by chance (1.8 for the recorded rain alone) | the game's own: wind 1.1, rain 1.0, river 1.6, leaves 2.1, hush 2.2 against 12 and more for its thunder |
| DRONE | in a take of 1 s or more, a tone 6 dB over its neighbours that never falls lower than 25 dB under the take | the frog take the owner refused on 26.12 read -22 dB, the nearest approved call -27 |
| HARSH | half the energy or more in 2 to 5 kHz, noise 0.3 or more, over -45 dB | 26 recordings of a real fire: 0 to 34% there |

The numbers refuse what is known to be bad. They do not say that a sound is pleasant: two fire recordings that passed by number were heard as wind, because the low end under 200 Hz swelled. A recording is also listened to, and the owner's ear decides. The bars for steps, cloth and water still rest on the game's own sounds, and move when real recordings of those are measured.

### 1.7 Every drawn thing answers (26.12)

The owner, 26.12: what is drawn is checked for a sound before it goes in. Each kind of drawing has a row in its kit's `sounds.json` ([SOUNDS.md](../creators/SOUNDS.md)): a sound the game plays for it, or `silent` with a reason. `pnpm check` holds the rows to the code (`tools/src/sound/heard.ts`), and what is silent today waits by name in `tools/src/sound/owed.ts`, a list that only gets shorter. A new recording answers its row and takes the name off.

## 2. The listens

Three one-minute samples of the valley song by day as the town theme, each testing one named difference against A. All three have the same day ambience under them (the wind of `audio/ambience.ts` and four bird calls at fixed times inside its 8 to 20 s spacing), go through the game's own buses and compressor (music 0.45, ambience 0.5, master 0.8), and were rendered offline at 44.1 kHz in headless Chromium, peak-normalised to -1 dBFS and encoded as Ogg Vorbis at 96 kbps (about 570 KB each). The scores and the render script are not in the repository; the scores of B are written out in 2.2.

### 2.1 The files

- [2026-10-30-listen-A.ogg](sound/2026-10-30-listen-A.ogg) - **A, today:** the valley song exactly as `songs.valley` plays it (pulse lead, pulse arpeggio, wave bass, the hi-hat from bar 9), with the day ambience under it at the game's levels.
- [2026-10-30-listen-B.ogg](sound/2026-10-30-listen-B.ogg) - **B, the synth enriched:** the same tune with a second voice and a slow pad; 0 to 22 s the riverbank (a held counter-melody), 22 to 44 s the grove (the bass walks and the same counter line is struck an octave up), 44 to 60 s the riverbank again; still the synth, no file shipped.
- [2026-10-30-listen-C.ogg](sound/2026-10-30-listen-C.ogg) - **C, played by people:** the same three parts of the same tune on sampled real instruments (flute lead, nylon guitar arpeggio, acoustic bass) in a small room, no hi-hat; samples from the FluidR3_GM soundfont by Frank Wen, CC BY 3.0, as prerendered by [gleitz/midi-js-soundfonts](https://github.com/gleitz/midi-js-soundfonts).

### 2.2 What B adds, and what it costs

B keeps every note of A and adds four voices, all built from the synth's own `playWave` and `playPulse`:
- **The riverbank's counter-melody** (wave, gain 0.13, a soft 80 ms attack): long chord tones under the lead that move when the lead holds (bars 4, 8, 12 and 16).
- **The grove's walking bass** (wave, gain 0.26): quarter notes, root, third, fifth and a step to the next chord, in place of the held bass.
- **The grove's struck line** (pulse 12.5 %, gain 0.07): the counter line an octave up, each note struck once and left.
- **The slow pad** (two wave tones, gains 0.07 and 0.06, a 1.4 s attack): the tones two chords share, held two bars each, so the harmony under the tune changes half as often; it sits behind a low-pass that opens from 420 Hz to 2.4 kHz over the minute.

The place picks the voice: the riverbank and the grove share the tune and the pad, and only the second voice changes. In the game that is one more channel per place in `songs.ts`, read from the beds' place (DECISIONS 2026-10-11) the way the beds are.

Measured on the same machine, each voice rendered alone for 60 s in an `OfflineAudioContext`, the median of five:

| Voice | Notes a minute | Audio nodes made a minute | CPU for a minute of it | File size |
|---|---|---|---|---|
| today: lead | 69 | 264 | 569 ms | 0 |
| today: arpeggio | 176 | 352 | 988 ms | 0 |
| today: bass | 44 | 88 | 226 ms | 0 |
| today: hi-hat | 18 | 54 | 340 ms | 0 |
| B: counter-melody (riverbank) | 32 | 64 | 166 ms | 0 |
| B: walking bass (grove) | 31 | 62 | 176 ms | 0 |
| B: struck line (grove) | 19 | 38 | 149 ms | 0 |
| B: slow pad (two tones and a filter) | 22 | 45 | 439 ms | 0 |

One place's voices play at a time, with the pad under both: the riverbank adds 166 + 439 = 605 ms of CPU a minute, the grove 176 + 149 + 439 = 764 ms, so B adds at most about 760 ms a minute to the 2.1 s the song costs today (about 1.3 % of one core, against about 3.5 % today, on a desktop CPU in a cloud sandbox; a mid-range phone is perhaps three to four times slower). It adds 0 bytes to the page and at most seven audio nodes alive at a time (the pad's two tones with their envelopes, its filter, one held counter note with its envelope).

### 2.3 Why C is rendered here and not taken from a library

The open libraries the brief names (freepd.com, incompetech.com, opengameart.org, the Free Music Archive) and archive.org, Wikimedia Commons and musopen.org all refused a connection from this session's network on 30.10. GitHub's raw files answered, so C was rendered from the tune through an open soundfont instead: real instruments, the game's own tune. CC BY 3.0 allows a game to ship it with the credit line "FluidR3_GM soundfont by Frank Wen, CC BY 3.0". A finished piece from a library (for example a Kevin MacLeod track, CC BY 4.0, from incompetech.com) is the other half of option C and can be fetched from a machine that reaches those sites; it would be a different tune, not ours.

## 3. The source and its cost

For the owner. Prices are 2026 market ranges as commonly quoted, not quotes; this session could not reach the vendors' pages to check today's figures.

**What big studios do.** A composer (or a team) writes an adaptive score: stems and layers that a middleware (Wwise or FMOD) mixes live by the game's state, recorded with real players or an orchestra; effects are recorded or bought from licensed libraries and designed per event by a sound team. Cost: a known composer at roughly 1,000 to 2,500 USD a finished minute and more, an orchestra session in the tens of thousands, a sound team on salary; Wwise and FMOD are free under small budgets and paid above them. Page size: a middleware's web build adds 1 to 3 MB of WebAssembly before the first sound bank, and a score of 30 to 60 minutes is tens of megabytes. Built for a download, not a page on a phone.

**What an indie of our size usually does.** One of three:
- **A composer on a per-minute rate.** Newer game composers ask roughly 100 to 500 USD a finished minute, established ones 500 to 1,500. Our needs are about 8 to 10 minutes (the town theme and its two place variants, the night, the chase, three jingles), so roughly 1,000 to 5,000 USD at the lower rates. As files (Opus at 64 kbps, about 480 KB a minute) that is 4 to 5 MB, on a game that is 3.2 MB today (`game/dist`): the download more than doubles unless each piece streams when its place is reached.
- **Open-licence music with attribution** (CC0 or CC BY: incompetech, FreePD, OpenGameArt). 0 USD and a credit line; the same file sizes as above. The pieces are not ours, are heard in thousands of videos, and do not share one tune or follow the place.
- **The synth kept as the style** and written better (listen B). 0 USD, 0 bytes; the music stays adaptive (place, hour, chase) for free because it is played live, and it matches the handheld-era pixel art. The cost is a builder's time on the scores and the ceiling of a chip sound.

A middle way exists and is what C is: the same live scores played through a few sampled instruments. A small set (three instruments, a few notes each, Opus) is about 1 to 2 MB and stays adaptive, at the price of the bytes and an attribution line.

**Recommendation: B.** Keep the synth as the game's sound and enrich it: a second voice per place, the walking bass, the slow pad, and the effects cut of section 1. It answers "the soundtrack will need enriching" at no cost in money or page size, keeps the music following the place and the hour (G26), and keeps the chip sound that suits the pixel game. Revisit a composer when the game earns, starting with the town theme alone; C is the sound that commission would aim at.

## 4. The owner's answers, 30.10

On the listen page, 30.10 at 10:09.

- **Listen A** (today): no mark.
- **Listen B** (the synth enriched): no.
- **Listen C** (played by people): liked. "nice, but I want something longer for the game, so it does not feel repetitive over a long game; free libraries, like we do in graphics. I want medieval lofi cozy playing in the routine, and other music by task and state: night outside the town, hunting, combat, near death, and so on."
- **The source and its cost** (section 3): "make a sample of each except the paid one; if B can answer all of this, I prefer it."
- **The effects cut** (section 1.3): liked. "make sure the sounds also take the distance from the character into account, with multiplayer in mind: another player chopping nearby is fine, another player picking up a coin is not relevant, a fight close by off-screen sounds distant accordingly."

What it opens: the quality of C is the bar and B as played is not, so the source stays open until round 2: a long routine piece and one piece per state, both through the synth pushed as far as it goes and through sampled instruments, beside open-licence tracks (sections 5 and 6, a pull request of their own). The music by state is CR-112 and the sound by distance CR-113 in `docs/team/GRUNT.md`. The effects cut of section 1.3 is built with the distance rule in a pull request of its own.

## 5. Round 2: the routine and the states, synth and sampled

The owner's answers (section 4) ask for a long routine piece in a medieval lofi cozy style, and for one piece each for night outside the town, hunting, combat and near death. They also ask whether B can answer all of it. Round 2 writes those five pieces once, as scores from the valley's tune family, and plays each score two ways:
- **(a) the synth pushed as far as it goes:** recorder, reed, lute, harp, pad, strings and drums all made from oscillators and noise, with one filter per part, a room, and for the routine a lofi low-pass, a faint vinyl tick and a slow tape wobble;
- **(b) sampled instruments, as listen C was:** FluidR3_GM by Frank Wen, CC BY 3.0, through [gleitz/midi-js-soundfonts](https://github.com/gleitz/midi-js-soundfonts).

The scores are kept in the game: `game/src/audio/pieces.ts` holds the five pieces' notes and `game/src/audio/voices.ts` the synth's voices, as #464 builds them. The game plays those same events live on the synth and ships the sampled renders of them. The sampled renders take each part to one FluidR3_GM instrument:

| Part | Instrument |
|---|---|
| lead | recorder |
| counter | flute |
| horn | French horn |
| lute and pluck | nylon guitar |
| pizz | pizzicato strings |
| harp | orchestral harp |
| pad, strings and stab | string ensemble 1 |
| bass | acoustic bass |
| bell | celesta |
| kick and taiko | taiko drum |
| snare and rim | woodblock |

The one-off render harness, a page that plays the events into an `OfflineAudioContext`, was scratch work and is not kept. Each file sits at the game's levels: it goes through the game's music bus, master and compressor, each sampled piece is matched to its synth twin's loudness, and one common gain is applied to all ten files, setting the loudest to -1 dBFS. So the files are as loud as each other as the game would play them. The routine is Ogg Vorbis at 80 kbps; the state pieces are at 96 kbps.

### 5.1 The pieces

- **Routine** (3 min 8 s, 76 bpm, a lazy swing, A minor). Six sections that never play the same way twice:
  1. Intro, 4 bars: the lute alone over a held chord.
  2. A1, 16 bars: the valley tune on the recorder, with grace notes, over the lute, brushes and a lazy kick.
  3. B, 8 bars: a new line in the relative major that answers the tune, with a rim instead of the brush.
  4. A2, 16 bars: the tune moves to the lute an octave down, the recorder takes the counter-melody of listen B, and the bass walks.
  5. C, 8 bars: the bridge. The drums rest and the tune's head is slowed to half its pace over the harp.
  6. A3, 6 bars: the head an octave up, then the cadence, and the chord left to ring.
- **Night outside the town** (30 s, 60 bpm): the night song's line over the harp's broken chords and a held drone. No drum.
- **Hunting** (30 s, 100 bpm, E Phrygian): the chase song's bass as a held-breath ostinato with plucked strings. The tune's head (A C E, F E C) is turned into a horn call (E G B, C B G) three times. A low drum enters, then a rim.
- **Combat** (30 s, 138 bpm): the chase song's call doubled by strings, an octave up in the second half, over its driving bass. A big drum lands on every downbeat, string stabs and a horn answer come every fourth bar, and it ends on one hit.
- **Near death** (30 s, 56 bpm): the tune's head falling slowly (E D C, A; C B A, F; E F E) over a heartbeat, with a held A minor and a high bell. A low-pass closes from 3 kHz to 600 Hz, so the room closes in.

### 5.2 The files, their bytes and their CPU

"As a file" is the rendered Ogg in this folder: what the game would ship if it played recordings. "Live" is what the game ships to play it as it plays music today:
- for the synth, the score: the events as JSON, gzipped (the game's own notation would be smaller);
- for the sampled pieces, the FluidR3 notes the score uses, as Ogg.

"CPU" is the time to render the piece in 30 s windows (a fresh context for each, as a live context collects finished notes), divided by its length. It includes the room's reverb and the game's compressor, was measured in headless Chromium on a desktop core in a cloud sandbox, and is the median of three runs. A mid-range phone is perhaps three to four times slower. For scale, today's valley song costs about 3.5 % on the same machine (section 2.2).

| File | Length | As a file | Live: bytes | Live: CPU |
|---|---|---|---|---|
| [r2-synth-routine](sound/2026-10-30-r2-synth-routine.ogg) | 188 s | 1,171,803 B | 5,841 B of score | 11.7 % |
| [r2-sampled-routine](sound/2026-10-30-r2-sampled-routine.ogg) | 188 s | 1,305,117 B | 2,002,794 B of samples | 8.8 % |
| [r2-synth-night](sound/2026-10-30-r2-synth-night.ogg) | 30 s | 243,626 B | 386 B of score | 6.4 % |
| [r2-sampled-night](sound/2026-10-30-r2-sampled-night.ogg) | 30 s | 305,577 B | 759,366 B of samples | 4.5 % |
| [r2-synth-hunting](sound/2026-10-30-r2-synth-hunting.ogg) | 30 s | 244,657 B | 931 B of score | 15.6 % |
| [r2-sampled-hunting](sound/2026-10-30-r2-sampled-hunting.ogg) | 30 s | 273,178 B | 459,492 B of samples | 8.2 % |
| [r2-synth-combat](sound/2026-10-30-r2-synth-combat.ogg) | 30 s | 241,771 B | 1,364 B of score | 20.7 % |
| [r2-sampled-combat](sound/2026-10-30-r2-sampled-combat.ogg) | 30 s | 306,226 B | 827,979 B of samples | 12.9 % |
| [r2-synth-near-death](sound/2026-10-30-r2-synth-near-death.ogg) | 30 s | 196,403 B | 343 B of score | 6.3 % |
| [r2-sampled-near-death](sound/2026-10-30-r2-sampled-near-death.ogg) | 30 s | 237,427 B | 362,020 B of samples | 4.9 % |

- **Live sample bytes.** The five pieces together need at most 4.4 MB of samples: that is the sum, and notes they share make it less. The FluidR3 notes are long, several seconds each, so a set trimmed to each note's useful length and encoded in Opus would be perhaps a third of that.
- **Files.** The whole set as files is about 4.5 MB: synth 2.1 MB, sampled 2.4 MB.
- **CPU.** The synth pushed this far costs more CPU than the samples, by 1.3 to 1.9 times. Every synth note is two or three oscillators and their envelopes, while a sampled note is one buffer.

### 5.3 Can B answer everything?

Measured and written down; the ear is the owner's. The two columns play the same scores.

| What the owner asked, or what it takes | B, the synth pushed far | C, sampled instruments |
|---|---|---|
| Longer, not repetitive over a long game | Yes: a score of any length costs a few kilobytes, and it can vary each time it plays (a section skipped, a voice swapped) | Yes when played live from the same scores; as files, every minute is about 0.4 to 0.6 MB more |
| A piece per state (night outside the town, hunting, combat, near death) | Yes | Yes |
| Switched by the state and the place, live | Yes: the score is played live, so a layer, a section or the tempo can follow the game (G26) | Yes when played live from samples; as files, only crossfades between whole recordings |
| **Medieval lofi cozy: the timbre of real instruments** (breath in a recorder, the body of a plucked string, a bow on strings, a harp's ring) | **No.** It reads as a synth imitating them, close to the chip sound the owner marked "no" in B | **Yes:** the recorder, harp, strings, horn and lute (a nylon guitar stands in) are recordings of instruments |
| Dynamics that sound played (a note's colour changes with how hard it is struck) | **No:** louder is only louder | **Partly:** one sample a note here, so louder is mostly louder too; a soundfont with velocity layers does it |
| Bytes on the page | 0 B of audio, a few KB of score | About 2 MB for the routine's instruments, up to 4.4 MB for all five; less trimmed |
| CPU (measured on a desktop core; a mid-range phone is perhaps 3 to 4 times that) | 6 to 21 % of a desktop core, about 20 to 80 % of a phone's (combat the most), the highest of the options | 4.5 to 13 % of a desktop core, perhaps 15 to 50 % of a phone's |
| A composer's arrangement and performance | No | No: these are our scores. That is section 6's open-licence tracks, or a composer |

So B answers the length, the states and the switching, but not the sound of real instruments, which is what the owner liked in C. C played live answers all of it except a person's performance, for about 2 to 4 MB.

### 5.4 What ships

**25.12: the music is switched off** (the owner: it does not suit the game). `MUSIC_ON` in `game/src/audio/music-on.ts` holds every piece back, fetches no file and hides the switch in Settings; what follows is what plays when it is on. The jingles still ring.

- **The files.** `game/public/music/`, 2,418,101 bytes in five Ogg Vorbis files: `routine.ogg` 1,299,841, `night.ogg` 324,692, `hunting.ogg` 267,759, `combat.ogg` 291,800, `near-death.ogg` 234,009. The licence is `LICENSE.txt` beside them; the credit is in CREDITS.md and the game's Credits window.
- **The state** (`audio/state.ts`, most pressing first): near death (health under the kernel's low mark), a fight (the predator's hunt of the player, or the player's own strike at it), the player's own hunt (the game has no such state: it never comes), night off the town's cobbles, else the routine. A change is taken after the signals have asked for it for 1 s (the first state of a session at once), crossfades in 2 s, a fight comes in in 0.5 s, and a state that ends falls back.
- **Before the wake** the synth plays the routine (after the first tap, as browsers require) and no music file is asked for. When the session starts the sampled file takes over; each other file is asked for the first time its state comes. The routine streams; the loops are decoded whole.
- **A file that will not play** (not fetched, not decoded, the line dropped, the element refused outside a tap) plays on the synth; switching to Synth and back tries it again. A muted game plays no piece and fetches none; a tab in the background asks for no file.
- **The switch** is in Settings under Sound, "Music: Real instruments / Synth", kept on the device (`openfold.music.1`). A device that keeps the synth fetches nothing.

## 6. Open-licence candidates

(Filled by the local session that can reach the open libraries: CC0 and CC BY tracks, each with its page and licence.)
