/**
 * The pieces with a stand reading (painted-stand.ts), drawn so that everything sorts against them row by row. A piece's own sprite drops under all that stands, and its
 * pixels that have a ground row are drawn again over it, a rectangle of one row each, from the same texture, at that row's depth: the walls' strips do the same with
 * the walls plate (painted-occlude.ts stripDepth: foot depth with a hair off, so a tie goes to the body). Baked ground has no rectangle, so it never covers anybody.
 * The drawing order does the rest, for her, an animal or another piece alike; nothing is cut while anybody moves. The picture with nobody near is the sprite's own.
 */
import { cutCrownTint, setCrownShare } from './painted-crown-light';
import Phaser from 'phaser';

import { stripDepth } from './painted-occlude';
import { type PieceStand, type StandRect, faceRow, groundMap, standRects } from './painted-stand';

/**
 * A rectangle's depth under its row's foot depth: more than the walls' strips take off, so that a light laid on it (a lit pane, a glint, up to 0.03 above) still lies
 * under a body on that row. A row is a quarter of a world unit, so the order between rows is unchanged.
 */
const ROOM = 0.04;

/** Under the painted ground (depth 0.5): where a piece's own sprite lies while the piece is seen through, so that nothing of it shows behind the thinned rectangles. */
const SUNK = 0.3;

/** What this reads of a piece of the scene: its number, its box on the land (art px) and its one foot row. */
export interface StandPiece {
  i: number;
  x0: number;
  y0: number;
  w: number;
  h: number;
  fy: number;
}

interface Entry {
  o: StandPiece;
  spr: Phaser.GameObjects.Sprite;
  st: PieceStand;
  /** a plant that would sway without its reading: its foot is a skirt of ferns, and no grass rooted on them stands over them (painted-threads.ts) */
  skirt: boolean;
  /** the ground row of every pixel (-1: baked ground), made once */
  g: Int16Array;
  rects?: StandRect[];
  drawn?: (x: number, y: number) => boolean;
  imgs: Phaser.GameObjects.Image[];
  /** the baked ground's rectangles, made the first time the piece is seen through and shown only then */
  flat?: Phaser.GameObjects.Image[];
  seen?: boolean;
  /** the texture the rectangles are cut from now ('' : none) */
  built: string;
}

export class PaintedStand {
  /** a measure's lever: the pieces as their own sprites again, the rectangles kept and hidden */
  off = false;
  private readonly entries = new Map<number, Entry>();
  constructor(
    private readonly world: Phaser.Scene & { noCast: Set<Phaser.GameObjects.GameObject> },
    private readonly origin: readonly [number, number],
    private readonly art: number,
    /** the depth a piece's own sprite drops to: under everything that stands */
    private readonly low: number,
    /** told of each rectangle before it is destroyed: what hangs on it (a see-through mask) is taken off first */
    private readonly gone: (im: Phaser.GameObjects.Image) => void,
    /** a rectangle is part of its sprite for the main camera's chunk cull */
    private readonly made: (im: Phaser.GameObjects.Image, spr: Phaser.GameObjects.Sprite) => void,
  ) {}

  add(o: StandPiece, spr: Phaser.GameObjects.Sprite, st: PieceStand, skirt = false): void {
    // the depth it counts as for whoever reads the scene's objects and not this (target-ring.ts)
    spr.setData('footDepth', this.own(o));
    this.entries.set(o.i, { o, spr, st, skirt, g: groundMap(st, o.fy - o.y0, o.w, o.h), imgs: [], built: '' });
  }

  has(i: number): boolean {
    return this.entries.has(i);
  }

  /** the ground row of every pixel of piece `i`, as made for its rectangles; undefined for a piece drawn whole */
  groundOf(i: number): Int16Array | undefined {
    return this.entries.get(i)?.g;
  }

  /** the sprite of the piece `o` is a rectangle of, if it is one */
  spriteOf(o: object): Phaser.GameObjects.Sprite | undefined {
    return (o as Phaser.GameObjects.Image).data?.get('rectOf') as Phaser.GameObjects.Sprite | undefined;
  }

  private depthAt(o: StandPiece, g: number): number {
    return stripDepth(this.origin[1], o.y0 + g, this.art) - ROOM;
  }

  /** The depth the piece's sprite stands at on its own. */
  private own(o: StandPiece): number {
    return (o.fy + 1) / this.art + this.origin[1];
  }

  /**
   * Once a frame: a piece whose picture has come in gets its rectangles, and they follow its sprite (shown, faded, tinted). `drawn` answers where a piece's picture has
   * a pixel, or nothing while that cannot be read yet.
   */
  step(drawn: (o: StandPiece) => ((x: number, y: number) => boolean) | undefined): void {
    for (const e of this.entries.values()) {
      const key = e.spr.texture.key;
      if (e.built && key !== e.built) this.clear(e);
      if (key === '__DEFAULT') continue;
      if (!e.built) {
        if (!e.rects) {
          const has = drawn(e.o);
          if (!has) continue;
          e.drawn = has;
          e.rects = standRects(e.g, e.o.w, e.o.h, has);
        }
        this.build(e, key);
      }
      this.follow(e);
    }
  }

  /** The sprite's depth, and each rectangle shown, faded and tinted as its sprite is. */
  private follow(e: Entry): void {
    const seen = !!e.seen && !this.off;
    const depth = this.off ? this.own(e.o) : seen ? SUNK : this.low;
    if (e.spr.depth !== depth) e.spr.setDepth(depth);
    const { alpha, tintTopLeft, visible } = e.spr;
    for (let k = 0; k < 2; k++) {
      const imgs = k === 0 ? e.imgs : e.flat;
      if (!imgs) continue;
      const on = visible && (k === 0 ? !this.off : seen);
      for (const im of imgs) {
        if (im.visible !== on) im.setVisible(on);
        if (im.alpha !== alpha) im.setAlpha(alpha);
        if (im.tintTopLeft !== tintTopLeft) im.setTint(tintTopLeft);
      }
    }
  }

  crownShare(i: number, share: number): void {
    const e = this.entries.get(i);
    if (!e) return;
    for (const im of e.imgs) setCrownShare(im, share);
    if (e.flat) for (const im of e.flat) setCrownShare(im, share);
  }

  /**
   * Whether piece `i` is being seen through (painted.ts stepSeeStand). Its sprite then sinks under the ground and its baked ground is drawn as rectangles of its own,
   * under her and never thinned: what shows through a thinned rectangle is what lies behind the piece, as with a whole piece.
   */
  see(i: number, on: boolean): void {
    const e = this.entries.get(i);
    if (!e?.built || !!e.seen === on) return;
    e.seen = on;
    if (on && !e.flat) {
      const baked = Int16Array.from(e.g, (g) => (g < 0 ? 0 : -1));
      e.flat = standRects(baked, e.o.w, e.o.h, e.drawn!).map((r, n) => this.cut(e, e.built, `f${n}`, r, this.low));
    }
    this.follow(e);
  }

  private build(e: Entry, key: string): void {
    e.imgs = e.rects!.map((r, n) => this.cut(e, key, String(n), r, this.depthAt(e.o, r.g)));
    e.built = key;
  }

  /** One rectangle of the piece's picture, drawn where the sprite draws it. */
  private cut(e: Entry, key: string, tag: string, r: StandRect, depth: number): Phaser.GameObjects.Image {
    const { o, spr } = e;
    const [ox, oy] = this.origin;
    const tex = this.world.textures.get(key);
    const { cutX, cutY } = spr.frame;
    const name = `stand:${o.i}:${tag}`;
    if (!tex.has(name)) tex.add(name, 0, cutX + r.x, cutY + r.y, r.w, r.h);
    const im = this.world.add.image(ox + (o.x0 + r.x) / this.art, oy + (o.y0 + r.y) / this.art, key, name);
    // 'rectOf': a row of a piece, not a thing of its own; a scan of the scene's objects leaves it out and reads the sprite (the ring's covers, the grass's footings)
    im.setOrigin(0).setScale(1 / this.art).setDepth(depth).setLighting(true).setData('rectOf', spr);
    cutCrownTint(im, spr, r.x / o.w, r.y / o.h, (r.x + r.w) / o.w, (r.y + r.h) / o.h);
    if (e.skirt) im.setData('skirt', true);
    this.world.noCast.add(im);
    this.made(im, spr);
    return im;
  }

  private clear(e: Entry): void {
    for (const im of [...e.imgs, ...(e.flat ?? [])]) {
      this.gone(im);
      this.world.noCast.delete(im);
      im.destroy();
    }
    e.imgs = [];
    e.flat = undefined;
    e.seen = false;
    e.built = '';
    e.spr.setDepth(this.own(e.o));
  }

  /** A streamed unit's piece goes with its texture: its rectangles first. */
  drop(i: number): void {
    const e = this.entries.get(i);
    if (e?.built) this.clear(e);
  }

  /** The depth piece `i` counts as for what sorts by the piece and not by its sprite's place in the drawing: its own foot's. */
  depthOf(i: number): number | undefined {
    const e = this.entries.get(i);
    return e?.built ? this.own(e.o) : undefined;
  }

  /** The piece drawn row by row now, if it is one. */
  private byRows(i: number): Entry | undefined {
    const e = this.entries.get(i);
    return e?.built && !this.off ? e : undefined;
  }

  /**
   * The depth just above the rectangles a light lies on. Over the whole piece (a glint on wet stone, on iron) it is above every row of it; otherwise above the rectangles of the face under a box of piece `i` (painted-stand.ts faceRow; its own art px, x1 and y1 exclusive): where a light laid on the
   * piece's picture (a lit pane, a glint) is drawn, over the pixels it lies on and under a body that stands in front of them. Nothing when the piece is drawn by its
   * sprite alone.
   */
  over(i: number, x0: number, y0: number, x1: number, y1: number): number | undefined {
    const e = this.byRows(i);
    if (!e) return undefined;
    const whole = x0 <= 0 && y0 <= 0 && x1 >= e.o.w && y1 >= e.o.h;
    const g = whole ? e.rects!.reduce((m, r) => Math.max(m, r.g), -1) : faceRow(e.rects!, x0, y0, x1, y1);
    return g < 0 ? this.low : this.depthAt(e.o, g);
  }

  /** How many of the points (art px of the land) lie on pixels of piece `i` drawn in front of depth `depth`; each is marked in `hidden`. */
  covered(i: number, points: readonly (readonly [number, number])[], depth: number, hidden?: { mark(k: number): void }): number {
    const e = this.byRows(i);
    if (!e) return 0;
    const { o } = e;
    let n = 0;
    for (let k = 0; k < points.length; k++) {
      // read by index: taken apart as `[X, Y]` every point made an iterator and its answers, 350 kB a frame in the town (29.12)
      const p = points[k]!;
      const x = Math.floor(p[0] - o.x0);
      const y = Math.floor(p[1] - o.y0);
      if (x < 0 || y < 0 || x >= o.w || y >= o.h) continue;
      const g = e.g[y * o.w + x]!;
      if (g >= 0 && this.depthAt(o, g) > depth && e.drawn!(x, y)) {
        n++;
        hidden?.mark(k);
      }
    }
    return n;
  }

  /** The pieces drawn row by row now, with their rectangles' images. */
  shown(): { o: StandPiece; spr: Phaser.GameObjects.Sprite; imgs: readonly Phaser.GameObjects.Image[] }[] {
    return [...this.entries.values()].filter((e) => e.built);   // switched off too: the see-through takes its masks off them
  }
}
