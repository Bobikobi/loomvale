/**
 * A night light's box drawn on the graphics card (track #1204; `hold=noboxgl` leaves it to the processor): the texels of pool-box.ts `boxTexel` and of her shadow's patch (pool-casters.ts `shadePatch`), value for
 * value. Every step of the rule is a look-up in a small table made here by the processor with the rule's own words, so the card rounds nothing and works out no fraction:
 *  - the pool's level per texel is the light's stamp, sent once per radius;
 *  - the way to the light per texel is one picture for all boxes;
 *  - a level's colour at each facing step (and on a window's glass, and on still water) is a table of 256 x 5, sent when the light's gain changes;
 *  - what a shadow's share leaves of a colour is SHADE, sent once;
 *  - what stands in the land and where it faces is sent in tiles of 128 texels, only where a box lies, and again only when the land's field is another one. The tiles are always the newest
 *    field's: a box filled from an older one is compared with it once, and where the land under it changed it reads a picture of its own;
 *  - the shadows' shares stay the processor's work (pool-box.ts layShare): only the rows of the box they changed are sent.
 * The facing step is told in whole numbers: 32 x 127 x 127 times the rule's sum is odd against an even bound, so it never falls on a bound and no rounding can turn it.
 *
 * `cardTexel` is the shader's formula in plain code over the same bytes, for the tests; the browser test plays the shader itself against the processor's fill (gpu-parity.ts).
 * The card is asked through `CardDevice`, so the same steps run in the game's context (`cardOf`), in a bare WebGL2 context and in the tests' plain memory.
 */
import type Phaser from 'phaser';
import type { BoxInputs } from './pool-box';
import type { HerShade } from './pool-casters';
import type { PoolRenderer } from './pool-gl';
import { FACE_SHARE, type Standing, WATER } from './standing';

/**
 * The land's tiles, texels a side, and the side of the picture that holds the ones in use: a tile's place in it is its own number, wrapped, so a box never lies on itself. The picture is 32 map
 * tiles a side (16.8 MB): in a smaller one two lamps of one view take each other's places, and every flame step sends their land again. Two lights over about 26 map tiles apart still can.
 */
export const LAND_TILE = 128;
export const LAND_SIDE = 2048;
/** The width in texels (four shares each) of the picture that carries her shadows' shares. */
export const HER_WIDTH = 256;
/** The stamps kept on the card: a flame's five radii for each kind of light. */
const STAMPS_KEPT = 16;

/** The order of the pictures the shader reads. */
export const UNITS = ['uStamp', 'uToward', 'uColour', 'uShade', 'uLand', 'uShare', 'uHer'] as const;

/** One draw's numbers, four whole numbers each. */
export interface BoxUniforms {
  /** the target's width and height; 1 when the box has shadows' shares */
  uTarget: readonly number[];
  /** the rectangle drawn: x, y from the target's top left, width, height */
  uRect: readonly number[];
  /** the box's top left on the target; 1 when there is a box (0: only black under her shadow); the box's side */
  uBox: readonly number[];
  /** the box's top left on the land; 1 when the pieces take the light by their facing; how far aside the pool's stamp is laid (BoxInputs.off) */
  uLandAt: readonly number[];
  /** 1 when her shadow is laid; its rectangle's width and height; which layer is this light's share (0: none) */
  uHerAt: readonly number[];
}

export const BOX_VS = `#version 300 es
precision highp float;
precision highp int;
uniform ivec4 uTarget;
uniform ivec4 uRect;
void main() {
  ivec2 p = uRect.xy + ivec2(gl_VertexID & 1, gl_VertexID >> 1) * uRect.zw;
  gl_Position = vec4(float(p.x) / float(uTarget.x) * 2.0 - 1.0, 1.0 - float(p.y) / float(uTarget.y) * 2.0, 0.0, 1.0);
}`;

export const BOX_FS = `#version 300 es
precision highp float;
precision highp int;
uniform highp sampler2D uStamp;
uniform highp sampler2D uToward;
uniform highp sampler2D uColour;
uniform highp sampler2D uShade;
uniform highp sampler2D uLand;
uniform highp sampler2D uShare;
uniform highp sampler2D uHer;
uniform ivec4 uTarget;
uniform ivec4 uBox;
uniform ivec4 uLandAt;
uniform ivec4 uHerAt;
out vec4 oColour;
ivec4 bytes(vec4 v) { return ivec4(v * 255.0 + 0.5); }
int byteAt(highp sampler2D s, int i) {
  int w = textureSize(s, 0).x;
  int t = i >> 2;
  return bytes(texelFetch(s, ivec2(t % w, t / w), 0))[i & 3];
}
const int BAYER[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);
void main() {
  ivec2 p = ivec2(int(gl_FragCoord.x), uTarget.y - 1 - int(gl_FragCoord.y));
  int q = 0;
  if (uHerAt.x == 1) {
    int i = p.y * uHerAt.y + p.x;
    if (byteAt(uHer, i) == 0) discard;
    if (uHerAt.w > 0) q = byteAt(uHer, i + uHerAt.w * uHerAt.y * uHerAt.z);
  }
  vec4 none = vec4(0.0, 0.0, 0.0, uHerAt.x == 1 ? 1.0 : 0.0);
  if (uBox.z == 0) { oColour = none; return; }
  ivec2 b = p - uBox.xy;
  int i = b.y * uBox.w + b.x;
  int sx = b.x - uLandAt.w;
  int code = sx < 0 || sx >= uBox.w ? 0 : byteAt(uStamp, b.y * uBox.w + sx);
  if (code == 0) { oColour = none; return; }
  int row = 1;
  if (uLandAt.z == 1) {
    ivec2 g = uLandAt.xy + b;
    ivec4 l = bytes(texelFetch(uLand, g & ${LAND_SIDE - 1}, 0));
    if (l.x == 2) row = 3;
    else if (l.x == ${WATER}) row = 4;
    else if (l.x != 0) {
      ivec4 u = bytes(texelFetch(uToward, b, 0));
      int n = 32 * (16129 + (l.y - 128) * (u.x - 128) + (l.z - 128) * (u.y - 128)) + (2 * BAYER[(g.y & 3) * 4 + (g.x & 3)] + 1) * 16129;
      row = n < 516128 ? 0 : n < 1032256 ? 1 : 2;
    }
  }
  vec3 c = texelFetch(uColour, ivec2(code, row), 0).rgb;
  if (uTarget.z == 1) q = max(q, byteAt(uShare, i));
  if (q > 0) {
    ivec3 k = bytes(vec4(c, 1.0)).rgb;
    c = vec3(texelFetch(uShade, ivec2(k.r, q), 0).r, texelFetch(uShade, ivec2(k.g, q), 0).r, texelFetch(uShade, ivec2(k.b, q), 0).r);
  }
  oColour = vec4(c, 1.0);
}`;

/** A picture as the card holds it, for `cardTexel`: four bytes a texel. */
export interface CardBytes {
  w: number;
  h: number;
  px: Uint8Array;
}

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** The shader's formula in plain code: target texel (x, y) of a draw, as the texel's 32 bits; undefined where the draw leaves the target as it was. */
export function cardTexel(u: BoxUniforms, pictures: readonly CardBytes[], x: number, y: number): number | undefined {
  const [stamp, toward, colour, shade, land, share, her] = pictures as [CardBytes, CardBytes, CardBytes, CardBytes, CardBytes, CardBytes, CardBytes];
  const at = (t: CardBytes, tx: number, ty: number, c: number): number => t.px[(ty * t.w + tx) * 4 + c]!;
  const byteAt = (t: CardBytes, i: number): number => at(t, (i >> 2) % t.w, Math.floor((i >> 2) / t.w), i & 3);
  let q = 0;
  const [herOn, herW, herH, layer] = u.uHerAt as [number, number, number, number];
  if (herOn) {
    const i = y * herW + x;
    if (!byteAt(her, i)) return undefined;
    if (layer > 0) q = byteAt(her, i + layer * herW * herH);
  }
  const none = herOn ? 0xff000000 : 0;
  if (!u.uBox[2]) return none;
  const bx = x - u.uBox[0]!;
  const by = y - u.uBox[1]!;
  const i = by * u.uBox[3]! + bx;
  const sx = bx - u.uLandAt[3]!;
  const code = sx < 0 || sx >= u.uBox[3]! ? 0 : byteAt(stamp, by * u.uBox[3]! + sx);
  if (!code) return none;
  let row = 1;
  if (u.uLandAt[2]) {
    const gx = u.uLandAt[0]! + bx;
    const gy = u.uLandAt[1]! + by;
    const lx = gx & (LAND_SIDE - 1);
    const ly = gy & (LAND_SIDE - 1);
    const mask = at(land, lx, ly, 0);
    if (mask === 2) row = 3;
    else if (mask === WATER) row = 4;
    else if (mask) {
      const turned = (at(land, lx, ly, 1) - 128) * (at(toward, bx, by, 0) - 128) + (at(land, lx, ly, 2) - 128) * (at(toward, bx, by, 1) - 128);
      const n = 32 * (16129 + turned) + (2 * BAYER[(gy & 3) * 4 + (gx & 3)]! + 1) * 16129;
      row = n < 516128 ? 0 : n < 1032256 ? 1 : 2;
    }
  }
  const c = [0, 1, 2].map((k) => at(colour, code, row, k));
  if (u.uTarget[2]) q = Math.max(q, byteAt(share, i));
  const [r, g, b] = (q ? c.map((v) => at(shade, v, q, 0)) : c) as [number, number, number];
  return (0xff000000 | (b << 16) | (g << 8) | r) >>> 0;
}

/** The rows of a light's colours: three facing steps, a window's glass, still water. */
export const COLOUR_ROWS = 5;

/** A light's colours by level and facing step (rows 0 to 2), on a window's glass (row 3) and on still water (row 4, from the water's own table), each worked out as `boxTexel` does. */
export function colourTable(ground: Uint8Array, water: Uint8Array = ground): Uint8Array {
  const out = new Uint8Array(256 * COLOUR_ROWS * 4);
  for (let row = 0; row < COLOUR_ROWS; row++) {
    const lut = row === 4 ? water : ground;
    for (let code = 0; code < 256; code++) {
      let f = code / 255;
      if (row === 3) f = 0;
      else if (row < 3) f *= FACE_SHARE[row]!;
      const k = Math.round(f * 255) * 3;
      const o = (row * 256 + code) * 4;
      out[o] = lut[k]!;
      out[o + 1] = lut[k + 1]!;
      out[o + 2] = lut[k + 2]!;
      out[o + 3] = 255;
    }
  }
  return out;
}

/** A square of the land's standing field as the shader reads it, `side` texels from (x0, y0): the mask, then the outward way with 128 added; empty off the field. */
function landBytes(st: Standing, x0: number, y0: number, side: number, into: Uint8Array): void {
  into.fill(0);
  for (let y = Math.max(0, -y0); y < Math.min(side, st.h - y0); y++) {
    for (let x = Math.max(0, -x0); x < Math.min(side, st.w - x0); x++) {
      const s = (y0 + y) * st.w + x0 + x;
      if (!st.mask[s]) continue;
      const o = (y * side + x) * 4;
      into[o] = st.mask[s]!;
      into[o + 1] = st.nx[s]! + 128;
      into[o + 2] = st.ny[s]! + 128;
    }
  }
}

/** One tile of the land's field. */
export function landTile(st: Standing, tx: number, ty: number, into: Uint8Array): void {
  landBytes(st, tx * LAND_TILE, ty * LAND_TILE, LAND_TILE, into);
}

/** Whether a box's own copy of the land (`held`, from (x0, y0)) reads as the field does there: the mask, and the outward way where anything stands. */
export function sameLand(held: Standing, st: Standing, x0: number, y0: number): boolean {
  for (let y = 0; y < held.h; y++) {
    const gy = y0 + y;
    const inside = gy >= 0 && gy < st.h;
    for (let x = 0; x < held.w; x++) {
      const i = y * held.w + x;
      const gx = x0 + x;
      const g = gy * st.w + gx;
      const mask = inside && gx >= 0 && gx < st.w ? st.mask[g]! : 0;
      if (held.mask[i] !== mask) return false;
      if (mask && (held.nx[i] !== st.nx[g] || held.ny[i] !== st.ny[g])) return false;
    }
  }
  return true;
}

/** The land under a box of side `size` at (x0, y0), copied row by row into planes of the box's own (`into`, made when there are none). */
export function holdLand(into: Standing | undefined, st: Standing, x0: number, y0: number, size: number): Standing {
  const n = size * size;
  const h: Standing = into ?? { w: size, h: size, mask: new Uint8Array(n), nx: new Int8Array(n), ny: new Int8Array(n) };
  const xa = Math.max(0, -x0);
  const xb = Math.min(size, st.w - x0);
  const ya = Math.max(0, -y0);
  const yb = Math.min(size, st.h - y0);
  if (xa > 0 || ya > 0 || xb < size || yb < size) h.mask.fill(0);
  if (xb > xa) {
    for (let y = ya; y < yb; y++) {
      const from = (y0 + y) * st.w + x0;
      const to = y * size + xa;
      h.mask.set(st.mask.subarray(from + xa, from + xb), to);
      h.nx.set(st.nx.subarray(from + xa, from + xb), to);
      h.ny.set(st.ny.subarray(from + xa, from + xb), to);
    }
  }
  return h;
}

const sameTable = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((v, i) => v === b[i]);

type Shade = HerShade & { k: number };

/**
 * The shares of touching shades over the rectangle that holds them (`x`, `y`, `w`, `h`), in layers of w x h bytes: first where any of them lies, then for each light that casts one (`layer`, by the
 * light's index) the most of its shades at a texel, as shadePatch reads them. Filled up to whole rows of the picture that carries them.
 */
export function herLayers(shades: readonly Shade[], lights: number): { x: number; y: number; w: number; h: number; layer: (number | undefined)[]; bytes: Uint8Array } | undefined {
  if (!shades.length) return undefined;
  const x = Math.min(...shades.map((s) => s.x));
  const y = Math.min(...shades.map((s) => s.y));
  const w = Math.max(...shades.map((s) => s.x + s.w)) - x;
  const h = Math.max(...shades.map((s) => s.y + s.h)) - y;
  const layer: (number | undefined)[] = [];
  let n = 0;
  for (const s of shades) if (s.k < lights) layer[s.k] ??= ++n;
  const row = HER_WIDTH * 4;
  const bytes = new Uint8Array(Math.ceil((w * h * (n + 1)) / row) * row);
  for (const s of shades) {
    if (s.k >= lights) continue;
    const base = layer[s.k]! * w * h;
    for (let j = 0; j < s.h; j++) {
      const at = (s.y - y + j) * w + (s.x - x);
      for (let i = 0; i < s.w; i++) {
        const v = s.s[j * s.w + i]!;
        if (!v) continue;
        bytes[at + i] = 1;
        if (v > bytes[base + at + i]!) bytes[base + at + i] = v;
      }
    }
  }
  return { x, y, w, h, layer, bytes };
}

/** What the boxes ask of a card. A picture is four bytes a texel, read by its texel. */
export interface CardDevice<T, Target> {
  /** false while nothing can be drawn (the context is lost) */
  ready(): boolean;
  /** changes when the context was lost and made again: every picture is empty then */
  epoch(): unknown;
  picture(w: number, h: number): T;
  send(t: T, x: number, y: number, w: number, h: number, bytes: Uint8Array): void;
  drop(t: T): void;
  /** Lays one rectangle: over what is there, or per channel the most of the two (`most`); `clear` empties the whole target first. */
  draw(target: Target, pictures: readonly T[], u: BoxUniforms, most: boolean, clear: boolean): void;
}

type Rows = { y0: number; y1: number };

/** What the card holds for one box, and what the box was last filled from (her patch reads it again). */
export interface BoxCard<T> {
  colour?: T;
  /** the tables the colours were sent from: the ground's and still water's */
  lut?: Uint8Array;
  water?: Uint8Array;
  share?: T;
  /** the rows of the share picture that may not be 0 */
  shareRows?: Rows;
  hasShare: boolean;
  stamp?: Uint8Array;
  off?: number;
  st?: Standing;
  /** the land under the box as it was filled, its own copy from (x0, y0): the game writes a field's planes again two fields later, and a steady lamp's box is not filled again then */
  held?: Standing;
  /** `held` as a picture of the box's own, and the newest field it was found to differ from: `st` stays the field it was filled from */
  own?: T;
  ownSent: boolean;
  differs?: Standing;
  x0: number;
  y0: number;
}

/** The boxes' card: the pictures all boxes share, and the draws. */
export class BoxGl<T, Target> {
  private toward?: T;
  private shade?: T;
  private land?: T;
  private her?: { t: T; h: number };
  private readonly stamps = new Map<Uint8Array, T>();
  private readonly tiles = new Map<number, { st: Standing; tx: number; ty: number }>();
  private readonly tile = new Uint8Array(LAND_TILE * LAND_TILE * 4);
  /** the land's newest field: the only one whose tiles are sent */
  private field?: Standing;
  private seen: unknown;
  private made: T[] = [];
  /** what was sent and drawn (a measure) */
  readonly sent = { bytes: 0, tiles: 0, draws: 0 };

  constructor(
    private readonly d: CardDevice<T, Target>,
    private readonly size: number,
    private readonly shadeTable: Uint8Array,
    private readonly way: readonly [Int8Array, Int8Array],
  ) {
    if (size % 2) throw new Error(`a light box of an odd side: ${size}`);
    if (size + LAND_TILE > LAND_SIDE) throw new Error(`a light box of ${size} is too large for the land's tiles`);
  }

  private picture(w: number, h: number): T {
    const t = this.d.picture(w, h);
    this.made.push(t);
    return t;
  }

  private send(t: T, x: number, y: number, w: number, h: number, bytes: Uint8Array): void {
    this.d.send(t, x, y, w, h, bytes);
    this.sent.bytes += bytes.length;
  }

  card(): BoxCard<T> {
    return { hasShare: false, ownSent: false, x0: 0, y0: 0 };
  }

  /** True when the card's context was lost and made again since the last ask: everything on it is gone, the targets too, so the caller fills every box again on a new `card()`. */
  renewed(): boolean {
    if (!this.shade || !this.d.ready() || this.d.epoch() === this.seen) return false;
    this.forget();
    return true;
  }

  private forget(): void {
    for (const t of this.made) this.d.drop(t);
    this.made = [];
    this.toward = this.shade = this.land = this.her = undefined;
    this.stamps.clear();
    this.tiles.clear();
    this.field = undefined;
  }

  /** Makes the pictures every box reads ahead of the first lit frame: the land's is large, and the browser empties the whole of it at its first use. True when it made them now. */
  warm(): boolean {
    if (this.shade || !this.d.ready()) return false;
    this.common();
    return true;
  }

  /** The pictures every box reads, made by `warm` or at the first draw. */
  private common(): void {
    if (this.shade) return;
    const size = this.size;
    const steps = this.shadeTable.length / 256;
    this.shade = this.picture(256, steps);
    const s = new Uint8Array(256 * steps * 4);
    for (let i = 0; i < this.shadeTable.length; i++) s[i * 4] = this.shadeTable[i]!;
    this.send(this.shade, 0, 0, 256, steps, s);
    this.toward = this.picture(size, size);
    const w = new Uint8Array(size * size * 4);
    for (let i = 0; i < size * size; i++) {
      w[i * 4] = this.way[0][i]! + 128;
      w[i * 4 + 1] = this.way[1][i]! + 128;
    }
    this.send(this.toward, 0, 0, size, size, w);
    this.land = this.picture(LAND_SIDE, LAND_SIDE);
    // its first use, so it is emptied here and not by the first box; no tile counts as sent
    this.send(this.land, 0, 0, 1, 1, new Uint8Array(4));
    this.seen = this.d.epoch();
  }

  private stampOf(stamp: Uint8Array): T {
    let t = this.stamps.get(stamp);
    if (t !== undefined) {
      this.stamps.delete(stamp);
      this.stamps.set(stamp, t);
      return t;
    }
    if (this.stamps.size >= STAMPS_KEPT) {
      const [old, gone] = this.stamps.entries().next().value!;
      this.stamps.delete(old);
      this.made.splice(this.made.indexOf(gone), 1);
      this.d.drop(gone);
    }
    // the stamp's bytes one after another, four to a texel: size x size bytes are size / 2 x size / 2 texels
    t = this.picture(this.size / 2, this.size / 2);
    this.send(t, 0, 0, this.size / 2, this.size / 2, stamp);
    this.stamps.set(stamp, t);
    return t;
  }

  /** The land's field as it is now: a drawing says it before its patches, whether or not a box is filled in it. */
  over(st: Standing | undefined): void {
    if (st) this.field = st;
  }

  /** The newest field's tiles under a box, sent where the picture holds another tile or an older field's. */
  private landUnder(st: Standing, x0: number, y0: number): void {
    const side = LAND_SIDE / LAND_TILE;
    for (let ty = Math.floor(y0 / LAND_TILE); ty * LAND_TILE < y0 + this.size; ty++) {
      for (let tx = Math.floor(x0 / LAND_TILE); tx * LAND_TILE < x0 + this.size; tx++) {
        const sx = tx & (side - 1);
        const sy = ty & (side - 1);
        const slot = sy * side + sx;
        const had = this.tiles.get(slot);
        if (had && had.st === st && had.tx === tx && had.ty === ty) continue;
        landTile(st, tx, ty, this.tile);
        this.send(this.land!, sx * LAND_TILE, sy * LAND_TILE, LAND_TILE, LAND_TILE, this.tile);
        this.sent.tiles++;
        this.tiles.set(slot, { st, tx, ty });
      }
    }
  }

  /**
   * The land a filled box is laid from again. The land's field is made anew whenever a unit of it arrives, nearly always with the same bytes under a box: then the box takes the newest field's
   * tiles, as every other box does (two boxes on two fields would send the same tiles back and forth in every drawing). Where the bytes differ the box keeps a picture of its own.
   */
  private landOf(c: BoxCard<T>): void {
    const now = this.field!;
    if (c.st !== now && c.differs !== now) {
      if (sameLand(c.held!, now, c.x0, c.y0)) {
        c.st = now;
        c.differs = undefined;
      } else c.differs = now;
    }
    if (!c.differs) {
      this.landUnder(now, c.x0, c.y0);
      return;
    }
    if (c.ownSent) return;
    const side = this.size + 4;
    c.own ??= this.picture(side, side);
    const bytes = new Uint8Array(side * side * 4);
    landBytes(c.held!, -(c.x0 & 3), -(c.y0 & 3), side, bytes);
    this.send(c.own, 0, 0, side, side, bytes);
    c.ownSent = true;
  }

  private lay(target: Target, c: BoxCard<T> | undefined, u: BoxUniforms, most: boolean, clear: boolean): void {
    const none = this.shade!;
    this.d.draw(target, [c ? this.stampOf(c.stamp!) : none, this.toward!, c?.colour ?? none, none, c?.differs ? c.own! : this.land!, (c?.hasShare ? c.share : undefined) ?? none, this.her?.t ?? none], u, most, clear);
    this.sent.draws++;
  }

  private uniforms(c: BoxCard<T> | undefined, target: readonly [number, number], rect: readonly number[], box: readonly [number, number], her: readonly number[]): BoxUniforms {
    return {
      uTarget: [target[0], target[1], c?.hasShare ? 1 : 0, 0],
      uRect: rect,
      uBox: [box[0], box[1], c ? 1 : 0, this.size],
      // a picture of the box's own starts at its corner; the pattern's place on the land (the corner's last two bits) is kept
      uLandAt: c?.differs ? [c.x0 & 3, c.y0 & 3, 1, c.off ?? 0] : [c?.x0 ?? 0, c?.y0 ?? 0, c?.st ? 1 : 0, c?.off ?? 0],
      uHerAt: her,
    };
  }

  /** Fills a box's own target (its side the box's) from what `boxTexel` reads. `share` the pieces' shadows' shares and the rows they may lie in. False when nothing was drawn (the context is lost). */
  fill(target: Target, c: BoxCard<T>, p: Pick<BoxInputs, 'stamp' | 'off' | 'lut' | 'water' | 'st' | 'x0' | 'y0'>, share?: Uint8Array, rows?: Rows): boolean {
    if (!this.d.ready()) return false;
    this.common();
    const size = this.size;
    if (c.colour === undefined) c.colour = this.picture(256, COLOUR_ROWS);
    const water = p.water ?? p.lut;
    if (!c.lut || !c.water || !sameTable(c.lut, p.lut) || !sameTable(c.water, water)) {
      this.send(c.colour, 0, 0, 256, COLOUR_ROWS, colourTable(p.lut, water));
      c.lut = p.lut.slice();
      c.water = water.slice();
    }
    c.hasShare = share !== undefined;
    if (share) {
      const now = rows ?? { y0: 0, y1: size };
      if (c.share === undefined) c.share = this.picture(size / 2, size / 2);
      // the rows a share lies in now, and the ones it lay in: two rows of the box to a row of the picture
      const was = c.shareRows ?? { y0: 0, y1: size };
      const y0 = Math.min(now.y0, was.y0) >> 1;
      const y1 = (Math.max(now.y1, was.y1) + 1) >> 1;
      if (y1 > y0) this.send(c.share, 0, y0, size / 2, y1 - y0, share.subarray(y0 * 2 * size, y1 * 2 * size));
      c.shareRows = now;
    }
    c.stamp = p.stamp;
    c.off = p.off ?? 0;
    c.st = p.st;
    c.x0 = p.x0;
    c.y0 = p.y0;
    c.differs = undefined;
    c.ownSent = false;
    if (p.st) {
      this.over(p.st);
      this.landUnder(p.st, p.x0, p.y0);
      c.held = holdLand(c.held, p.st, p.x0, p.y0, size);
    }
    this.lay(target, c, this.uniforms(c, [size, size], [0, 0, size, size], [0, 0], [0, 0, 0, 0]), false, true);
    return true;
  }

  /**
   * Lays shadePatch's texels into the top left of `target` (`w` x `h` texels), empty elsewhere: the shades' rectangle, on it the most of every box, each less the share its light loses there.
   * `boxes` as they were last filled, each with its centre on the shades' grid. Returns the rectangle's place, undefined when nothing was laid.
   */
  patch(target: Target, w: number, h: number, boxes: readonly { card: BoxCard<T>; at: readonly [number, number] }[], shades: readonly Shade[]): { x: number; y: number; w: number; h: number } | undefined {
    if (!this.d.ready()) return undefined;
    const g = herLayers(shades, boxes.length);
    if (!g) return undefined;
    this.common();
    const rows = g.bytes.length / (HER_WIDTH * 4);
    if (!this.her || this.her.h < rows) {
      if (this.her) {
        this.made.splice(this.made.indexOf(this.her.t), 1);
        this.d.drop(this.her.t);
      }
      const high = Math.max(64, 2 ** Math.ceil(Math.log2(rows)));
      this.her = { t: this.picture(HER_WIDTH, high), h: high };
    }
    this.send(this.her.t, 0, 0, HER_WIDTH, rows, g.bytes);
    // black under every shade first: a texel no box reaches is black and not clear, as the processor leaves it
    this.lay(target, undefined, this.uniforms(undefined, [w, h], [0, 0, g.w, g.h], [0, 0], [1, g.w, g.h, 0]), false, true);
    const half = this.size / 2;
    for (const [k, b] of boxes.entries()) {
      if (!b.card.stamp) continue;
      const bx = b.at[0] - half - g.x;
      const by = b.at[1] - half - g.y;
      const x0 = Math.max(0, bx);
      const y0 = Math.max(0, by);
      const x1 = Math.min(g.w, bx + this.size);
      const y1 = Math.min(g.h, by + this.size);
      if (x1 <= x0 || y1 <= y0) continue;
      if (b.card.st) this.landOf(b.card);
      this.lay(target, b.card, this.uniforms(b.card, [w, h], [x0, y0, x1 - x0, y1 - y0], [bx, by], [1, g.w, g.h, g.layer[k] ?? 0]), true, false);
    }
    return { x: g.x, y: g.y, w: g.w, h: g.h };
  }

  destroy(): void {
    this.forget();
  }
}

type Picture = Phaser.Renderer.WebGL.Wrappers.WebGLTextureWrapper;
type Context = Phaser.Renderer.WebGL.DrawingContext;

/** What the boxes ask of the engine's renderer over what pool-gl.ts does (Phaser 4.2.1). */
export interface CardRenderer extends PoolRenderer {
  maxTextures: number;
  glTextureUnits: { bind(t: Picture, unit: number): void };
  glWrapper: PoolRenderer['glWrapper'] & { updateTexturing(state: { texturing: { flipY: boolean; premultiplyAlpha: boolean } }): void };
  createTexture2D(mip: number, min: number, mag: number, wrapT: number, wrapS: number, format: number, pixels: undefined, w: number, h: number, pma: boolean, forceSize: boolean, flipY: boolean): Picture;
  deleteTexture(t: Picture): void;
}

/** The game's own context as the boxes' card; `most` the index of the engine's blend that keeps the most of the two, per channel. Throws when it reads too few pictures at once. */
export function cardOf(renderer: PoolRenderer, most: number): CardDevice<Picture, Context> & { destroy(): void } {
  const r = renderer as CardRenderer;
  if (r.maxTextures < UNITS.length) throw new Error(`only ${r.maxTextures} pictures at once`);
  const { gl } = r;
  const widest = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
  const program = r.createProgram(BOX_VS, BOX_FS);
  UNITS.forEach((name, i) => program.setUniform(name, i));
  const vao = r.createVAO(program, null, []);
  const contexts = new WeakMap<Context, { framebuffer: unknown; w: number; h: number; c: Context }>();
  let first: Picture | undefined;
  return {
    ready: () => !r.contextLost,
    epoch: () => first?.webGLTexture,
    picture: (w, h) => {
      // the card refuses a larger one without a throw, and what reads it would stay empty: thrown here, the processor takes over
      if (Math.max(w, h) > widest) throw new Error(`a picture of ${w} x ${h} is over the card's ${widest}`);
      const t = r.createTexture2D(0, gl.NEAREST, gl.NEAREST, gl.CLAMP_TO_EDGE, gl.CLAMP_TO_EDGE, gl.RGBA, undefined, w, h, false, true, false);
      first ??= t;
      return t;
    },
    send: (t, x, y, w, h, bytes) => {
      r.glTextureUnits.bind(t, 0);
      r.glWrapper.updateTexturing({ texturing: { flipY: false, premultiplyAlpha: false } });
      gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, w, h, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
    },
    drop: (t) => {
      if (t === first) first = undefined;
      r.deleteTexture(t);
    },
    draw: (target, pictures, u, mostOf, clear) => {
      let e = contexts.get(target);
      if (!e || e.framebuffer !== target.framebuffer || e.w !== target.width || e.h !== target.height) {
        const c = target.getClone();
        c.setScissorBox(0, 0, target.width, target.height);
        e = { framebuffer: target.framebuffer, w: target.width, h: target.height, c };
        contexts.set(target, e);
      }
      // 0 is the engine's plain blend (Phaser.BlendModes.NORMAL): over an emptied target it lays the texel as it is
      e.c.setBlendMode(mostOf ? most : 0);
      r.renderNodes.startStandAloneRender();
      if (clear) e.c.clear(gl.COLOR_BUFFER_BIT);
      for (const [name, v] of Object.entries(u)) program.setUniform(name, v as number[]);
      r.drawInstancedArrays(e.c, [...pictures], program, vao, 0, 4, 1);
    },
    destroy: () => {
      const k = r.glVAOWrappers.indexOf(vao);
      if (k >= 0) r.glVAOWrappers.splice(k, 1);
      // as in pool-gl.ts: no vertex array of the engine's is bound when the program goes
      r.glWrapper.updateVAO({ vao: null });
      vao.destroy();
      r.deleteProgram(program);
    },
  };
}
