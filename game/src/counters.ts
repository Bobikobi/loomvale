/**
 * The valley's three frame counters (charter section 3: B14 lights in view, B15 particles in view, B16 full-screen transparent layers),
 * counted once a frame, with no allocation in the frame, and read from the dev surface (`window.__game.counts`, the `?stats=1` overlay).
 *
 * They run only when asked (`?stats=1` or `?counters=1`, `countersWanted`): a page without the query builds none of this, so a player pays nothing.
 *
 * What each one counts:
 * - **lights**: the lights that give light this frame and whose pool reaches the view (the light layer's lit list; the painted pool's lights), summed over the
 *   sources the scene registered with `light`.
 * - **particles**: the particles alive in the world scene's emitters that are shown (`visible`, in no hidden container), and of those the ones inside the camera's view. Every emitter the scene
 *   adds is found by the scene's own `addedtoscene` event, so a new emitter needs no registration.
 * - **layers**: the registered transparent layers drawn over the view this frame. A layer is one object or a tiled group (the clouds' nine copies of one patch); it counts
 *   when its visible members (alpha above `LAYER_ALPHA`) together cover at least `LAYER_COVER` of the view. `cover` is the sum of the coverages of every member drawn,
 *   in screens: 1.0 is one screen's worth of pixels laid over the frame, the number a fill-rate cost follows.
 *
 * A frame is counted in the scene's post-update, so the numbers describe the frame the player is about to see.
 */

/** A layer's pixels count when its alpha is above this. */
export const LAYER_ALPHA = 0.01;
/** A layer is "full-screen" when it covers at least this share of the view. */
export const LAYER_COVER = 0.5;

/** A container an object sits in: it draws its children only while it is visible, and its alpha multiplies theirs. */
export interface Parent {
  visible: boolean;
  alpha?: number;
  parentContainer?: Parent | null;
}

/** The parts of a drawn object the layer count reads (every Phaser image, render texture and shader has them). */
export interface LayerLike {
  visible: boolean;
  /** the container it sits in, if any (the valley's veil holds the mist, the banks, the fog and the fog's motes) */
  parentContainer?: Parent | null;
  /** absent on a shader quad, which has no alpha: it counts as 1 */
  alpha?: number;
  x: number;
  y: number;
  displayWidth: number;
  displayHeight: number;
  originX: number;
  originY: number;
  scrollFactorX: number;
  scrollFactorY: number;
}

/** The parts of a particle emitter the particle count reads. */
export interface EmitterLike {
  /** the texture the emitter's particles draw: the key names the kind (`fx-mote`, `fx-rain`), for the by-kind breakdown of `detail` */
  texture?: { key: string };
  visible: boolean;
  /** absent counts as 1; an emitter faded to nothing draws nothing */
  alpha?: number;
  parentContainer?: Parent | null;
  alive: ReadonlyArray<{ x: number; y: number }>;
  active?: boolean;
}

/** The camera's world view. */
export interface ViewLike {
  x: number;
  y: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

/** A running total of one number over the frames since the last reset. */
export interface Stat {
  n: number;
  sum: number;
  max: number;
}

export interface Counts {
  /** whether the counters run on this page */
  on: boolean;
  /** frames counted since the last reset */
  frames: number;
  /** the last frame's numbers */
  lights: number;
  particles: number;
  particlesInView: number;
  emitters: number;
  layers: number;
  cover: number;
  /** the D frame's load fallback, once it tripped (view.ts FrameLoad): what it switched and the median that did it; empty while it has not. Written whether or not the counters run. */
  frameSwitch: string;
  /** the running totals since the last reset; `self` is the ms the counters' own frame took */
  stat: { lights: Stat; particles: Stat; particlesInView: Stat; layers: Stat; cover: Stat; self: Stat };
}

const stat = (): Stat => ({ n: 0, sum: 0, max: 0 });

/** The page's one set of counts, written by the scene's `FrameCounters` and read by the dev surface and the walks. */
export const COUNTS: Counts = {
  on: false,
  frames: 0,
  lights: 0,
  particles: 0,
  particlesInView: 0,
  emitters: 0,
  layers: 0,
  cover: 0,
  frameSwitch: '',
  stat: { lights: stat(), particles: stat(), particlesInView: stat(), layers: stat(), cover: stat(), self: stat() },
};

/** Starts the running totals over (a walk calls it when its window opens). */
export function resetCounts(c: Counts = COUNTS): void {
  c.frames = 0;
  for (const s of Object.values(c.stat)) {
    s.n = 0;
    s.sum = 0;
    s.max = 0;
  }
}

/** The running totals as mean and max, rounded: what a walk prints. */
export function summaryOf(c: Counts = COUNTS): Record<keyof Counts['stat'], { mean: number; max: number }> {
  const out = {} as Record<keyof Counts['stat'], { mean: number; max: number }>;
  for (const k of Object.keys(c.stat) as (keyof Counts['stat'])[]) {
    const s = c.stat[k];
    out[k] = { mean: s.n > 0 ? Math.round((s.sum / s.n) * 1000) / 1000 : 0, max: Math.round(s.max * 1000) / 1000 };
  }
  return out;
}

/** One line for the stats overlay: the last frame's lights, particles (in view of alive), layers and their cover. */
export function countsLine(c: Counts): string {
  return `lights ${c.lights}  particles ${c.particlesInView}/${c.particles}  layers ${c.layers} (${c.cover.toFixed(1)} screens)` + (c.frameSwitch ? `\nframe ${c.frameSwitch}` : '');
}

/** Whether the page asked for the counters: `?stats=1` (the overlay) or `?counters=1`. */
export function countersWanted(query: string): boolean {
  const q = new URLSearchParams(query);
  return q.get('stats') === '1' || q.get('counters') === '1';
}

/** What the containers an object sits in leave of it: 0 when one is hidden, else the product of their alphas. No allocation. */
export function ancestry(o: { parentContainer?: Parent | null }): number {
  let k = 1;
  for (let p = o.parentContainer; p; p = p.parentContainer) {
    if (!p.visible) return 0;
    k *= p.alpha ?? 1;
  }
  return k;
}

/** The share of the view one drawn object covers, 0 when it is hidden or clear. A scroll factor of 0 holds the object to the screen, so the view moves under it. */
export function coverOf(o: LayerLike, v: ViewLike): number {
  if (!o.visible || v.width <= 0 || v.height <= 0 || (o.alpha ?? 1) * ancestry(o) <= LAYER_ALPHA) return 0;
  const left = o.x - o.displayWidth * o.originX + v.x * (1 - o.scrollFactorX);
  const top = o.y - o.displayHeight * o.originY + v.y * (1 - o.scrollFactorY);
  const w = Math.min(left + o.displayWidth, v.right) - Math.max(left, v.x);
  const h = Math.min(top + o.displayHeight, v.bottom) - Math.max(top, v.y);
  return w > 0 && h > 0 ? (w * h) / (v.width * v.height) : 0;
}

/** Calls `visit` with each member of one layer. A static list is `of(list)`; a layer whose members come and go (the painted fog's quads) writes its own. */
export type Members = (visit: (o: LayerLike) => void) => void;

export const of = (list: readonly LayerLike[]): Members => (visit) => {
  for (let i = 0; i < list.length; i++) visit(list[i]!);
};

interface Scene {
  events: { on(e: string, fn: (...a: never[]) => void): unknown; off(e: string, fn: (...a: never[]) => void): unknown; once(e: string, fn: (...a: never[]) => void): unknown };
  children: { list: unknown[] };
  cameras: { main: { worldView: ViewLike } };
}

/** The scene's own event names (Phaser.Scenes.Events), spelled out so this file needs no engine import. */
const POST_UPDATE = 'postupdate';
const SHUTDOWN = 'shutdown';
const ADDED_TO_SCENE = 'addedtoscene';

/** the running counters' detail reader (an arrow over the instance), and the instance's own tag, so `stop` clears only its own */
let currentDetail: (() => ReturnType<FrameCounters['detail']>) | undefined;
let currentTag: object | undefined;

/** The running counters' last frame by source and layer (`window.__game.countsDetail()`); undefined when the page runs none. */
export function countsDetail(): ReturnType<FrameCounters['detail']> | undefined {
  return currentDetail?.();
}

export class FrameCounters {
  private readonly scene: Scene;
  private readonly counts: Counts;
  private readonly emitters: EmitterLike[] = [];
  private readonly lightSources: { name: string; count: () => number }[] = [];
  private readonly layerSources: { name: string; members: Members }[] = [];
  /** the last frame's layer coverage by layer, for `detail` */
  private readonly layerCover: number[] = [];
  private readonly lightCount: number[] = [];
  private view: ViewLike = { x: 0, y: 0, right: 0, bottom: 0, width: 0, height: 0 };
  private area = 0;
  /** one closure for the whole run: a layer's members add their coverage to `area` */
  private readonly visit = (o: LayerLike): void => {
    this.area += coverOf(o, this.view);
  };
  private readonly tag = {};
  private readonly onAdded = (o: unknown): void => this.track(o);
  private readonly onPost = (): void => this.frame();

  constructor(scene: Scene, counts: Counts = COUNTS) {
    this.scene = scene;
    this.counts = counts;
    counts.on = true;
    currentDetail = () => this.detail();
    currentTag = this.tag;
    resetCounts(counts);
    for (const o of scene.children.list) this.track(o);
    scene.events.on(ADDED_TO_SCENE, this.onAdded as never);
    scene.events.on(POST_UPDATE, this.onPost as never);
    scene.events.once(SHUTDOWN, (() => this.stop()) as never);
  }

  /** Registers a source of lit lights (a function giving how many it holds in view this frame). */
  light(name: string, count: () => number): void {
    this.lightSources.push({ name, count });
    this.lightCount.push(0);
  }

  /** Registers a transparent layer by name and the objects that make it. */
  layer(name: string, members: Members | readonly LayerLike[]): void {
    this.layerSources.push({ name, members: typeof members === 'function' ? members : of(members) });
    this.layerCover.push(0);
  }

  private track(o: unknown): void {
    const e = o as EmitterLike | null;
    if (e && Array.isArray(e.alive) && !this.emitters.includes(e)) {
      this.emitters.push(e);
      (o as { once?: (ev: string, fn: () => void) => void }).once?.('destroy', () => {
        const at = this.emitters.indexOf(e);
        if (at >= 0) this.emitters.splice(at, 1);
      });
    }
  }

  /** Counts the frame. Called by the scene's post-update; a test calls it by hand. */
  frame(): void {
    const t0 = performance.now();
    const c = this.counts;
    const v = this.scene.cameras.main.worldView;
    this.view.x = v.x;
    this.view.y = v.y;
    this.view.right = v.right;
    this.view.bottom = v.bottom;
    this.view.width = v.width;
    this.view.height = v.height;
    let lights = 0;
    for (let i = 0; i < this.lightSources.length; i++) {
      const n = this.lightSources[i]!.count();
      this.lightCount[i] = n;
      lights += n;
    }
    let alive = 0;
    let inView = 0;
    for (let i = 0; i < this.emitters.length; i++) {
      const e = this.emitters[i]!;
      if (!e.visible || e.active === false || (e.alpha ?? 1) * ancestry(e) <= LAYER_ALPHA) continue;
      const list = e.alive;
      alive += list.length;
      for (let k = 0; k < list.length; k++) {
        const p = list[k]!;
        if (p.x >= v.x && p.x <= v.right && p.y >= v.y && p.y <= v.bottom) inView += 1;
      }
    }
    let layers = 0;
    let cover = 0;
    for (let i = 0; i < this.layerSources.length; i++) {
      this.area = 0;
      this.layerSources[i]!.members(this.visit);
      this.layerCover[i] = this.area;
      cover += this.area;
      if (this.area >= LAYER_COVER) layers += 1;
    }
    c.lights = lights;
    c.particles = alive;
    c.particlesInView = inView;
    c.emitters = this.emitters.length;
    c.layers = layers;
    c.cover = cover;
    c.frames += 1;
    const s = c.stat;
    add(s.lights, lights);
    add(s.particles, alive);
    add(s.particlesInView, inView);
    add(s.layers, layers);
    add(s.cover, cover);
    add(s.self, performance.now() - t0);
  }

  /** The last frame by source and layer, for the console and the walks' report (allocates; never called from the frame). */
  detail(): { lights: Record<string, number>; layers: Record<string, number>; emitters: Record<string, { emitters: number; alive: number; inView: number }> } {
    const lights: Record<string, number> = {};
    const layers: Record<string, number> = {};
    const emitters: Record<string, { emitters: number; alive: number; inView: number }> = {};
    const v = this.view;
    for (const e of this.emitters) {
      const row = (emitters[e.texture?.key ?? '?'] ??= { emitters: 0, alive: 0, inView: 0 });
      row.emitters += 1;
      if (!e.visible || e.active === false || ancestry(e) === 0) continue;
      for (const p of e.alive) {
        row.alive += 1;
        if (p.x >= v.x && p.x <= v.right && p.y >= v.y && p.y <= v.bottom) row.inView += 1;
      }
    }
    this.lightSources.forEach((s, i) => (lights[s.name] = this.lightCount[i]!));
    this.layerSources.forEach((s, i) => (layers[s.name] = Math.round(this.layerCover[i]! * 100) / 100));
    return { lights, layers, emitters };
  }

  stop(): void {
    this.scene.events.off(ADDED_TO_SCENE, this.onAdded as never);
    this.scene.events.off(POST_UPDATE, this.onPost as never);
    this.counts.on = false;
    if (currentTag === this.tag) {
      currentDetail = undefined;
      currentTag = undefined;
    }
  }
}

function add(s: Stat, v: number): void {
  s.n += 1;
  s.sum += v;
  if (v > s.max) s.max = v;
}
