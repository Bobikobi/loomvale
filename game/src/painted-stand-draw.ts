/**
 * The pieces with a stand reading (painted-stand.ts), drawn so that everything sorts against them row by row. A piece's own sprite drops under all that stands, and its
 * pixels that have a ground row are drawn again over it, a rectangle of one row each, from the same texture, at that row's depth: the walls' strips do the same with
 * the walls plate (painted-occlude.ts stripDepth: foot depth with a hair off, so a tie goes to the body). Baked ground has no rectangle, so it never covers anybody.
 * The drawing order does the rest, for her, an animal or another piece alike; nothing is cut while anybody moves. The picture with nobody near is the sprite's own.
 */
import Phaser from 'phaser';

import { stripDepth } from './painted-occlude';
import { type PieceStand, type StandRect, groundMap, standRects } from './painted-stand';

/**
 * A rectangle's depth under its row's foot depth: more than the walls' strips take off, so that a light laid on it (a lit pane, a glint, up to 0.03 above) still lies
 * under a body on that row. A row is a quarter of a world unit, so the order between rows is unchanged.
 */
const ROOM = 0.04;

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
  /** the ground row of every pixel (-1: baked ground), made once */
  g: Int16Array;
  rects?: StandRect[];
  drawn?: (x: number, y: number) => boolean;
  imgs: Phaser.GameObjects.Image[];
  /** the texture the rectangles are cut from now ('' : none) */
  built: string;
}

export class PaintedStand {
  /** a measure's lever: the pieces as their own sprites again, the rectangles kept and hidden */
  off = false;
  private readonly entries = new Map<number, Entry>();
  /** which piece's sprite each rectangle's image belongs to */
  private readonly owners = new WeakMap<object, Phaser.GameObjects.Sprite>();

  constructor(
    private readonly world: Phaser.Scene & { noCast: Set<Phaser.GameObjects.GameObject> },
    private readonly origin: readonly [number, number],
    private readonly art: number,
    /** the depth a piece's own sprite drops to: under everything that stands */
    private readonly low: number,
    /** told of each rectangle before it is destroyed: what hangs on it (a see-through mask) is taken off first */
    private readonly gone: (im: Phaser.GameObjects.Image) => void,
  ) {}

  add(o: StandPiece, spr: Phaser.GameObjects.Sprite, st: PieceStand): void {
    this.entries.set(o.i, { o, spr, st, g: groundMap(st, o.fy - o.y0, o.w, o.h), imgs: [], built: '' });
  }

  has(i: number): boolean {
    return this.entries.has(i);
  }

  /** whether `o` is a rectangle of the piece whose sprite is `spr` */
  isOf(o: object, spr: object): boolean {
    return this.owners.get(o) === spr;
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
      const { alpha, tintTopLeft } = e.spr;
      const visible = e.spr.visible && !this.off;
      const depth = this.off ? this.own(e.o) : this.low;
      if (e.spr.depth !== depth) e.spr.setDepth(depth);
      for (const im of e.imgs) {
        if (im.visible !== visible) im.setVisible(visible);
        if (im.alpha !== alpha) im.setAlpha(alpha);
        if (im.tintTopLeft !== tintTopLeft) im.setTint(tintTopLeft);
      }
    }
  }

  private build(e: Entry, key: string): void {
    const { o, spr } = e;
    const [ox, oy] = this.origin;
    const tex = this.world.textures.get(key);
    const { cutX, cutY } = spr.frame;
    e.imgs = e.rects!.map((r, n) => {
      const name = `stand:${o.i}:${n}`;
      if (!tex.has(name)) tex.add(name, 0, cutX + r.x, cutY + r.y, r.w, r.h);
      const im = this.world.add.image(ox + (o.x0 + r.x) / this.art, oy + (o.y0 + r.y) / this.art, key, name);
      im.setOrigin(0).setScale(1 / this.art).setDepth(this.depthAt(o, r.g)).setLighting(true);
      this.owners.set(im, spr);
      this.world.noCast.add(im);
      return im;
    });
    e.built = key;
  }

  private clear(e: Entry): void {
    for (const im of e.imgs) {
      this.gone(im);
      this.world.noCast.delete(im);
      im.destroy();
    }
    e.imgs = [];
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
   * The depth just above the rectangles under a box of piece `i` (its own art px, x1 and y1 exclusive): where a light laid on the piece's picture (a lit pane, a glint)
   * is drawn, over the pixels it lies on and under a body that stands in front of them. Nothing when the piece is drawn by its sprite alone.
   */
  over(i: number, x0: number, y0: number, x1: number, y1: number): number | undefined {
    const e = this.byRows(i);
    if (!e) return undefined;
    let g = -1;
    for (const r of e.rects!) if (r.x < x1 && r.x + r.w > x0 && r.y < y1 && r.y + r.h > y0 && r.g > g) g = r.g;
    return g < 0 ? e.spr.depth : this.depthAt(e.o, g);
  }

  /** How many of the points (art px of the land) lie on pixels of piece `i` drawn in front of depth `depth`. */
  covered(i: number, points: readonly (readonly [number, number])[], depth: number): number {
    const e = this.byRows(i);
    if (!e) return 0;
    const { o } = e;
    let n = 0;
    for (const [X, Y] of points) {
      const x = Math.floor(X - o.x0);
      const y = Math.floor(Y - o.y0);
      if (x < 0 || y < 0 || x >= o.w || y >= o.h) continue;
      const g = e.g[y * o.w + x]!;
      if (g >= 0 && this.depthAt(o, g) > depth && e.drawn!(x, y)) n++;
    }
    return n;
  }

  /** The pieces drawn row by row now, with their rectangles' images. */
  shown(): { o: StandPiece; spr: Phaser.GameObjects.Sprite; imgs: readonly Phaser.GameObjects.Image[] }[] {
    return [...this.entries.values()].filter((e) => e.built);   // switched off too: the see-through takes its masks off them
  }
}
