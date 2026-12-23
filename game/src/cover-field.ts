/**
 * The things that may stand before a lit body (world.ts coversOf), kept from frame to frame and listed by change: a body's covers are asked for again only when the body moved or a thing
 * near it changed (track #1204, the list by change).
 *
 * - One table holds the scene's sprites by the ground their boxes lie on (`CELL`), for all the bodies. The scene tells what it adds and takes away.
 * - What stands near a body that asks (`ROUND`, `UNDER`) is compared once a gather, for all the bodies, with what was read of it last. No hook catches every change (a sprite's x and y are plain fields), so it is
 *   a comparison and not a mark: a thing hidden, felled, burnt, opened, faded, moved or given another picture shows in the same frame.
 * - What stands far from every body is compared a part a frame (`PART`), and what moved every gather (`HOT`), so a walker is in its place when it comes near. A thing given another picture is
 *   told of (`changed`), and the animals in sight are named (`look`). What stood still far off and is put before a body at one stroke, told by nobody, shows within about `PART` frames.
 * - A change is written in a log, and a body whose list it touches (it covers it now, or did) makes the list again; every other body keeps its own.
 *
 * What makes a cover of a thing (its picture, its key) is not here: a window's pixels change with nothing in this table changed, so the caller makes it from the list every frame.
 */
import { T } from './config';
import { nearBy } from './cover-near';

/** What the table reads of a sprite. */
export interface CoverThing {
  x: number;
  y: number;
  originX: number;
  originY: number;
  readonly displayWidth: number;
  readonly displayHeight: number;
  depth: number;
  visible: boolean;
  active: boolean;
  alpha: number;
  blendMode: unknown;
  rotation: number;
  texture: { key: string };
  frame: unknown;
  data?: { get(key: string): unknown } | null;
}

/** What the world knows of its things. */
export interface CoverHost<O extends CoverThing> {
  /** the scene's list as it stands */
  list(): readonly unknown[];
  /** a sprite that may be a cover at all (an image, no wall's strip); asked once, when the thing is first read */
  takes(g: unknown): g is O;
  /** the piece whose rectangle it is, if any: it stands where its piece does, and is no cover of it */
  pieceOf(o: O): O | undefined;
  /** drawn plainly, and no light, flame, air or hanging board: what holds for every body and hangs on the thing's look alone */
  plain(o: O): boolean;
  /** a hanging board now (it swings: asked at every comparison) */
  board(o: O): boolean;
  /** its picture was taken from the page and nothing can be asked of its size: no cover (a hidden sprite may keep such a frame) */
  dead(o: O): boolean;
  /** her own tool's picture */
  own(o: O): boolean;
}

/** A thing as it was read last. */
export interface CoverRec<O extends CoverThing> {
  readonly o: O;
  /** its number, in the order the things were first read: the order of covers at one depth */
  readonly no: number;
  /** the gather that compared it last */
  epoch: number;
  /** the query that met it last (a thing lies in several cells) */
  met: number;
  /** passes what holds for every body */
  ok: boolean;
  d: number;
  laidOn: unknown;
  piece: O | undefined;
  /** where it stands: its piece's feet, or its own */
  ax: number;
  ay: number;
  bx: number;
  by: number;
  bw: number;
  bh: number;
  // as compared
  x: number;
  y: number;
  dw: number;
  dh: number;
  ox: number;
  oy: number;
  visible: boolean;
  active: boolean;
  alpha: number;
  blend: unknown;
  rotation: number;
  texture: unknown;
  frame: unknown;
  board: boolean;
  dead: boolean;
  /** compared every gather until this one at least: it moved; 0 for what never did */
  hot: number;
  /** its place in `all`, -1 once it is gone */
  at: number;
  cells: Cell<O>[];
}

interface Cell<O extends CoverThing> {
  epoch: number;
  list: CoverRec<O>[];
}

interface Kept<O extends CoverThing> {
  px: number;
  py: number;
  x: number;
  y: number;
  right: number;
  bottom: number;
  lo: number;
  /** how much of the log it has seen */
  seen: number;
  list: CoverRec<O>[];
  /** the cells round the body, whose things are compared before it is answered */
  cells: Cell<O>[];
  /** the body's list for another depth, if it is asked for two (a loop's flame, and its logs under the ring's stones) */
  other: Kept<O> | undefined;
}

/** A cell's side in world px: two tiles. */
const CELL = 2 * T;
/** How far round a body's box things are compared every gather: a still thing nearer than this may start to cover it, with one move, within the frame. No thing goes a tile in a frame, and what moved before or lives is compared wherever it is (`hot`, `look`). */
const ROUND = T;
/** The same below the box: a thing stands on its foot, so one given a taller picture reaches up over a body it was well clear of. One that may grow by more at one stroke is told of (`changed`); one nobody told of is read by the table's own round, within about `PART` frames. */
const UNDER = 2 * T;
/** A thing over more cells than this (a veil, a sky) lies in none and is compared every gather. */
const WIDE = 64;
/** One part in this many of all the things is compared each frame, near or far (a frame's second gather makes no round). A thing may wait a little longer while others are taken away. */
const PART = 16;
/** How many gathers a thing that moved is compared every time, wherever it is, once there are more than `HOT_KEEP` of them. */
const HOT = 120;
/** Up to this many, what ever moved is compared every gather for good: an animal that stood a while and is set down elsewhere is read in its new place in that same frame. */
const HOT_KEEP = 128;
/** The log is cut at this length; a body that has not asked since makes its list again. */
const LOG = 2048;

export class CoverField<O extends CoverThing> {
  /** what it did, for a measure: things compared for a body or for the table's own round, boxes tested for a body, lists made again, lists kept */
  readonly counts = { near: 0, round: 0, boxes: 0, made: 0, kept: 0 };
  private readonly recs = new WeakMap<object, CoverRec<O>>();
  private readonly all: CoverRec<O>[] = [];
  private readonly cells = new Map<number, Cell<O>>();
  private readonly wide: Cell<O> = { epoch: -1, list: [] };
  private readonly hot: CoverRec<O>[] = [];
  private kept = new WeakMap<object, Kept<O>>();
  private log: CoverRec<O>[] = [];
  private logFrom = 0;
  private no = 0;
  private epoch = 0;
  private met = 0;
  private next = 0;
  /** things the scene added since the last gather, not read yet: a sprite is not dressed when the scene tells of it */
  private readonly fresh = new Set<unknown>();
  /** things given another picture since the last gather, whatever their size: compared at the next one, near or far */
  private readonly redrawn = new Set<object>();
  /** what the scene's list holds by what was told; another length than the list's means it changed untold, and all of it is read. Undefined until it is read first */
  private told: Set<unknown> | undefined;

  /** `roof`: the depth the night's veils start at; nothing from there up is a cover */
  constructor(private readonly host: CoverHost<O>, private readonly roof: number) {}

  /** The scene put a thing in its list. */
  added(g: unknown): void {
    this.fresh.add(g);
    this.told?.add(g);
  }

  /** The scene took a thing out of its list, or a layer one out of its own: what the table was not told of is not its business. */
  removed(g: unknown): void {
    this.fresh.delete(g);
    this.redrawn.delete(g as object);
    this.told?.delete(g);
    const r = this.recs.get(g as object);
    if (r) this.drop(r);
  }

  /** The scene gave a thing another picture (a stump grown to a tree again, a piece whose sheet came in): it may reach over a body far from where it was read. */
  changed(g: object): void {
    this.redrawn.add(g);
  }

  /** The number of a thing: the order of covers at one depth. */
  numberOf(o: O): number {
    return (this.recs.get(o) ?? this.take(o)).no;
  }

  /**
   * A new gather: nothing is taken as read until it is compared again. `whole`: everything is, near or far (there was no gather for a while). `round`: the table's own round is made
   * too, the hot things and a part of the rest; a frame's second gather leaves it out, for once a frame is enough, and what is near a body is compared again when it asks.
   */
  begin(whole = false, round = true): void {
    this.epoch++;
    const list = this.host.list();
    if (list.length !== this.told?.size) this.readAll(list);
    else if (this.fresh.size) for (const g of this.fresh) this.put(g);
    this.fresh.clear();
    for (const g of this.redrawn) {
      const r = this.recs.get(g);
      if (!r || r.at < 0 || r.epoch === this.epoch) continue;
      this.counts.round++;
      // told of, so not watched: the painted land's sheets come in by the hundred, and a piece that is only redrawn does not walk
      this.compare(r, false);
    }
    this.redrawn.clear();
    if (!round && !whole) return;
    for (let i = this.hot.length - 1; i >= 0; i--) {
      const r = this.hot[i]!;
      if (r.at < 0 || (r.hot <= this.epoch && this.hot.length > HOT_KEEP)) {
        r.hot = 0;
        this.hot[i] = this.hot[this.hot.length - 1]!;
        this.hot.pop();
      } else if (r.epoch !== this.epoch) {
        this.counts.round++;
        this.compare(r);
      }
    }
    const n = whole ? this.all.length : Math.ceil(this.all.length / PART);
    for (let k = 0; k < n; k++) {
      if (this.next >= this.all.length) this.next = 0;
      const r = this.all[this.next++]!;
      if (r.epoch === this.epoch) continue;
      this.counts.round++;
      this.compare(r);
    }
  }

  /** Compares these now, wherever they were read last: an animal comes into sight far from where it went out of it, and the scene knows which are in sight. */
  look(things: readonly O[]): void {
    for (const o of things) {
      const r = this.recs.get(o);
      if (!r || r.at < 0 || r.epoch === this.epoch) continue;
      this.counts.round++;
      this.compare(r);
    }
  }

  /** What stands before `p` over its box, by depth and then by number. `lo` is the depth the body counts as. The list is the table's own: read it, do not keep it. */
  over(p: O, box: { x: number; y: number; right: number; bottom: number }, lo: number): readonly CoverRec<O>[] {
    let k = this.kept.get(p);
    if (k && k.lo !== lo) {
      // a body that walks changes its depth every step: it turns between its two lists, and both are made again as they would be
      const other: Kept<O> = k.other ?? newKept<O>();
      other.other = k;
      k.other = undefined;
      this.kept.set(p, (k = other));
    }
    const still = k !== undefined && k.x === box.x && k.y === box.y && k.right === box.right && k.bottom === box.bottom;
    if (!k) this.kept.set(p, (k = newKept<O>()));
    if (!still) {
      k.x = box.x;
      k.y = box.y;
      k.right = box.right;
      k.bottom = box.bottom;
      this.cellsOf(box.x - ROUND, box.y - ROUND, box.right + ROUND, box.bottom + UNDER, k.cells);
    }
    this.compareCell(this.wide);
    for (const c of k.cells) this.compareCell(c);
    let same = still && k.px === p.x && k.py === p.y && k.lo === lo && k.seen >= this.logFrom;
    k.px = p.x;
    k.py = p.y;
    k.lo = lo;
    if (same) {
      for (let i = k.seen - this.logFrom; i < this.log.length; i++) {
        const r = this.log[i]!;
        this.counts.boxes++;
        if (!this.stands(r, p, k) && !k.list.includes(r)) continue;
        same = false;
        break;
      }
    }
    k.seen = this.logFrom + this.log.length;
    if (same) {
      this.counts.kept++;
      return k.list;
    }
    this.counts.made++;
    const met = ++this.met;
    k.list.length = 0;
    this.gatherCell(this.wide, p, k, met);
    for (const c of k.cells) this.gatherCell(c, p, k, met);
    if (k.list.length > 1) k.list.sort(byPlace);
    return k.list;
  }

  private gatherCell(c: Cell<O>, p: O, k: Kept<O>, met: number): void {
    for (const r of c.list) {
      if (r.met === met) continue;
      r.met = met;
      this.counts.boxes++;
      if (this.stands(r, p, k)) k.list.push(r);
    }
  }

  /** The rule: whether the thing, as read, is drawn before body `p` over its box. */
  private stands(r: CoverRec<O>, p: O, k: Kept<O>): boolean {
    if (!r.ok || r.at < 0 || r.bx + r.bw <= k.x || r.bx >= k.right || r.by + r.bh <= k.y || r.by >= k.bottom) return false;
    // what is laid on a piece's own picture (a lit pane, a glint) is over it whatever depth it takes among the piece's rectangles
    if ((r.d <= k.lo && r.laidOn !== p) || r.d >= Math.min(this.roof, k.lo + 8 * T)) return false;
    return r.o !== p && r.piece !== p && nearBy(r.ax, r.ay, k.px, k.py) && !this.host.own(r.o);
  }

  private compareCell(c: Cell<O>): void {
    if (c.epoch === this.epoch) return;
    c.epoch = this.epoch;
    // from the end: a thing that moved leaves the cell while it is read
    for (let i = c.list.length - 1; i >= 0; i--) {
      const r = c.list[i];
      if (!r || r.epoch === this.epoch) continue;
      this.counts.near++;
      this.compare(r);
    }
  }

  /** Compares the thing with what was read of it, and reads it again when it differs. `watch`: one that is found elsewhere is compared every gather from now on (`hot`). */
  private compare(r: CoverRec<O>, watch = true): void {
    r.epoch = this.epoch;
    const o = r.o;
    const at = r.piece ?? o;
    const dead = this.host.dead(o);
    if (
      dead === r.dead && o.x === r.x && o.y === r.y && o.depth === r.d && o.visible === r.visible && o.frame === r.frame && o.texture === r.texture && o.alpha === r.alpha && o.active === r.active &&
      (dead || (o.displayWidth === r.dw && o.displayHeight === r.dh)) && o.originX === r.ox && o.originY === r.oy && o.rotation === r.rotation && o.blendMode === r.blend && at.x === r.ax && at.y === r.ay &&
      this.host.board(o) === r.board && o.data?.get('laidOn') === r.laidOn
    ) return;
    const { ok, d, laidOn, ax, ay, bx, by, bw, bh } = r;
    this.read(r);
    if (watch && (ax !== r.ax || ay !== r.ay || bx !== r.bx || by !== r.by)) {
      // a speck in the air drifts all the time and is no cover: the round alone keeps its place
      if (ok || r.ok) {
        if (!r.hot) this.hot.push(r);
        r.hot = this.epoch + HOT;
      }
    }
    const placed = bx === r.bx && by === r.by && bw === r.bw && bh === r.bh;
    if (!placed) this.bin(r);
    // a new picture of the same size in the same place (a blade's lean) changes no list, and neither does what was no cover and is none now (a speck in the air)
    if (!ok && !r.ok) return;
    if (placed && ok === r.ok && d === r.d && laidOn === r.laidOn && ax === r.ax && ay === r.ay) return;
    this.write(r);
  }

  private read(r: CoverRec<O>): void {
    const o = r.o;
    r.x = o.x;
    r.y = o.y;
    r.d = o.depth;
    r.visible = o.visible;
    r.active = o.active;
    r.alpha = o.alpha;
    r.blend = o.blendMode;
    r.rotation = o.rotation;
    r.texture = o.texture;
    r.frame = o.frame;
    r.dead = this.host.dead(o);
    r.dw = r.dead ? 0 : o.displayWidth;
    r.dh = r.dead ? 0 : o.displayHeight;
    r.ox = o.originX;
    r.oy = o.originY;
    r.board = this.host.board(o);
    r.laidOn = o.data?.get('laidOn');
    r.piece = this.host.pieceOf(o);
    const at = r.piece ?? o;
    r.ax = at.x;
    r.ay = at.y;
    // its bounds as getBounds gives them for a thing not turned and in no container, with nothing made
    r.bw = Math.abs(r.dw);
    r.bh = Math.abs(r.dh);
    r.bx = r.x - r.ox * r.bw;
    r.by = r.y - r.oy * r.bh;
    r.ok = r.visible && r.active && !r.dead && !r.board && this.host.plain(o);
  }

  private write(r: CoverRec<O>): void {
    if (this.log.length >= LOG) {
      this.logFrom += this.log.length;
      this.log = [];
    }
    this.log.push(r);
  }

  /** Every thing of the scene, from its list: the first time, and when the list is not as long as what the scene told. */
  private readAll(list: readonly unknown[]): void {
    const here = new Set(list);
    for (let i = this.all.length - 1; i >= 0; i--) if (!here.has(this.all[i]!.o)) this.drop(this.all[i]!);
    for (const g of list) this.put(g);
    this.counts.round += list.length;
    this.told = here;
  }

  private take(o: O): CoverRec<O> {
    const r: CoverRec<O> = {
      o, no: this.no++, epoch: -1, met: -1, ok: false, d: 0, laidOn: undefined, piece: undefined, ax: 0, ay: 0, bx: 0, by: 0, bw: 0, bh: 0, x: 0, y: 0, dw: 0, dh: 0, ox: 0, oy: 0,
      visible: false, active: false, alpha: 0, blend: undefined, rotation: 0, texture: undefined, frame: undefined, board: false, dead: false, hot: 0, at: -1, cells: [],
    };
    this.recs.set(o, r);
    return r;
  }

  private put(g: unknown): void {
    const known = this.recs.get(g as object);
    if (known && known.at >= 0) return;
    if (!known && !this.host.takes(g)) return;
    const r = known ?? this.take(g as O);
    r.at = this.all.length;
    this.all.push(r);
    r.epoch = this.epoch;
    this.read(r);
    this.bin(r);
    if (r.ok) this.write(r);
  }

  private drop(r: CoverRec<O>): void {
    if (r.at < 0) return;
    const last = this.all.pop()!;
    if (last !== r) {
      this.all[r.at] = last;
      last.at = r.at;
    }
    r.at = -1;
    this.unbin(r);
    // what was no cover any more was written when it stopped being one
    if (r.ok) this.write(r);
  }

  private unbin(r: CoverRec<O>): void {
    for (const c of r.cells) {
      const i = c.list.indexOf(r);
      c.list[i] = c.list[c.list.length - 1]!;
      c.list.pop();
    }
    r.cells.length = 0;
  }

  /** Lays the thing in the cells its box is over. */
  private bin(r: CoverRec<O>): void {
    this.unbin(r);
    if (Math.ceil(r.bw / CELL + 1) * Math.ceil(r.bh / CELL + 1) > WIDE) r.cells.push(this.wide);
    else this.cellsOf(r.bx, r.by, r.bx + r.bw, r.by + r.bh, r.cells);
    for (const c of r.cells) c.list.push(r);
  }

  private cellsOf(x0: number, y0: number, x1: number, y1: number, out: Cell<O>[]): void {
    out.length = 0;
    const i1 = Math.floor(x1 / CELL);
    const j1 = Math.floor(y1 / CELL);
    for (let j = Math.floor(y0 / CELL); j <= j1; j++) {
      for (let i = Math.floor(x0 / CELL); i <= i1; i++) {
        const id = (j + 0x8000) * 0x10000 + (i + 0x8000);
        let c = this.cells.get(id);
        if (!c) this.cells.set(id, (c = { epoch: -1, list: [] }));
        out.push(c);
      }
    }
  }
}

const newKept = <O extends CoverThing>(): Kept<O> => ({ px: 0, py: 0, x: 0, y: 0, right: 0, bottom: 0, lo: 0, seen: -1, list: [], cells: [], other: undefined });
const byPlace = (a: { d: number; no: number }, b: { d: number; no: number }): number => a.d - b.d || a.no - b.no;
