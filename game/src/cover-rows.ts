/**
 * What stands in front of a lit body, read once a pass and not once a body (speed track #1397, the night-on-change lane). The night's pool asks, for each of some forty bodies a
 * frame, which of the sprites near it are drawn over it (world.ts `coversOf`); the lists of two bodies share most of their sprites, so every sprite's own state was read forty
 * times and its cover (a key string, a rectangle, its frame's alpha) built forty times. Here a sprite is read once per pass (`pass`, a number the caller raises when it starts a
 * listing: nothing moves inside one) into a row, and its cover is built again only when what the cover is made of changed, so a sprite that stands still gives the same cover
 * object frame after frame.
 *
 * The rules a sprite must meet to cover anything, and the cover's key and view, are the ones world.ts `coversOf` always had; test/cover-rows.test.ts holds the two against each other.
 */
import type { CasterCover } from './pool-casters';

/** The part of a Phaser Image or Sprite a cover is read from. */
export interface CoverSprite {
  x: number;
  y: number;
  depth: number;
  alpha: number;
  visible: boolean;
  active: boolean;
  blendMode: number | string;
  rotation: number;
  flipX: boolean;
  displayWidth: number;
  displayHeight: number;
  originX: number;
  originY: number;
  texture: { key: string };
  frame: { name: string | number };
  data?: { get(key: string): unknown } | null;
}

/** The pixels of a window of the painting drawn again over a body, as they are now. */
export interface CutPixels {
  made: number;
  w: number;
  h: number;
  data: ArrayLike<number>;
}

/** What the world gives the rows: its constants and the three lookups that are not the sprite's own. */
export interface CoverHost<S extends CoverSprite> {
  /** the blend mode of a plainly drawn sprite (Phaser.BlendModes.NORMAL) */
  normalBlend: number | string;
  /** the texture-key prefix of a speck in the air, which is no cover */
  airPrefix: string;
  /** the texture key of a fire's flame, which is no cover either */
  flameKey: string;
  /** the sprite a rectangle of a painted piece belongs to, if `o` is one */
  rectOf(o: S): unknown;
  /** the window of the painting drawn again over a body, if `o` is one */
  cutOf(o: S): { pixels(): CutPixels } | undefined;
  /** the alpha of a sprite's frame (normal-maps.ts FrameAlpha) */
  alphaOf(frame: S['frame']): { alpha: ArrayLike<number>; w: number; h: number } | undefined;
}

export type Cover = CasterCover & { key: string };

/** What a cover was made of: when all of it is as before, the cover is the same. */
interface Made {
  tex: string;
  frame: unknown;
  flip: boolean;
  bx: number;
  by: number;
  bw: number;
  bh: number;
  alpha: ArrayLike<number>;
  w: number;
  h: number;
  /** a window's pixel count; -1 for a plain frame */
  px: number;
}

interface Row {
  pass: number;
  /** meets the rules that need no body: shown, alive, drawn plainly, not turned, not a speck of air, not a flame */
  usable: boolean;
  depth: number;
  laidOn: unknown;
  rect: unknown;
  bx: number;
  by: number;
  bw: number;
  bh: number;
  /** its cover in this pass, built on the first body it overlaps; null when it has none (no readable alpha); undefined before that */
  cover: Cover | null | undefined;
  made?: Made;
  last?: Cover;
}

export class CoverRows<S extends CoverSprite & object> {
  private readonly rows = new WeakMap<S, Row>();
  /** counts for a measure: sprites read, covers built, covers kept */
  readonly stat = { read: 0, built: 0, kept: 0 };

  constructor(private readonly host: CoverHost<S>) {}

  private rowOf(o: S, pass: number): Row {
    let r = this.rows.get(o);
    if (r && r.pass === pass) return r;
    if (!r) this.rows.set(o, (r = { pass, usable: false, depth: 0, laidOn: undefined, rect: undefined, bx: 0, by: 0, bw: 0, bh: 0, cover: undefined }));
    const h = this.host;
    this.stat.read++;
    r.pass = pass;
    r.cover = undefined;
    r.depth = o.depth;
    r.laidOn = o.data?.get('laidOn');
    r.rect = h.rectOf(o);
    r.usable = o.visible && o.active && !(o.alpha < 0.5 || o.blendMode !== h.normalBlend || o.rotation !== 0 || o.texture.key.startsWith(h.airPrefix) || o.texture.key === h.flameKey);
    if (!r.usable) return r;
    // its bounds as getBounds gives them for a thing not turned and in no container, with nothing made (read only of a thing alive: a destroyed one has no frame to measure)
    const bw = Math.abs(o.displayWidth);
    const bh = Math.abs(o.displayHeight);
    r.bw = bw;
    r.bh = bh;
    r.bx = o.x - o.originX * bw;
    r.by = o.y - o.originY * bh;
    return r;
  }

  /**
   * Appends to `out` the sprites of `near` drawn in front of `p` (itself no member of `near`) over its bounds `pb`: depth above `lo` and under `hi`, in the list's order. These are
   * the covers `coversOf` lists before the grass's. `pass` is the listing's number; a sprite is read as it stood at its first ask in a pass.
   */
  over(p: object, pb: { x: number; y: number; right: number; bottom: number }, near: readonly S[], lo: number, hi: number, pass: number, out: Cover[]): void {
    for (let i = 0; i < near.length; i++) {
      const o = near[i]!;
      const r = this.rowOf(o, pass);
      const d = r.depth;
      // what is laid on a piece's own picture (a lit pane, a glint: 'laidOn') is over it whatever depth it takes among the piece's rectangles
      if ((d <= lo && r.laidOn !== p) || d >= hi || !r.usable || r.rect === p) continue;
      if (r.bx + r.bw <= pb.x || r.bx >= pb.right || r.by + r.bh <= pb.y || r.by >= pb.bottom) continue;
      const c = this.coverOf(o, r);
      if (c) out.push(c);
    }
  }

  private coverOf(o: S, r: Row): Cover | null {
    if (r.cover !== undefined) return r.cover;
    const fr = o.frame;
    const cut = this.host.cutOf(o);
    const px = cut?.pixels();
    const a = px ? undefined : this.host.alphaOf(fr);
    if (!px && !a) return (r.cover = null);
    const alpha = px ? px.data : a!.alpha;
    const w = px ? px.w : a!.w;
    const h = px ? px.h : a!.h;
    const flip = px ? false : o.flipX;
    const m = r.made;
    if (r.last && m && m.tex === o.texture.key && m.frame === fr && m.flip === flip && m.bx === r.bx && m.by === r.by && m.bw === r.bw && m.bh === r.bh && m.alpha === alpha && m.w === w && m.h === h && m.px === (px ? px.made : -1)) {
      this.stat.kept++;
      return (r.cover = r.last);
    }
    this.stat.built++;
    r.made = { tex: o.texture.key, frame: fr, flip, bx: r.bx, by: r.by, bw: r.bw, bh: r.bh, alpha, w, h, px: px ? px.made : -1 };
    const view = { bx: r.bx, by: r.by, bw: r.bw, bh: r.bh, cutX: 0, cutY: 0, cutW: w, cutH: h, flipX: flip };
    const c: Cover = px
      ? { key: `${o.texture.key}#${px.made}@${Math.round(r.bx * 4)},${Math.round(r.by * 4)}`, view, alpha, aw: w, ah: h, step: 4 }
      : { key: `${o.texture.key}#${fr.name}#${o.flipX ? 1 : 0}@${Math.round(r.bx * 4)},${Math.round(r.by * 4)},${Math.round(r.bw * 4)},${Math.round(r.bh * 4)}`, view, alpha, aw: w, ah: h };
    r.last = c;
    return (r.cover = c);
  }
}
