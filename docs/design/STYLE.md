# The style spec: how the world looks at 64 px per tile

The look in one place, for creators and for every session that draws or renders the world. The pipeline (how art is made and imported) is in [ASSET_PATH.md](ASSET_PATH.md), and the file layout is in [docs/creators/README.md](../creators/README.md).

**Where it stands (2026-10-18)**
- Decided (all DECISIONS 2026-10-18):
  - 64 px per tile, for 2K phones (the 2024 flagships and up). It supersedes the 32 px of the same morning.
  - Proportions are part of the standard (section 1b).
  - Shadows C, the body's own shadow plus light on the body.
  - The night: darker than N3 out in the wild, with the town lit by its lights. The final level is the owner's call in the live game.
  - Height as levels with rock faces (T2).
  - All six depth cues of section 7.
  - Since 2026-11-04 (DECISIONS "Foundations alignment"): the camera low for everything that moves (section 1), the engine's layers continuous over whole-pixel sprites (section 2), the full frame as the measure (section 1). The choices left in sections 1, 1b and 4 read *under A/B* until their pairs of stills are picked; the outline of section 2 is no longer one of them (DECISIONS 2026-12-16).
  - The walking rule between levels is built (G68 in [GAME_RULES.md](GAME_RULES.md), DECISIONS 2026-10-28).
- Waiting for the owner:
  - the numbers of the proportions table, seen once on the first wave's full-frame still (section 1b);
  - the final look of each new ground, as stills at the ground wave.
- When it lands:
  - Nothing in the game changes before the engine step (docs/team/NEXT.md section 15).
  - The shadows, the night with the town's lights, and depth cues 1 to 5 come with or after that step, in one window of `game/src/scenes/world.ts`.
  - The layers above the sprite (the light module, ramps per material and region, motion, composition) and the ladder of stills that decides their look: [ART_SYSTEM.md](ART_SYSTEM.md) (2026-10-20).
  - The world's natural laws (scale in characters, a climate per region, the seasons, the weathers as a look, the light's laws) and their sheets of stills: [NATURE.md](NATURE.md) (2026-10-21, proposal).
  - The movement set, the code feel layer and how a body is made to move: [ANIMATION.md](ANIMATION.md) (2026-10-29, proposal).
  - Grounds and height come with the open world's first ring ([OPEN_WORLD.md](OPEN_WORLD.md)).

**The 3D door is locked (the owner, 2026-12-24).** Nothing is built or carried across there until the owner opens it (decisions/2026-12-24-the-3d-door-is-locked.md). The standard holds for the pixel game.

A section marked *proposal* is the art session's recommendation, not yet the owner's pick. The stills of section 10 were made at 32 px per tile; every art-pixel number below is already doubled for 64.

## 1. The grid

| What | Size in art pixels |
|---|---|
| Ground tile, item | 64 x 64 |
| Character frame | 128 x 128, the feet at (64, 90): the anim tool's one frame (`tools/anim/anim.json` `frame`), the size the kit check holds a character to |
| Work pose | 128 x 128, two frames (tool raised, tool down) |
| Prop | up to 384 x 384 (six tiles a side) |

- **The screen.** Every still, gate and ranking is judged at the full desktop frame of 1920 x 1080 (DECISIONS 2026-11-04). On painted lands, [the frame rule](../../game/src/view.ts) uses S at 1080 with a device ratio of 1 (straight at x3, nearest sampling for the kit), B at 2560 x 1440 (straight at x4) and D on phones and other dense screens (device ratio 2 or higher, with area downsampling when the draw step needs rounding and a straight-draw fallback). At 3840 x 2160 it draws straight at x6 (DECISIONS 2026-12-06). The phone layout is adapted for landscape and touch. A phone still is attached once per wave as information.
- **The camera.** The ground and everything on it share one camera target of 30 degrees, with an accepted range of 24 to 36 degrees (DECISIONS 2026-12-07). The Blender setting for figures is 35 degrees (`elev` in `tools/anim/anim.json`), inside that range. The face, hands and stride read first and the crown is a sliver.
- **A face.** At 64x96 the head is about 24 to 28 px wide and the face about 20. Eyes are 2 to 3 px, each with a white and a dark pupil; brows, a nose and a mouth are drawn, not implied. The frame `density-64` is the measure.
- The check takes both grids since the engine step (NEXT 15): 16 px at density 1 (the default) and 64 px at density 4, and a size that belongs to the other grid is an error. The redraw waves move the kit to 64. Since 23.10 the whole game is rich (DECISIONS.md): a new sprite at density 1 is refused, the core kit's 16 px sprites wait by name in `tools/src/kit/rich.ts` until their wave takes them off, and a rich sprite of the core kit names its ramps. Nothing drawn at 32 goes into a kit.

## 1b. Proportions (decided that they rule; the numbers wait for one look)

The owner, 18.10, on the walk video where an oak stood barely taller than Pell: "64 is the new standard ... bring in proportions". The character is the measure, and it is two numbers that are not the same thing: the frame is 1 x 1.5 tiles (64 x 96 px of room), and the body inside it is the adult human's 67 art px, 1.05 tiles or 16.75 world units (the human base body, frame 0 of `chars/human_hit_front` at its fit, named in `tools/kit-gen/bases/bases.json`: the height `pnpm art:scale` and every "characters" column measure against; until 2026-11-28 it was the tallest frame of the old walk sheet, 73 px, and every declared height was re-measured then). "A character's height" on this page and in NATURE is that 67 px body; 1.5 tiles is only the frame's room. An elf stands taller (1.08 to 1.37 of it, the scale audit of 31.10). A top-down game shrinks the world around its people, and so does this one, but never below the ratios here.

*Re-based by DECISIONS 2026-12-16 "The adult figure stands 50 art px in the valley" and its follow-up on this page's base: the measure of a character is now the figure at 50 art px, 0.78 tile (a person's body shows at 50/67 of its native sheet; creatures take the same factor). The ratios in the last column are kept as they were; what changes is the base they multiply, 50 instead of 67, so each ratio gives the "At the figure's 50" column. The "At 64" column is the size the kit's sprites were drawn at under the old base and is kept as the record of them (`pnpm art:scale` and the checks of `tools/src/check.ts` still measure the old way: moving them is a code change of its own). The last column was measured once on 2026-12-16 from the painted valley's `scene.json` (653 objects, 1 plate pixel = 1 art pixel) and its `openings.json`: the medians of the objects' heights in art px, and the figure against them. The painted valley is the owner's pick of the look (DECISIONS 2026-11-22), so it is a measure, not a rule: where it stands under a floor below, the floor is for kit props made from now on, and whether the painted trees and houses rise is not decided here.*

| Thing | Today at 16 (tiles) | At 64 (tiles, art px) | Against a character's height | At the figure's 50 (art px) | The valley as painted (median, art px; against the figure) |
|---|---|---|---|---|---|
| Character frame | 1 x 1.5 | 1 x 1.5 (64 x 96) | 1 | the body 50 in the frame's 96 | - |
| Work pose | 2 x 2 | 2 x 2 (128 x 128) | - | - | - |
| Grown tree (oak) | 2 x 2 | 3 x 5 (192 x 320) | at least 3 | at least 150 tall | oak 83 (1.66) |
| Young tree | 1 x 1.5 | 2 x 3 (128 x 192) | 2 | 100 | pine 42 (0.83) |
| Dead tree | 2 x 2 | 3 x 4 (192 x 256) | 2.5 | 125 | dead tree 101 (2.02), snag 28 (0.57) |
| Canopy over a forest block | 2 x 2 | 3 x 3 (192 x 192) | over the head | over 50 | - |
| Bush, berry bush | 1 x 1 | 1 x 1 (64 x 64) | *under A/B* (DECISIONS 2026-11-04): half, about 48 px, as before, or 0.9, as the references' bushes measure (0.8 to 1.1) | 45 at 0.9, 25 at half of the figure | 14 (0.28) |
| Tall grass, reeds, flowers | 1 x 1 | 1 x 1 (64 x 64), blades up to 24 px | a quarter | 12 | - |
| Street lamp | 1 x 2 | 1 x 3 (64 x 192) | 2 | 100 | - |
| Standing stone, pillar, totem, statue | 1 x 2 | 1 x 2.5 to 2 x 3 | 1.5 to 2 | 75 to 100 | pillar 52 (1.04), totem 62 (1.23) |
| Small house | 3 x 3 | 3 x 5 (192 x 320): the door 1 tile wide and about 112 px tall, the eaves at about 2.5 characters | 3 | 150, the door about 84 tall (1.67 of the figure, the old door-to-character ratio kept) and the eaves at about 125 | house 89 (1.78), hut 100 (2.00); the doors 29 (0.58), the figure stands 1.72 doors |
| Market stall | 2 x 2 | 2 x 3 (128 x 192), the counter at 48 px | 2 | 100 | stall 64 (1.28) |
| Well | 2 x 2 | 2 x 2 (128 x 128), the rim at about 40 px | - | - | well 64 (1.28) |
| Rubble | 2 x 1 | 2 x 1 (128 x 64) | - | - | rock 19 (0.38) |
| Ruin arch, ruin wall | 2 x 2 | 2 x 3 to 3 x 4 | - | - | arch 151 (3.02), ruin 79 (1.58) |
| Item | 1 x 1 | 1 x 1 (64 x 64), an icon, the thing filling 40 to 56 px of it | - | - | - |

People and animals, seen by the owner on 20.10 on `frames/2026-10-21-nature-scale.png` and picked as drawn, with the young tree at 2 above (DECISIONS 2026-10-20, "Nature's laws"). NATURE.md section 1 holds the kinds no still has shown yet.

| Thing | At 64 (tiles) | Against a character's height |
|---|---|---|
| Child | 1 x 1 | 0.65, the head kept at the adult's size |
| Elder | 1 x 1 | 0.9, stooped: a stoop, not a smaller body |
| Hen | 1 x 1 | 0.25 |
| Dog | 1 x 1 | 0.45 at the shoulder |
| Wolf | 1 x 2 | 0.55 at the shoulder: never taller than a person on four legs |
| Deer | 1 x 2 | 0.9 at the head, antlers to 1.4 |
| Horse | 1 x 2, with a cart 2 x 3 | 1.25 |

- **The map does not move.** A trunk, a door or a post stands on the tile it stands on today, and the solid tiles stay as they are (G59). A bigger drawing grows upward and over its neighbours, never into a new solid tile.
- **See-through.** A thing that draws over the player (a canopy, a roof, a tall prop the player walks behind) shows the player through it: a fade of the part in front or a silhouette, the builder's choice. A bigger prop never hides the player or a thing a task points at.
- **Measured at each wave:** on the opening's first frame and at the bridge, no wake tile, pickup or prop a task names is covered by another sprite's solid pixels over more than half its area, after the see-through rule.
- **The numbers** are the art session's starting point, and the owner judges them by eye (18.10: "only by eye will I know"). He sees them once, on the first wave's full-frame still; his correction goes into this table, and from then on it is the compass.
- **Bigger is open.** The table is a floor for each kind and the size of its common one. Above it a creator is free: a giant tree, a castle, a colossus (the owner, 18.10). Such a thing keeps the rules above (the map does not move, see-through, nothing a task names hidden). One sprite stays within the schema's 384 x 384, six tiles a side at 64; a larger thing is built from pieces, or the cap is raised in its own pull request.
- **A held object keeps its size** (the owner, 26.11, public #874: "the lifted stone shrank and grew"). An object lying in the world, drawn into a figure's hands by a clip, and flying or set down again is one size, from the ground to the landing. A clip that draws it in the hands shows it, at the clip's own scale (`fit_permille` over density), within 10% of the world picture at the scale the game shows that picture at; a stone seen whole in at least one frame must be that size, and no frame may be bigger. The large stone is `items/stone` at 70 percent (`STONE_SCALE.large`, `game/src/stone-art.ts`): the size a figure's lift and carry clips can hold, still 1.4 times the small stone. Lifting is general (the owner, 26.11): a carried object joins the check as one row of `HELD_OBJECTS` in `tools/src/kit/held.ts` (its world sprite and its colour), never as new code. A clip that cannot be mended by scaling its drawn pixels (the hands or the body would be covered) is named in `HELD_WAIVERS` and waits for a redraw at the world size; the list only shrinks. `pnpm art:held` prints the table (clip, frame, share of the world size); `pnpm check` refuses a clip out of the band, naming the clip, the frame and the ratio. The classic game draws the object in the clip, the 3D door (`/play3d/`) draws no held object.

## 2. Pixels and colour

- **Colours:** the 32 core colours plus the shared `CORE_RAMPS` a sprite names (`tools/src/kit/palette.ts`), and a kit's own ramps for materials the shared set lacks.
- **The windows' colours** (`UI_PALETTE`, DECISIONS 2026-10-28 and 2026-12-05). The warm worn surface A2+D45 uses the 8 px F1hi metal molding and cast P2 plaque. P2 adds the whiter gold `#f7ecc8` to the 32 core colours, the antique gold `#2a2114 #4d3c22 #7a5f33 #a6854a #c9a96a #e8d4a2` and the blacks `#0c0b12 #131220`, bringing the window palette to 41 tones. The added colours are for the UI alone. Sprites and ground tiles stay on the colours above.
- **Pixels:** every pixel fully clear or fully solid. No anti-aliasing, no gradients, no half-clear pixels. This is the rule for a sprite and a ground tile, and only for them. A layer the engine draws over them (the hour's grade and wash, relight, a cast shadow, the night, a light's pool, cloud shade, fog, a reflection, sparkle) is continuous: any alpha, a soft edge, a gradient where the light wants one, and it never changes a sprite's own pixels (DECISIONS 2026-11-04, "the engine's layers enter the law"; the four-step cap written here on 20.10 is gone, and the step ladders of the 30.10 lighting build stay as the built state until the recipe v14 is locked). A layer is judged on a full-frame still, never by counting its steps.
- **Ramps** run dark to light:
  - greys: `#1b1a2e #3a3554 #5d6177 #8f94a8 #c6cad6 #f5f4ef`
  - greens: `#1f3d2b #2e6b3b #4c9a3f #84c450 #c8e88a`
  - earth: `#3d2618 #6e4226 #9e6b3c #c99a5e #ebd3a2`
  - water: `#172a52 #275a99 #3f8fd1 #7cc4ec #c4ecf8`
  - reds: `#5e1c28 #a8302f #e2533f #f6a07f`
  - fire: `#b8661f #eda83a #f8de62`
  - skin: `#d38c66 #f3c7a0`
  - purples: `#5b3373 #9a5bb0`
- **Outline:** the one-pixel ink line `#1b1a2e` on every sprite (owner's decision of 23.10, PR #305): characters, items and props, at both densities. An outline is the sprite's own edge pixels recoloured to ink (`pnpm kit:ink <kit folder>`), not a ring added outside it. Ground tiles have none, and animals wear no outline (the owner's pick C of 31.10; the `creatures/` group is not measured). `pnpm check` measures it: a 64 px sprite needs ink on at least 95% of its edge pixels, and the 16 px sprites are reported in one summary line. **Things on the ground** (props and items at 64 px; the owner's pick of 28.12, DECISIONS 2026-12-28) wear one thin edge in the game, a darker shade of their own colour at half its light: `pnpm bundle` makes it out of the ink line on its copies (`tools/src/kit/own-edge.ts`), so the drawing itself keeps its ink and `pnpm check` refuses one that would come out dark or thick. People, animals, flames and things of the air are not in it. **Figures:** the outline of a figure is by race, decided already: the halo is a trait of the race (DECISIONS 2026-11-12: light for the elf, black for the skeleton, none for the human; its round soft shape, 2026-12-08). The ink-or-none A/B of 2026-11-04 is closed by that and by DECISIONS 2026-12-16. **Ground circle (decided 16.12, built later):** a grey, semi-transparent circle on the ground under each figure, only to mark it; its size, grey and alpha are tried at the game's own frame when it is built.
- **Baked light comes from above.** Tops are lightest and undersides darkest, with left and right even. Light from the side is added while the game runs (section 4), and side light baked into the art would fight it.
- **Never draw a shadow into a sprite.** The engine casts it from the sprite's own shape, starting at the lowest solid row: that row is where the thing touches the ground.

## 3. Grounds

*Superseded, for the valley, by DECISIONS 2026-11-22 "The first valley's base look is the painted new world" and 2026-11-30 "The valley is built forward, by one hand": the valley's ground is a painted plate, not fill tiles and motifs.*

A ground is data:
- its fill tiles: 64 x 64, edge to edge, at least four variants;
- its scatter motifs (below);
- its ramp;
- its rank;
- whether it can be walked on;
- its footstep sound.

The engine draws the edges between grounds, so a new ground ships only its fill tiles and motifs and meets every other ground on its own (*proposal*: one shared set of ragged edge masks).

| Ground | Colours | Detail | Rank |
|---|---|---|---|
| Snow | `#f5f4ef`, `#c6cad6` drifts, `#c4ecf8` flecks | Drift lines every 22 rows along a slow wave, broken, with a light crest; blue flecks and small hollows | 5 |
| Meadow | the greens | 12 to 16 tufts per tile, each 3 to 5 blades of 6 to 12 px in two lighter greens over a darker root; clover and small leaves between them; single darker pixels | 4 |
| Rock | the greys from `#3a3554` to `#c6cad6` | Broken slabs about 32 px across. Each crack is dark, with a light edge on the slab below it, and the cracks are left unfinished in places; grit and a few lichen spots in `#84c450` | 3 |
| Sand | `#ebd3a2`, `#c99a5e` ripples, `#9e6b3c` pebbles | Wind ripples of 6 to 10 px dashes every 14 rows along a slow wave, two or three pebbles per tile with a lit top, rare `#f5f4ef` glints | 2 |
| Water | the water ramp | A 6 px foam line at the shore, shallow water (`#3f8fd1` with `#7cc4ec` dashes) for the first tile, deep water beyond (`#275a99` with `#3f8fd1` dashes). The depth reads by colour alone | 0 |

- **The floor is the live game.** The owner on the 64 video: "the grass is too generic and not as rich in detail as the production". Everything today's ground shows carries over at 64: variants on about two tiles in five, the shaded, plain and sunlit patches of `game/src/richground.ts`, flowers, tall grass, the drawn edges between grounds, the canopies. On top of that, a 64 px fill tile uses at least five colours (today's use three to five on 16 px).
- **Scatter, not rows.** Small motifs (a tuft, a flower, a pebble, a ripple dash, a fallen leaf, a crack's end) are scattered over the ground by a seeded hash on art-pixel positions, across tile edges, at a density each ground sets. The model draws the motifs; the script places them (DECISIONS 2026-10-18: a whole tile written by the model repeats in rows).
- **Measured at the ground wave:** a full-frame still of the opening's first frame at 64 beside today's live frame of the same spot shows every decoration layer of today; in a 1920 x 1080 frame of meadow no two tiles are pixel-identical. How rich is rich enough is the owner's to judge in the live game.
- The path, cobble, forest floor, grove and ruin floor keep their present tiles until the ground wave redraws them to this table.
- Later grounds (mud, ash, ice, moss, swamp) each add a row of their own.
- **On one level:** the higher-ranked ground lies over the lower on a ragged line, never along a tile edge. The pixels of the lower ground along that line are one step darker (frame `terrain-T1`).

## 4. Light and shadow (decided: C; the direction moved with the south-facing sun in lighting option B; direction, edge and body light under A/B since 2026-11-04)

| Part | Rule |
|---|---|
| Cast shadow | The caster's silhouette, sheared away from the light. A pixel z rows above the lowest solid row lands at (x + z·sx, feet + z·sy). Colour `#1b1a2e` at 30%. Where shadows overlap, the ground is no darker than under one. *Under A/B since 2026-11-04:* ink-hard as written, or a warm feathered edge (olive-brown, 2 to 3 px soft), as the references and GK2 cast; one pair of stills |
| Length | 0.8 to 1.1 times the caster's height at 08:00 and 16:30. At 12:00, no more than 12 art px past the feet |
| Direction | *Under A/B since 2026-11-04:* down-left or down-right. The cast falls **toward** the viewer, down-screen, as every measured game and reference casts; the up-screen rule of 2026-10-21 (the sun south, the shadow behind its caster) is superseded, because no source casts up-screen and the frozen frame never did. Which side, and so where the sun stands by the hour, is one pair of stills. Every caster in a frame points the same way |
| Contact line | Four rows under the feet, `#1b1a2e` at 45% |
| Body light | On the river world's painted land, day pick B uses darker ambient, one sun and longer cast shade with a warm edge. The body light comes from the same sun as the cast shadow (DECISIONS 2026-12-08). One sun strength, `S = weather x (1 - 0.8 x cloud)`, drives cast shade and shine together (DECISIONS 2026-12-07) |
| Night | No sun shadow. Inside a light's pool, shadow and body light come from that light. Outside every pool, nothing casts |
| Raised ground | Casts the same way, with z = levels x 32 (section 6) |
| Weather | Overcast: the same length at half the alpha (15%). Rain and storm: no sun shadow. Fog waits for its still (the owner, 20.10, NATURE.md section 10 question 4) |

Every number above is whole art pixels at one alpha as built; the edge is under A/B since 2026-11-04, and STYLE 2 allows a feathered one. The build is checked by full-frame stills at fixed hours against this table. Creators do nothing: every shadow comes from the sprite's alpha.

*Superseded, for the river world's painted land, by DECISIONS 2026-12-08 "The day light is pick B" (a soft warm edge, one sun: every shadow of a moment falls one way and turns with the hour). The pixel door keeps its flat ink. See [ONE_PAGE.md](ONE_PAGE.md).*

## 5. The night (decided)

The owner, 18.10: "darker than N3; street lighting and the houses' light will light the town, but in nature it has to be scary and dark".

- **One darkness over the whole screen**, deeper than N3. Today the full night multiplies the screen by `#172a52` at 50%, and N3 is 85%. The build starts at 92%, and the owner sets the final level in the live game.
- **Every light cuts a pool** in that darkness, in two hard steps: no tint inside, half the tint in a ring around it. *Under review since 2026-11-04:* the engine's layers may be continuous (STYLE 2), so a soft halo is allowed; the night wave picks the pool's edge by full-frame stills, and the 30.10 build draws four steps (LIGHTING.md).
  - *Superseded by DECISIONS 2026-12-14 "The night pool's ground and a painted lamp head's glow fall on one smooth curve at screen resolution": no steps, no dither. See [ONE_PAGE.md](ONE_PAGE.md).*
- **The town reads lit because it is full of lights:**
  - street lamps (the `lantern_post` prop), enough that every walkable town tile is within 3 tiles of a light (on 18.10, 19 of the 175 are not);
  - lit windows on the buildings the player uses: the shops and the stall.
  - The three small houses stay dark while player houses are paused (DECISIONS 2026-10-10: houses paused, no dead props). Their windows light up when houses return.
- **Out in the wild there is only:** the player's own light (DECISIONS 2026-10-12), a burning fire, and the wolf's eyes. The player's pool and the wolf's eyes keep today's size and brightness, so the dark is frightening and still readable.
- **A building's lit windows** ship as a second image of the same size that holds only the window pixels in the fire ramp. The game draws it over the building from dusk to dawn, with a pool in front of it.

## 6. Height (decided: T2 and the walking rule)

The owner, 18.10: "T2 fits".

- **The layer.** A height layer beside the ground layer: one digit, 0 to 9, per tile, written in the map as rows like the ground. Integers only.
- **The face.** One level is 32 art px of face, half a tile. A thing standing on a level draws 32 px higher per level. *Under review since 2026-11-04* (FOUNDATIONS_ALIGNMENT.md, gap 12): the measured games and references draw a face of one to two tiles, warm soil or lit rock over a dark lower part, with a shadow on the lower level; the face's look and height are settled by one full-tile still in the art step. The layer, the digit per tile and the walking rule stand.
- **T2, faces:**
  - The face is in the grey ramp, with ledges every 16 px.
  - A light lip of 2 to 4 px runs along the top edge: white with drips under snow, `#84c450` under meadow, `#c6cad6` under rock.
  - A dark line of 4 px runs along the foot, and the face casts a shadow (section 4).
  - Where a top stands over a lower neighbour to the west or east, it gets a 2 px dark rim.
- **Not picked, T3, slopes:** the drop drawn in the upper ground, two steps darker, with no face. It barely showed on the stills of 18.10.
- **Height limit:** one step shows at most 3 levels (96 px). Higher than that is a mountain band, which cannot be walked.
- **Walking** (decided 18.10, GAME_RULES G68). A rock face blocks both ways. Between levels only across a crossing tile, and the crossing varies by place: stairs, a ramp, a lift, a cable car, any tool that fits the place. Stepping off a face is refused, like a solid tile.
- **Paths wind** (GAME_RULES G69). Generated ground and authored paths both: no straight run over 8 tiles (a bridge or a causeway up to 12), and a turn or a gap through trees, rocks or mountains at least that often. The ground builders and the art follow it.
- **The 3D client is locked (2026-12-24).** The height layer is read by the classic game; nothing is carried to `/play3d/` until the owner opens it.

## 7. More depth, cheapest first (decided: all six)

The owner, 18.10: "I want 1-6 too".

| Cue | What it looks like | What it touches |
|---|---|---|
| 1. Reflections | A thing standing by water shows in it, flipped, in `#275a99` at 35%. The reflection is cut at the shore and wobbles 2 px sideways as the water moves | the client |
| 2. Into the grass | In tall grass or shallow water, the bottom 16 to 24 px of a character are hidden behind blades or a waterline. Today's 72% fade (`dimInCover`) gives way to this, and the kernel's cover is unchanged | the client |
| 3. Cloud shadows | Large shapes drifting slowly over the ground by day. Proposed as `#1b1a2e` at 12%; at 12% nothing showed on a phone, and the owner kept `#172a52` at 34% on the three stills of 20.10 (#238). That number is the one built; whether the shade also falls on props and people, or on the ground alone as the stills showed, is the open question NATURE.md section 5 carries | the client |
| 4. Footprints | In sand and snow, fading after 20 s | the client |
| 5. A shadow that stays down | When a body bobs or a dropped thing arcs, its shadow stays on the ground and grows as the thing lands | the client |
| 6. Height | Section 6 | the map, the kernel, both clients |

- **When:** cues 1 to 5 are built with the night, in the same window, and judged in the live game. They need no stills of their own: they are details inside the light direction already picked, so they are polish. Footprints come in sand with them and in snow when snow arrives. Height comes with stage 3.
- **Stealth:** "into the grass" keeps the signal today's fade gives, so a player in cover still shows as in cover. The proof is the covered bank road in `game/e2e/stealth.ts`, which passes unchanged in meaning. The variety stream, which built the stealth cues, hears of the change before it is built.

## 8. Users change the world

The owner, 18.10: "users will be able to change existing areas, even completely". His word is recorded under D2 in [OPEN_WORLD.md](OPEN_WORLD.md). Two questions stay open there for when stage 3 opens: who the users are, and whether the hand-made valley may change. Whoever they turn out to be, for the look it means:
- A ground and a height are data. A change to an area re-grounds or reshapes it, and the engine draws the edges, faces and shadows from that data. Whoever makes the change draws fill tiles, motifs and sprites, nothing else.
- The core's checks still run on every change: walkability and the rules in GAME_RULES.

## 9. What the check enforces

- **Today:** the palette, hard alpha, the sizes for each density (NEXT 15) and, for a ground tile, its own ramp plus at most two accent colours (all errors in `tools/src/check.ts`); and a held object's size against its world picture (`tools/src/kit/held.ts`, an error, 1b).
- **Proposed with the ground wave:**
  - a ground tile fills its square edge to edge.

## 10. Frames

`docs/design/frames/`:
- `2026-10-18-density-*`: 32, 64, 128 on a 2K phone (the pick: 64).
- `2026-10-18-art-size-*`: 16, 32, 48 (the morning's pick of 32, superseded).
- `2026-10-18-shadow-*`: A, B, C and a day.
- `2026-10-18-night-*`: N1 to N3.
- `2026-10-18-terrain-*`: T1 to T3.
- `2026-10-21-cast-*`: the cast pass with the sun in the south (3D lighting option B), at 08:00 and 16:30, phone size at 3x (390x844, 1170x2532): up-left in the morning, up-right in the evening.

How each set was made: [2026-10-18-density.md](frames/2026-10-18-density.md), [2026-10-18-art-size.md](frames/2026-10-18-art-size.md) and [2026-10-18-light-and-ground.md](frames/2026-10-18-light-and-ground.md).
