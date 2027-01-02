/**
 * A character's house of its own size, as pure data (the owner, 22-23.12: a kitchen half apart, a nearer view, the inside agrees with the outside). Maru's is the first. The room scene
 * still draws the cottage of `room-home.ts`; it reads this once the house's pieces are drawn, and names no character itself: a house is found by its owner's id, here, as `room-home.ts` keeps its places.
 *
 * Measures are world units (4 art pixels) from the inside corner of the room; a body is the player's standing height in the valley's own sheets, which a house draws unreduced.
 */

/** The player's height in the native sheets of the valley, in art pixels, and in world units. */
export const BODY_ART = 96;
export const BODY = BODY_ART / 4;
/** A cell of a house's walk map: half a tile, since a whole tile is two thirds of a body. */
export const CELL = 8;

type Pair = readonly [number, number];
type Rect = readonly [x: number, y: number, w: number, h: number];

/** What facing a piece offers: the acts of `room-home.ts` by name, a door that never opens, and a counter, across which its keeper is talked to. */
export type HouseAct = 'search' | 'map' | 'stairs' | 'shut' | 'talk';

export interface HousePiece {
  name: string;
  /** what is drawn, in units */
  box: Rect;
  /** the piece stands in front of whoever is behind its foot (the bottom of `box`); without it the piece is in the room's own picture, behind everyone */
  front?: true;
  /** the cells of the walk map its body takes: first column, first row, columns, rows */
  body?: Rect;
  act?: HouseAct;
  /** the cells that are faced for `act`, when they are not the body's */
  faced?: Rect;
  /** the room's picture knows no floor or wall behind it: it never leaves its place until that is drawn */
  fixed?: true;
  /** how it leaves its place, for a piece that does */
  loose?: 'take' | 'move' | 'push';
}

export interface House {
  /** its painting: game/painted/rooms/<sheet>.json and .png (house-room.ts) */
  sheet: string;
  /** lit by its flames from pictures worked out beforehand, `<sheet>.light.png` (room-lit.ts); without it the room is lit as the others */
  lit?: true;
  /** inside the beams, in cells */
  cols: number;
  rows: number;
  /** the rows of the back wall */
  wall: number;
  /** the cell of the way in, in the bottom row */
  door: number;
  /** the side the hearth and its chimney stand on */
  hearth: 'left' | 'right';
  /** the painted house outside (game/painted, the openings file): its piece, its front wall's two edges in the piece's own px, and where its chimney stands along that wall (0-1), if one is seen */
  outside: { piece: string; wall: Pair; chimney?: number };
  /** the cells its character takes: at home (home-hours.ts), talked to from any side, or behind the counter of a shop. They stand on the middle of the bottom edge */
  host: Rect;
  /** units the character is drawn below their cells: the counter's edge then cuts the coat above its hem, and nobody seems to stand on the counter */
  hostDown?: number;
  /** the character keeps a shop: always in, on a floor of their own behind the counter that nobody else walks on */
  keeper?: true;
  pieces: readonly HousePiece[];
}

/** The houses by their character. */
export const HOUSES: Readonly<Record<string, House>> = {
  'core/elder': {
    sheet: 'maru-house',
    lit: true,
    cols: 15,
    rows: 11,
    wall: 5,
    door: 6,
    hearth: 'right',
    outside: { piece: '6d8881128304', wall: [12, 86], chimney: 0.8 },
    // before the washroom door in the back wall, which can still be faced behind them; seen whole from the way in, off the way to the kitchen
    host: [7, 6, 2, 1],
    // measured from the pieces as they are cut out of the approved picture; a body takes the cells its foot covers, and a small thing whose larger part lies in a neighbour's cell has none
    pieces: [
      // the sleeping side: the map hangs over the bed and is read from the bed's side
      { name: 'map', box: [4.5, 9, 15, 16.5], fixed: true },
      { name: 'bed', box: [0, 27.5, 19.5, 32.5], front: true, body: [0, 5, 3, 3], act: 'map', fixed: true },
      { name: 'window', box: [25.5, 9, 16, 15.5], fixed: true },
      { name: 'desk', box: [24, 30.5, 20.5, 16], front: true, body: [3, 5, 3, 1], act: 'search', fixed: true },
      { name: 'stool', box: [30, 43, 7.5, 8.5], front: true, body: [4, 6, 1, 1] },
      { name: 'bucket', box: [44, 35.5, 6.5, 7], front: true },
      { name: 'coat pegs', box: [44, 14.5, 13, 18], fixed: true },
      // faced at its leaf's middle; it stays shut
      { name: 'washroom door', box: [62.5, 12, 13, 26], act: 'shut', faced: [8, 4, 1, 1], fixed: true },
      // the way down, behind its rail; it is taken from its right side, by the way in
      { name: 'stairs', box: [0, 60, 31, 28], front: true, body: [0, 8, 4, 3], act: 'stairs', faced: [3, 9, 1, 2], fixed: true },
      // the kitchen, half apart: a post, an opening of two cells, a low wall
      { name: 'post', box: [80, 0, 4, 52], front: true, body: [10, 5, 1, 2], fixed: true },
      { name: 'low wall, up the room', box: [80, 57, 4, 31], front: true, body: [10, 9, 1, 2], fixed: true },
      { name: 'low wall, along the front', box: [84, 69, 36, 19], front: true, body: [11, 10, 4, 1], fixed: true },
      { name: 'jar', box: [77.5, 39, 2.5, 6], front: true, body: [9, 5, 1, 1] },
      { name: 'sack', box: [75.5, 44.5, 4.5, 6.5], front: true, body: [9, 6, 1, 1] },
      { name: 'kitchen table', box: [86, 31.5, 17.5, 14.5], front: true, body: [11, 5, 2, 1], fixed: true },
      { name: 'egg basket', box: [84, 46, 6.5, 6], front: true },
      { name: 'small bucket', box: [103, 39.5, 5, 5.5], front: true },
      { name: 'wood basket', box: [106, 32.5, 9, 10.5], front: true, body: [13, 5, 2, 1], fixed: true },
      { name: 'chimney', box: [110, 0, 10, 38.5], fixed: true },
      { name: 'hearth', box: [109.5, 48, 10.5, 16], front: true, body: [14, 6, 1, 2], fixed: true },
      { name: 'split logs', box: [111, 61.5, 8.5, 6], front: true, body: [14, 8, 1, 1], fixed: true },
      { name: 'mat', box: [43.5, 80.5, 16, 7] },
      { name: 'boots', box: [68, 81, 6.5, 7], front: true, body: [8, 10, 1, 1] },
      { name: 'broom and jug', box: [73.5, 66, 6.5, 21.5], front: true, body: [9, 10, 1, 1] },
    ],
  },
  // Pell's shop, at the measure of Maru's house
  'core/trader': {
    sheet: 'pell-shop',
    cols: 11,
    rows: 11,
    wall: 5,
    door: 3,
    hearth: 'left',
    outside: { piece: 'c5cffaa0109c', wall: [5, 85] },
    host: [5, 5, 1, 1],
    hostDown: 3,
    keeper: true,
    pieces: [
      { name: 'window', box: [2.5, 9, 16, 15.5], fixed: true },
      { name: 'chimney', box: [20.5, 0, 28.5, 39], fixed: true },
      { name: 'coat pegs', box: [53.5, 14.5, 13, 20], fixed: true },
      { name: 'shelf', box: [71, 21, 14, 18.5], fixed: true },
      { name: 'potted herb', box: [2.25, 36, 6, 7.5], front: true, body: [0, 5, 1, 1] },
      { name: 'sack', box: [9.25, 37, 5.25, 7.5], front: true, body: [1, 5, 1, 1] },
      // its body holds the keeper's own floor behind it: the ends of it are theirs to walk to, and nobody comes round
      { name: 'counter', box: [22.25, 44, 43.75, 19], front: true, body: [3, 5, 5, 3], act: 'talk' },
      { name: 'staffs', box: [79, 40, 9, 23], front: true, body: [10, 6, 1, 2] },
      { name: 'trowel bucket', box: [2.5, 64, 6.75, 9.25], front: true, body: [0, 8, 1, 1] },
      { name: 'front baskets', box: [74.75, 70, 11, 11.75], front: true, body: [9, 9, 2, 1] },
      { name: 'runner', box: [21.5, 65.5, 13, 22] },
    ],
  },
};

/** Where the player stands on coming up the stairs: the first cell they can walk on beside the place the stairs are faced from. */
export function houseStairsTop(h: House): Pair | undefined {
  const reach = houseReach(h);
  for (const [c, act] of houseFaces(h)) {
    if (act !== 'stairs') continue;
    const [x, y] = c.split(',').map(Number) as [number, number];
    if (reach.has(`${x + 1},${y}`)) return [x + 1, y];
  }
  return undefined;
}

/** Every cell ("x,y") of a rectangle of cells. */
export function cellsOf([x, y, w, h]: Rect): string[] {
  const out: string[] = [];
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) out.push(`${i},${j}`);
  return out;
}

/** The cells nobody stands on: the back wall and every piece's body. */
export function houseBlocked(h: House): Set<string> {
  return new Set([...cellsOf([0, 0, h.cols, h.wall]), ...h.pieces.flatMap((p) => (p.body ? cellsOf(p.body) : []))]);
}

/** What each faced cell offers. */
export function houseFaces(h: House): Map<string, HouseAct> {
  const out = new Map<string, HouseAct>();
  for (const p of h.pieces) {
    const at = p.faced ?? p.body;
    if (p.act && at) for (const c of cellsOf(at)) out.set(c, p.act);
  }
  return out;
}

/** The cells the player can walk to from the way in. */
export function houseReach(h: House): Set<string> {
  const blocked = houseBlocked(h);
  const start = `${h.door},${h.rows - 1}`;
  if (blocked.has(start)) return new Set();
  const seen = new Set([start]);
  for (const c of seen) {
    const [x, y] = c.split(',').map(Number) as [number, number];
    for (const [i, j] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]] as const) {
      if (i >= 0 && j >= 0 && i < h.cols && j < h.rows && !blocked.has(`${i},${j}`)) seen.add(`${i},${j}`);
    }
  }
  return seen;
}

/** The acts the player can reach: from a cell they can stand on, the faced cell beside it. */
export function housePlayable(h: House): Set<HouseAct> {
  const reach = houseReach(h);
  const out = new Set<HouseAct>();
  for (const [c, act] of houseFaces(h)) {
    const [x, y] = c.split(',').map(Number) as [number, number];
    if ([[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]].some(([i, j]) => reach.has(`${i},${j}`))) out.add(act);
  }
  return out;
}

/** The pieces that would leave a hole in the room's picture: marked to be taken, moved or pushed while nothing is drawn behind them. Empty when the house is right. */
export function houseHoles(h: House): string[] {
  return h.pieces.filter((p) => p.loose && p.fixed).map((p) => `${p.name}: ${p.loose} is refused, the room's picture has nothing behind it`);
}

/** Why a house disagrees with its painting outside, one line each; empty when it agrees. `door` is the drawn door's two edges in the piece's own px. */
export function houseDisagrees(h: House, door: Pair): string[] {
  const out: string[] = [];
  const [l, r] = h.outside.wall;
  const seen = ((door[0] + door[1]) / 2 - l) / (r - l);
  const inside = (h.door + 0.5) / h.cols;
  if (Math.abs(inside - seen) > 0.5 / h.cols) out.push(`the way in is at ${Math.round(inside * 100)}% inside, the door at ${Math.round(seen * 100)}% outside`);
  const chimney = h.outside.chimney;
  if (chimney !== undefined && (chimney > 0.5 ? 'right' : 'left') !== h.hearth) out.push(`the hearth is on the ${h.hearth} inside, the chimney at ${Math.round(chimney * 100)}% outside`);
  const hearth = h.pieces.find((p) => p.name === 'hearth');
  if (hearth && (hearth.box[0] + hearth.box[2] / 2 > (h.cols * CELL) / 2 ? 'right' : 'left') !== h.hearth) out.push(`the hearth's piece does not stand on the ${h.hearth}`);
  return out;
}
