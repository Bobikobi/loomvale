/**
 * The leaf of a painted house's door (public #1521, the owner 05.12: "a door that opens"). Pure pixels and numbers, so a test holds them with no scene.
 *
 * A door drawn closed is the piece's own pixels in its opening's box (painted-openings.ts); the picture is never touched. While the door swings, one image lies over the box: the
 * leaf cut from those same pixels and drawn narrower, hinged on one side (a leaf turned toward the eye shows less of its width), and what the leaf frees shows the dark inside,
 * in the colour the valley's doors drawn open already show, shaped as a room (below). The normal map is cut and narrowed the same way, so the engine lights the leaf as it lights the wall around it.
 * Closed (`t` 0) needs no image at all: nothing is drawn and nothing is worked out for a door at rest.
 */
import { PANE_GLOW } from './window-glow';

/** the leaf's width left at each frame of the swing: 0 is the closed door (no image), the last is as far as the door opens */
export const LEAF_STEPS = [1, 0.72, 0.46, 0.26] as const;

/** The number of image frames of a swing (the closed door has none). */
export const LEAF_FRAMES = LEAF_STEPS.length;

/** How long a door takes to open and to close, ms. */
export const OPEN_MS = 200;
export const CLOSE_MS = 280;
/** The beat over OPEN_MS that her walk into a doorway takes at the least: the door is open before her body reaches it. */
export const DOOR_BEAT_MS = 40;

/** The colour the inside shows when no open door of the land can be read. */
export const FALLBACK_INSIDE: readonly [number, number, number] = [26, 20, 24];
/**
 * The room seen through the opening (the manager, 19.12: a flat dark slab reads as a hole cut in the wall; it must read as a room behind a wall). A drawn picture (below), no new pass:
 * the last SILL_ROWS rows are the threshold stone and stay the piece's own pixels, and a strip of floor near the sill takes the daylight that falls through the door (widest at the sill,
 * narrowing and fading inward over FLOOR_DEPTH rows). Without a picture the older plain depth stands: the wall's thickness (REVEAL_COLS columns on the far side, REVEAL_ROWS under the lintel) and that strip.
 */
export const SILL_ROWS = 2;
export const REVEAL_COLS = 2;
export const REVEAL_ROWS = 2;
export const FLOOR_DEPTH = 10;
/** how much of the opening's sides the light strip loses for each row inward */
const PATCH_NARROW = 0.4;
/** the back wall's lift toward the floor, the share of the lintel's shade, and the wall's face in the reveal */
const DEPTH_LIFT = 0.5;
const LINTEL_KEEP = 0.6;
const REVEAL: readonly [number, number, number] = [96, 72, 52];
/** the floor in shade, and where the light lies on it (day) */
const FLOOR_SHADE: readonly [number, number, number] = [54, 42, 32];
const FLOOR_LIT: readonly [number, number, number] = [206, 168, 112];
const FLOOR_PEAK = 0.9;
/** a normal map's flat pixel: facing the eye */
const FLAT: readonly [number, number, number] = [128, 128, 255];

/** The leaf width in px at `frame` (1..LEAF_FRAMES) of a door `w` px wide: never under one px, and the frame before it is never wider (a swing only narrows). */
export function leafWidth(w: number, frame: number): number {
  const f = LEAF_STEPS[Math.max(0, Math.min(LEAF_FRAMES - 1, frame - 1))]!;
  return Math.max(1, Math.round(w * f));
}

/** The frame (0 closed, 1..LEAF_FRAMES) a door opened by `t` (0..1) shows. */
export function frameOf(t: number): number {
  if (!(t > 0)) return 0;
  return Math.min(LEAF_FRAMES, Math.max(1, Math.ceil(t * LEAF_FRAMES)));
}

/** `t` moved toward `want` (0 or 1) by `dt` ms: it opens in OPEN_MS and closes in CLOSE_MS. */
export function swing(t: number, want: boolean, dt: number): number {
  // a float sum of tenths does not land on the ends; within a millionth of one it has arrived
  if (want) {
    const v = t + dt / OPEN_MS;
    return v > 1 - 1e-6 ? 1 : v;
  }
  const v = t - dt / CLOSE_MS;
  return v < 1e-6 ? 0 : v;
}

export interface LeafFrame {
  /** RGBA, w x h */
  colour: Uint8ClampedArray;
  /** RGBA, w x h; the normal map's pixels of the leaf, the flat normal where the inside shows */
  normal: Uint8ClampedArray;
}

/** A cut of a picture: RGBA, w x h. */
export interface Pix {
  w: number;
  h: number;
  data: Uint8ClampedArray;
}

/**
 * The room seen through an open door is ONE drawn picture per floor kind (the manager, 19.12, after cuts of the kit's floor tiles failed to read: their joint is 21 px, the opening 15):
 * drawn once for the opening at its size (`door-room.ts`), a back wall with its skirting above a floor, one house thing against the wall. It carries no light: the day shade below and
 * the lamp's colour at night are laid over it, so the same picture serves both. `wall` is the rows from the top that are wall and skirting; the rest is floor.
 */
export interface RoomPicture {
  w: number;
  h: number;
  /** RGBA, w x h */
  data: Uint8ClampedArray;
  wall: number;
}

/** The floor kinds drawn. The door shows the room inside, and both rooms stand on boards (scenes/room.ts lays `tiles/planks`); a test holds the two together. */
export type DoorFloor = 'tiles' | 'boards';
export const DOOR_FLOOR: DoorFloor = 'boards';

/** The columns of a box `w` wide an open door frees at its widest, and the rows of the opening (the threshold stone below them stays the piece's own). */
export function openingCols(w: number): number {
  return w - leafWidth(w, LEAF_FRAMES);
}
export function openingRows(h: number): number {
  return h - SILL_ROWS;
}

/** `p` taken to `w` x `h` by nearest pixel (no pixel blended: the palette stays the picture's); a picture already that size is returned as it is. */
export function fitRoom(p: RoomPicture, w: number, h: number): RoomPicture {
  if (p.w === w && p.h === h) return p;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const sy = Math.min(p.h - 1, Math.floor(((y + 0.5) * p.h) / h));
    for (let x = 0; x < w; x++) {
      const sx = Math.min(p.w - 1, Math.floor(((x + 0.5) * p.w) / w));
      for (let k = 0; k < 4; k++) data[(y * w + x) * 4 + k] = p.data[(sy * p.w + sx) * 4 + k]!;
    }
  }
  return { w, h, data, wall: Math.round((p.wall * h) / p.h) };
}

/** The part of the room column `x`, row `y` of the box shows: its own colour from the picture, whether it is wall, and the rows `r` above the sill; undefined outside the opening (the leaf's columns, the threshold). */
export function roomCell(room: RoomPicture, x: number, y: number, w: number, h: number, hinge: 'l' | 'r'): { px: [number, number, number]; wall: boolean; r: number } | undefined {
  if (y >= h - SILL_ROWS) return undefined;
  const hx = hinge === 'l' ? x : w - 1 - x;
  const col = hx - (w - room.w);
  if (col < 0 || col >= room.w || y >= room.h) return undefined;
  const pc = hinge === 'l' ? col : room.w - 1 - col;
  const o = (y * room.w + pc) * 4;
  return { px: [room.data[o]!, room.data[o + 1]!, room.data[o + 2]!], wall: y < room.wall, r: h - SILL_ROWS - 1 - y };
}

/** The share of daylight the room keeps off the sun's strip: the back wall and its skirting, and the floor outside the strip. */
const DAY_WALL = 0.73;
const DAY_SHADE = 0.7;

/**
 * The room by lamp light wears the lit window's own steps (window-glow.ts): its darkest things the bars' brown, then the glass's rim, and its palest the lamp's colour. One lamp colour only made
 * darker turns olive. Dark and pale are read against the picture's own range, so a dark room keeps its boards and its coat apart as a pale one does.
 */
const STEPS: readonly (readonly [number, number, number])[] = [PANE_GLOW.bar, PANE_GLOW.glass[0]];
/** the shares of the picture's pixels that are taken as its darkest and its palest */
const RANGE = [0.05, 0.95] as const;
/** what the light keeps right under the lintel; it is whole from the foot of the back wall down */
const LAMP_TOP = 0.5;

const lumaOf = (r: number, g: number, b: number): number => 0.3 * r + 0.59 * g + 0.11 * b;

/** Read once per picture: every step of a door's swing asks for the same one. */
const RANGES = new WeakMap<RoomPicture, readonly [number, number]>();

/** The luma of the picture's darkest and palest things. */
function rangeOf(room: RoomPicture): readonly [number, number] {
  const known = RANGES.get(room);
  if (known) return known;
  const all: number[] = [];
  for (let i = 0; i < room.data.length; i += 4) all.push(lumaOf(room.data[i]!, room.data[i + 1]!, room.data[i + 2]!));
  all.sort((a, b) => a - b);
  const at = (share: number): number => all[Math.min(all.length - 1, Math.floor(share * all.length))] ?? 0;
  const range = [at(RANGE[0]), at(RANGE[1])] as const;
  RANGES.set(room, range);
  return range;
}

/** The colour a thing of the room has by lamp light: `t` 0 for its darkest, 1 for its palest. */
export function lampStep(t: number, lamp: readonly [number, number, number]): [number, number, number] {
  const steps = [...STEPS, lamp];
  const k = Math.min(1, Math.max(0, t)) * (steps.length - 1);
  const i = Math.min(steps.length - 2, Math.floor(k));
  const at = (c: 0 | 1 | 2): number => steps[i]![c] + (steps[i + 1]![c] - steps[i]![c]) * (k - i);
  return [at(0), at(1), at(2)];
}

/** `light` at `keep` of its brightness, still in the lamp's steps: a pale board under the lintel goes down to the bars' brown, where the pale colour only made darker turns olive. */
export function lampDim(light: readonly [number, number, number], keep: number, lamp: readonly [number, number, number]): [number, number, number] {
  const want = lumaOf(...light) * keep;
  const steps = [...STEPS, lamp];
  const [r, g, b] = steps[0]!;
  const low = lumaOf(r, g, b);
  if (want <= low) return [(r * want) / low, (g * want) / low, (b * want) / low];
  for (let i = 1; i < steps.length; i++) {
    const a = lumaOf(...steps[i - 1]!);
    const z = lumaOf(...steps[i]!);
    if (want <= z) return lampStep((i - 1 + (want - a) / (z - a)) / (steps.length - 1), lamp);
  }
  return [...lamp];
}

/**
 * How much of the sill's light lies on the floor row `r` (0 at the sill, up to FLOOR_DEPTH - 1) at column `x` of a box `w` wide: 0 outside the strip, which is widest at the sill and
 * loses PATCH_NARROW of a column per row from each side, and falls from 1 at the sill to 0 at FLOOR_DEPTH. The wall's thickness on the far side (`far` < REVEAL_COLS) takes none.
 */
export function floorLight(x: number, r: number, w: number, hinge: 'l' | 'r'): number {
  if (r < 0 || r >= FLOOR_DEPTH) return 0;
  const hx = hinge === 'l' ? x : w - 1 - x;
  const far = w - 1 - hx;
  const inset = Math.floor(r * PATCH_NARROW);
  if (far < REVEAL_COLS + inset || hx < inset) return 0;
  return Math.pow(1 - r / FLOOR_DEPTH, 0.9);
}

/**
 * The colour of the inside at column `x`, row `y` of a box `w` x `h` (hinge on `hinge`), pure integers. With the room's picture: its own colour in the day's shade, the wall and skirting at
 * DAY_WALL and the floor at DAY_SHADE, lifting to full over the sill's strip of daylight. Without it the box's own dark `inside` is shaped as the older plain depth. The SILL_ROWS rows at the
 * bottom are not the inside's (the caller keeps the picture's own pixels there).
 */
export function insideAt(inside: readonly [number, number, number], x: number, y: number, w: number, h: number, hinge: 'l' | 'r', room?: RoomPicture): [number, number, number] {
  const cell = room ? roomCell(room, x, y, w, h, hinge) : undefined;
  if (cell) {
    const keep = cell.wall ? DAY_WALL : DAY_SHADE + (1 - DAY_SHADE) * floorLight(x, cell.r, w, hinge);
    return [Math.round(cell.px[0] * keep), Math.round(cell.px[1] * keep), Math.round(cell.px[2] * keep)];
  }
  const r = h - SILL_ROWS - 1 - y;
  const body = Math.max(1, h - SILL_ROWS - REVEAL_ROWS - FLOOR_DEPTH);
  const hx = hinge === 'l' ? x : w - 1 - x;
  const far = w - 1 - hx;
  const out: [number, number, number] = [0, 0, 0];
  const lit = floorLight(x, Math.max(0, r), w, hinge);
  for (let c = 0; c < 3; c++) {
    let v: number;
    if (y < REVEAL_ROWS) v = (far < REVEAL_COLS ? REVEAL[c]! * 0.6 : inside[c]! * LINTEL_KEEP);
    else if (far < REVEAL_COLS) v = REVEAL[c]! * (r < FLOOR_DEPTH ? 0.85 + 0.15 * (1 - r / FLOOR_DEPTH) : 0.85);
    else if (r < FLOOR_DEPTH) {
      const shade = inside[c]! * (1 + DEPTH_LIFT) * (1 - 0.5) + FLOOR_SHADE[c]! * 0.5;
      v = shade * (1 - FLOOR_PEAK * lit) + FLOOR_LIT[c]! * FLOOR_PEAK * lit;
    } else v = inside[c]! * (1 + (DEPTH_LIFT * Math.min(body, y - REVEAL_ROWS + 1)) / body);
    out[c] = Math.round(Math.max(0, Math.min(255, v)));
  }
  return out;
}

/**
 * The warm light of a lit room, as an unlit image over the freed part of the opening (the manager, 19.12: at night with the house's window lit the room itself is lit, warm,
 * brightest from the foot of the back wall down and darker toward the lintel, a little spilling over the sill; with the window dark the room is dark). The image's alpha (0-255): ROOM_BASE everywhere in the opening, rising
 * to ROOM_PEAK in the middle (an ellipse), the far jamb's REVEAL_COLS columns at ROOM_JAMB of that, and SPILL_UPPER / SPILL_LOWER on the two threshold rows. ROOM_PEAK stays under GLOW_FLOOR, so
 * the room is never brighter than the lit window beside the door.
 */
export const GLOW_FLOOR = 217;
export const ROOM_BASE = 104;
export const ROOM_PEAK = 200;
export const ROOM_JAMB = 0.6;
export const SPILL_UPPER = 78;
export const SPILL_LOWER = 40;
/** where the middle of the light lies: across and down the opening, as shares of its width and height */
const ROOM_CX = 0.55;
const ROOM_CY = 0.3;

/** Older plain-depth glow numbers, kept for a box with no room picture. */
export const GLOW_TOP = 14;
export const GLOW_WALL = 90;

/**
 * One frame of the room's glow (RGBA, w x h, the lamp's colour `lamp`): clear over the leaf; over the freed columns an alpha as above, in the lit window's steps by the picture's own luma
 * (`lampStep`: a joint or a dark tile stays darker, never past the lamp's colour), darker toward the lintel. Without a picture, the older glow of the plain depth.
 */
export function glowFrame(w: number, h: number, frame: number, lamp: readonly [number, number, number], hinge: 'l' | 'r', room?: RoomPicture): Uint8ClampedArray {
  const out = new Uint8ClampedArray(w * h * 4);
  const lw = leafWidth(w, frame);
  if (room) {
    const ow = Math.min(room.w, w);
    const oh = h - SILL_ROWS;
    const [lo, hi] = rangeOf(room);
    for (let y = 0; y < h; y++) {
      const fall = LAMP_TOP + (1 - LAMP_TOP) * Math.min(1, y / Math.max(1, room.wall));
      for (let x = 0; x < w; x++) {
        const from = hinge === 'l' ? x : w - 1 - x;
        if (from < lw) continue;
        const far = hinge === 'l' ? w - 1 - x : x;
        const o = (y * w + x) * 4;
        let a: number;
        let light: readonly [number, number, number] = lamp;
        if (y >= oh) a = y === oh ? SPILL_UPPER : SPILL_LOWER;
        else {
          const cell = roomCell(room, x, y, w, h, hinge);
          if (!cell) continue;
          const dx = (((hinge === 'l' ? x - (w - ow) : x) + 0.5) / ow - ROOM_CX) / 0.75;
          const dy = ((y + 0.5) / oh - ROOM_CY) / 0.7;
          const bump = Math.max(0, 1 - (dx * dx + dy * dy));
          a = ROOM_BASE + (ROOM_PEAK - ROOM_BASE) * bump;
          if (far < REVEAL_COLS) a *= ROOM_JAMB;
          light = lampDim(lampStep((lumaOf(...cell.px) - lo) / Math.max(1, hi - lo), lamp), fall, lamp);
        }
        out[o] = Math.round(light[0]);
        out[o + 1] = Math.round(light[1]);
        out[o + 2] = Math.round(light[2]);
        out[o + 3] = Math.round(a);
      }
    }
    return out;
  }
  const floorTop = h - SILL_ROWS - FLOOR_DEPTH;
  for (let y = 0; y < h - SILL_ROWS; y++) {
    const r = h - SILL_ROWS - 1 - y;
    const up = Math.min(1, y / Math.max(1, floorTop));
    const wall = GLOW_TOP + (GLOW_WALL - GLOW_TOP) * up * up;
    for (let x = 0; x < w; x++) {
      const from = hinge === 'l' ? x : w - 1 - x;
      if (from < lw) continue;
      const far = hinge === 'l' ? w - 1 - x : x;
      const lit = floorLight(x, r, w, hinge);
      const a = Math.max(wall, wall + (GLOW_FLOOR - wall) * lit);
      const o = (y * w + x) * 4;
      out[o] = lamp[0];
      out[o + 1] = lamp[1];
      out[o + 2] = lamp[2];
      out[o + 3] = Math.round(far < REVEAL_COLS ? a * 0.5 : a);
    }
  }
  return out;
}

/**
 * One frame of the swing, cut from the box's own pixels (`colour` and `normal`, RGBA, w x h). The leaf is hinged on the `hinge` side and narrowed to `leafWidth`; each of its columns
 * is the source column its place maps to (nearest, so no pixel is blended and the palette stays the picture's). The freed columns show `inside`.
 */
export function leafFrame(colour: Uint8ClampedArray, normal: Uint8ClampedArray, w: number, h: number, frame: number, inside: readonly [number, number, number], hinge: 'l' | 'r', room?: RoomPicture): LeafFrame {
  const outC = new Uint8ClampedArray(w * h * 4);
  const outN = new Uint8ClampedArray(w * h * 4);
  const lw = leafWidth(w, frame);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      // the leaf's own column at this place, counted from the hinge
      const from = hinge === 'l' ? x : w - 1 - x;
      if (y >= h - SILL_ROWS) {
        // the threshold stone is the picture's own, door open or shut
        for (let k = 0; k < 4; k++) {
          outC[o + k] = colour[o + k]!;
          outN[o + k] = normal[o + k]!;
        }
      } else if (from < lw) {
        const sx = hinge === 'l' ? Math.floor((from * w) / lw) : w - 1 - Math.floor((from * w) / lw);
        const s = (y * w + Math.min(w - 1, Math.max(0, sx))) * 4;
        for (let k = 0; k < 4; k++) {
          outC[o + k] = colour[s + k]!;
          outN[o + k] = normal[s + k]!;
        }
      } else {
        const [r, g, b] = insideAt(inside, x, y, w, h, hinge, room);
        outC[o] = r;
        outC[o + 1] = g;
        outC[o + 2] = b;
        outC[o + 3] = 255;
        outN[o] = FLAT[0];
        outN[o + 1] = FLAT[1];
        outN[o + 2] = FLAT[2];
        outN[o + 3] = 255;
      }
    }
  }
  return { colour: outC, normal: outN };
}

/** The colour the inside of a door drawn open shows: the mean of the darker half of the opaque pixels of its box (RGBA), or the fallback when there are none. */
export function insideOf(boxes: readonly Uint8ClampedArray[]): [number, number, number] {
  const px: { l: number; r: number; g: number; b: number }[] = [];
  for (const d of boxes) {
    for (let i = 0; i + 3 < d.length; i += 4) {
      if (d[i + 3]! < 200) continue;
      px.push({ l: d[i]! * 0.3 + d[i + 1]! * 0.59 + d[i + 2]! * 0.11, r: d[i]!, g: d[i + 1]!, b: d[i + 2]! });
    }
  }
  if (px.length < 8) return [...FALLBACK_INSIDE];
  px.sort((a, b) => a.l - b.l);
  const half = px.slice(0, Math.max(4, Math.floor(px.length / 2)));
  const n = half.length;
  return [Math.round(half.reduce((s, p) => s + p.r, 0) / n), Math.round(half.reduce((s, p) => s + p.g, 0) / n), Math.round(half.reduce((s, p) => s + p.b, 0) / n)];
}

/** A closed door of a painted land with its leaf: its piece, its box, the tile of its use point, and whether a room waits behind it. */
export interface RoomDoor {
  obj: number;
  piece: number;
  house: string;
  /** the opening's box in the piece's own px */
  box: readonly [number, number, number, number];
  /** the tile the opening's use point lies in (a room's door tile when `room` is set) */
  tile: readonly [number, number];
  /** a room waits behind it: the world opens this leaf when she walks in. A door with none stays shut in the live game until its house has a use (data: a room door on its tile). */
  room: boolean;
}

/**
 * Every door drawn closed gets a leaf; the one whose use point lies in the tile of a room door of the land (`rooms`, world tiles) is marked `room`, and only that one opens in the live
 * game. A house that is given a room later needs its door tile and nothing else (a second kind of trigger, a villager going in at an hour, would set a leaf's want the same way, and is
 * not built). `origin` is the scene's top-left in world px; a scene px is a quarter of a world px, a tile 16.
 */
export function closedDoors(
  openings: Readonly<Record<string, readonly { kind: string; state: string; box: readonly [number, number, number, number]; step: readonly [number, number] | null }[]>> | undefined,
  pieceOf: (i: number) => string | undefined,
  objects: readonly { i: number; fx: number; fy: number }[],
  origin: readonly [number, number],
  rooms: readonly (readonly [number, number])[],
  tileWorld = 16,
): RoomDoor[] {
  const out: RoomDoor[] = [];
  if (!openings) return out;
  for (const [obj, o] of objects.entries()) {
    const house = pieceOf(o.i);
    for (const e of (house && openings[house]) || []) {
      if (e.kind !== 'door' || e.state !== 'closed' || !e.step) continue;
      const tx = Math.floor((origin[0] + (o.fx + e.step[0]) / 4) / tileWorld);
      const ty = Math.floor((origin[1] + (o.fy + e.step[1]) / 4) / tileWorld);
      out.push({ obj, piece: o.i, house: house!, box: e.box, tile: [tx, ty], room: false });
    }
  }
  // a room's door tile is the keeper's map slot and the drawn door is laid on the plate by hand, so they can differ by a tile: each room takes the nearest drawn door within one tile
  // (a diagonal counts), and only that door opens on it; its leaf then answers to the room's own tile
  for (const r of rooms) {
    let best: RoomDoor | undefined;
    let bestD = 2;
    for (const d of out) {
      if (d.room) continue;
      const dist = Math.max(Math.abs(d.tile[0] - r[0]), Math.abs(d.tile[1] - r[1]));
      if (dist < bestD) {
        bestD = dist;
        best = d;
      }
    }
    if (best) {
      best.room = true;
      best.tile = [r[0], r[1]];
    }
  }
  return out;
}
