/**
 * The placement sweep: the figure before and behind everything drawn on the painted valley, standing and in a jump. Which side of a thing she is on is never read from the numbers the draw order is made of:
 *  - `front`, `behind`: a straight walk from the south or from the north, ended by the thing's own foot (`ends`);
 *  - `place`, `jump`: the picture, a drawing's underside in her own columns against her soles. What hangs high over the thing's foot (an awning, a lantern, a crown) is left out there, for its underside says nothing;
 *  - a tree's underside is its trunk, and the ferns and roots at its foot are no side of it: whether she is drawn over one is asked at its foot alone (`behind`).
 * Before a thing it may not cover her; behind it she may not be drawn over it, and neither may her shadow or another body's on a wall; and where things hide her head the see-through window has to open it.
 */
import { FOOT_DRAWN, FOOT_RADIUS } from '../../src/walking';
import type { FigureLand, Point, Shade, Thing } from './figure-land';
import { STEP, TOP, type ValleyGround, scene, soleAt, spawnFlood } from './valley-ground';
import { tileAt, valleyLand } from './valley-jumps';

const GREEN = /^(oak|pine|snag|dead-tree|tree)$/;
/** this near to her soles an underside is on her row, neither before nor behind, art px */
const ON_ROW = 4;
/** a part whose underside is further than this over the thing's foot hangs there, art px */
const HANG = 24;
/** A wall's face is no taller than this; a taller column is a wall that runs away from the eye, and its underside says nothing of her row. */
const FACE = 64;
/** The share of her body that may be covered by a thing she stands before, or drawn over one she stands behind (#1779: a fifth). */
export const BODY = 0.2;
/** Her body's or a shadow's pixels that may lie wrongly on a wall, art px: under a toe's. */
export const WALL = 16;
/** Her head counts as hidden when this much of it is covered, and as opened when no more than this much of it stays covered. */
const HEAD = { hidden: 0.6, shut: 0.2 };

export type Side = 'front' | 'behind';
export interface End { x: number; y: number; side: Side; thing: Thing }
type Reached = (x: number, y: number) => boolean;

/** The places where a straight walk north or south ends at a thing's own foot, met by the middle of hers. */
export function ends({ b, by }: Pick<ValleyGround, 'b' | 'by'>, reached: Reached, things: readonly Thing[], [from, to] = [STEP, b.map.width * 64]): End[] {
  const cell = new Map<number, Thing[]>();
  const key = (x: number, y: number): number => Math.floor(y / 64) * 1000 + Math.floor(x / 64);
  for (const t of things) for (let y = Math.floor(t.y0 / 64) - 1; y <= Math.floor((t.y0 + t.h) / 64) + 1; y++) for (let x = Math.floor(t.x0 / 64) - 1; x <= Math.floor((t.x0 + t.w) / 64) + 1; x++) {
    const k = y * 1000 + x;
    const list = cell.get(k);
    if (list) list.push(t);
    else cell.set(k, [t]);
  }
  /** whose drawn foot a disc is: a tree's by its trunk, any other thing's where it is drawn at the foot */
  const owners = (x: number, y: number): Thing[] => (cell.get(key(x, y)) ?? []).filter((t) => {
    if (GREEN.test(t.kind)) return Math.hypot(t.fx - x, t.fy - y) <= 8;
    if (t.kind === 'bush') return false;
    for (const [dx, dy] of [[0, 0], [0, -3], [3, 0], [-3, 0], [0, 3]] as const) if (t.solid(Math.round(x) + dx, Math.round(y) + dy)) return true;
    return false;
  });
  const out: End[] = [];
  const at = (x: number, y: number, to: -1 | 1, side: Side): void => {
    const stops = by(x, y + to * STEP).filter((d) => !d.flat && !d.ground && Math.abs(d.x - x) < (d.r + FOOT_RADIUS) * 0.75 && Math.hypot(d.x - x, d.y - y - to * STEP) < d.r + FOOT_RADIUS);
    for (const thing of new Set(stops.flatMap((d) => owners(d.x - 64, d.y + FOOT_DRAWN - TOP * 64)))) out.push({ x, y, side, thing });
  };
  for (let x = from; x < to; x += STEP) {
    let was = false;
    for (let y = 0; y <= b.map.height * 64; y += STEP) {
      const now = reached(x, y);
      if (now && !was) at(x, y, -1, 'front');
      if (!now && was) at(x, y - STEP, 1, 'behind');
      was = now;
    }
  }
  return out;
}

/** For every pixel of a drawing the lowest row it runs unbroken down to, and the highest it comes up from; -1 where nothing is drawn. Made once a drawing. */
interface Runs { low: Int16Array; high: Int16Array; x0: number; y0: number; w: number; h: number }
function runsOf(solid: (x: number, y: number) => boolean, x0: number, y0: number, w: number, h: number): Runs {
  const [low, high] = [new Int16Array(w * h).fill(-1), new Int16Array(w * h).fill(-1)];
  for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) {
    if (!solid(x0 + x, y0 + y)) continue;
    let end = y;
    while (end + 1 < h && solid(x0 + x, y0 + end + 1)) end++;
    for (let r = y; r <= end; r++) { low[r * w + x] = y0 + end; high[r * w + x] = y0 + y; }
    y = end;
  }
  return { low, high, x0, y0, w, h };
}
const madeRuns = new WeakMap<object, Runs>();
const runs = (of: object, make: () => Runs): Runs => { let r = madeRuns.get(of); if (!r) madeRuns.set(of, (r = make())); return r; };
const runsIn = (t: Thing): Runs => runs(t, () => runsOf(t.solid, t.x0, t.y0, t.w, t.h));

/**
 * What one thing does to her where she is, as shares of her body: `hid`, what it covers though it stands north of her soles (`foot`: without what hangs); `bare`, what is drawn over it though it stands south of them.
 */
export function read(land: FigureLand, t: Thing, ink = land.ink()): { foot: number; hid: number; bare: number } {
  const [, sole] = land.sole();
  const over = t.over(ink);
  const tree = GREEN.test(t.kind);
  const { low, x0, y0, w, h } = runsIn(t);
  let [foot, hid, bare] = [0, 0, 0];
  ink.forEach(([x, y], k) => {
    if (x < x0 || y < y0 || x >= x0 + w || y >= y0 + h) return;
    const end = low[(y - y0) * w + x - x0]!;
    if (end < 0) return;
    const base = tree ? t.fy : end;
    if (over[k] && base < sole - ON_ROW) { hid++; if (t.fy - base <= HANG) foot++; }
    if (!over[k] && base > sole + ON_ROW) bare++;
  });
  return { foot: foot / ink.length, hid: hid / ink.length, bare: bare / ink.length };
}

/** The side of a thing a pair of soles stands on, by the thing's lowest pixel in their column (the nearest column it has); undefined on its row. */
export function sideOf(t: Thing, [x, y]: Point): Side | undefined {
  const { low, x0, w, h } = runsIn(t);
  let base = t.fy;
  if (!GREEN.test(t.kind)) {
    const c = Math.max(0, Math.min(w - 1, Math.round(x) - x0));
    for (let r = h - 1; r >= 0; r--) if (low[r * w + c]! >= 0) { base = low[r * w + c]!; break; }
  }
  return base < y - ON_ROW ? 'front' : base > y + ON_ROW ? 'behind' : undefined;
}

/**
 * The walls of the plate against her: `hid` and `bare` as a thing's, in pixels, and `shade`, pixels of a shadow on the face of a wall that stands before its caster. `trod`: whether somebody walks on the plate at a place
 * (a stair), which is no wall.
 */
export function walls(land: FigureLand, trod: Reached, shades: readonly Shade[] = [], ink: readonly Point[] = land.ink()): { hid: number; bare: number; shade: number } {
  const [, sole] = land.sole();
  const plate = runs(land, () => runsOf(land.wall, 0, 0, scene.width, scene.height));
  const baseOf = (x: number, y: number): number | undefined => {
    const [a, b] = [plate.high[y * plate.w + x]!, plate.low[y * plate.w + x]!];
    if (b - a > FACE) return undefined;
    for (let r = a; r <= b; r++) if (trod(x, r)) return undefined;
    return b;
  };
  let [hid, bare, shade] = [0, 0, 0];
  for (const [x, y] of ink) {
    const base = land.wall(x, y) ? baseOf(x, y) : undefined;
    if (base === undefined) continue;
    const on = land.walled(x, y);
    if (on && base < sole - ON_ROW) hid++;
    if (!on && base > sole + ON_ROW) bare++;
  }
  // every second pixel, both ways
  for (const s of shades) for (let y = Math.ceil(s.y); y < s.y + s.h; y += 2) for (let x = Math.ceil(s.x); x < s.x + s.w; x += 2) {
    if (!land.wall(x, y) || land.walled(x, y)) continue;
    const base = baseOf(x, y);
    if (base !== undefined && base > (s.row ?? sole) + ON_ROW) shade += 4;
  }
  return { hid, bare, shade };
}

/** Her head when things hide it where she stands: the share that stays covered with the window open, and what covers it. */
export function head(land: FigureLand, ink = land.ink()): { shut: number; by: string } | undefined {
  const [x] = land.sole();
  const top = ink.reduce((a, [, y]) => Math.min(a, y), Infinity);
  const tall = ink.reduce((a, [, y]) => Math.max(a, y), 0) - top;
  const hers = ink.filter(([, y]) => y < top + 0.3 * tall);
  const over = land.things.filter((t) => t.x0 < x + 30 && t.x0 + t.w > x - 30 && t.y0 < top + 60 && t.y0 + t.h > top).map((t) => [t, t.over(hers)] as const).filter(([, o]) => o.some(Boolean));
  if (hers.filter((_, k) => over.some(([, o]) => o[k])).length < HEAD.hidden * hers.length) return undefined;
  land.look();
  return { shut: hers.filter(([px, py], k) => over.some(([t, o]) => o[k] && t.open(px, py) < 0.5)).length / hers.length, by: over.map(([t]) => t.id).join('+') };
}

const near = (things: readonly Thing[], [x, y]: Point): Thing[] => things.filter((t) => t.kind !== 'bush' && t.x0 < x + 24 && t.x0 + t.w > x - 24 && t.y0 < y + ON_ROW && t.y0 + t.h > y - 120);

export type Kind = 'front' | 'behind' | 'place' | 'through' | 'jump' | 'jump-through' | 'window' | 'wall' | 'shadow' | 'other-shadow';
/** `n`: a share of her body in hundredths; of her head for the window; pixels on a wall. */
export interface Fault { kind: Kind; id: string; n: number; at: string }
export interface Placed { ends: number; things: number; places: number; heads: number; beasts: number; jumps: number; faults: Fault[] }

export interface PlaceOptions {
  /** one place in two and one jump in four, the same each time; everything when it is not given */
  seed?: number;
  /** only places in here, world art px */
  box?: readonly [x0: number, y0: number, x1: number, y1: number];
}

/** How high a jump carries her at its top and how many of its frames are looked at. */
const JUMP = { up: 18, frames: 8 };
/** The shade a low sun lays beside a body: this far to each side and this far up from its soles, art px. */
const SHADE = { far: 96, tall: 20 };

const treadMasks = new WeakMap<ReturnType<typeof spawnFlood>, Uint8Array>();

function treadOf(walk: ReturnType<typeof spawnFlood>): Uint8Array {
  const previous = treadMasks.get(walk);
  if (previous) return previous;
  // where somebody treads on the plate, by the drawn foot
  const tread = new Uint8Array(scene.width * scene.height);
  walk.each((x, y) => {
    const [sx, sy] = [x - 64, y + FOOT_DRAWN - TOP * 64];
    for (let r = sy - 2; r < sy + 2; r++) for (let c = sx - 2; c < sx + 2; c++) if (c >= 0 && r >= 0 && c < scene.width && r < scene.height) tread[r * scene.width + c] = 1;
  });
  treadMasks.set(walk, tread);
  return tread;
}

export function placed(ground: ValleyGround, land: FigureLand, { seed, box }: PlaceOptions = {}): Placed {
  const home: Point = [ground.b.map.spawn.x * 64 + 32, ground.b.map.spawn.y * 64 + 32];
  const walk = spawnFlood(ground);
  const inside = (x: number, y: number): boolean => !box || (x >= box[0] && y >= box[1] && x < box[2] && y < box[3]);
  const mine = (x: number, y: number, of: number): boolean => inside(x, y) && (seed === undefined || (Math.imul((x >> 2) * 73856093 ^ (y >> 2) * 19349663 ^ seed, 0x9e3779b1) >>> 16) % of === 0);
  const worst = new Map<string, Fault>();
  const note = (kind: Kind, id: string, n: number, x: number, y: number, more = ''): void => {
    const was = worst.get(`${kind} ${id}`);
    if (!was || n > was.n) worst.set(`${kind} ${id}`, { kind, id, n, at: `${Math.round(x)},${Math.round(y)}${more}, tile ${tileAt(x, y).join()}` });
  };
  const share = (kind: Kind, t: Thing, v: number, x: number, y: number, more?: string): void => { if (v > BODY) note(kind, t.id, Math.round(100 * v), x, y, more); };
  const got: Placed = { ends: 0, things: 0, places: 0, heads: 0, beasts: 0, jumps: 0, faults: [] };

  const list = ends(ground, walk.reached, land.things, box && [box[0], box[2]]).filter((e) => inside(e.x, e.y));
  got.ends = list.length;
  got.things = new Set(list.map((e) => e.thing)).size;
  for (const e of list) {
    if (e.side === 'behind') {
      land.stand(e.x, e.y, 'down');
      share('behind', e.thing, read(land, e.thing).bare, e.x, e.y);
    } else for (let back = 0; back <= 16 && walk.reached(e.x, e.y + back); back += 8) {
      land.stand(e.x, e.y + back, 'up');
      share('front', e.thing, read(land, e.thing).hid, e.x, e.y + back);
    }
  }

  const tread = treadOf(walk);
  const trod: Reached = (x, y) => tread[y * scene.width + x] === 1;
  const wallBy = ([sx, sy]: Point): boolean => { for (let dy = -24; dy <= 8; dy += 8) for (let dx = -SHADE.far; dx <= SHADE.far; dx += 12) if (land.wall(sx + dx, sy + dy)) return true; return false; };
  const column = ([sx, sy]: Point): string => `${Math.floor(sx / 64)},${Math.floor(sy / 64)}`;
  walk.each((x, y) => {
    if (x % 16 !== 8 || y % 16 !== 8 || !mine(x, y, 2)) return;
    got.places++;
    const sole = soleAt(x, y);
    const shades: Shade[] = [{ x: sole[0] - SHADE.far, y: sole[1] - SHADE.tall, w: SHADE.far, h: SHADE.tall }, { x: sole[0], y: sole[1] - SHADE.tall, w: SHADE.far, h: SHADE.tall }];
    land.stand(x, y, 'down', shades);
    const ink = land.ink();
    for (const t of near(land.things, sole)) {
      const r = read(land, t, ink);
      share('place', t, r.foot, x, y);
      if (!GREEN.test(t.kind)) share('through', t, r.bare, x, y);
    }
    const w = walls(land, trod, shades, ink);
    if (Math.max(w.hid, w.bare) > WALL) note('wall', column(sole), Math.max(w.hid, w.bare), x, y);
    if (w.shade > WALL) note('shadow', column(sole), w.shade, x, y);
    const hidden = head(land, ink);
    if (hidden) got.heads++;
    if (hidden && hidden.shut > HEAD.shut) note('window', hidden.by, Math.round(100 * hidden.shut), x, y);
    // another body's shadow there, with her far off
    if (x % 32 !== 8 || !wallBy(sole)) return;
    got.beasts++;
    const its: Shade[] = [{ x: sole[0] - SHADE.far, y: sole[1] - SHADE.tall, w: 2 * SHADE.far, h: SHADE.tall, row: sole[1] }];
    land.stand(home[0], home[1], 'down', its);
    const { shade } = walls(land, trod, its, []);
    if (shade > WALL) note('other-shadow', column(sole), shade, x, y);
  });

  // jumps that start before a thing: whatever she stays on one side of keeps its place for the whole of the jump
  const jumps = valleyLand();
  for (const e of list) {
    if (e.side !== 'front' || e.x % 32 !== 4 || !mine(e.x, e.y, 4)) continue;
    for (const j of jumps.jumps(e.x, e.y, tileAt(e.x, e.y))) {
      got.jumps++;
      const [from, to] = [soleAt(e.x, e.y), soleAt(j.to[0], j.to[1])];
      const both = [...new Set([...near(land.things, from), ...near(land.things, to)])].map((t) => [t, sideOf(t, from)] as const).filter(([t, side]) => side && side === sideOf(t, to));
      if (both.length === 0) continue;
      const jump = { from: [e.x, e.y] as Point, to: j.to };
      const facing = j.way[0] ? (j.way[0] > 0 ? 'right' : 'left') : j.way[1] > 0 ? 'down' : 'up';
      for (let f = 0; f <= JUMP.frames; f++) {
        const k = f / JUMP.frames;
        const [x, y] = [e.x + (j.to[0] - e.x) * k, e.y + (j.to[1] - e.y) * k];
        land.hop(x, y, jump, JUMP.up * 4 * k * (1 - k), facing);
        const ink = land.ink();
        for (const [t, side] of both) {
          if (side === 'behind' && GREEN.test(t.kind)) continue;
          const r = read(land, t, ink);
          share(side === 'front' ? 'jump' : 'jump-through', t, side === 'front' ? r.foot : r.bare, x, y, ` on a jump from ${e.x},${e.y} to ${j.to.map(Math.round).join()}`);
        }
      }
    }
  }
  got.faults = [...worst.values()].sort((a, b) => a.kind.localeCompare(b.kind) || a.id.localeCompare(b.id));
  return got;
}
