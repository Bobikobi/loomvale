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

A room is one painting of its own, cut into its pieces: `game/painted/rooms/<sheet>.png` and `.json`, a row for every object. Its walk map is a row of `HOUSES` in `game/src/room-house.ts`.

| Room | Sheet | What is in it |
|---|---|---|
| Maru's house | `maru-house` | a sleeping side with a desk and a map, a kitchen half apart, a hearth, the stairs down |
| Pell's shop | `pell-shop` | the counter with its scales and the sleeping cat, a stone chimney with an iron stove that burns day and night, a shelf of goods, a peg rail with a satchel and a hide coat, staffs and an axe, baskets, a bucket of trowels, a potted herb, a sack, the runner |
| Maru's cellar | kit pieces of 22.12 (`maru_bed`, `maru_stairs`, the wall's two runs, the runner) | waits for its own painting at this measure |

Where a painting does not load, a plain room of the kit's pieces of 22.12 stands in for it, so that a person can still be talked to.

**The measure.** A person is 96 art px, in every painted room alike. A thing over half a metre is drawn at most 1.3 times life beside them, a smaller one at most twice life, so that a mug still reads. `pnpm check` holds every piece that stands in a room to it (`tools/src/kit/room-sizes.ts`). This replaces the sizes of 22.12 (a person of 70, a mug of 0.35-0.45 of them, a barrel of 0.65-0.75), which made the first shop's things up to six times life. Edges are dark brown, as the painting has them; no blue line goes round a thing.

**The window and the sun.** The window shows the hour and the weather outside (`room-window.ts`). While the sun comes in, its patch lies on the floor, and one soft shaft with a little slow dust hangs between the window and the patch, both as strong as the sun outside: none at night, under cloud, in rain or in thick mist.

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
