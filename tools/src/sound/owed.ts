/**
 * What is drawn and silent today, by name (docs/creators/SOUNDS.md). The list only gets shorter: give the thing its sound, write its row in
 * content/kit/core/sounds.json and take the name off. `<kind>:<moment>` waits for one moment; a bare kind waits whole. Nothing is added:
 * a new drawing answers in its row, with a sound or with `silent` and why. `pnpm check` refuses a name that has its answer.
 */
export const SOUND_OWED: readonly string[] = [
  // townspeople who walk in silence (footsteps are the player's only): a real gap nobody has, so first on the list
  'bodies/ketil:moves', 'bodies/pell:moves', 'bodies/wenna:moves',
  // crow and sparrow: being made (their sounds are with the owner since 26.12)
  'creatures/crow:lives', 'creatures/crow:moves', 'creatures/sparrow:lives', 'creatures/sparrow:moves',
  // roe and hare: a call or a thump is being made; no run through grass has been found yet
  'creatures/hare:lives', 'creatures/hare:moves', 'creatures/roe:lives', 'creatures/roe:moves',
  // the two curled cats, the painted room's and the kit's: a purr is being made
  'rooms/sleeping_cat', 'props/shop_cat',
  // moves of a body that nothing sounds: a push, a throw's release, a dodge, the two landings
  'moves/dodge:moves', 'moves/land:moves', 'moves/land_hard:moves', 'moves/push:moves', 'moves/throw:moves',
  // fires that burn and are not heard: the plain food room's hearth and the torch's flame
  'props/hearth:lives', 'props/torch_flame:lives',
  // lamps: each owes a moment (lit at dusk, put out, touched), never a sound that lasts while it burns (decisions 2026-12-26: nothing lies under the sounds, steady noise waits for a recording)
  'props/hanging_lantern:acted', 'props/lantern_post:acted',
  // what answers the player in silence in a plain room: the stairs down, the bed, the desk and the map
  'props/maru_stairs:acted', 'props/maru_bed:acted', 'props/maru_desk:acted', 'props/maru_map:acted',
  // water: the stream's voice is switched off until a recording of it is approved (game/src/audio/steady-on.ts)
  'tiles/water:lives',
  // crowns that sway in silence: the leaves' voice is switched off (game/src/audio/steady-on.ts)
  'painted/bush:moves', 'painted/oak:moves', 'painted/pine:moves',
  // painted rooms, the candles and the two lanterns: each owes a moment (lit, put out, touched), never a sound that lasts while it burns
  'rooms/candle', 'rooms/counter_lantern', 'rooms/hand_lantern',
  // painted rooms, rain on the two windows' panes: it follows the rain the room hears, never a second layer
  'rooms/house_window', 'rooms/shop_window',
  // painted rooms, what answers the player: the shut door, the stairs, the desk, the map and the bed it is read from
  'rooms/washroom_door', 'rooms/stair_rail', 'rooms/maru_desk', 'rooms/maru_map', 'rooms/house_bed',
];
