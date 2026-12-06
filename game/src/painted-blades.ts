/**
 * The valley's blades (the owner's pick of 06.12, "grass LIKE", and his note that the trunks round the camp fire float): the world-fixed field of tall clumps and short tufts over the
 * meadow, made of the plate's own leaf sprouts (painted-blades-core.ts has the field, the clumps, the lean frames and the rule that keeps a blade off what stands in it; the cuts are
 * `valley-v1.grass.png` with `valley-v1.grass.json`, read beside the scene like the woods). This file is the thin Phaser part: it lays the sprites a view needs, leans them with the gust and
 * away from the walker (the ground cover's BEND), shades them where the shadows lie, and keeps them off the figure's feet and what stands in the grass. It also seats the fallen logs with a
 * soft shade ellipse under them, in the shadow's own tint (a log casts nothing, `FLAT_PROPS`, so it stood over the ground).
 */
import * as Phaser from 'phaser';

import { leanSignalAt, type Wind } from './wind';
import {
  LEAN,
  NE,
  SHORT_CELL,
  SHIFT,
  TALL_CELL,
  blocks,
  cellSpec,
  compose,
  fieldAt,
  lean,
  poolsOf,
  sizeOfParts,
  type BladesData,
  type Pools,
  type Rgba,
  type Spec,
  type Thing,
} from './painted-blades-core';

export const BLADES_KEY = 'painted:blades';
const SEAT_KEY = 'painted:log-seat';
/** the bend away from the walker (painted.ts BEND): reach, the time to go over and to come back */
const BEND = { rx: 64, ry: 40, over: 0.07, back: 0.2 } as const;
/** the sun's share a shadow takes off a blade (the rule trial's), and the margin round the view (art px) cells are made in */
const SHADE_K = 0.5;
const MARGIN = 96;
/** the seat under a log: under everything that stands, over the ground and its shade */
const SEAT_DEPTH = 0.546;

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
}

type World = Phaser.Scene & {
  noCast: Set<Phaser.GameObjects.GameObject>;
  player: Phaser.GameObjects.Sprite;
  body: { x: number; y: number };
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
  size: { w: number; h: number; fx: number };
  push: number;
  shown: number;
  key: string;
  shade: number;
  vis: boolean;
}

const PROPS = /props\/(dead_tree|log_fallen|tree_oak|bush_berry|broken_statue|standing_stone|lantern_post|mushroom)/;
const CREATURES = /creatures\/(sparrow|crow|hare|roe)/;

export class PaintedBlades {
  private world?: World;
  private sheet?: Rgba;
  private pools?: Pools;
  private readonly cells = new Map<string, Blade | null>();
  private readonly live: Blade[] = [];
  private readonly texUse = new Map<string, number>();
  private readonly frames = new Map<string, Rgba>();
  private readonly geomOf = new Map<string, { y0: number; y1: number; l: number; r: number }>();
  private readonly seats: Phaser.GameObjects.Image[] = [];
  private things: Thing[] = [];
  private thingsAt = -1e9;
  private range = '';
  private tint = 0xffffff;
  private on = true;
  /** the walker's foot has been bare (on a path) for this many frames, and is on grass for this many */
  private run = 0;
  private stable: boolean | undefined;
  private shadeAt = -1e9;
  private lastTime = -1;

  constructor(private readonly load: BladesLoad, private readonly art: number, private readonly host: BladesHost) {}

  /** The sprouts' sheet, once the scene exists. (x, y) is the land's origin in world px. */
  build(world: World, x: number, y: number): void {
    this.world = world;
    this.x = x;
    this.y = y;
    const { sheet, data } = this.load;
    const ctx = sheet.getContext('2d');
    if (!ctx) return;
    this.sheet = { w: sheet.width, h: sheet.height, data: ctx.getImageData(0, 0, sheet.width, sheet.height).data };
    this.pools = poolsOf(data.pieces);
  }

  private x = 0;
  private y = 0;

  /** The meadow's mask or a shadow arrived: the cells made so far are made again. */
  refresh(): void {
    for (const b of this.live) this.drop(b);
    this.live.length = 0;
    this.cells.clear();
    this.range = '';
  }

  /** The hour's shadow colour and whether the sun is up: the seats under the logs take it. */
  light(tint: number, visible: boolean): void {
    this.tint = tint;
    this.on = visible;
    for (const s of this.seats) s.setTint(tint).setVisible(visible);
  }

  /** A fallen log's seat: a soft ellipse in the shadow's tint under its foot, as wide as the log. */
  seat(o: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite): void {
    const world = this.world;
    if (!world) return;
    if (!world.textures.exists(SEAT_KEY)) this.makeSeat(world);
    const b = o.getBounds();
    const im = world.add.image(b.centerX, b.bottom - 0.5, SEAT_KEY).setDisplaySize(b.width * 0.95, Math.max(1.6, b.width * 0.17)).setDepth(SEAT_DEPTH).setBlendMode(Phaser.BlendModes.MULTIPLY).setTint(this.tint).setVisible(this.on);
    world.noCast.add(im);
    this.seats.push(im);
  }

  private makeSeat(world: World): void {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 16;
    const x = c.getContext('2d')!;
    x.translate(32, 8);
    x.scale(1, 0.25);
    const g = x.createRadialGradient(0, 0, 4, 0, 0, 31);
    g.addColorStop(0, 'rgba(255,255,255,0.85)');
    g.addColorStop(0.7, 'rgba(255,255,255,0.6)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g;
    x.fillRect(-32, -32, 64, 64);
    world.textures.addCanvas(SEAT_KEY, c)?.setFilter(Phaser.Textures.FilterMode.LINEAR);
  }

  /** The texture of one lean frame of a clump, made once and shared by every blade of that combination. */
  private tex(spec: Spec, k: number): string {
    const key = `${BLADES_KEY}:${spec.kind}${spec.combo}:${k}`;
    const world = this.world!;
    if (!world.textures.exists(key)) {
      const ck = `${spec.kind}${spec.combo}`;
      let base = this.frames.get(ck);
      if (!base) {
        base = compose(this.sheet!, this.pools!.pieces, spec.parts);
        this.frames.set(ck, base);
      }
      const f = lean(base, k);
      const canvas = document.createElement('canvas');
      canvas.width = f.w;
      canvas.height = f.h;
      const ctx = canvas.getContext('2d')!;
      const id = ctx.createImageData(f.w, f.h);
      id.data.set(f.data);
      ctx.putImageData(id, 0, 0);
      world.textures.addCanvas(key, canvas)?.setFilter(Phaser.Textures.FilterMode.NEAREST);
    }
    this.texUse.set(key, (this.texUse.get(key) ?? 0) + 1);
    return key;
  }

  private release(key: string): void {
    const n = (this.texUse.get(key) ?? 1) - 1;
    if (n > 0) {
      this.texUse.set(key, n);
      return;
    }
    this.texUse.delete(key);
    this.world?.textures.remove(key);
  }

  private drop(b: Blade): void {
    this.release(b.key);
    b.spr.destroy();
  }

  private make(spec: Spec): Blade {
    const world = this.world!;
    const size = sizeOfParts(this.pools!.pieces, spec.parts);
    const key = this.tex(spec, 0);
    const spr = world.add.image(this.x + spec.ax / this.art, this.y + spec.ay / this.art, key).setOrigin((size.fx + SHIFT) / (size.w + 2 * SHIFT), 1).setScale(1 / this.art).setLighting(true);
    spr.name = 'blade';
    world.noCast.add(spr);
    return { spec, spr, bw: size.w / 2 + SHIFT / 2, gh: size.h, fx: spec.ax, fy: spec.ay, size, push: 0, shown: 0, key, shade: -1, vis: true };
  }

  /** The cells the view needs, made when the view moves to another cell and not each frame. */
  private manage(): void {
    const world = this.world!;
    const v = world.cameras.main.worldView;
    const ox = this.x;
    const oy = this.y;
    const x0 = (v.x - ox) * this.art - MARGIN;
    const x1 = (v.x + v.width - ox) * this.art + MARGIN;
    const y0 = (v.y - oy) * this.art - MARGIN;
    const y1 = (v.y + v.height - oy) * this.art + MARGIN;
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

  /** A sprite's feet and height in scene px, by the alpha of its frame (the last twelve rows give the feet's width), the way the trial measured it. */
  private thingOf(a: Phaser.GameObjects.Sprite | Phaser.GameObjects.Image): Thing | undefined {
    const f = a.frame;
    const img = f.source.image as CanvasImageSource | undefined;
    if (!img) return undefined;
    const key = `${a.texture.key}|${f.name}`;
    let m = this.geomOf.get(key);
    if (!m) {
      const c = document.createElement('canvas');
      c.width = f.cutWidth;
      c.height = f.cutHeight;
      const x = c.getContext('2d', { willReadFrequently: true });
      if (!x) return undefined;
      x.drawImage(img, f.cutX, f.cutY, f.cutWidth, f.cutHeight, 0, 0, f.cutWidth, f.cutHeight);
      const d = x.getImageData(0, 0, c.width, c.height).data;
      let y0 = 1e9;
      let y1 = -1;
      for (let q = 3; q < d.length; q += 4) {
        if ((d[q] ?? 0) > 128) {
          const yy = Math.floor(q / 4 / c.width);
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
      m = { y0, y1, l, r };
      this.geomOf.set(key, m);
    }
    if (m.y1 < 0) return undefined;
    let l = m.l;
    let r = m.r;
    if (a.flipX) [l, r] = [f.cutWidth - 1 - m.r, f.cutWidth - 1 - m.l];
    const left = a.x - a.originX * a.displayWidth;
    const top = a.y - a.originY * a.displayHeight;
    const s = Math.abs(a.scaleX);
    return { ax: (left + ((l + r + 1) / 2) * s - this.x) * this.art, ay: (top + (m.y1 + 1) * Math.abs(a.scaleY) - this.y) * this.art, hw: (r - l + 1) * s * (this.art / 2), h: (m.y1 - m.y0 + 1) * s * this.art, on: true };
  }

  private footing(t: Thing): boolean {
    return [[-t.hw / 2, 0], [t.hw / 2, 0], [0, 0], [0, -3], [0, 2]].filter(([dx, dy]) => this.host.meadow(t.ax + dx!, t.ay + dy!)).length >= 3;
  }

  /** What stands in the grass besides the walker: the kit's props and the creatures, looked up twice a second. */
  private stand(now: number): Thing[] {
    if (now - this.thingsAt < 500) return this.things;
    this.thingsAt = now;
    const world = this.world!;
    const near = this.fig?.ax ?? 0;
    const out: Thing[] = [];
    for (const a of world.children.list as Phaser.GameObjects.Sprite[]) {
      const key = a.texture?.key;
      if (!key || key.startsWith('cast:') || !a.visible || !(PROPS.test(key) || CREATURES.test(key))) continue;
      if (CREATURES.test(key) && Math.abs((a.x - this.x) * this.art - near) > 1200) continue;
      const t = this.thingOf(a);
      if (!t) continue;
      t.on = this.footing(t);
      out.push(t);
    }
    this.things = out;
    return out;
  }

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
    for (const b of this.live) {
      b.shade = this.host.shade(b.fx, b.fy);
      const k = Math.round(255 * (1 - SHADE_K * Math.max(0, b.shade)));
      b.spr.setTint((k << 16) | (k << 8) | k);
    }
  }

  /** Each frame: the cells, what keeps a blade off, the lean, the depth. */
  step(time: number, delta: number): void {
    const world = this.world;
    if (!world || !this.pools || !this.sheet) return;
    this.manage();
    const t = time / 1000;
    const dt = Math.min(0.1, delta / 1000);
    const step = time !== this.lastTime;
    this.lastTime = time;
    const ft = this.figure(step);
    if (!ft) return;
    this.fig = ft;
    const things = [ft, ...this.stand(time)];
    this.shadeAll(time);
    const p = world.player;
    const dc = p.depth - ft.ay / this.art;
    const wind = this.host.wind();
    const fx = ft.ax;
    const fy = ft.ay;
    const gust = (b: Blade) => LEAN * leanSignalAt(b.fx, b.fy, t, wind);
    for (const b of this.live) {
      const sup = things.some((th) => blocks(th, { ax: b.fx, ay: b.fy, bw: b.bw, gh: b.gh }));
      b.vis = !sup;
      b.spr.setVisible(!sup);
      if (sup) continue;
      b.spr.setDepth(dc + b.fy / this.art + (b.fy >= fy ? 0.02 : -0.02) + b.spec.tie);
      const dx = b.fx - fx;
      const q = 1 - Math.hypot(dx / BEND.rx, (b.fy - fy) / BEND.ry);
      const target = q > 0 ? (dx >= 0 ? 1 : -1) * LEAN * Math.min(1, q * 1.5) : 0;
      b.push += (target - b.push) * (1 - Math.exp(-dt / (Math.abs(target) > Math.abs(b.push) ? BEND.over : BEND.back)));
      if (target === 0 && Math.abs(b.push) < 0.05) b.push = 0;
      const k = Math.max(-LEAN, Math.min(LEAN, Math.round(gust(b) + b.push)));
      if (k !== b.shown) {
        b.shown = k;
        const key = this.tex(b.spec, k);
        this.release(b.key);
        b.key = key;
        b.spr.setTexture(key);
      }
    }
  }

  /** The field's value under the walker now (tall grass or short), for the bars and the stealth rule. */
  tallUnderFoot(): boolean {
    const f = this.fig;
    return !!f && fieldAt(f.ax, f.ay) >= NE;
  }

  /** Blades alive and the ones kept off, for a measure. */
  counts(): { live: number; hidden: number; tall: number } {
    return { live: this.live.length, hidden: this.live.filter((b) => !b.vis).length, tall: this.live.filter((b) => b.spec.tall).length };
  }
}
