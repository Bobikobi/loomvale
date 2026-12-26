/**
 * What is drawn and silent today, by name (docs/creators/SOUNDS.md). The list only gets shorter: give the thing its sound, write its row in
 * content/kit/core/sounds.json and take the name off. `<kind>:<moment>` waits for one moment; a bare kind waits whole. Nothing is added:
 * a new drawing answers in its row, with a sound or with `silent` and why. `pnpm check` refuses a name that has its answer.
 */
export const SOUND_OWED: readonly string[] = [
  // animals that stand drawn and make no sound: no call, no wing, no hoof
  'creatures/crow:lives', 'creatures/crow:moves', 'creatures/hare:lives', 'creatures/hare:moves', 'creatures/roe:lives', 'creatures/roe:moves',
  'creatures/sparrow:lives', 'creatures/sparrow:moves',
  // moves of a body that nothing sounds: a push, a throw's release, a dodge, the two landings
  'moves/dodge:moves', 'moves/land:moves', 'moves/land_hard:moves', 'moves/push:moves', 'moves/throw:moves',
  // people who walk in silence: footsteps are the player's only
  'bodies/ketil:moves', 'bodies/pell:moves', 'bodies/wenna:moves',
  // water: the stream's voice is switched off until a recording of it is approved (game/src/audio/steady-on.ts)
  'tiles/water:lives',
  // fires that burn without a sound, and the stairs down to the cellar
  'props/hearth:lives', 'props/torch_flame:lives', 'props/maru_stairs:acted',
  // crowns that sway in silence: the leaves' voice is switched off (game/src/audio/steady-on.ts)
  'painted/bush:moves', 'painted/oak:moves', 'painted/pine:moves',
  // the sleeping cat of the painted room: a purr is being searched for it (26.12). The kit's curled cat waits with it
  'rooms/sleeping_cat', 'props/shop_cat',
  // the objects of the painted rooms, read from their two sheets on the day the rule came in; a room sounds its two fires, its boards and its door
  'rooms/bed_bucket', 'rooms/book_pair', 'rooms/boots', 'rooms/broom', 'rooms/brown_jar', 'rooms/candle', 'rooms/chimney', 'rooms/chisel',
  'rooms/clay_beaker', 'rooms/clay_bowl', 'rooms/clay_cup', 'rooms/clay_mug', 'rooms/clay_mug_kitchen', 'rooms/cloth_square',
  'rooms/cloth_under_bed', 'rooms/coat', 'rooms/cook_pot', 'rooms/counter', 'rooms/counter_basket', 'rooms/counter_lantern', 'rooms/crook_staff',
  'rooms/cutting_board', 'rooms/door_sill', 'rooms/dry_sprig', 'rooms/egg_basket', 'rooms/folded_cloth', 'rooms/front_baskets', 'rooms/garden_fork',
  'rooms/goods_shelf', 'rooms/grain_sack', 'rooms/grey_jug', 'rooms/hammer', 'rooms/hand_fork', 'rooms/hand_lantern', 'rooms/hand_trowel',
  'rooms/handled_basket', 'rooms/hearth_pot', 'rooms/herb_bunch', 'rooms/herb_bunch_left', 'rooms/herb_bunch_right', 'rooms/hide_coat',
  'rooms/honey_jar', 'rooms/house_bed', 'rooms/house_post', 'rooms/house_window', 'rooms/hung_basket', 'rooms/iron_file', 'rooms/iron_fork',
  'rooms/iron_hook', 'rooms/iron_pot', 'rooms/iron_pot_behind', 'rooms/iron_pot_wide', 'rooms/iron_tool', 'rooms/kettle', 'rooms/kitchen_table',
  'rooms/left_brace', 'rooms/left_shutter', 'rooms/linen_chest', 'rooms/log_stack', 'rooms/low_wall_front', 'rooms/low_wall_side', 'rooms/maru_desk',
  'rooms/maru_map', 'rooms/onion_string', 'rooms/open_pages', 'rooms/pan_large', 'rooms/pan_small', 'rooms/peg_rail', 'rooms/potted_herb',
  'rooms/quill_ink', 'rooms/red_jar', 'rooms/right_brace', 'rooms/right_shutter', 'rooms/rope', 'rooms/rope_coil', 'rooms/rope_floor',
  'rooms/round_basket', 'rooms/runner', 'rooms/satchel', 'rooms/scales', 'rooms/shelf_red_cup', 'rooms/shelf_red_pot', 'rooms/shelf_tin',
  'rooms/shop_window', 'rooms/slippers', 'rooms/small_bucket', 'rooms/small_ladle', 'rooms/small_pot', 'rooms/split_logs', 'rooms/staffs',
  'rooms/stair_rail', 'rooms/stew_pot', 'rooms/stone_jug', 'rooms/stone_jug_floor', 'rooms/stool', 'rooms/stove_pipe', 'rooms/tall_jar',
  'rooms/tilted_basket', 'rooms/tin_can', 'rooms/tin_cup', 'rooms/trowel_bucket', 'rooms/trowels', 'rooms/wall_shelf_long', 'rooms/wall_shelf_mid',
  'rooms/wall_shelf_small', 'rooms/washroom_door', 'rooms/water_bucket', 'rooms/wicker_basket', 'rooms/window_sill', 'rooms/wood_axe',
  'rooms/wood_basket', 'rooms/wood_bowl', 'rooms/wood_ladle', 'rooms/wood_rod', 'rooms/wood_spoon', 'rooms/woven_floor_mat',
];
