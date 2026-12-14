/**
 * The valley's thread grass in the engine (the rules are painted-threads-core.ts). The threads are members of a few SpriteGPULayers, so a frame costs a few draws whatever their number: one
 * layer under everything that stands holds them all, chunk by chunk as the view moves; a thread that stands in front of a sprite it overlaps is drawn again in a layer at a depth between; the
 * threads by the walker's feet are drawn once more just over it. The wind, the bend away from a walker and the cut that keeps a thread behind a creature from lying over it are the vertex
 * shader's, so a swaying meadow costs the CPU nothing. One atlas of thread shapes is drawn once at load.
 */
import Phaser from 'phaser';
import { GUST_WAVES } from './look';
import { TILE_PX, type Wind } from './wind';
import { restFrame } from './painted-blades-core';
import { SQUASH } from './ring';
import {
  CHUNK,
  COVER_H,
  EDGE,
  HALF,
  SLOT,
  STANDING,
  Trail,
  atlasLayout,
  bareMask,
  chunkThreads,
  coverOf,
  footColour,
  restName,
  skirtSeeds,
  stabLayers,
  threadEdge,
  tints,
  type Patch,
  type Seed,
  type Thread,
  type Window,
} from './painted-threads-core';

export const THREADS_KEY = 'painted:threads';
/** the ground's threads: over the cast shadows' planes and what lies flat, under everything that stands */
const GROUND_DEPTH = 3.6;
/** depths from here up are the weather and the screen's own marks, never a thing standing in the grass */
const SKY_DEPTH = 8000;
/** the margin round the view, art px, that threads are made in */
const MARGIN = 48;
/** a thread's tint before the shadows: a lit tip is no brighter than the ground it stands on */
const BASE = 0.88;
const SHADE_K = 0.5;
/** the bend away from the walker: its reach, art px */
const BEND = { rx: 64, ry: 40 } as const;
/** the box round the walker's feet whose threads are drawn once more over it, art px: half its width, and how far below the foot row it reaches */
const FRONT = { half: 24, down: 15 } as const;
const MAX_BENDS = 12;
const MAX_MOVERS = 8;
const MAX_MARKS = 4;
const EPS = 1e-4;
/** the tallest thread of all: how far above its foot's chunk a thread can reach */
const TOP = COVER_H[1];

export interface ThreadsHost {
  /** whether grass grows at an art px */
  meadow(x: number, y: number): boolean;
  /** whether the ground and its meadow mask are in over a rectangle of art px */
  ready(x: number, y: number, w: number, h: number): boolean;
  /** the painting's ground over a rectangle of art px */
  ground(x: number, y: number, w: number, h: number): Patch;
  /** how much of the sun a shadow takes at an art px, 0 to 1 */
  shade(x: number, y: number): number;
  /** moves when the shadows were drawn again */
  shadeVersion(): number;
  wind(): Wind;
  /** the other people of the land */
  people(): readonly Phaser.GameObjects.GameObject[];
  /** a frame's alpha as a mask */
  mask(frame: Phaser.Textures.Frame): { w: number; h: number; d: Uint8Array } | null;
}

/** A body in the grass, art px: its foot, half its feet's width, its height, and the depth it is drawn at. */
export interface Body {
  ax: number;
  ay: number;
  hw: number;
  h: number;
  depth: number;
}

/** What the grass's other half (painted-blades.ts) knows each frame. */
export interface ThreadFrame {
  time: number;
  figure?: Body;
  /** the large creatures near the walker: they bend the grass too */
  bodies: readonly Body[];
  /** every creature round the walker, nearest first */
  movers: readonly Body[];
  /** the lying things and their lower edge (art px: the column and its foot row) */
  logs: readonly (readonly [Phaser.GameObjects.Image | Phaser.GameObjects.Sprite, readonly (readonly [number, number, number])[]])[];
  /** the flower clumps painted into the ground */
  flowers: readonly (readonly [number, readonly ([number, number] | null)[]])[];
}

type World = Phaser.Scene & {
  noCast: Set<Phaser.GameObjects.GameObject>;
  player: Phaser.GameObjects.Sprite;
  groundMarks?: readonly { x: number; y: number; wide: number; depth: number }[];
  /** the cover tiles the kit draws a tuft on: the threads grow tall there */
  coverTufts?: readonly { x: number; y: number }[];
};

/** A layer and its own uniforms. */
interface Sheet {
  layer: Phaser.GameObjects.SpriteGPULayer;
  size: number;
  box: Float32Array;
  movers: Float32Array;
  marks: Float32Array;
}

interface Static {
  depth: number;
  x: number;
  y: number;
  w: number;
  h: number;
  /** a lying thing's foot row by column: a thread is in front of it only when rooted on or below that row */
  foot?: Map<number, number>;
  /** whether any of the sprite's px lie in a rectangle of art px */
  hits(x0: number, y0: number, x1: number, y1: number): boolean;
}

interface Placed extends Window {
  t: Seed;
  tint: [number, number];
}

interface Chunk {
  key: string;
  i: number;
  j: number;
  threads: Thread[];
  tints: [number, number][];
  /** the threads that stand in front of a sprite they overlap */
  front: Placed[];
}

const ALL: readonly [number, number, number, number] = [-1e9, -1e9, 1e9, 1e9];

const VERT_HEAD = `uniform vec4 uBend[${MAX_BENDS}];
uniform vec2 uReach;
uniform vec4 uBox;
uniform vec4 uMover[${MAX_MOVERS}];
uniform vec4 uMark[${MAX_MARKS}];
uniform vec4 uWave[3];
uniform vec3 uOwn;
uniform vec3 uLand;
uniform vec2 uWind;
void main ()`;

const VERT_LEAN = `float frame = animate(inFrame);
{
  vec2 root = vec2(positionX, positionY);
  vec2 art = (root - uLand.xy) * uLand.z;
  float own = fract(sin(dot(floor(art), vec2(12.9898, 78.233))) * 43758.5453);
  float g = 0.0;
  g += uWave[0].x * sin(uWave[0].y - dot(art, uWave[0].zw) - own * uOwn.x);
  g += uWave[1].x * sin(uWave[1].y - dot(art, uWave[1].zw) - own * uOwn.y);
  g += uWave[2].x * sin(uWave[2].y - dot(art, uWave[2].zw) - own * uOwn.z);
  float signal = (0.3 + 0.62 * g) * uWind.x + 0.2 * sin((2.1 + own) * uWind.y + own * 6.283);
  float push = 0.0;
  for (int i = 0; i < ${MAX_BENDS}; i++) {
    vec4 b = uBend[i];
    if (b.z <= 0.0) continue;
    vec2 d = root - b.xy;
    float q = 1.0 - length(d / uReach);
    if (q <= 0.0) continue;
    float to = (d.x >= 0.0 ? 2.0 : -2.0) * min(1.0, q * 1.5) * b.z;
    if (abs(to) > abs(push)) push = to;
  }
  frame += floor(clamp(2.0 * signal + push, -2.0, 2.0) + 0.5);
}`;

const VERT_CUT = `gl_Position = uProjectionMatrix * vec4(position.xy, 1.0, 1.0);
{
  vec2 root = vec2(positionX, positionY);
  bool cut = root.x < uBox.x || root.x > uBox.z || root.y < uBox.y || root.y > uBox.w;
  for (int i = 0; i < ${MAX_MOVERS}; i++) {
    vec4 m = uMover[i];
    if (m.z <= 0.0) continue;
    if (root.y <= m.y + 0.5 * scaleY && root.y > m.y - m.w && abs(root.x - m.x) < m.z + 3.0 * scaleX && root.y - height * scaleY < m.y) cut = true;
  }
  for (int i = 0; i < ${MAX_MARKS}; i++) {
    vec4 m = uMark[i];
    if (m.z <= 0.0) continue;
    if (length((root - m.xy) / m.zw) < 1.0) cut = true;
  }
  if (cut) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;

export class PaintedThreads {
  private world?: World;
  private cover?: (x: number, y: number) => boolean;
  private x = 0;
  private y = 0;
  private cols = 0;
  private rows = 0;
  private ground?: Sheet;
  private front?: Sheet;
  private readonly pieces: Sheet[] = [];
  private used = 0;
  private slots: (Chunk | undefined)[] = [];
  private frontSlots: (readonly [number, number][] | undefined)[] = [];
  private statics: Static[] = [];
  private staticSig = '';
  private scannedAt = -1e9;
  private logSig = '';
  private skirt: Placed[] = [];
  private dirty = true;
  private shadeSeen = -1;
  private shadeAt = -1e9;
  private stale: number[] = [];
  private flowers?: Uint32Array;
  private readonly trail = new Trail();
  private readonly bend = new Float32Array(MAX_BENDS * 4);
  private readonly waves = new Float32Array(12);
  private readonly own = new Float32Array(3);
  private readonly windNow = new Float32Array(2);
  private readonly land = new Float32Array(3);
  private readonly reach: Float32Array;
  /** this layer's own CPU time, ms (a rig reads it): `frame` is the frame now being made (the step, the feet's cuts and the draws), the rest sum the finished frames */
  readonly cost = { frames: 0, ms: 0, max: 0, frame: 0 };

  constructor(private readonly art: number, private readonly host: ThreadsHost) {
    this.reach = new Float32Array([BEND.rx / art, BEND.ry / art]);
  }

  /** (x, y) is the land's origin in world px. */
  build(world: World, x: number, y: number): boolean {
    this.world = world;
    this.x = x;
    this.y = y;
    this.land.set([x, y, this.art]);
    // TILE_PX is art px to a tile, the land's corner is in world px
    this.cover = coverOf(world.coverTufts ?? [], { x, y }, this.art, TILE_PX / this.art);
    return this.makeAtlas(world);
  }

  private makeAtlas(world: World): boolean {
    if (world.textures.exists(THREADS_KEY)) return true;
    const a = atlasLayout(1024);
    const c = document.createElement('canvas');
    c.width = a.w;
    c.height = a.h;
    const g = c.getContext('2d');
    if (!g) return false;
    g.fillStyle = '#fff';
    for (const f of a.frames) f.cols.forEach((col, r) => g.fillRect(f.x + col, f.y + f.h - 1 - r, 1, 1));
    const tex = world.textures.addCanvas(THREADS_KEY, c);
    if (!tex) return false;
    tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
    for (const f of a.frames) tex.add(f.name, 0, f.x, f.y, f.w, f.h);
    return true;
  }

  /** A layer of `size` empty members, its shader patched and its draws timed. */
  private sheet(size: number, depth: number): Sheet {
    const world = this.world!;
    const layer = world.add.spriteGPULayer(THREADS_KEY, size);
    const hidden = { x: 0, y: 0, scaleX: 0, scaleY: 0, alpha: 0 };
    for (let i = 0; i < size; i++) layer.addMember(hidden);
    layer.setLighting(true).setDepth(depth);
    world.noCast.add(layer);
    const out: Sheet = { layer, size, box: new Float32Array(ALL), movers: new Float32Array(MAX_MOVERS * 4), marks: new Float32Array(MAX_MARKS * 4) };
    const node = layer.submitterNode as unknown as {
      programManager: { currentConfig: { base: { vertexShader: string; fragmentShader: string } }; setBaseShader(n: string, v: string, f: string): void; setUniform(n: string, v: unknown): void };
      setupUniforms(context: unknown): void;
    };
    const base = node.programManager.currentConfig.base;
    let vs = base.vertexShader;
    const swap = (from: string, to: string): void => {
      if (!vs.includes(from)) throw new Error(`threads: the layer's shader has no ${from}`);
      vs = vs.replace(from, to);
    };
    swap('void main ()', VERT_HEAD);
    swap('float frame = animate(inFrame);', VERT_LEAN);
    swap('gl_Position = uProjectionMatrix * vec4(position.xy, 1.0, 1.0);', VERT_CUT);
    node.programManager.setBaseShader('SpriteGPULayerThreads', vs, base.fragmentShader);
    const setup = node.setupUniforms;
    node.setupUniforms = (context: unknown): void => {
      setup.call(node, context);
      const p = node.programManager;
      p.setUniform('uBend[0]', this.bend);
      p.setUniform('uReach', this.reach);
      p.setUniform('uBox', out.box);
      p.setUniform('uMover[0]', out.movers);
      p.setUniform('uMark[0]', out.marks);
      p.setUniform('uWave[0]', this.waves);
      p.setUniform('uOwn', this.own);
      p.setUniform('uLand', this.land);
      p.setUniform('uWind', this.windNow);
    };
    // own CPU time: what others have batched is flushed first, untimed, then this layer's draw is clocked
    const clocked = layer as unknown as { _renderSteps: ((...a: unknown[]) => void)[] };
    const nodes = world.game.renderer as unknown as { renderNodes: { startStandAloneRender(): void } };
    clocked._renderSteps = clocked._renderSteps.map((step) => (...a: unknown[]): void => {
      nodes.renderNodes.startStandAloneRender();
      const t = performance.now();
      step.apply(layer, a);
      this.cost.frame += performance.now() - t;
    });
    return out;
  }

  private discard(s: Sheet | undefined): void {
    if (!s) return;
    this.world!.noCast.delete(s.layer);
    s.layer.destroy();
  }

  private member = { x: 0, y: 0, scaleX: 0, scaleY: 0, originX: 0.5, originY: 1, alpha: 1, frame: '', tintBottomLeft: 0, tintBottomRight: 0, tintTopLeft: 0, tintTopRight: 0 };
  private readonly empty = { x: 0, y: 0, scaleX: 0, scaleY: 0, alpha: 0 };

  private write(sheet: Sheet, at: number, t: Seed | undefined, tint?: [number, number]): void {
    if (!t || !tint) {
      sheet.layer.editMember(at, this.empty);
      return;
    }
    const m = this.member;
    m.x = this.x + (t.x + 0.5) / this.art;
    m.y = this.y + (t.y + 1) / this.art;
    m.scaleX = m.scaleY = 1 / this.art;
    m.frame = restName(t.shape);
    m.tintBottomLeft = m.tintBottomRight = tint[0];
    m.tintTopLeft = m.tintTopRight = tint[1];
    sheet.layer.editMember(at, m as unknown as Partial<Phaser.Types.GameObjects.SpriteGPULayer.Member>);
  }

  private tint(t: Thread): [number, number] {
    return tints(t, BASE * (1 - SHADE_K * Math.max(0, this.host.shade(t.x, t.y))));
  }

  /** The painted flower clumps' px, as keys. */
  private flowerAt(flowers: ThreadFrame['flowers']): (x: number, y: number) => boolean {
    if (!this.flowers) {
      const keys: number[] = [];
      for (const [y0, rows] of flowers) rows.forEach((r, j) => { if (r) for (let x = r[0]; x <= r[1]; x++) keys.push((y0 + j) * 65536 + x); });
      this.flowers = Uint32Array.from(keys).sort();
    }
    const k = this.flowers;
    return (x, y) => {
      const want = y * 65536 + x;
      let lo = 0;
      let hi = k.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (k[mid]! < want) lo = mid + 1;
        else hi = mid;
      }
      return k[lo] === want;
    };
  }

  private make(i: number, j: number, key: string, flowers: ThreadFrame['flowers']): Chunk | undefined {
    const x = i * CHUNK.w - HALF - 2;
    const y = j * CHUNK.h - TOP - 2;
    const w = CHUNK.w + 2 * (HALF + 2);
    const h = CHUNK.h + TOP + 6;
    if (!this.host.ready(x, y, w, h)) return undefined;
    const patch = this.host.ground(x, y, w, h);
    const bare = bareMask(patch);
    const flower = this.flowerAt(flowers);
    const threads = chunkThreads(i, j, {
      meadow: (ax, ay) => this.host.meadow(ax, ay),
      cover: this.cover,
      bare: (ax, ay) => bare[(ay - y) * w + (ax - x)] === 1 || flower(ax, ay),
      colour: (ax, ay) => footColour(patch, ax, ay),
    }).slice(0, SLOT);
    const chunk: Chunk = { key, i, j, threads, tints: threads.map((t) => this.tint(t)), front: [] };
    this.place(chunk);
    return chunk;
  }

  private fill(slot: number, chunk: Chunk | undefined): void {
    const g = this.ground!;
    const was = this.slots[slot];
    const n = chunk?.threads.length ?? 0;
    const upto = Math.max(n, was?.threads.length ?? 0);
    for (let k = 0; k < upto; k++) this.write(g, slot * SLOT + k, chunk?.threads[k], chunk?.tints[k]);
    this.slots[slot] = chunk;
    if ((chunk?.front.length ?? 0) || (was?.front.length ?? 0)) this.dirty = true;
  }

  /** Where a thread stands among the sprites it overlaps: in front of the nearest at `lb`, behind the farthest at `ub`. */
  private window(t: Seed, near: readonly Static[], lb = -Infinity): Window {
    let lo = lb;
    let hi = Infinity;
    const depth = this.y + (t.y + 1) / this.art + 1;
    for (const s of near) {
      if (!(t.x + 3 > s.x && t.x - 2 < s.x + s.w && t.y + 1 > s.y && t.y - t.h < s.y + s.h) || !s.hits(t.x - 2, t.y - t.h + 1, t.x + 3, t.y + 1)) continue;
      const row = s.foot?.get(t.x);
      const before = row === undefined ? s.depth < depth : t.y >= row;
      if (before) lo = Math.max(lo, s.depth);
      else hi = Math.min(hi, s.depth);
    }
    return { lb: lo, ub: hi };
  }

  private place(chunk: Chunk): void {
    const x0 = chunk.i * CHUNK.w - HALF;
    const y0 = chunk.j * CHUNK.h - TOP;
    const near = this.statics.filter((s) => s.x < x0 + CHUNK.w + 2 * HALF && s.x + s.w > x0 && s.y < y0 + CHUNK.h + TOP && s.y + s.h > y0);
    chunk.front = [];
    if (!near.length) return;
    chunk.threads.forEach((t, k) => {
      const win = this.window(t, near);
      if (win.lb > -Infinity) chunk.front.push({ ...win, t, tint: chunk.tints[k]! });
    });
  }

  /** The sprites standing in and round the view, looked up twice a second; a change replaces the chunks' windows. */
  private scan(frame: ThreadFrame): void {
    if (frame.time - this.scannedAt < 500) return;
    this.scannedAt = frame.time;
    const world = this.world!;
    const v = world.cameras.main.worldView;
    const pad = (MARGIN + CHUNK.w) / this.art;
    const people = new Set(this.host.people());
    const feet = new Map<Phaser.GameObjects.GameObject, readonly (readonly [number, number, number])[]>();
    for (const [a, f] of frame.logs) feet.set(a, f);
    const out: Static[] = [];
    const sig: string[] = [];
    for (const a of world.children.list as Phaser.GameObjects.Sprite[]) {
      const key = a.texture?.key;
      if (!key || !a.visible || a.alpha < 0.02 || a.depth <= GROUND_DEPTH || a.depth >= SKY_DEPTH || people.has(a) || !STANDING.test(key)) continue;
      const b = a.getBounds();
      if (b.right < v.x - pad || b.x > v.right + pad || b.bottom < v.y - pad || b.y > v.bottom + pad) continue;
      let f = a.frame;
      const rest = restFrame(String(f.name));
      if (rest && a.texture.has(rest)) f = a.texture.get(rest);
      const sx = Math.abs(a.scaleX);
      const sy = Math.abs(a.scaleY);
      const flip = a.flipX;
      const left = a.x - a.originX * f.cutWidth * sx;
      const top = a.y - a.originY * f.cutHeight * sy;
      const log = feet.get(a);
      const crop = a.isCropped ? (a as unknown as { _crop: { x: number; y: number; width: number; height: number } })._crop : undefined;
      const win = crop ?? { x: 0, y: 0, width: f.cutWidth, height: f.cutHeight };
      sig.push(`${key}|${f.name}|${Math.round(left)},${Math.round(top)}|${Math.round(a.depth)}|${flip}|${log?.length ?? 0}|${win.x},${win.y},${win.width},${win.height}`);
      const rect = a.rotation ? { x: (b.x - this.x) * this.art, y: (b.y - this.y) * this.art, w: b.width * this.art, h: b.height * this.art } : { x: (left + win.x * sx - this.x) * this.art, y: (top + win.y * sy - this.y) * this.art, w: win.width * sx * this.art, h: win.height * sy * this.art };
      const m = a.rotation ? null : this.host.mask(f);
      const art = this.art;
      const ox = this.x;
      const oy = this.y;
      const hits: Static['hits'] = !m
        ? () => true
        : (x0, y0, x1, y1) => {
            for (let ay = y0; ay < y1; ay++) {
              const j = Math.floor((oy + (ay + 0.5) / art - top) / sy);
              if (j < win.y || j >= Math.min(m.h, win.y + win.height)) continue;
              for (let ax = x0; ax < x1; ax++) {
                let i = Math.floor((ox + (ax + 0.5) / art - left) / sx);
                if (i < win.x || i >= Math.min(m.w, win.x + win.width)) continue;
                if (flip) i = m.w - 1 - i;
                if (m.d[j * m.w + i]) return true;
              }
            }
            return false;
          };
      out.push({ depth: a.depth, ...rect, ...(log ? { foot: new Map(log.map(([x, y]) => [x, y])) } : {}), hits });
    }
    const all = sig.join(';');
    if (all === this.staticSig) return;
    this.staticSig = all;
    this.statics = out;
    for (const c of this.slots) if (c) this.place(c);
    this.logSig = '';
    this.dirty = true;
  }

  /** The short threads along a lying thing's lower edge, with the ground's colour under each. */
  private skirtOf(feet: readonly (readonly [number, number, number])[], flower: (x: number, y: number) => boolean): Thread[] {
    const seeds = skirtSeeds(feet.map(([x, y]) => [x, y] as const));
    if (!seeds.length) return [];
    const xs = seeds.map((s) => s.x);
    const ys = seeds.map((s) => s.y);
    const x = Math.min(...xs) - 2;
    const y = Math.min(...ys) - 2;
    const w = Math.max(...xs) + 3 - x;
    const h = Math.max(...ys) + 3 - y;
    if (!this.host.ready(x, y, w, h)) return [];
    const patch = this.host.ground(x, y, w, h);
    return seeds.filter((s) => this.host.meadow(s.x, s.y) && !flower(s.x, s.y)).map((s) => ({ ...s, ...footColour(patch, s.x, s.y) }));
  }

  /** The short threads along the lying things' lower edges, each in a layer just over its log. */
  private skirts(frame: ThreadFrame): void {
    const logs = frame.logs.filter(([a]) => a.active && a.visible && a.alpha > 0.02);
    const sig = logs.map(([a, f]) => `${f.length}@${f[0]?.[0]},${f[0]?.[1]},${Math.round(a.depth)}`).join(';');
    if (sig === this.logSig) return;
    this.logSig = sig;
    this.skirt = [];
    const flower = this.flowerAt(frame.flowers);
    for (const [a, feet] of logs) {
      // over its own log, and in front of or behind whatever else it meets
      const others = this.statics.filter((o) => o.depth !== a.depth);
      for (const t of this.skirtOf(feet, flower)) this.skirt.push({ ...this.window(t, others, a.depth), t, tint: this.tint(t) });
    }
    this.dirty = true;
  }

  /** The layers of the threads that stand in front of something. */
  private layers(): void {
    if (!this.dirty) return;
    this.dirty = false;
    const items: Placed[] = [...this.skirt];
    for (const c of this.slots) if (c) items.push(...c.front);
    const groups = stabLayers(items, EPS);
    for (let n = 0; n < groups.length; n++) {
      const g = groups[n]!;
      g.items.sort((a, b) => a.t.y - b.t.y);
      let s = this.pieces[n];
      if (!s || s.size < g.items.length) {
        this.discard(s);
        s = this.pieces[n] = this.sheet(Math.ceil(g.items.length / 256) * 256, g.depth);
      }
      for (let k = 0; k < s.size; k++) this.write(s, k, g.items[k]?.t, g.items[k]?.tint);
      s.layer.setDepth(g.depth).setVisible(true);
    }
    for (let n = groups.length; n < this.pieces.length; n++) this.pieces[n]!.layer.setVisible(false);
    this.used = groups.length;
  }

  /** The chunks the view needs, each in its own slot: all that the view itself lacks at once, the margin's one a frame. */
  private manage(frame: ThreadFrame): void {
    const v = this.world!.cameras.main.worldView;
    const vx = (v.x - this.x) * this.art;
    const vy = (v.y - this.y) * this.art;
    const vw = v.width * this.art;
    const vh = v.height * this.art;
    const cols = Math.ceil((vw + 2 * MARGIN) / CHUNK.w) + 1;
    const rows = Math.ceil((vh + 2 * MARGIN) / CHUNK.h) + 1;
    if (cols > this.cols || rows > this.rows) {
      this.cols = Math.max(cols, this.cols);
      this.rows = Math.max(rows, this.rows);
      this.discard(this.ground);
      this.ground = this.sheet(this.cols * this.rows * SLOT, GROUND_DEPTH);
      this.slots = new Array<Chunk | undefined>(this.cols * this.rows).fill(undefined);
      this.dirty = true;
    }
    const mod = (a: number, n: number): number => ((a % n) + n) % n;
    let spare = 1;
    for (let j = Math.floor((vy - MARGIN) / CHUNK.h); j <= Math.floor((vy + vh + MARGIN) / CHUNK.h); j++) {
      for (let i = Math.floor((vx - MARGIN) / CHUNK.w); i <= Math.floor((vx + vw + MARGIN) / CHUNK.w); i++) {
        const slot = mod(j, this.rows) * this.cols + mod(i, this.cols);
        const key = `${i},${j}`;
        const had = this.slots[slot];
        if (had?.key === key) continue;
        const seen = (i + 1) * CHUNK.w > vx && i * CHUNK.w < vx + vw && (j + 1) * CHUNK.h + TOP > vy && j * CHUNK.h - TOP < vy + vh;
        if (!seen && spare <= 0) {
          if (had) this.fill(slot, undefined);
          continue;
        }
        if (!seen) spare--;
        this.fill(slot, this.make(i, j, key, frame.flowers));
      }
    }
  }

  /** The threads by the walker's feet, once more, over it: the chunks its box meets. */
  private overFeet(frame: ThreadFrame): void {
    const f = frame.figure;
    const world = this.world!;
    if (!this.front) {
      this.front = this.sheet(4 * SLOT, 0);
      this.frontSlots = [undefined, undefined, undefined, undefined];
    }
    const s = this.front;
    s.layer.setVisible(!!f && world.player.visible);
    if (!f) return;
    const mod = (a: number): number => ((a % 2) + 2) % 2;
    for (let j = Math.floor(f.ay / CHUNK.h); j <= Math.floor((f.ay + FRONT.down) / CHUNK.h); j++) {
      for (let i = Math.floor((f.ax - FRONT.half) / CHUNK.w); i <= Math.floor((f.ax + FRONT.half) / CHUNK.w); i++) {
        const slot = mod(j) * 2 + mod(i);
        const chunk = this.slots.find((c) => c?.i === i && c.j === j);
        // its tints are a new array each time the chunk is made or lit again
        if (this.frontSlots[slot] === chunk?.tints) continue;
        this.frontSlots[slot] = chunk?.tints;
        for (let k = 0; k < SLOT; k++) this.write(s, slot * SLOT + k, chunk?.threads[k], chunk?.tints[k]);
      }
    }
    s.box.set([this.x + (f.ax - FRONT.half) / this.art, this.y + f.ay / this.art, this.x + (f.ax + FRONT.half) / this.art, this.y + (f.ay + FRONT.down) / this.art]);
    s.layer.setDepth(world.player.depth + 0.001);
  }

  /** Each thread's tint again after the shadows were drawn again, at most once a second, a slot a frame; only a slot that changed is written. */
  private shade(time: number): void {
    if (!this.stale.length && time - this.shadeAt > 1000 && this.host.shadeVersion() !== this.shadeSeen) {
      this.shadeAt = time;
      this.shadeSeen = this.host.shadeVersion();
      this.stale = this.slots.map((c, n) => (c ? n : -1)).filter((n) => n >= 0);
      for (const s of this.skirt) {
        const tint = this.tint(s.t as Thread);
        if (tint[0] === s.tint[0] && tint[1] === s.tint[1]) continue;
        s.tint = tint;
        this.dirty = true;
      }
    }
    const n = this.stale.pop();
    if (n === undefined) return;
    const c = this.slots[n];
    if (!c) return;
    const next = c.threads.map((t) => this.tint(t));
    if (next.every((v, k) => v[0] === c.tints[k]![0] && v[1] === c.tints[k]![1])) return;
    c.tints = next;
    this.place(c);
    this.fill(n, c);
  }

  private uniforms(frame: ThreadFrame): void {
    const t = frame.time / 1000;
    const w = this.host.wind();
    const on = w.k !== 0 && w.speed > 0;
    GUST_WAVES.forEach(([amp, period, phase], i) => {
      const per = (2 * Math.PI) / period;
      const px = on ? per / (w.speed * TILE_PX) : 0;
      this.waves.set([amp, ((t / period) % 1) * 2 * Math.PI + phase, px * w.x, px * w.y], i * 4);
      // each thread takes the front up to 0.35 s later than its place says, so no two neighbours move as one
      this.own[i] = per * 0.35;
    });
    this.windNow.set([on ? w.k : 0, t % 3600]);
    this.bend.fill(0);
    let n = 0;
    const put = (ax: number, ay: number, k: number): void => {
      if (n < MAX_BENDS) this.bend.set([this.x + ax / this.art, this.y + ay / this.art, k, 0], 4 * n++);
    };
    for (const b of frame.bodies) put(b.ax, b.ay, 1);
    if (frame.figure) for (const s of this.trail.step(frame.figure.ax, frame.figure.ay, t)) put(s.x, s.y, s.k);
  }

  /** Who is drawn over which layer, and the marks on the ground each layer must leave whole. */
  private cuts(frame: ThreadFrame): void {
    const world = this.world!;
    const marks = world.groundMarks ?? [];
    const near = frame.figure ? [frame.figure, ...frame.movers] : frame.movers;
    const set = (s: Sheet, figure: boolean): void => {
      const depth = s.layer.depth;
      s.movers.fill(0);
      let n = 0;
      for (const b of near) {
        if (n >= MAX_MOVERS) break;
        if (b.depth >= depth || (!figure && b === frame.figure)) continue;
        s.movers.set([this.x + b.ax / this.art, this.y + b.ay / this.art, b.hw / this.art, b.h / this.art], 4 * n++);
      }
      s.marks.fill(0);
      let m = 0;
      for (const r of marks) {
        if (m >= MAX_MARKS) break;
        if (r.depth >= depth) continue;
        s.marks.set([r.x, r.y, r.wide / 2, (r.wide / 2) * SQUASH], 4 * m++);
      }
    };
    for (let n = 0; n < this.used; n++) set(this.pieces[n]!, true);
    if (this.front) set(this.front, false);
  }

  step(frame: ThreadFrame): void {
    if (!this.world) return;
    const t0 = performance.now();
    if (this.cost.frame > 0) {
      this.cost.frames++;
      this.cost.ms += this.cost.frame;
      this.cost.max = Math.max(this.cost.max, this.cost.frame);
      this.cost.frame = 0;
    }
    this.scan(frame);
    this.manage(frame);
    this.shade(frame.time);
    this.skirts(frame);
    this.layers();
    this.overFeet(frame);
    this.uniforms(frame);
    this.cuts(frame);
    this.cost.frame += performance.now() - t0;
  }

  /** Where the threads cut a body standing on the meadow. */
  edge(body: { ax: number; ay: number; hw: number }, capH?: number): { x0: number; tips: Float32Array; high: number } | undefined {
    const t0 = performance.now();
    const reach = body.hw + EDGE.reach + EDGE.side + HALF;
    const seeds: Seed[] = [];
    for (const c of this.slots) {
      if (!c || body.ax + reach < c.i * CHUNK.w || body.ax - reach >= (c.i + 1) * CHUNK.w || body.ay + EDGE.band < c.j * CHUNK.h || body.ay - EDGE.band >= (c.j + 1) * CHUNK.h) continue;
      let lo = 0;
      let hi = c.threads.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (c.threads[mid]!.y < body.ay - EDGE.band) lo = mid + 1;
        else hi = mid;
      }
      for (let k = lo; k < c.threads.length && c.threads[k]!.y <= body.ay + EDGE.band; k++) {
        const t = c.threads[k]!;
        if (Math.abs(t.x - body.ax) <= reach) seeds.push(t);
      }
    }
    const out = threadEdge(seeds, body, capH);
    this.cost.frame += performance.now() - t0;
    return out;
  }

  show(on: boolean): void {
    this.ground?.layer.setVisible(on);
    this.front?.layer.setVisible(on);
    for (let n = 0; n < this.pieces.length; n++) this.pieces[n]!.layer.setVisible(on && n < this.used);
  }

  /** What is on the GPU, for a measure. */
  counts(): { threads: number; front: number; layers: number; members: number } {
    const chunks = this.slots.filter((c): c is Chunk => !!c);
    return { threads: chunks.reduce((s, c) => s + c.threads.length, 0), front: chunks.reduce((s, c) => s + c.front.length, 0) + this.skirt.length, layers: this.used + (this.front ? 1 : 0) + (this.ground ? 1 : 0), members: [this.ground, this.front, ...this.pieces].reduce((s, l) => s + (l?.size ?? 0), 0) };
  }
}
