/**
 * What is drawn and silent today, by name (docs/creators/SOUNDS.md). The list only gets shorter: give the thing its sound, write its row in
 * content/kit/core/sounds.json and take the name off. `<kind>:<moment>` waits for one moment; a bare kind waits whole. Nothing is added:
 * a new drawing answers in its row, with a sound or with `silent` and why. `pnpm check` refuses a name that has its answer.
 */
export const SOUND_OWED: readonly string[] = [
  // townspeople who walk in silence: a town step has its approved level (`TOWN_STEP_LEVEL`, audio/steps.ts) and waits for a townsperson with walk drawings
  'bodies/ketil:moves', 'bodies/pell:moves', 'bodies/wenna:moves',
  // crow and sparrow call; their wings wait for a recording
  'creatures/crow:moves', 'creatures/sparrow:moves',
  // the hare thumps as it goes and has no call yet; the roe calls, and no run through grass has been found for it
  'creatures/hare:lives', 'creatures/roe:moves',
  // the kit's curled cat; the painted room's purrs
  'props/shop_cat',
  // moves of a body that nothing sounds: a push, a throw's release, a dodge, the two landings
  'moves/dodge:moves', 'moves/land:moves', 'moves/land_hard:moves', 'moves/push:moves', 'moves/throw:moves',
  // fires that burn and are not heard: the plain food room's hearth and the torch's flame
  'props/hearth:lives', 'props/torch_flame:lives',
  // lamps: each owes a moment (lit at dusk, put out, touched), never a sound that lasts while it burns (decisions 2026-12-26: nothing lies under the sounds, steady noise waits for a recording)
  'props/hanging_lantern:acted', 'props/lantern_post:acted',
  // what answers the player in silence in a plain room: the stairs down
  'props/maru_stairs:acted',
  // painted rooms, the candles and the two lanterns: each owes a moment (lit, put out, touched), never a sound that lasts while it burns
  'rooms/candle', 'rooms/counter_lantern', 'rooms/hand_lantern',
  // painted rooms, what answers the player: the shut door and the stairs
  'rooms/washroom_door', 'rooms/stair_rail',
];
