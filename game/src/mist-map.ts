import { HeightScratch, MARGIN, type StandingPiece, TILE, heightSteps, heightTile } from './mist-heights';

/**
 * The book-keeping of the mist's map of heights (mist-heights.ts): which tiles a change touches, which is made next and which has come back. A worker makes them (mist-worker.ts), so a frame pays for
 * handing a piece over and for laying a tile's 9 KB; where there is no worker the same tiles are made here, a slice at a time. Pure: no page, no Phaser (tested in mist-map.test.ts).
 */

/** A piece as the land's files give it, with where its picture lies in its unit's sheet. */
export type SheetSlot = Omit<StandingPiece, 'alpha'> & { id: string; sx: number; sy: number };
/** A unit of the land whose pieces the worker reads by itself, from the file that holds the alpha of the unit's sheet (`w` x `h` bytes, deflated). */
export interface UnitFile {
  url: string;
  w: number;
  h: number;
  pieces: readonly SheetSlot[];
}

/** What the worker is told: a unit to read, a piece that came, changed or went (no `piece`), a tile to make. A tile asked for later is answered later, so the newest is the last one back. */
export type MapAsk = { t: 'unit'; u: number; file: UnitFile } | { t: 'piece'; id: string; piece?: StandingPiece } | { t: 'tile'; k: number; x: number; y: number; wide: number };
/** A tile made; no `px` where no tall plant reaches it. */
export interface MapMade {
  k: number;
  px?: Uint8Array;
}
/** One of the kit's pictures to read, at the size it is drawn, and its alpha read (alphaCut). */
export interface PictureAsk {
  t: 'picture';
  key: string;
  bitmap: ImageBitmap;
  w: number;
  h: number;
  flip: boolean;
}
export interface PictureRead {
  key: string;
  cut: AlphaCut;
}
export interface AlphaCut {
  w: number;
  h: number;
  a: Uint8Array;
}

/** Draws a picture at the size it stands in the land, a pixel a pixel, and reads its alpha, cut under its lowest pixel (its picture has room under the root). */
export function alphaCut(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, w: number, h: number, flip: boolean, draw: () => void): AlphaCut {
  ctx.imageSmoothingEnabled = false;
  if (flip) {
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
  }
  draw();
  const d = ctx.getImageData(0, 0, w, h).data;
  const a = new Uint8Array(w * h);
  let last = 0;
  for (let i = 0; i < a.length; i++) {
    a[i] = d[i * 4 + 3]!;
    if (a[i]! >= 128) last = Math.floor(i / w) + 1;
  }
  return { w, h: last, a: a.slice(0, w * last) };
}

/** Whether the worker has the pieces of unit `u`. */
export interface UnitRead {
  u: number;
  ok: boolean;
}

/** so many tiles are with the worker at once: two frames' worth fill her view, and a piece that comes in after them waits for no more than these */
const AHEAD = 24;

/** The worker's side: the pieces as they stand, and a tile when one is asked for. */
export class HeightMaker {
  private readonly pieces = new Map<string, StandingPiece>();
  private list?: StandingPiece[];
  private readonly scratch = new HeightScratch();

  tile(k: number, x: number, y: number, wide: number): MapMade {
    return { k, px: heightTile((this.list ??= [...this.pieces.values()]), x, y, this.scratch, wide) };
  }

  piece(id: string, piece: StandingPiece | undefined): void {
    if (piece) this.pieces.set(id, piece);
    else this.pieces.delete(id);
    this.list = undefined;
  }

  /** The pieces of a unit cut from its sheet's alpha; false when these are not the sheet's bytes. */
  unit(file: UnitFile, alpha: Uint8Array): boolean {
    if (alpha.length !== file.w * file.h) return false;
    for (const { id, sx, sy, ...box } of file.pieces) {
      const cut = new Uint8Array(box.w * box.h);
      for (let r = 0; r < box.h; r++) cut.set(alpha.subarray((sy + r) * file.w + sx, (sy + r) * file.w + sx + box.w), r * box.w);
      this.piece(id, { ...box, alpha: cut });
    }
    return true;
  }
}

export class HeightMap {
  readonly cols: number;
  private readonly rows: number;
  private readonly pieces = new Map<string, StandingPiece>();
  /** the tiles to make again, those with the worker, those back from it, and those that hold a height, by column + row * columns */
  private readonly stale = new Set<number>();
  private readonly out = new Set<number>();
  private readonly back: MapMade[] = [];
  private readonly held = new Set<number>();
  /** the units the worker reads or has read by itself, and their pieces it holds: what the page has of those is only for the day the worker is lost */
  private readonly units = new Map<number, { file: UnitFile; read: boolean }>();
  private readonly theirs = new Set<string>();
  /** without a worker: the tile being made, a slice a frame, the pieces as a list and the arrays it is made in */
  private making?: { k: number; steps: ReturnType<typeof heightSteps> };
  private list?: StandingPiece[];
  private scratch?: HeightScratch;

  /** `lay` puts a tile's bytes into the texture at (x, y); `post` hands the worker an ask (none: the tiles are made here). */
  constructor(private readonly width: number, height: number, private readonly lay: (px: Uint8Array, x: number, y: number) => void, private post?: (ask: MapAsk) => void) {
    this.cols = Math.ceil(width / TILE);
    this.rows = Math.ceil(height / TILE);
  }

  /** Lets the worker read the land's units itself. Without a worker, or for a file that does not read, the page hands the pieces over as their pictures come in (set). */
  read(files: readonly (UnitFile | undefined)[]): void {
    if (this.post)
      for (const [u, file] of files.entries()) {
        if (!file) continue;
        this.units.set(u, { file, read: false });
        this.post({ t: 'unit', u, file });
      }
  }

  /** Whether unit `u` is still with the worker, is in, or is the page's to hand over. */
  unit(u: number): 'out' | 'in' | 'none' {
    const at = this.units.get(u);
    return at ? (at.read ? 'in' : 'out') : 'none';
  }

  /** The worker's word on a unit: its pieces change the map as if they came now. */
  unitRead({ u, ok }: UnitRead): void {
    const at = this.units.get(u);
    if (!this.post || !at) return;
    if (!ok) {
      this.units.delete(u);
      return;
    }
    at.read = true;
    for (const p of at.file.pieces) {
      this.theirs.add(p.id);
      this.mark(p);
    }
  }

  /** A piece that came or changed, or went. */
  set(id: string, p: StandingPiece | undefined): void {
    if (this.theirs.has(id)) {
      if (p) this.pieces.set(id, p);
      return;
    }
    const was = this.pieces.get(id);
    if (!was && !p) return;
    this.keep(id, p);
    for (const q of [was, p]) if (q) this.mark(q);
  }

  /** A piece whose unit has gone: its heights stay in the map (the land under them has not changed), its alpha is let go. */
  forget(id: string): void {
    if (this.theirs.has(id)) this.pieces.delete(id);
    else if (this.pieces.has(id)) this.keep(id, undefined);
  }

  private keep(id: string, p: StandingPiece | undefined): void {
    if (p) this.pieces.set(id, p);
    else this.pieces.delete(id);
    this.list = undefined;
    // the worker gets a copy of its own: the page goes on reading the piece's alpha
    this.post?.({ t: 'piece', id, piece: p && { ...p, alpha: p.alpha.slice(0, p.w * p.h) } });
  }

  /** The texture was made anew: all that held a height is laid again. */
  relay(): void {
    for (const k of this.held) this.stale.add(k);
  }

  /** The tiles a piece can change: its box and as far round it as the ground lines are eased. */
  private mark(p: { x: number; y: number; w: number; h: number }): void {
    const c0 = Math.max(0, Math.floor((p.x - MARGIN) / TILE));
    const c1 = Math.min(this.cols - 1, Math.floor((p.x + p.w - 1 + MARGIN) / TILE));
    const r0 = Math.max(0, Math.floor((p.y - MARGIN) / TILE));
    const r1 = Math.min(this.rows - 1, Math.floor((p.y + p.h - 1 + MARGIN) / TILE));
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) this.stale.add(r * this.cols + c);
  }

  /** The worker's answer: laid by the next frame's step. */
  made(m: MapMade): void {
    if (this.post && this.out.has(m.k)) this.back.push(m);
  }

  /** The worker is gone: what was with it is made here. */
  lost(): void {
    this.post = undefined;
    this.units.clear();
    this.theirs.clear();
    this.list = undefined;
    for (const k of this.out) this.stale.add(k);
    this.out.clear();
    this.back.length = 0;
  }

  /** Lays what is back and asks for the next tiles, the nearest to (x, y) first, for `ms` at most; without a worker the tiles are made here for that long. False when there was nothing to do. */
  step(ms: number, x: number, y: number): boolean {
    if (this.settled) return false;
    const t0 = performance.now();
    if (!this.post) {
      this.make(t0 + ms, x, y);
      return true;
    }
    for (let m = this.back.shift(); m; m = this.back.shift()) {
      this.out.delete(m.k);
      this.put(m);
      if (performance.now() - t0 >= ms) return true;
    }
    // a tile that is with the worker is not asked for again before it is back
    const room = AHEAD - this.out.size;
    if (room <= 0 || this.stale.size === 0) return true;
    const next = [...this.stale].filter((k) => !this.out.has(k)).map((k) => [this.far(k, x, y), k] as const);
    for (const [, k] of next.sort((a, b) => a[0] - b[0]).slice(0, room)) {
      this.stale.delete(k);
      this.out.add(k);
      this.post({ t: 'tile', k, x: (k % this.cols) * TILE, y: Math.floor(k / this.cols) * TILE, wide: this.width });
    }
    return true;
  }

  private make(until: number, x: number, y: number): void {
    do {
      const job = (this.making ??= this.next(x, y));
      if (!job) break;
      const r = job.steps.next();
      if (!r.done) continue;
      this.making = undefined;
      this.put({ k: job.k, px: r.value });
    } while (performance.now() < until);
    if (this.stale.size === 0 && !this.making) this.scratch = undefined;
  }

  /** The stale tile nearest to (x, y), begun; a piece that changes while it is made puts it back among the stale. */
  private next(x: number, y: number): { k: number; steps: ReturnType<typeof heightSteps> } | undefined {
    let k = -1;
    let near = Infinity;
    for (const s of this.stale) {
      const d = this.far(s, x, y);
      if (d < near) {
        near = d;
        k = s;
      }
    }
    if (k < 0) return undefined;
    this.stale.delete(k);
    return { k, steps: heightSteps((this.list ??= [...this.pieces.values()]), (k % this.cols) * TILE, Math.floor(k / this.cols) * TILE, (this.scratch ??= new HeightScratch()), this.width) };
  }

  private put({ k, px }: MapMade): void {
    if (px || this.held.has(k)) this.lay(px ?? new Uint8Array(TILE * TILE), (k % this.cols) * TILE, Math.floor(k / this.cols) * TILE);
    if (px) this.held.add(k);
    else this.held.delete(k);
  }

  /** How far the middle of a tile lies from (x, y), scene px. */
  private far(k: number, x: number, y: number): number {
    return Math.hypot(((k % this.cols) + 0.5) * TILE - x, (Math.floor(k / this.cols) + 0.5) * TILE - y);
  }

  /** How many tiles within `near` scene px of (x, y) are still to be made or laid. */
  left(near: number, x: number, y: number): number {
    const all = new Set([...this.stale, ...this.out]);
    if (this.making) all.add(this.making.k);
    let n = 0;
    for (const k of all) if (this.far(k, x, y) < near) n++;
    return n;
  }

  private get settled(): boolean {
    return this.stale.size === 0 && this.out.size === 0 && !this.making;
  }

  /** Every height it knows of is in the texture, and no unit is still being read. */
  get done(): boolean {
    return this.settled && ![...this.units.values()].some((u) => !u.read);
  }
}
