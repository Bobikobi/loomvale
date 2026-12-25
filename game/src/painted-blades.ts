/**
 * The valley's blades (the owner's pick of 06.12, "grass LIKE", and his note that the trunks round the camp fire float): the world-fixed field of tall clumps and short tufts over the meadow
 * (painted-blades-core.ts has the field, the lean frames and the rule that keeps a blade off what stands in it; the drawings are `valley-v1.grass.png` with `valley-v1.grass.json`, read beside
 * the scene like the woods). This file is the thin Phaser part: it lays the sprites a view needs, leans them with the gust and away from the walker (the ground cover's BEND), shades them where
 * the shadows lie, and keeps them off the figure's feet and what stands in the grass. It also seats the fallen logs with a dark line along their lower edge that fades into the grass, in the shadow's own tint (a log casts
 * nothing, `FLAT_PROPS`, so it stood over the ground).
 */
import * as Phaser from 'phaser';
import { app } from './app';
import { hiddenRows } from './grass-rise';
import { deepAt } from './grass-trial';
import type { CasterCover } from './pool-casters';
import { alphaKnown, maskOfSheet, readsWhole, sheetAlpha } from './sheet-alpha';

import { offTheGround } from './idle-air';
import { familyOf } from './nodedrawing';
import { leanSignalAt, type Wind } from './wind';
import {
  LEAN,
  NE,
  ORIGIN,
  SHORT_CELL,
  SHIFT,
  TALL_CELL,
  blocks,
  cellSpec,
  clipFrame,
  fieldAt,
  HIDE_SHARE,
  faceFloor,
  crossesMark,
  footEdge,
  hash,
  creatureCapH,
  hideShareOf,
  isFoliageColour,
  isWoodColour,
  keepOut,
  lean,
  meets,
  occluderOf,
  pieceRgba,
  anySet,
  flatBounds,
  pieceTops,
  poolsOf,
  restFrame,
  satOf,
  type BladesData,
  type Occluder,
  type Pools,
  type Rgba,
  type Spec,
  type Thing,
} from './painted-blades-core';
import type { Body, PaintedThreads } from './painted-threads';
import { SQUASH } from './ring';

export const BLADES_KEY = 'painted:blades';
const SEAT_KEY = 'painted:log-seat';
/** the bend away from the walker (painted.ts BEND): reach, the time to go over and to come back */
const BEND = { rx: 64, ry: 40, over: 0.07, back: 0.2 } as const;
/** the rule trial's tint: a base so a lit tip is not brighter than the ground it stands on, and the sun's share a shadow takes off a blade; the margin round the view (art px) cells are made in */
const BASE = 0.88;
const SHADE_K = 0.5;
const MARGIN = 96;
/** the seat under a log: under everything that stands, over the ground and its shade */
const SEAT_DEPTH = 0.546;
/** the seat's numbers, in sheet px (art px): the reach of the shade from the log's edge, its strongest alpha at the edge, the curve it falls by, the grey it multiplies in, the empty rows added under the sheet */
const SEAT = { reach: 4.5, alpha: 0.75, curve: 1.5, grey: 0.45, pad: 6 } as const;
/** art px of a face kept clear above the grass's cap, for the cut's own edge */
const FACE_CLEAR = 1;
/**
 * The edge of what the grass hides on a thing (painted-blades-core.ts `footEdge`, STYLE 7 cue 2): per land art column from `x0`, the first hidden row; `high` the highest such row; `cap` the row the
 * mask may not go above (creatures: their body's hidden share). The grass is the meadow's own, fixed in the world: nothing is carried by the body.
 */
export interface GrassEdge {
  x0: number;
  tips: Float32Array;
  high: number;
  cap?: number;
  /** blades of the deep grass cut the feet (painted-threads-core.ts threadEdge) */
  deep?: boolean;
}

export interface BladesLoad {
  data: BladesData;
  sheet: HTMLCanvasElement;
}

/** The blades of a land, or undefined for a land that has none (the file is absent) or when the page asks for the plain land (`noblades`). */
export async function readBlades(base: string, name: string, off = false): Promise<BladesLoad | undefined> {
  if (off) return undefined;
  try {
    const res = await fetch(`${base}/${name}.json`);
    if (!res.ok) return undefined;
    const data = (await res.json()) as BladesData;
    const png = await fetch(`${base}/${name}.png`);
    if (!png.ok) return undefined;
    const bmp = await createImageBitmap(await png.blob());
    const sheet = document.createElement('canvas');
    sheet.width = bmp.width;
    sheet.height = bmp.height;
    sheet.getContext('2d')?.drawImage(bmp, 0, 0);
    bmp.close();
    return { data, sheet };
  } catch {
    return undefined;
  }
}

/** What the engine gives the layer: the land's own reads, each in scene px. */
export interface BladesHost {
  /** whether the meadow's mask holds at a scene px */
  meadow(x: number, y: number): boolean;
  /** how much of the sun a shadow takes at a scene px, 0 (full sun) to 1 */
  shade(x: number, y: number): number;
  /** the wind now */
  wind(): Wind;
  /** the sheet pixel of the eyes of a creature's sheet that looks at the player (a front view), where the kit names one: the face's top, for `faceFloor` */
  headOf?(textureKey: string): readonly [number, number] | undefined;
  /** the other people of the land: the thread grass keeps off what stands behind them */
  people?(): readonly Phaser.GameObjects.Sprite[];
}

type World = Phaser.Scene & {
  noCast: Set<Phaser.GameObjects.GameObject>;
  player: Phaser.GameObjects.Sprite;
  body: { x: number; y: number };
  /** the rings lying on the ground (target-ring.ts), in scene px */
  groundMarks?: readonly { x: number; y: number; wide: number; depth: number }[];
};

interface Blade {
  spec: Spec;
  spr: Phaser.GameObjects.Image;
  /** half width and height of the clump, px */
  bw: number;
  gh: number;
  /** its place in scene px */
  fx: number;
  fy: number;
  push: number;
  shown: number;
  key: string;
  shade: number;
  vis: boolean;
  /** the placed things its drawing meets (by the cell: they are the same objects while a thing stays), the version of the set they were taken from, the clipped textures it owns and the lean frames that needed none */
  hit: Occluder[];
  occV: number;
  own: string[];
  plain: Set<number>;
}

/** What lies on the grass rather than stands in it: the grass reaches up its lower edge by its own height (short 9, tall 16 art px), up to LYING_SHARE of the column's rows (the owner's one rule, 05.12; see occluderOf's `lower`). */
const LYING = /props\/log_(fallen|mossy)$/;
const LYING_SHARE = 0.45;
/** the blades stood along a lying thing's lower edge: a foot every LOG_STEP art px of its length, a hair of depth over the thing */
const LOG_STEP = 9;
/** a lying thing thinner than this (rows in a column, art px) gets no blades: the tuft would bury it */
const LOG_MIN = 14;
const GRASS_H = { tall: 16, short: 9 } as const;
/** What stands in the grass (a bush, a tree, a rock, a post): the grass hides its foot by its own height, up to PROP_SHARE of the thing's drawn height (a small bush is not buried). Kinds that are a building or a made place are left as they were. */
const STANDS_KIND = new Set(['bush', 'oak', 'pine', 'rock', 'snag']);
const STANDS_KIT = /^core\/base-kit:props\/(sign|sign_hanging|sign_town|standing_stone|broken_statue|lantern_post(?:_stone(?:_[bc])?)?|dead_tree)$/;
export const PROP_SHARE = 0.4;

/** Whether tall grass grows at a scene px: a tall patch of the field, or a deep one (a trial). */
const isTall = (ax: number, ay: number): boolean => deepAt(ax, ay) || fieldAt(ax + ORIGIN, ay + ORIGIN) >= NE;

/** The grass's own height at a scene px: the tall clump's where the field is tall, the tuft's elsewhere. */
function grassHeightAt(ax: number, ay: number): number {
  return isTall(ax, ay) ? GRASS_H.tall : GRASS_H.short;
}

/** What is placed on the ground: the kit's props and items and the plate's own objects and trees. A blade never covers one above its foot band (painted-blades-core.ts `occluderOf`). */
const PLACED = /^(core\/base-kit:(props\/(?!fog|grass)|items\/)|painted:(objects|wind)@)/;
const CREATURES = /creatures\/(sparrow|crow|hare|roe|wolf)/;
/** how many creatures near the walker are cut by the grass at once */
const SKIRTED = 8;

export class PaintedBlades {
  private world?: World;
  private sheet?: Rgba;
  private pools?: Pools;
  private readonly cells = new Map<string, Blade | null>();
  private readonly live: Blade[] = [];
  private readonly frames = new Map<string, Rgba>();
  private readonly geomOf = new Map<string, { y0: number; y1: number; l: number; r: number; wl: number; wr: number; face?: number }>();
  private readonly seats = new Map<Phaser.GameObjects.Image | Phaser.GameObjects.Sprite, Phaser.GameObjects.Image>();
  private readonly woodOf = new Map<string, boolean>();
  /** the lower edge of each lying thing, per column (scene art px: the foot row), and the blades stood along it */
  private readonly edgeOf = new WeakMap<object, { sig: string; feet: [number, number, number][] }>();
  private readonly logBlades = new Map<Phaser.GameObjects.Image | Phaser.GameObjects.Sprite, { feet: [number, number, number][]; blades: Blade[] }>();
  /** the creatures standing on the grass near the walker (nearest first, at most SKIRTED): each has an edge for its mask (see creatureEdges) */
  private tracked: Phaser.GameObjects.Sprite[] = [];
  /** every creature round the walker, on the grass or not: no field blade may bury one */
  private creatures: Phaser.GameObjects.Sprite[] = [];
  private readonly skirts = new Map<Phaser.GameObjects.Sprite, GrassEdge | undefined>();
  /** this frame's cost of the creatures' edges, ms (a rig reads it: the GPU's share cannot be read) */
  readonly cost = { frames: 0, ms: 0, max: 0 };
  /** whether the rule is on (the stills switch it to compare) */
  rule = true;
  /** the edge of what the grass hides on the walker, read by the footing pass; undefined on a bare foot or with the rule off */
  edge: GrassEdge | undefined;
  private readonly topsOf = new Map<number, Int16Array>();
  /** the flower clumps drawn into the plate's ground, and the placed things in view with the version of the set */
  private keeps: Occluder[] = [];
  private occ: Occluder[] = [];
  private occSig = '';
  private occV = 0;
  private readonly occOf = new WeakMap<object, { sig: string; occ: Occluder | null }>();
  private readonly alphaOf = new Map<string, { w: number; h: number; d: Uint8Array; sat?: Int32Array } | null>();
  /** the rectangle `placed` asks each sprite's bounds into, one for all */
  private readonly box = new Phaser.Geom.Rectangle();
  private thingsAt = -1e9;
  private range = '';
  private tint = 0xffffff;
  private on = true;
  /** the walker's foot has been bare (on a path) for this many frames, and is on grass for this many */
  private run = 0;
  private stable: boolean | undefined;
  private shadeAt = -1e9;
  private lastTime = -1;

  /** the thread grass (painted-threads.ts), which grows the meadow and the logs' tufts in the blades' place; the blades keep the seats under the logs and the cuts at the feet */
  private threads?: PaintedThreads;
  private sown = false;
  private readonly logFeet = new Map<Phaser.GameObjects.Image | Phaser.GameObjects.Sprite, [number, number, number][]>();

  constructor(private readonly load: BladesLoad, private readonly art: number, private readonly host: BladesHost) {}

  /** Grow the meadow with threads from now on; false (and the blades stay) where the renderer cannot. */
  sow(threads: PaintedThreads): boolean {
    if (!this.world) return false;
    try {
      if (!threads.build(this.world, this.x, this.y)) return false;
    } catch (e) {
      console.warn(`painted: the thread grass did not start (${String(e)})`);
      return false;
    }
    this.threads = threads;
    this.grow(true);
    return true;
  }

  /** Threads or blades (the stills and a measure switch to compare). */
  grow(threads: boolean): void {
    if (!this.threads) return;
    this.sown = threads;
    this.threads.show(threads);
    this.refresh();
  }

  /** The sprouts' sheet, once the scene exists. (x, y) is the land's origin in world px. */
  build(world: World, x: number, y: number): void {
    // the origin may move: no kept footing answer is for this ground
    this.meadowV++;
    this.world = world;
    this.x = x;
    this.y = y;
    const { sheet, data } = this.load;
    const ctx = sheet.getContext('2d');
    if (!ctx) return;
    this.sheet = { w: sheet.width, h: sheet.height, data: ctx.getImageData(0, 0, sheet.width, sheet.height).data };
    this.pools = poolsOf(data.pieces);
    this.keeps = (data.keep ?? []).map((e) => keepOut(e)).filter((o): o is Occluder => !!o);
    this.occ = this.keeps;
  }

  private x = 0;
  private y = 0;

  /** The meadow's mask or a shadow arrived: the cells made so far are made again. */
  refresh(): void {
    this.meadowV++;
    for (const b of this.live) this.drop(b);
    this.live.length = 0;
    this.cells.clear();
    this.range = '';
    // the threads keep their chunks: each is made only once its ground and its mask are both in
    // the tufts along the logs read the meadow's mask too: made again at the next look
    for (const set of this.logBlades.values()) for (const b of set.blades) this.drop(b);
    this.logBlades.clear();
  }

  /** The hour's shadow colour and whether the sun is up: the seats under the logs take it. */
  light(tint: number, visible: boolean): void {
    this.tint = tint;
    this.on = visible;
    for (const s of this.seats.values()) s.setTint(tint).setVisible(visible);
  }

  /**
   * A fallen log's seat: the log's own lower edge drawn again, one px of the sheet at a time, as a dark line that fades into the grass (SEAT: darkest at the edge, gone in a few px), multiplied in the
   * hour's shadow tint under the log. Baked once per drawing from its alpha; it follows a tilted log's edge where the old round ellipse stood under its middle only, and stopped short of the sheet's
   * empty rows (the log floated, owner 07.12). True when the shade's picture was baked now; without `mayBake` a thing whose picture is not there yet waits.
   */
  seat(o: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite, under?: { from: number; open: readonly number[] }, mayBake = true): boolean {
    const world = this.world;
    if (!world) return false;
    const f = o.frame;
    let m = this.maskOf(f);
    if (!m || this.seats.has(o)) return false;
    // a standing tree: only its root band casts the line (the crown's underside gets none) and only the band is baked, so the clear rows over it are never blended; the shade lies under its faded base px too
    const from = under?.from ?? 0;
    const whole = m.h;
    if (under) {
      const d = m.d.slice(from * m.w);
      for (const i of under.open) if (i >= from * m.w) d[i - from * m.w] = 0;
      m = { w: m.w, h: m.h - from, d };
    }
    const key = `${SEAT_KEY}:${f.texture.key}|${f.name}`;
    const fresh = !world.textures.exists(key);
    if (fresh && !mayBake) return false;
    if (fresh) this.makeSeat(world, key, m);
    const h = m.h + SEAT.pad;
    const im = world.add.image(o.x, o.y, key).setOrigin(o.originX, (o.originY * whole - from) / h).setScale(o.scaleX, o.scaleY).setFlipX(o.flipX).setRotation(o.rotation).setDepth(SEAT_DEPTH).setBlendMode(Phaser.BlendModes.MULTIPLY).setTint(this.tint).setVisible(this.on);
    // a tree's seat shows only while the tree stands in that drawing: a stump after the axe casts none
    im.setData('of', f.texture.key);
    world.noCast.add(im);
    this.seats.set(o, im);
    return fresh;
  }

  /** Whether a thing has its shade. */
  seated(o: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite): boolean {
    return this.seats.has(o);
  }

  /** Whether a placed sprite stands in the grass and gets the grass's own height as its foot band: a plate bush, tree, rock or snag, or a kit prop (not a log, which lies). */
  private stands(a: Phaser.GameObjects.Sprite | Phaser.GameObjects.Image): boolean {
    const tk = a.texture.key;
    const kit = familyOf(app.bundle, tk);
    if (STANDS_KIT.test(kit)) return !LYING.test(kit);
    if (!/^painted:(objects|wind)/.test(tk)) return false;
    return STANDS_KIND.has(a.getData('kind') as string) && !this.lying(a);
  }

  /** Whether a placed thing lies on the ground like a log: a kit log, or one of the painting's pieces drawn in dead wood's brown (a stone or a snag in the painting is kind 'rock' or 'snag'). Read once per drawing. */
  private lying(a: Phaser.GameObjects.Sprite | Phaser.GameObjects.Image): boolean {
    const tk = a.texture.key;
    if (LYING.test(familyOf(app.bundle, tk))) return true;
    if (!/^painted:(objects|wind)/.test(tk)) return false;
    const kind = a.getData('kind') as string | undefined;
    if (kind !== 'rock' && kind !== 'snag') return false;
    const f = a.frame;
    const id = `${tk}|${f.name}`;
    const had = this.woodOf.get(id);
    if (had !== undefined) return had;
    let wood = false;
    const img = f.source.image as CanvasImageSource | undefined;
    if (img && f.cutWidth >= 8) {
      const c = document.createElement('canvas');
      c.width = f.cutWidth;
      c.height = f.cutHeight;
      const x = c.getContext('2d', { willReadFrequently: true });
      if (x) {
        x.drawImage(img, f.cutX, f.cutY, f.cutWidth, f.cutHeight, 0, 0, f.cutWidth, f.cutHeight);
        const d = x.getImageData(0, 0, c.width, c.height).data;
        let r = 0;
        let g = 0;
        let b = 0;
        let n = 0;
        for (let q = 0; q < d.length; q += 4) {
          if ((d[q + 3] ?? 0) < 200) continue;
          r += d[q]!;
          g += d[q + 1]!;
          b += d[q + 2]!;
          n++;
        }
        wood = n > 0 && isWoodColour(r / n, g / n, b / n);
      }
    }
    this.woodOf.set(id, wood);
    return wood;
  }

  private makeSeat(world: World, key: string, m: { w: number; h: number; d: Uint8Array }): void {
    const w = m.w;
    const h = m.h + SEAT.pad;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const x = c.getContext('2d')!;
    const id = x.createImageData(w, h);
    const g = Math.round(255 * SEAT.grey);
    const r = Math.ceil(SEAT.reach);
    for (let y = 0; y < h; y++) {
      for (let px = 0; px < w; px++) {
        if (y < m.h && m.d[y * w + px]) continue;
        // the distance to the nearest drawn px of the log level with it or above it (the grass is shaded where the log stands over it, not where it is behind)
        let best: number = SEAT.reach;
        for (let dy = 0; dy <= r; dy++) {
          const sy = y - dy;
          if (sy < 0 || sy >= m.h) continue;
          for (let dx = -r; dx <= r; dx++) {
            const sx = px + dx;
            if (sx < 0 || sx >= w || !m.d[sy * w + sx]) continue;
            const d = Math.hypot(dx, dy);
            if (d < best) best = d;
          }
        }
        if (best >= SEAT.reach) continue;
        const a = SEAT.alpha * Math.pow(1 - best / SEAT.reach, SEAT.curve);
        const q = (y * w + px) * 4;
        id.data[q] = g;
        id.data[q + 1] = g;
        id.data[q + 2] = g;
        id.data[q + 3] = Math.round(255 * a);
      }
    }
    x.putImageData(id, 0, 0);
    world.textures.addCanvas(key, c)?.setFilter(Phaser.Textures.FilterMode.NEAREST);
  }

  /** One lean frame of a drawing, pixels. */
  private leanOf(piece: number, k: number): Rgba {
    let base = this.frames.get(String(piece));
    if (!base) {
      base = pieceRgba(this.sheet!, this.pools!.pieces[piece]!);
      this.frames.set(String(piece), base);
    }
    return lean(base, k);
  }

  private canvasTex(key: string, f: Rgba): void {
    const canvas = document.createElement('canvas');
    canvas.width = f.w;
    canvas.height = f.h;
    const ctx = canvas.getContext('2d')!;
    const id = ctx.createImageData(f.w, f.h);
    id.data.set(f.data);
    ctx.putImageData(id, 0, 0);
    this.world!.textures.addCanvas(key, canvas)?.setFilter(Phaser.Textures.FilterMode.NEAREST);
  }

  /** The texture of one lean frame of a drawing, made once (there are seven drawings and five frames). */
  private tex(piece: number, k: number): string {
    const key = `${BLADES_KEY}:${piece}:${k}`;
    if (!this.world!.textures.exists(key)) this.canvasTex(key, this.leanOf(piece, k));
    return key;
  }

  /** The texture a blade shows at lean k: the shared one, or its own with the px a placed thing stands in cleared (a blade reaches a thing's foot band and no higher). */
  private bladeTex(b: Blade, k: number): string {
    const kk = b.spec.flip ? -k : k;
    const norm = this.tex(b.spec.piece, kk);
    if (!b.hit.length || b.plain.has(kk)) return norm;
    const key = `${norm}:c${b.spec.kind}${b.spec.cx}:${b.spec.cy}`;
    if (b.own.includes(key)) return key;
    const f = this.leanOf(b.spec.piece, kk);
    const c = clipFrame(f, b.fx - f.w / 2, b.fy - f.h, b.spec.flip, b.hit);
    if (!c) {
      b.plain.add(kk);
      return norm;
    }
    this.canvasTex(key, c);
    b.own.push(key);
    return key;
  }

  /** The placed things a blade's drawing meets now; its own textures are made again when they changed. */
  private reclip(b: Blade): void {
    b.occV = this.occV;
    const p = this.pools!.pieces[b.spec.piece]!;
    const left = b.fx - (p.w + 2 * SHIFT) / 2;
    const top = b.fy - p.h;
    const hit = this.occ.filter((o) => meets(o, left, top, left + p.w + 2 * SHIFT, top + p.h));
    if (hit.length === b.hit.length && hit.every((o, i) => o === b.hit[i])) return;
    b.hit = hit;
    b.plain.clear();
    b.shown = 99;
    this.disown(b);
  }

  private disown(b: Blade): void {
    const norm = b.spr.texture?.key ?? '';
    if (b.own.length && b.own.includes(norm)) b.spr.setTexture(this.tex(b.spec.piece, 0));
    for (const key of b.own) this.world!.textures.remove(key);
    b.own.length = 0;
  }

  private drop(b: Blade): void {
    b.spr.destroy();
    for (const key of b.own) this.world?.textures.remove(key);
    b.own.length = 0;
  }

  private make(spec: Spec): Blade {
    const world = this.world!;
    const p = this.pools!.pieces[spec.piece]!;
    const key = this.tex(spec.piece, 0);
    const spr = world.add.image(this.x + spec.ax / this.art, this.y + spec.ay / this.art, key).setOrigin(0.5, 1).setScale(1 / this.art).setFlipX(spec.flip).setLighting(true);
    spr.name = 'blade';
    world.noCast.add(spr);
    const shade = this.host.shade(spec.ax, spec.ay);
    const v = Math.round(255 * BASE * (1 - SHADE_K * Math.max(0, shade)));
    spr.setTint((v << 16) | (v << 8) | v);
    return { spec, spr, bw: (p.w + 1) / 2 + SHIFT / 2, gh: p.h, fx: spec.ax, fy: spec.ay, push: 0, shown: 0, key, shade, vis: true, hit: [], occV: -1, own: [], plain: new Set() };
  }

  /** The cells the view needs, made when the view moves to another cell and not each frame. */
  private manage(): void {
    const world = this.world!;
    const v = world.cameras.main.worldView;
    const ox = this.x;
    const oy = this.y;
    const x0 = (v.x - ox) * this.art - MARGIN + ORIGIN;
    const x1 = (v.x + v.width - ox) * this.art + MARGIN + ORIGIN;
    const y0 = (v.y - oy) * this.art - MARGIN + ORIGIN;
    const y1 = (v.y + v.height - oy) * this.art + MARGIN + ORIGIN;
    const grids = [['T', TALL_CELL.w, TALL_CELL.h], ['S', SHORT_CELL.w, SHORT_CELL.h]] as const;
    const range = grids.map(([, gw, gh]) => `${Math.floor(x0 / gw)},${Math.floor(x1 / gw)},${Math.floor(y0 / gh)},${Math.floor(y1 / gh)}`).join('|');
    if (range === this.range) return;
    this.range = range;
    const want = new Set<string>();
    for (const [kind, gw, gh] of grids) {
      for (let cy = Math.floor(y0 / gh) - 1; cy <= Math.floor(y1 / gh) + 1; cy++) {
        for (let cx = Math.floor(x0 / gw) - 1; cx <= Math.floor(x1 / gw) + 1; cx++) {
          const k = `${kind}${cx}:${cy}`;
          want.add(k);
          if (this.cells.has(k)) continue;
          const spec = cellSpec(this.pools!, kind, cx, cy, (x, y) => this.host.meadow(x, y));
          this.cells.set(k, spec ? this.make(spec) : null);
        }
      }
    }
    for (const [k, b] of this.cells) {
      if (want.has(k)) continue;
      if (b) this.drop(b);
      this.cells.delete(k);
    }
    this.live.length = 0;
    for (const b of this.cells.values()) if (b) this.live.push(b);
  }

  private readonly thingOfSprite = new WeakMap<object, Thing>();

  /**
   * A frame's pixels, of which only the alpha is asked. A read of one frame costs what a read of its whole sheet costs (sheet-alpha.ts): about 3 ms a frame in the first seconds
   * of a game, 330 of them. So the sheet is read once, shared with the shadow pass, and the frame is cut from it. A sheet too large for that is read by the frame, as before.
   */
  private pixelsOfFrame(img: CanvasImageSource, f: Phaser.Textures.Frame): Uint8ClampedArray | undefined {
    const [w, h] = [f.cutWidth, f.cutHeight];
    const sheet = readsWhole(img) ? sheetAlpha(img) : null;
    if (sheet && f.cutX >= 0 && f.cutY >= 0 && f.cutX + w <= sheet.w && f.cutY + h <= sheet.h) {
      const out = new Uint8ClampedArray(w * h * 4);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[(y * w + x) * 4 + 3] = sheet.alpha[(f.cutY + y) * sheet.w + f.cutX + x]!;
      return out;
    }
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const x = c.getContext('2d', { willReadFrequently: true });
    if (!x) return undefined;
    x.drawImage(img, f.cutX, f.cutY, w, h, 0, 0, w, h);
    return x.getImageData(0, 0, w, h).data;
  }

  /** A sprite's feet and height in scene px, by the alpha of its frame (the last twelve rows give the feet's width), the way the trial measured it. */
  private thingOf(a: Phaser.GameObjects.Sprite | Phaser.GameObjects.Image): Thing | undefined {
    const f = a.frame;
    const img = f.source.image as CanvasImageSource | undefined;
    if (!img) return undefined;
    const key = `${a.texture.key}|${f.name}`;
    let m = this.geomOf.get(key);
    if (!m) {
      const c = { width: f.cutWidth, height: f.cutHeight };
      const d = this.pixelsOfFrame(img, f);
      if (!d) return undefined;
      let y0 = 1e9;
      let y1 = -1;
      // the whole drawing's sides (the head and tail reach past the feet)
      let wl = 1e9;
      let wr = -1;
      for (let q = 3; q < d.length; q += 4) {
        if ((d[q] ?? 0) > 128) {
          const yy = Math.floor(q / 4 / c.width);
          wl = Math.min(wl, (q >> 2) % c.width);
          wr = Math.max(wr, (q >> 2) % c.width);
          y0 = Math.min(y0, yy);
          y1 = Math.max(y1, yy);
        }
      }
      let l = 1e9;
      let r = -1;
      for (let yy = Math.max(0, y1 - 11); yy <= y1; yy++) {
        for (let xx = 0; xx < c.width; xx++) {
          if ((d[(yy * c.width + xx) * 4 + 3] ?? 0) > 128) {
            l = Math.min(l, xx);
            r = Math.max(r, xx);
          }
        }
      }
      const head = this.host.headOf?.(a.texture.key);
      m = { y0, y1, l, r, wl, wr, ...(head && y1 >= 0 ? { face: y1 - faceFloor(d, c.width, c.height, head[0], head[1]) } : {}) };
      this.geomOf.set(key, m);
    }
    if (m.y1 < 0) return undefined;
    let l = m.l;
    let r = m.r;
    let wl = m.wl;
    let wr = m.wr;
    if (a.flipX) {
      l = f.cutWidth - 1 - m.r;
      r = f.cutWidth - 1 - m.l;
      wl = f.cutWidth - 1 - m.wr;
      wr = f.cutWidth - 1 - m.wl;
    }
    const left = a.x - a.originX * a.displayWidth;
    const top = a.y - a.originY * a.displayHeight;
    const s = Math.abs(a.scaleX);
    // one record per sprite, written over each look (a look is used before the next one of the same sprite is asked for)
    let t = this.thingOfSprite.get(a);
    if (!t) {
      t = { ax: 0, ay: 0, hw: 0, h: 0, on: true, body: { ax: 0, hw: 0 } };
      this.thingOfSprite.set(a, t);
    }
    t.ax = (left + ((l + r + 1) / 2) * s - this.x) * this.art;
    t.ay = (top + (m.y1 + 1) * Math.abs(a.scaleY) - this.y) * this.art;
    t.hw = (r - l + 1) * s * (this.art / 2);
    t.h = (m.y1 - m.y0 + 1) * s * this.art;
    t.on = true;
    const body = t.body!;
    body.ax = (left + ((wl + wr + 1) / 2) * s - this.x) * this.art;
    body.hw = (wr - wl + 1) * s * (this.art / 2);
    if (m.face !== undefined) t.faceH = m.face * Math.abs(a.scaleY) * this.art;
    else delete t.faceH;
    return t;
  }

  /** the answer of `footing` for a sprite that has not moved, kept while the meadow's mask stands as it was (`meadowV`) */
  private footOf = new WeakMap<object, { ax: number; ay: number; hw: number; v: number; on: boolean }>();
  private meadowV = 0;

  /** Whether three of the five places under a thing's feet are meadow. No lists made; the last places are not asked once three are in or three are out (the answer is the same). */
  private footing(t: Thing, of?: object): boolean {
    const had = of && this.footOf.get(of);
    if (had && had.v === this.meadowV && had.ax === t.ax && had.ay === t.ay && had.hw === t.hw) return had.on;
    const host = this.host;
    const half = t.hw / 2;
    let yes = 0;
    let no = 0;
    for (let k = 0; k < 5 && yes < 3 && no < 3; k++) {
      const x = k === 0 ? t.ax - half : k === 1 ? t.ax + half : t.ax;
      const y = k === 3 ? t.ay - 3 : k === 4 ? t.ay + 2 : t.ay;
      if (host.meadow(x, y)) yes++;
      else no++;
    }
    const on = yes >= 3;
    if (of) this.footOf.set(of, { ax: t.ax, ay: t.ay, hw: t.hw, v: this.meadowV, on });
    return on;
  }

  private rgbaOf = new Map<string, Uint8ClampedArray | null>();

  /** A frame's pixels (RGBA, the frame's cut size), read once per frame. */
  private pixelsOf(f: Phaser.Textures.Frame): Uint8ClampedArray | null {
    const key = `${f.texture.key}|${f.name}`;
    const had = this.rgbaOf.get(key);
    if (had !== undefined) return had;
    const img = f.source.image as CanvasImageSource | undefined;
    let out: Uint8ClampedArray | null = null;
    if (img) {
      const c = document.createElement('canvas');
      c.width = f.cutWidth;
      c.height = f.cutHeight;
      const x = c.getContext('2d', { willReadFrequently: true });
      if (x) {
        x.drawImage(img, f.cutX, f.cutY, f.cutWidth, f.cutHeight, 0, 0, f.cutWidth, f.cutHeight);
        out = x.getImageData(0, 0, c.width, c.height).data;
      }
    }
    this.rgbaOf.set(key, out);
    return out;
  }

  /** A frame's alpha as a mask (alpha over 16: a faint rim px is drawn too), read once per frame. */
  maskOf(f: Phaser.Textures.Frame): { w: number; h: number; d: Uint8Array } | null {
    const img = f.source.image as CanvasImageSource | undefined;
    const key = `${f.texture.key}|${f.name}`;
    const had = this.alphaOf.get(key);
    if (had !== undefined) return had;
    let out: { w: number; h: number; d: Uint8Array } | null = null;
    // a sheet another pass has read already (sheet-alpha.ts) costs no read of its own
    const sheet = img && alphaKnown(img) ? sheetAlpha(img) : null;
    const cut = sheet && maskOfSheet(sheet, f.cutX, f.cutY, f.cutWidth, f.cutHeight, 16);
    if (cut) {
      out = { w: f.cutWidth, h: f.cutHeight, d: cut };
      this.alphaOf.set(key, out);
      return out;
    }
    const c = document.createElement('canvas');
    c.width = f.cutWidth;
    c.height = f.cutHeight;
    const x = img ? c.getContext('2d', { willReadFrequently: true }) : null;
    if (x && img) {
      x.drawImage(img, f.cutX, f.cutY, f.cutWidth, f.cutHeight, 0, 0, f.cutWidth, f.cutHeight);
      const px = x.getImageData(0, 0, c.width, c.height).data;
      const d = new Uint8Array(c.width * c.height);
      for (let q = 0; q < d.length; q++) d[q] = (px[q * 4 + 3] ?? 0) > 16 ? 1 : 0;
      out = { w: c.width, h: c.height, d };
    }
    this.alphaOf.set(key, out);
    return out;
  }

  /** A placed sprite's silhouette above its foot band in scene px, kept while the sprite stands as it did (a swaying tree is read at its first frame). */
  private placedOf(a: Phaser.GameObjects.Sprite | Phaser.GameObjects.Image): Occluder | null {
    let f = a.frame;
    const rest = restFrame(String(f.name));
    if (rest && a.texture.has(rest)) f = a.texture.get(rest);
    const sx = Math.abs(a.scaleX);
    const sy = Math.abs(a.scaleY);
    const sw = f.cutWidth * sx * this.art;
    const sh = f.cutHeight * sy * this.art;
    const left = (a.x - a.originX * f.cutWidth * sx - this.x) * this.art;
    const top = (a.y - a.originY * f.cutHeight * sy - this.y) * this.art;
    const sig = `${a.texture.key}|${f.name}|${Math.round(left * 2)},${Math.round(top * 2)}|${Math.round(sw * 2)}|${a.flipX}|${this.rule}`;
    const had = this.occOf.get(a);
    if (had?.sig === sig) return had.occ;
    const m = this.maskOf(f);
    let occ: Occluder | null = null;
    const gx = Math.floor(left) - 1;
    const gy = Math.floor(top) - 1;
    const gw = Math.ceil(left + sw) + 1 - gx;
    const gh = Math.ceil(top + sh) + 1 - gy;
    if (m && gw > 0 && gh > 0 && gw * gh < 400000) {
      // a scene px is the thing's where any part of it, or of the scene px round it, is (the screen draws three times finer and a sprite stands between its px, so a blade's edge px never lands on the thing's rim)
      const lying = this.rule && this.lying(a);
      const stands = this.rule && !lying && this.stands(a);
      const feet: [number, number, number][] = [];
      const sat = satOf(m);
      occ = occluderOf(gx, gy, gw, gh, (i, j) => {
        // the 81 samples of the cell all lie in one rectangle of the mask: where it holds no set px (most cells round the thing) none of them can hit
        let u0 = Math.floor(((gx + i + (-3 + 0.5) / 3 - left) / sw) * m.w);
        let u1 = Math.floor(((gx + i + (5 + 0.5) / 3 - left) / sw) * m.w);
        if (a.flipX) [u0, u1] = [m.w - 1 - u1, m.w - 1 - u0];
        const v0 = Math.floor(((gy + j + (-3 + 0.5) / 3 - top) / sh) * m.h);
        const v1 = Math.floor(((gy + j + (5 + 0.5) / 3 - top) / sh) * m.h);
        if (!anySet(sat, m.w, m.h, u0, v0, u1, v1)) return false;
        for (let sj = -3; sj <= 5; sj++) for (let si = -3; si <= 5; si++) {
          let u = Math.floor(((gx + i + (si + 0.5) / 3 - left) / sw) * m.w);
          const v = Math.floor(((gy + j + (sj + 0.5) / 3 - top) / sh) * m.h);
          if (u < 0 || v < 0 || u >= m.w || v >= m.h) continue;
          if (a.flipX) u = m.w - 1 - u;
          if (m.d[v * m.w + u] === 1) return true;
        }
        return false;
      }, lying ? (i, bottom, span) => {
        feet.push([gx + i, gy + bottom + 1, span]);
        return Math.min(grassHeightAt(gx + i, gy + bottom), Math.floor(span * LYING_SHARE));
      } : undefined, stands ? (l: number, r: number, bottom: number, span: number) => {
        // the grass's own height where the foot is wholly on meadow; a foot that is partly on stone or path is not this lane's (the flat band stays) and is listed
        const y = gy + bottom + 1;
        const on = [l, Math.floor((l + r) / 2), r].map((c) => this.host.meadow(gx + c, y));
        if (on.some((v) => !v)) {
          if (on.some((v) => v)) this.straddle.add(a.texture.key);
          return -1;
        }
        return Math.min(grassHeightAt(gx + Math.floor((l + r) / 2), gy + bottom), span * PROP_SHARE);
      } : undefined, stands ? (i: number, bottom: number) => {
        // only where the thing's base is not foliage: a bush or a crown reaching the ground has no foot to hide, and blades over its leaves read as noise
        const px = this.pixelsOf(f);
        if (!px || !m) return true;
        const cx = gx + i + 0.5;
        let u = Math.min(m.w - 1, Math.max(0, Math.floor(((cx - left) / sw) * m.w)));
        if (a.flipX) u = m.w - 1 - u;
        let v = Math.min(m.h - 1, Math.max(0, Math.floor(((gy + bottom + 0.5 - top) / sh) * m.h)));
        while (v > 0 && (px[(v * m.w + u) * 4 + 3] ?? 0) < 128) v--;
        const q = (v * m.w + u) * 4;
        return !isFoliageColour(px[q] ?? 0, px[q + 1] ?? 0, px[q + 2] ?? 0);
      } : undefined);
      if (lying) this.edgeOf.set(a, { sig, feet });
    }
    this.occOf.set(a, { sig: occ ? sig : `${sig}!`, occ });
    return occ;
  }

  /** The placed things in and round the view as occluders; the set's version moves when it changes. */
  private placed(): void {
    const world = this.world!;
    const v = world.cameras.main.worldView;
    const pad = MARGIN / this.art;
    const out: Occluder[] = [...this.keeps];
    for (const a of world.children.list as Phaser.GameObjects.Sprite[]) {
      const key = a.texture?.key;
      // a row of a piece drawn row by row ('rectOf', painted-stand-draw.ts) is no thing that stands: its own sprite is listed, whole
      if (!key || !a.visible || a.alpha < 0.02 || !PLACED.test(familyOf(app.bundle, key)) || (key.includes('items/') && a.depth > 10) || a.data?.get('rectOf')) continue;
      const b = this.box;
      if (!flatBounds(a, b)) a.getBounds(b);
      if (b.right < v.x - pad || b.x > v.right + pad || b.bottom < v.y - pad || b.y > v.bottom + pad) continue;
      const o = this.placedOf(a);
      if (o) out.push(o);
      if (this.lying(a)) {
        if (!this.seats.has(a)) this.seat(a);
        this.stand_log(a);
        const e = this.edgeOf.get(a);
        if (e) this.logFeet.set(a, e.feet);
      }
    }
    for (const [a, im] of this.seats) {
      if (a.active) {
        im.setVisible(this.on && a.visible && a.alpha > 0.02 && a.texture.key === im.getData('of'));
        continue;
      }
      im.destroy();
      this.seats.delete(a);
    }
    for (const [a, set] of this.logBlades) {
      if (a.active) continue;
      for (const b of set.blades) this.drop(b);
      this.logBlades.delete(a);
    }
    const same = out.length === this.occ.length && out.every((o, i) => o === this.occ[i]);
    if (same) return;
    this.occ = out;
    this.occV++;
  }

  /** The blades along a lying thing's lower edge (a log): a foot every LOG_STEP columns of its length, each the drawing the field gives there, drawn a hair over the thing so the grass stands over its lower edge. Made once for an edge. */
  private stand_log(a: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite): void {
    const e = this.edgeOf.get(a);
    if (!e || this.sown) return;
    const had = this.logBlades.get(a);
    if (had?.feet === e.feet) return;
    if (had) for (const b of had.blades) this.drop(b);
    const blades: Blade[] = [];
    // one offset for the whole log, so the tufts stand at an even step along its edge
    const offset = e.feet.length ? Math.floor(hash(e.feet[0]![0], e.feet[0]![1], 91) * LOG_STEP) : 0;
    e.feet.forEach(([fx, fy, span], k) => {
      if (span < LOG_MIN) return;
      if (k % LOG_STEP !== offset) return;
      const jx = fx + (hash(fx, fy, 92) - 0.5) * 2;
      if (!this.host.meadow(jx, fy)) return;
      // a log lies, it does not stand: the short tuft along its edge whatever the field, so the grass never covers more of it than the tuft's height
      const pc = { piece: this.pools!.short[0]!, tall: false, edge: false };
      const spec: Spec = { kind: 'T', cx: 1e6 + fx, cy: fy, ax: jx, ay: fy, tall: pc.tall, edge: pc.edge, piece: pc.piece, flip: hash(fx, fy, 93) < 0.5, tie: hash(fx, fy, 94) * 0.001 };
      const b = this.make(spec);
      b.spr.setDepth(a.depth + 0.002 + spec.tie);
      blades.push(b);
    });
    this.logBlades.set(a, { feet: e.feet, blades });
  }

  /** What stands in the grass besides the walker: the creatures, looked up twice a second; the placed things are looked up with them. */
  private stand(now: number): void {
    if (now - this.thingsAt < 500) return;
    this.thingsAt = now;
    const world = this.world!;
    const near = this.fig?.ax ?? 0;
    const nearY = this.fig?.ay ?? 0;
    this.placed();
    const near_: [number, Phaser.GameObjects.Sprite][] = [];
    const all: Phaser.GameObjects.Sprite[] = [];
    for (const a of world.children.list as Phaser.GameObjects.Sprite[]) {
      const key = a.texture?.key;
      if (!key || key.startsWith('cast:') || !a.visible || !CREATURES.test(key)) continue;
      if (Math.abs((a.x - this.x) * this.art - near) > 1200) continue;
      const t = this.thingOf(a);
      if (!t) continue;
      all.push(a);
      t.on = this.footing(t, a);
      if (t.on) near_.push([Math.hypot(t.ax - near, t.ay - nearY), a]);
    }
    this.creatures = all;
    // the nearest few stand in the grass and are cut by it; the rest are left as they were
    this.tracked = near_.sort((u, v) => u[0] - v[0]).slice(0, SKIRTED).map((u) => u[1]);
    for (const a of this.skirts.keys()) if (!a.active || !this.tracked.includes(a)) this.skirts.delete(a);
  }

  /** The keys of placed things whose foot is partly on meadow and partly not, left on the flat band (a measure reads it). */
  readonly straddle = new Set<string>();

  private fig?: Thing;

  /** The walker's feet: bare at once on a path, on grass again only after four frames in a row (a foot on a road's edge does not flicker the front blades). */
  private figure(step: boolean): Thing | undefined {
    const p = this.world!.player;
    const t = this.thingOf(p);
    if (!t) return undefined;
    const raw = this.footing(t);
    if (step) {
      this.run = raw ? this.run + 1 : 0;
      if (!raw) this.stable = false;
      else if (this.run >= 4 || this.stable === undefined) this.stable = true;
    }
    t.on = this.stable !== false && (this.stable ?? raw);
    return t;
  }

  /** How much of the sun is on each blade's foot: from the engine's shadows, twice a second at most. */
  private shadeAll(now: number): void {
    if (now - this.shadeAt < 500) return;
    this.shadeAt = now;
    for (const b of [...this.live, ...[...this.logBlades.values()].flatMap((l) => l.blades)]) {
      b.shade = this.host.shade(b.fx, b.fy);
      const k = Math.round(255 * BASE * (1 - SHADE_K * Math.max(0, b.shade)));
      b.spr.setTint((k << 16) | (k << 8) | k);
    }
  }

  /** Each frame: the cells, what keeps a blade off, the lean, the depth. */
  step(time: number, delta: number): void {
    const world = this.world;
    if (!world || !this.pools || !this.sheet) return;
    if (!this.sown) this.manage();
    const t = time / 1000;
    const dt = Math.min(0.1, delta / 1000);
    const step = time !== this.lastTime;
    this.lastTime = time;
    const ft = this.figure(step);
    if (!ft) return;
    this.fig = ft;
    this.stand(time);
    this.shadeAll(time);
    const p = world.player;
    // her own place in depth, and the field's: the field stays mapped from her ground point, where it was before she sorted by her drawn feet, so grass away from her
    // keeps its order with the pieces; the blades about her own frame sort with her
    const dc = p.depth - ft.ay / this.art;
    const field = Math.round(p.y) + 1 - ft.ay / this.art;
    const wind = this.host.wind();
    const fy = ft.ay;
    this.edge = this.rule && ft.on && world.player.visible && world.player.alpha > 0.05 ? this.edgeFor(ft) : undefined;
    // the walker and the large creatures near it bend what they reach
    const near = this.creaturesStep();
    const pushers = [ft, ...near.filter((c) => c.large).map((c) => c.th)];
    const standing = [{ th: ft, dc }, ...near];
    const marks = (world.groundMarks ?? []).map((r) => {
      const hw = (r.wide * this.art) / 2;
      return { ax: (r.x - this.x) * this.art, ay: (r.y - this.y) * this.art, hw, hh: hw * SQUASH, depth: r.depth };
    });
    for (const b of this.live) {
      if (b.occV !== this.occV) this.reclip(b);
      // a field blade is never taken away: where it would cover a creature it is drawn behind it
      const about = Math.abs(b.fx - ft.ax) < ft.hw + b.bw + 8 && b.fy >= fy - ft.h && b.fy - b.gh <= fy + 4;
      let depth = (about ? dc : field) + b.fy / this.art + (b.fy >= fy ? 0.02 : -0.02);
      for (const c of standing) if (blocks(c.th, { ax: b.fx, ay: b.fy, bw: b.bw, gh: b.gh })) depth = Math.min(depth, c.dc + c.th.ay / this.art - 0.03);
      // nor does it cover the ring on the ground: where it would, it is drawn under it
      for (const m of marks) if (crossesMark(m, { ax: b.fx, ay: b.fy, bw: b.bw, gh: b.gh })) depth = Math.min(depth, m.depth - 0.02);
      if (!b.vis) {
        b.vis = true;
        b.spr.setVisible(true);
      }
      b.spr.setDepth(depth + b.spec.tie);
      this.sway(b, pushers, t, dt, wind);
    }
    for (const [a, set] of this.logBlades) {
      const show = this.rule && this.on && a.active && a.visible && a.alpha > 0.02;
      for (const b of set.blades) {
        if (b.vis !== show) {
          b.vis = show;
          b.spr.setVisible(show);
        }
        if (!show) continue;
        b.spr.setDepth(a.depth + 0.002 + b.spec.tie);
        this.sway(b, [ft], t, dt, wind);
      }
    }
    if (this.sown) this.threadsStep(time, ft, near);
  }

  /** What the threads need to know of the walker, the creatures, the people and the logs. */
  private threadsStep(time: number, ft: Thing, near: readonly { th: Thing; dc: number; large: boolean }[]): void {
    const p = this.world!.player;
    const body = (th: Thing, depth: number): Body => ({ ax: th.body?.ax ?? th.ax, ay: th.ay, hw: th.body?.hw ?? th.hw, h: th.h, depth });
    const movers = near.map((c) => body(c.th, c.dc + c.th.ay / this.art));
    const v = this.world!.cameras.main.worldView;
    for (const a of this.host.people?.() ?? []) {
      if (!a.active || !a.visible || a.x < v.x - 32 || a.x > v.right + 32 || a.y < v.y - 32 || a.y > v.bottom + 64) continue;
      const th = this.thingOf(a);
      if (th) movers.push(body(th, a.depth));
    }
    movers.sort((u, w) => Math.hypot(u.ax - ft.ax, u.ay - ft.ay) - Math.hypot(w.ax - ft.ax, w.ay - ft.ay));
    for (const a of this.logFeet.keys()) if (!a.active) this.logFeet.delete(a);
    this.threads!.step({
      time,
      figure: p.visible && p.alpha > 0.05 ? body(ft, p.depth) : undefined,
      bodies: near.filter((c) => c.large).map((c) => body(c.th, c.dc + c.th.ay / this.art)),
      movers,
      logs: [...this.logFeet],
      flowers: this.load.data.keep ?? [],
    });
  }

  /** A blade's lean now: the gust, plus the bend away from whoever walks there, which comes and goes by its own time. */
  private sway(b: Blade, bodies: readonly { ax: number; ay: number }[], t: number, dt: number, wind: Wind): void {
    let target = 0;
    for (const body of bodies) {
      const dx = b.fx - body.ax;
      const q = 1 - Math.hypot(dx / BEND.rx, (b.fy - body.ay) / BEND.ry);
      const to = q > 0 ? (dx >= 0 ? 1 : -1) * LEAN * Math.min(1, q * 1.5) : 0;
      if (Math.abs(to) > Math.abs(target)) target = to;
    }
    b.push += (target - b.push) * (1 - Math.exp(-dt / (Math.abs(target) > Math.abs(b.push) ? BEND.over : BEND.back)));
    if (target === 0 && Math.abs(b.push) < 0.05) b.push = 0;
    const k = Math.max(-LEAN, Math.min(LEAN, Math.round(LEAN * leanSignalAt(b.fx, b.fy, t, wind) + b.push)));
    if (k !== b.shown) {
      b.shown = k;
      b.key = this.bladeTex(b, k);
      b.spr.setTexture(b.key);
    }
  }

  /** Whether the grass is the thread layers: they are no sprites, so what they hide is asked here, not read off the scene. */
  get threaded(): boolean {
    return this.sown;
  }

  /** The threads drawn in front of a standing thing, as a cover for the night's pool. */
  coverOver(pb: { x: number; y: number; width: number; height: number }, from: number): (CasterCover & { key: string }) | undefined {
    return this.sown ? this.threads!.coverOver(pb, from) : undefined;
  }

  /** Where the meadow's grass cuts a thing standing at `ft` now. */
  private edgeFor(ft: Thing, capH?: number): GrassEdge | undefined {
    if (this.sown) return this.threads!.edge(ft, capH);
    const tops = (piece: number): Int16Array => {
      let t = this.topsOf.get(piece);
      if (!t) this.topsOf.set(piece, (t = pieceTops(this.sheet!, this.pools!.pieces[piece]!)));
      return t;
    };
    return footEdge(this.pools!, tops, ft, (x, y) => this.host.meadow(x, y), capH);
  }

  /** Each tracked creature's edge (its place is read afresh: the list of what stands is only looked up twice a second); returns where every creature stands now. */
  private creaturesStep(): { th: Thing; dc: number; large: boolean }[] {
    const t0 = performance.now();
    const near: { th: Thing; dc: number; large: boolean }[] = [];
    for (const a of this.tracked) {
      if (!a.active) continue;
      const th = this.thingOf(a);
      if (!th) {
        this.skirts.set(a, undefined);
        continue;
      }
      th.on = this.footing(th, a);
      const share = hideShareOf(a.texture.key);
      const dc = a.depth - th.ay / this.art;
      if (a.visible) near.push({ th, dc, large: share >= HIDE_SHARE.large });
      // the grass hides up to the kind's share, and where the face hangs low (a wolf that looks at the player) no further than lies under the muzzle, a pixel less for the blades' tips
      const capH = creatureCapH(a.texture.key, th.h, th.faceH === undefined ? undefined : th.faceH - FACE_CLEAR);
      const show = this.rule && th.on && a.visible && a.alpha > 0.05 && !offTheGround.has(a);
      const e = show ? this.edgeFor(th, capH) : undefined;
      this.skirts.set(a, e ? { ...e, cap: th.ay - capH } : undefined);
    }
    for (const a of this.creatures) {
      if (!a.active || !a.visible || this.tracked.includes(a)) continue;
      const th = this.thingOf(a);
      if (!th) continue;
      th.on = this.footing(th, a);
      near.push({ th, dc: a.depth - th.ay / this.art, large: false });
    }
    const ms = performance.now() - t0;
    this.cost.frames++;
    this.cost.ms += ms;
    this.cost.max = Math.max(this.cost.max, ms);
    return near;
  }

  /** The edge of what the grass hides on each creature that stands in it now, for its mask (painted.ts stepCreatureCuts). */
  creatureEdges(): [Phaser.GameObjects.Sprite, GrassEdge][] {
    const out: [Phaser.GameObjects.Sprite, GrassEdge][] = [];
    for (const [a, edge] of this.skirts) if (edge && a.active) out.push([a, edge]);
    return out;
  }

  /** Changes when the grass that can cut a body was made anew. */
  get cutV(): string {
    return `${this.meadowV}.${this.threads?.cutV ?? 0}`;
  }

  /** The rows of `a`'s feet that `edge` hides (grass-rise.ts), from where it stands this frame. */
  hiddenOn(a: Phaser.GameObjects.Sprite, edge: GrassEdge): number {
    const t = this.thingOfSprite.get(a);
    return t ? hiddenRows(edge, t) : 0;
  }

  /** The field's value under the walker now (tall grass or short), for the bars and the stealth rule. */
  tallUnderFoot(): boolean {
    const f = this.fig;
    return !!f && isTall(f.ax, f.ay);
  }

  /** Blades alive and the ones kept off, for a measure. */
  counts(): { live: number; hidden: number; tall: number } {
    return { live: this.live.length, hidden: this.live.filter((b) => !b.vis).length, tall: this.live.filter((b) => b.spec.tall).length };
  }
}
