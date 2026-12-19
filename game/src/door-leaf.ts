/**
 * The leaf of a painted house's door (public #1521, the owner 05.12: "a door that opens"). Pure pixels and numbers, so a test holds them with no scene.
 *
 * A door drawn closed is the piece's own pixels in its opening's box (painted-openings.ts); the picture is never touched. While the door swings, one image lies over the box: the
 * leaf cut from those same pixels and drawn narrower, hinged on one side (a leaf turned toward the eye shows less of its width), and what the leaf frees shows the dark inside,
 * in the colour the valley's doors drawn open already show, shaped as a room (below). The normal map is cut and narrowed the same way, so the engine lights the leaf as it lights the wall around it.
 * Closed (`t` 0) needs no image at all: nothing is drawn and nothing is worked out for a door at rest.
 */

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
 * The room seen through the opening (the manager, 19.12: a flat dark slab reads as a hole cut in the wall; it must read as a room behind a wall). Three baked parts, no new pass:
 * the wall's thickness (REVEAL_COLS columns on the frame's side, the far jamb, and REVEAL_ROWS under the lintel), a strip of floor lit by what falls through the door (widest at
 * the sill, narrowing and fading inward over FLOOR_DEPTH rows), and the last SILL_ROWS rows, which are the threshold stone and stay the picture's own pixels.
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
 * The pieces a room is seen from through an open door (the owner, 19.12: "a square of light instead of having elements of a house, perhaps a tiled floor"): cuts of pictures the kit
 * already has, cut to the opening, never drawn. The game looks down at 30 degrees, so a floor behind a doorway fills most of the opening and the wall only a strip under the lintel
 * (the manager, 19.12): `floor` is the opening's width by `floorRows(h)` rows (boards or flagstones, the joints running inward) and `wall` the opening's whole box of the back wall's boards.
 */
export interface RoomKit {
  floor: Pix;
  wall: Pix;
}

/** Rows of wall under the lintel, and of skirting where the wall meets the floor; the floor is every row below, down to the threshold. */
export const WALL_ROWS = 3;
export const SKIRT_ROWS = 1;
/** how many columns a row's floor loses from the far side for each row it lies inward, as a share of a column (the room narrows toward the back) */
const ROW_NARROW = 0.1;

/** The rows of floor in a box `h` rows high. */
export function floorRows(h: number): number {
  return Math.max(1, h - SILL_ROWS - REVEAL_ROWS - WALL_ROWS - SKIRT_ROWS);
}

/** The back wall's boards are pulled this share toward one flat brown, so the room's dark does not wear the board's grain at full strength (permille). */
const WALL_FLATTEN = 450;
const WALL_FLAT: readonly [number, number, number] = [96, 66, 44];

/** `p` with each channel multiplied by `by` permille (clamped): the cool grey of the flagstones taken to the warmth of the houses' own light. */
export function warm(p: Pix, by: readonly [number, number, number]): Pix {
  const data = new Uint8ClampedArray(p.data);
  for (let i = 0; i < data.length; i += 4) for (let c = 0; c < 3; c++) data[i + c] = Math.round((p.data[i + c]! * by[c]!) / 1000);
  return { ...p, data };
}

/** `p` with every colour channel the median of its 3 x 3 neighbours: a lone speckled pixel goes, a joint a few px wide stays. Edges use the neighbours that exist. */
export function calm(p: Pix): Pix {
  const data = new Uint8ClampedArray(p.data);
  const v: number[] = [];
  for (let y = 0; y < p.h; y++) {
    for (let x = 0; x < p.w; x++) {
      for (let c = 0; c < 3; c++) {
        v.length = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (x + dx >= 0 && y + dy >= 0 && x + dx < p.w && y + dy < p.h) v.push(p.data[((y + dy) * p.w + x + dx) * 4 + c]!);
        v.sort((m, n) => m - n);
        data[(y * p.w + x) * 4 + c] = v[v.length >> 1]!;
      }
    }
  }
  return { ...p, data };
}

/** `wall` with its pixels pulled toward WALL_FLAT by WALL_FLATTEN permille: whole numbers. */
export function flattenWall(wall: Pix): Pix {
  const data = new Uint8ClampedArray(wall.data);
  for (let i = 0; i < data.length; i += 4) for (let c = 0; c < 3; c++) data[i + c] = Math.round((wall.data[i + c]! * (1000 - WALL_FLATTEN) + WALL_FLAT[c]! * WALL_FLATTEN) / 1000);
  return { ...wall, data };
}

/** The kit's pixel at (x, y) of a cut, or undefined outside it or where it is clear (alpha under 128). */
function pixAt(p: Pix, x: number, y: number): [number, number, number] | undefined {
  if (x < 0 || y < 0 || x >= p.w || y >= p.h) return undefined;
  const o = (y * p.w + x) * 4;
  return p.data[o + 3]! < 128 ? undefined : [p.data[o]!, p.data[o + 1]!, p.data[o + 2]!];
}

/**
 * Where the cuts come from: the kit's own pictures (`core/base-kit:` + ref), the corner of each cut in its picture, in its px (one kit px is one px of the painted piece: density 4).
 * Two floors are shown to the owner to pick: the boards of the shop room's own floor (the joint of the plank tile runs inward at columns 20-23, `calm` takes its speckle off), and the
 * flagstones taken a little warmer, their joints as they are. The wall is the shop room's plank wall.
 */
export const KIT_BASE = 'core/base-kit:';
export const ROOM_CUTS = {
  boards: { ref: 'tiles/planks', x: 14, y: 36, warm: [1000, 1000, 1000], calm: true },
  stone: { ref: 'tiles/ruin_floor', x: 10, y: 38, warm: [1380, 1000, 700], calm: false },
  wall: { ref: 'props/room_wall_left', x: 20, y: 60 },
} as const;

export type RoomPart = 'lintel' | 'reveal' | 'wall' | 'skirt' | 'side' | 'floor';

/** The part of the room column `x`, row `y` of the box shows, and its own colour from the kit (the unlit picture): undefined for the threshold rows, which are the stone's. */
export function roomCell(kit: RoomKit, x: number, y: number, w: number, h: number, hinge: 'l' | 'r'): { part: RoomPart; px: [number, number, number]; r: number } | undefined {
  if (y >= h - SILL_ROWS) return undefined;
  const r = h - SILL_ROWS - 1 - y;
  const hx = hinge === 'l' ? x : w - 1 - x;
  const far = w - 1 - hx;
  const at = (p: Pix, px: number, py: number): [number, number, number] => pixAt(p, px, py) ?? [WALL_FLAT[0], WALL_FLAT[1], WALL_FLAT[2]];
  if (y < REVEAL_ROWS) return { part: 'lintel', px: at(kit.wall, hx, y), r };
  if (far < REVEAL_COLS) return { part: 'reveal', px: at(kit.wall, hx, y), r };
  const wallEnd = REVEAL_ROWS + WALL_ROWS;
  if (y < wallEnd) return { part: 'wall', px: at(kit.wall, hx, y), r };
  if (y < wallEnd + SKIRT_ROWS) return { part: 'skirt', px: at(kit.wall, hx, y), r };
  // the room narrows toward the back: the wall's thickness runs down the far side, a little wider on each row inward
  if (far < REVEAL_COLS + Math.floor(r * ROW_NARROW)) return { part: 'side', px: at(kit.wall, hx, y), r };
  return { part: 'floor', px: at(kit.floor, hx, y - wallEnd - SKIRT_ROWS), r };
}

/** The share of daylight a part keeps off the sun's strip: the back wall and its skirting, the wall's thickness, the underside of the lintel, and the floor outside the strip. */
const DAY_KEEP = { lintel: 0.3, reveal: 0.8, wall: 0.4, skirt: 0.25, side: 0.3, shade: 0.5 } as const;

/** a pixel's weight in the room's lamp light: its luma against the middle of the kit's floors, never over 1 (the lit window's glass is the lamp's colour at full strength) and never under LAMP_MIN */
const LAMP_MIN = 0.35;
const LAMP_REF = 170;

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
 * The colour of the inside at column `x`, row `y` of a box `w` x `h` (hinge on `hinge`), pure integers out of the box's own dark `inside`: the lintel's shade on the top rows, the back
 * wall lifting a little toward the floor, the REVEAL_COLS columns of the wall's thickness on the far side, and the lit strip of floor over the last rows above the sill. The SILL_ROWS rows
 * at the bottom are not the inside's (the caller keeps the picture's own pixels there); asked for one, it answers the floor at the sill.
 */
export function insideAt(inside: readonly [number, number, number], x: number, y: number, w: number, h: number, hinge: 'l' | 'r', kit?: RoomKit): [number, number, number] {
  if (kit) {
    const cell = roomCell(kit, x, y, w, h, hinge);
    if (cell) {
      const keep = cell.part === 'floor' ? DAY_KEEP.shade + (1 - DAY_KEEP.shade) * floorLight(x, cell.r, w, hinge) : DAY_KEEP[cell.part];
      return [Math.round(cell.px[0] * keep), Math.round(cell.px[1] * keep), Math.round(cell.px[2] * keep)];
    }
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

/** The warm light of a lit room, as an unlit image over the freed part of the opening: its alpha (0-255) at the sill on the floor strip, at the lintel, and at the foot of the back wall. */
export const GLOW_FLOOR = 217;
export const GLOW_TOP = 14;
export const GLOW_WALL = 90;

/**
 * One frame of the room's glow (RGBA, w x h, the lamp's colour `lamp`): clear over the leaf and over the SILL_ROWS rows of the threshold, and over the freed columns an alpha that is
 * faintest at the lintel and the back, a little stronger at the foot of the back wall, and strongest on the floor strip at the sill, so it lies on the floor and never rises past
 * what the lit window beside the door shows (its peak is GLOW_FLOOR of the lamp's own glass colour). The wall's thickness on the far side takes half. The image takes the house's own
 * share of the night as its alpha.
 */
export function glowFrame(w: number, h: number, frame: number, lamp: readonly [number, number, number], hinge: 'l' | 'r', kit?: RoomKit): Uint8ClampedArray {
  const out = new Uint8ClampedArray(w * h * 4);
  const lw = leafWidth(w, frame);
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
      // lit by the lamp, the room's own picture shows through: the lamp's colour weighted by the pixel's luma (a joint or a grain stays dark), never past the lamp's colour
      const cell = kit ? roomCell(kit, x, y, w, h, hinge) : undefined;
      const lu = cell ? Math.min(1, Math.max(LAMP_MIN, (0.3 * cell.px[0] + 0.59 * cell.px[1] + 0.11 * cell.px[2]) / LAMP_REF)) : 1;
      out[o] = Math.round(lamp[0] * lu);
      out[o + 1] = Math.round(lamp[1] * lu);
      out[o + 2] = Math.round(lamp[2] * lu);
      out[o + 3] = Math.round(far < REVEAL_COLS ? a * 0.5 : a);
    }
  }
  return out;
}

/**
 * One frame of the swing, cut from the box's own pixels (`colour` and `normal`, RGBA, w x h). The leaf is hinged on the `hinge` side and narrowed to `leafWidth`; each of its columns
 * is the source column its place maps to (nearest, so no pixel is blended and the palette stays the picture's). The freed columns show `inside`.
 */
export function leafFrame(colour: Uint8ClampedArray, normal: Uint8ClampedArray, w: number, h: number, frame: number, inside: readonly [number, number, number], hinge: 'l' | 'r', kit?: RoomKit): LeafFrame {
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
        const [r, g, b] = insideAt(inside, x, y, w, h, hinge, kit);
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
