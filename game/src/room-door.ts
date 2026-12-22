/** How many tiles wide a room is. */
export const ROOM_COLS = 7;

/**
 * The column of each room's way in, by the room's look. The inside of a house agrees with its outside (the owner, 23.12): the way in stands at the same share of the room's width as the
 * door has on the painted front of its house, to within half a tile. `game/test/door-leaf.test.ts` measures every room of the content against the painting.
 */
export const ROOM_DOORS = { food: 2, home: 3 } as const;
