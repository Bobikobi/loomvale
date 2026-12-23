# A room of the valley's town

The card of [PLACE_LOOK.md](../../art/PLACE_LOOK.md) section 1 for the inside of a small house in the valley: Pell's shop, Maru's room, and the rooms that follow them. The compass is the approved shop interior ([frame](../frames/2026-10-11-shop-interior.png), DECISIONS 2026-10-11): one room, the door at the bottom, a runner that leads the eye in, and a back wall that shows the trade or the person.

| Field | This place |
|---|---|
| World and people | The neutral valley. A shopkeeper who cooks and sells food and herbs; an old man who writes; later the others of the town, each in one room |
| Climate | Temperate. Weather stays outside: a storm is heard, lightning flashes the window's light (NATURE section 5) |
| Materials | Old timber, brick, black iron, wool and undyed linen, fired clay |
| Shapes | Upright boards on the wall and long boards on the floor, so the two never read as one surface; a thick beam above, a skirting board below; small deep windows with a sill; heavy plain furniture with rounded wear; goods that hang or stand in rows |
| Ramps | `wood` (floor, furniture), `bark` (wall, beams), `linen` (cloth, paper, curtain), `stone` (stove, iron), `red` (brick, the runner's border), `fire` (the stove). The runner's indigo, the sky in the window and the herbs use the core colours only |
| Accent | The light: the fire in the stove where a room has one, the window by day where it has none. No cloth, sign or jar is brighter |
| Light and sound | A dim warm room. One soft window pool on the floor by day at the hour's tint, dust in the beam. At night the room goes dark, floor, wall and people together, and opens warm around its one source: the stove in the shop, the lantern in Maru's room (`game/src/room-shade.ts`); far from it about four tenths of the day's colour is left, never black. Boards underfoot, the stove, the valley muffled |
| Landmark | What the player sees first from the door: the counter and the stove in the shop, the desk and the map in Maru's room |
| Never here | Speckle or noise on a surface, bricks where boards are meant, a floor as dark as the wall, clean new planks, bright cloth, marble or tiles laid like a palace, glass jars that glow, snow or sand |

## What is there

| Piece | Kit id | State |
|---|---|---|
| Plank floor, three tiles | `core/tiles/planks`, `planks_1`, `planks_2` | drawn 22.12, laid from our own boards |
| Back wall, two runs | `core/props/room_wall_left`, `room_wall_right` | drawn 22.12, laid from our own boards |
| Window, day and night | `core/props/shop_window` | drawn 22.12 |
| Runner and door mat | `core/props/runner`, `door_mat` | drawn 22.12 |
| Stove in its brick chimney, three frames | `core/props/hearth` | drawn 22.12 |
| Counter, scale | `core/props/counter`, `scale` | drawn 22.12 |
| Sleeping cat | `core/props/shop_cat` | drawn 22.12, from a cat in the drafts store |
| Jar shelf | `core/props/jar_shelf` | drawn 22.12, from the kit shelf's own drawing |
| Barrel | `core/props/pear_barrel` | drawn 22.12 |
| Crate, sack, potted herb | `core/props/mushroom_crate`, `flour_sack`, `potted_herb` | drawn 22.12 |
| Stew bowl and tea mug on the counter | `core/props/counter_stew`, `counter_tea` | fitted 22.12 from their items' own drawings |
| Lantern over Maru's desk, unlit and lit | `core/props/hanging_lantern` | cut 22.12 from our own lantern post's drawing |
| Food sign | `core/props/shop_sign_food` | not placed: a building carries no sign of its own (the owner, 19.12). The old code-drawn picture stays for the pixel valley's test map |
| Desk and wall map | `core/props/maru_desk`, `maru_map` | exists (#1654), kept as drawn |

As built (whole frames of 1920x1080): [Pell's shop at noon](../frames/2026-12-22-room-built-pell-noon.png) and [at 22:00](../frames/2026-12-22-room-built-pell-night.png), [Maru's room at noon](../frames/2026-12-22-room-built-maru-noon.png).

Sizes beside a person in a room (the player is 70 art px): the keeper as tall as the player; a barrel 0.65-0.75; a crate, a sack, a potted herb 0.5-0.6; a bowl or a mug on the counter 0.35-0.45 (the look lead, 22.12). A piece is fitted to its size from its drawing, never scaled in the game.


## How one room differs from the next

The floor boards, the beam and the light are shared. A shop changes its back wall (the stove for food, an anvil or a loom for others) and its runner's pattern; a home changes its furniture and has no counter.

## References

Looked at for the common language of such rooms, never copied: dark boards or plaster above a pale worn floor, light that falls from one small deep window, black iron set in brick, plates and jars in rows, herbs and tools hung from a beam.

| Photo | Author, licence |
|---|---|
| [Farmhouse kitchen, Swansea Museum](https://commons.wikimedia.org/wiki/File:Glamorgan_farmhouse_kitchen,_recreated_at_Swansea_Museum.jpg) | Vouliagmeni, CC BY-SA 4.0 |
| [House of the 17th century, Bunge Museum](https://commons.wikimedia.org/wiki/File:Gotland-Bunge_Museum_Hof_17.Jhdt._14.jpg) | Wolfgang Sauber, CC BY-SA 3.0 |
| [House of the 18th century, Bunge Museum](https://commons.wikimedia.org/wiki/File:Gotland-Bunge_Museum_Hof_18.Jhdt._10.jpg) | Wolfgang Sauber, CC BY-SA 3.0 |
| [Pockerley Old Hall, Beamish Museum](https://commons.wikimedia.org/wiki/File:Pockerley_Old_Hall,_Beamish_Museum,_29_July_2011.jpg) | Ashley Dace, CC BY-SA 2.0 |
| [Smoke kitchen](https://commons.wikimedia.org/wiki/File:Rauchkuch_L_Smoke_Kitchen_(148484053).jpeg) | Henry Vagrant, CC BY-SA 3.0 |
| [Farmhouse kitchen, Wensleydale](https://commons.wikimedia.org/wiki/File:Reconstruction_of_a_farmhouse_kitchen_in_the_Wensleydale_Creamery_Visitor_Centre_-_geograph.org.uk_-_348302.jpg) | Ken Walton, CC BY-SA 2.0 |
| [Palmer-Epard Cabin](https://commons.wikimedia.org/wiki/File:Palmer-Epard_Cabin_interior.jpg) | Jeff the quiet, CC0 |
| [Kitchen oven, Hancock Shaker Village](https://commons.wikimedia.org/wiki/File:Kitchen_Oven,_Brick_Dwelling,_Hancock_Shaker_Village.jpg) | Bestbudbrian, CC BY-SA 4.0 |

The photos' colours, twelve a photo matched by script to the nearest shared ramp (share of the picture, the mean of the eight): `bone` 44%, `bark` 22%, `stone` 12%, `linen` 7%, `grey` 5%, `skin` 5%, `wood` 3%, `red` 1%. The card takes `bark`, `stone`, `linen` and `red` from them. `wood` stands in for `bone`, the grey-brown of unlit old boards, because the approved frame is a warm room; `fire` is the frame's lit stove, which is out in all eight photos.
