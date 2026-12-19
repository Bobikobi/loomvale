/**
 * The leaf of a painted house's door (public #1521, the owner 05.12: "a door that opens"). Pure pixels and numbers, so a test holds them with no scene.
 *
 * A door drawn closed is the piece's own pixels in its opening's box (painted-openings.ts); the picture is never touched. While the door swings, one image lies over the box: the
 * leaf cut from those same pixels and drawn narrower, hinged on one side (a leaf turned toward the eye shows less of its width), and what the leaf frees shows the dark inside,
 * in the colour the valley's doors drawn open already show. The normal map is cut and narrowed the same way, so the engine lights the leaf as it lights the wall around it.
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

/** The colour the inside shows when no open door of the land can be read, and the share its top rows keep (the lintel's shade). */
export const FALLBACK_INSIDE: readonly [number, number, number] = [26, 20, 24];
const LINTEL_ROWS = 2;
const LINTEL_KEEP = 0.7;
/** The room's depth seen through the opening (the manager, 19.12: a flat near-black reads as a hole cut in the wall): the dark lifts a little toward the floor, the last rows show the floor at the sill, and the columns by the far jamb stay shaded. */
const DEPTH_LIFT = 0.8;
const FLOOR_ROWS = 3;
const FLOOR_MIX = 0.6;
const FLOOR: readonly [number, number, number] = [96, 78, 60];
const EDGE_COLS = 2;
const EDGE_KEEP = 0.55;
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

/**
 * The colour of the inside at column `x`, row `y` of a box `w` x `h` (hinge on `hinge`): the lintel's shade on the top rows, the dark lifting by DEPTH_LIFT toward the floor, the last
 * FLOOR_ROWS rows mixed toward the floor's colour (the first of them the lightest), and the EDGE_COLS columns by the far jamb kept at EDGE_KEEP. Pure integers out of the box's own colour.
 */
export function insideAt(inside: readonly [number, number, number], x: number, y: number, w: number, h: number, hinge: 'l' | 'r'): [number, number, number] {
  const body = Math.max(1, h - LINTEL_ROWS - FLOOR_ROWS);
  let k = y < LINTEL_ROWS ? LINTEL_KEEP : 1 + (DEPTH_LIFT * Math.min(body, y - LINTEL_ROWS + 1)) / body;
  const far = hinge === 'l' ? w - 1 - x : x;
  if (far < EDGE_COLS) k *= EDGE_KEEP;
  const floorRow = y - (h - FLOOR_ROWS);
  const out: [number, number, number] = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    let v = inside[c]! * k;
    if (floorRow >= 0) {
      const mix = FLOOR_MIX * (floorRow === 0 ? 1 : floorRow === 1 ? 0.8 : 0.65) * (far < EDGE_COLS ? EDGE_KEEP : 1);
      v = v * (1 - mix) + FLOOR[c]! * mix;
    }
    out[c] = Math.round(Math.max(0, Math.min(255, v)));
  }
  return out;
}

/** The warm light of a lit room, as an unlit image over the freed part of the opening: how strong it is at its strongest (alpha 0-255), at the floor, and at the lintel. */
export const GLOW_FLOOR = 230;
export const GLOW_TOP = 70;

/**
 * One frame of the room's glow (RGBA, w x h, the lamp's colour `lamp`): clear over the leaf, and over the freed columns an alpha that is strongest at the floor and falls toward
 * the lintel and toward the far jamb, so the light seems to come from deeper inside and lie on the floor at the sill. The image takes the house's own share of the night as its alpha.
 */
export function glowFrame(w: number, h: number, frame: number, lamp: readonly [number, number, number], hinge: 'l' | 'r'): Uint8ClampedArray {
  const out = new Uint8ClampedArray(w * h * 4);
  const lw = leafWidth(w, frame);
  for (let y = 0; y < h; y++) {
    const up = 1 - y / Math.max(1, h - 1);
    const a = GLOW_FLOOR - (GLOW_FLOOR - GLOW_TOP) * up * up;
    for (let x = 0; x < w; x++) {
      const from = hinge === 'l' ? x : w - 1 - x;
      if (from < lw) continue;
      const far = hinge === 'l' ? w - 1 - x : x;
      const o = (y * w + x) * 4;
      out[o] = lamp[0];
      out[o + 1] = lamp[1];
      out[o + 2] = lamp[2];
      out[o + 3] = Math.round(far < EDGE_COLS ? a * EDGE_KEEP : a);
    }
  }
  return out;
}

/**
 * One frame of the swing, cut from the box's own pixels (`colour` and `normal`, RGBA, w x h). The leaf is hinged on the `hinge` side and narrowed to `leafWidth`; each of its columns
 * is the source column its place maps to (nearest, so no pixel is blended and the palette stays the picture's). The freed columns show `inside`.
 */
export function leafFrame(colour: Uint8ClampedArray, normal: Uint8ClampedArray, w: number, h: number, frame: number, inside: readonly [number, number, number], hinge: 'l' | 'r'): LeafFrame {
  const outC = new Uint8ClampedArray(w * h * 4);
  const outN = new Uint8ClampedArray(w * h * 4);
  const lw = leafWidth(w, frame);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      // the leaf's own column at this place, counted from the hinge
      const from = hinge === 'l' ? x : w - 1 - x;
      if (from < lw) {
        const sx = hinge === 'l' ? Math.floor((from * w) / lw) : w - 1 - Math.floor((from * w) / lw);
        const s = (y * w + Math.min(w - 1, Math.max(0, sx))) * 4;
        for (let k = 0; k < 4; k++) {
          outC[o + k] = colour[s + k]!;
          outN[o + k] = normal[s + k]!;
        }
      } else {
        const [r, g, b] = insideAt(inside, x, y, w, h, hinge);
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
