/**
 * The lighting ladder's layers (LIGHTING.md, the owner's C of 30.10; STYLE sections 4 and 5), drawn over the valley
 * the way cast-layer.ts draws the shadows: the numbers are light.ts's, this file only lays them.
 *
 * - **The shade.** One render texture over the view holds the hour's shade (params `light.keys`: the dusk's gold and
 *   red and the night's ink, one colour per minute), multiplied over everything under it. Lamps cut their pools out
 *   with a smooth falloff, windows and fires use STYLE 5's two hard steps, and the ring around the player holds only
 *   the shade that keeps the ground at the readable floor (`light.read`). A lit window's glass is drawn over it.
 * - **The pools.** A second render texture holds the added light: the stepped discs of windows and fires, followed
 *   by the lamps using the same falloff as their shade cut. In WebGL the brighter channel wins where a lamp overlaps
 *   another pool. The lamps' heads draw last. It is added over the shade.
 *
 * - **The heads.** On a painted land a lamp head's glow is one smooth stamp (light.ts `headGlowPct`) in a third render
 *   texture, read between its texels on the way to the screen; it shows only while such a head glows.
 *
 * The shade and the pools are at art pixels (4 a world unit), so every step is whole art pixels; all three are only as large as the
 * view. Nothing is drawn while no light paints and the shade is clear (the day).
 */
import * as Phaser from 'phaser';
import type { Sun } from './cast';
import { boxRound } from './light-box';
import { SQUASH } from './ring';

import {
  HEAD_GLOW,
  headGlowEnd,
  headGlowPct,
  POOL_RADIUS,
  POOL_STEPS,
  READ,
  WINDOW,
  cutAt,
  lampPoolWeight,
  lumaOf,
  poolAt,
  poolColour,
  poolDisc,
  PAINTED_LIGHTS,
  paintedPoolTexel,
  poolSun,
  readableAlpha,
  washAt,
  type LightKey,
  type LightKind,
} from './light';

/** How often a flame's pool takes a new breath, ms: the flicker reads on this beat, so the layers redraw no faster. */
const FLICKER_MS = 250;
/**
 * The layers' corner steps by this many world units and they reach one step past the view (as the cast layer's do):
 * the camera scrolls inside them, so a walk does not redraw them while nothing else changed.
 */
const SNAP = 32;
/** Art pixels a world unit: the layers are drawn on the art grid. */
const ART = 4;
/** World units a tile. */
const TILE = 16;
const LAMP_MASK = 'light-lamp-falloff';
/** a painted land's lamp head glow, one smooth stamp (light.ts headGlowPct) */
const HEAD_SMOOTH = 'light-head-smooth';
/** how far its texture reaches from the head's texel on every side, art px: one past the glow's end */
const HEAD_REACH = Math.ceil(headGlowEnd()) + 1;
const LAMP_BLENDS = new WeakMap<Phaser.Renderer.WebGL.WebGLRenderer, number>();

function lampBlend(renderer: Phaser.Renderer.WebGL.WebGLRenderer): number {
  const gl = renderer?.gl;
  if (!gl) return Phaser.BlendModes.NORMAL;
  const existing = LAMP_BLENDS.get(renderer);
  if (existing !== undefined) return existing;
  // MAX is core in WebGL2 (the game's context, game.ts webgl2), an extension in WebGL 1
  const max = (gl as unknown as { MAX?: number }).MAX ?? gl.getExtension('EXT_blend_minmax')?.MAX_EXT;
  if (max === undefined) return Phaser.BlendModes.NORMAL;
  renderer.addBlendMode([gl.ONE, gl.ONE], max);
  const blend = renderer.blendModes.length - 1;
  LAMP_BLENDS.set(renderer, blend);
  return blend;
}

/**
 * Art px of ground a standing thing's footprint is deep under a pool's light (cast.ts `Sun.thick`): a light level with a post or a stone casts a band, not a ruled line one art px thick
 * across the ground (seen once the night's shadows showed again, track #1204 contact step 1). Her own is deeper (her-shadow.ts HER_SHADOW.depth, a body's width).
 */
export const NIGHT_THICK = 4;

/** One thing that gives light. The scene moves it and switches it; the layer reads it every frame. */
export interface Light {
  kind: LightKind;
  /** the pool's centre on the ground, world units */
  x: number;
  y: number;
  /** a lamp's head, where its glow sits */
  head?: { x: number; y: number; tint?: number };
  /** false: the night pool of a painted land lights this light's ground (world.ts addLamp, the camp's fire), so the layer draws a lamp's head glow alone and no pool or cut of its own; nightSun still casts from it */
  ground?: boolean;
  /** a burning fire dims with its last wood, 0 to 1 */
  strength: number;
  wood?: number;
  on: boolean;
  /** a lit window's own glass, drawn over the shade so it shines through the night */
  glass?: Phaser.GameObjects.Image;
  /** the flicker's phase: a flame's pool breathes (with motion on) */
  phase: number;
  /** a living fire's breath (CR-110), set by the scene: its strength and its pool's radius as factors around 1; the phase's flicker stands in without it */
  breath?: { gain: number; radius: number };
}

export class LightLayer {
  private readonly scene: Phaser.Scene;
  private readonly table: readonly LightKey[];
  private readonly read: { floor: number };
  private readonly shade: Phaser.GameObjects.RenderTexture;
  private readonly pools: Phaser.GameObjects.RenderTexture;
  /** a painted land's lamp heads, each one smooth glow (night-pool-smooth) */
  private readonly heads: Phaser.GameObjects.RenderTexture;
  private readonly lampBlend: number;
  private readonly lights: Light[] = [];
  private w = 0;
  private h = 0;
  /** the minute `wash` was read at */
  private washMinute = Number.NaN;
  /** the lights that give light in this frame, reused from frame to frame */
  private readonly lit: { l: Light; gate: number; flick: number }[] = [];
  /**
   * What the two textures hold now: a frame that would draw the same leaves them as they are. The view and the lights (x, y, gate, flicker; `keyLen` numbers of `key.lights` are the lights')
   * are both textures' inputs, the hour's colour and the ring the shade's alone. `keyNow` is the frame's own scratch for the lights, swapped in when they changed.
   */
  private readonly key = { ox: Number.NaN, oy: 0, w: 0, h: 0, tint: 0, alpha: 0, rx: 0, ry: 0, lights: new Float64Array(0) };
  private keyNow = new Float64Array(0);
  private keyLen = -1;
  /** The textures it draws over the view, for the layer counter (B16): the hour's shade, the pools' added light, then a painted land's smooth lamp heads. */
  readonly textures: readonly Phaser.GameObjects.RenderTexture[];
  /** the shade's colour and alpha now, for a still and a test */
  wash = { tint: 0, alpha: 0 };

  constructor(scene: Phaser.Scene, table: readonly LightKey[], read: { floor: number }, depth: { shade: number; pools: number }) {
    this.scene = scene;
    this.table = table;
    this.read = read;
    this.lampBlend = lampBlend(scene.renderer as Phaser.Renderer.WebGL.WebGLRenderer);
    this.makeTextures();
    this.shade = scene.add.renderTexture(0, 0, 4, 4).setOrigin(0).setDepth(depth.shade).setBlendMode(Phaser.BlendModes.MULTIPLY).setScale(1 / ART).setVisible(false);
    this.pools = scene.add.renderTexture(0, 0, 4, 4).setOrigin(0).setDepth(depth.pools).setBlendMode(Phaser.BlendModes.ADD).setScale(1 / ART).setVisible(false);
    // a painted land's lamp heads: one smooth glow each, read between its texels on the way to the screen (night-pool-smooth), where the classic door's stays in whole art pixels
    this.heads = scene.add.renderTexture(0, 0, 4, 4).setOrigin(0).setDepth(depth.pools).setBlendMode(Phaser.BlendModes.ADD).setScale(1 / ART).setVisible(false);
    this.textures = [this.shade, this.pools, this.heads];
  }

  add(light: Omit<Light, 'phase' | 'strength' | 'on'> & Partial<Pick<Light, 'strength' | 'on'>>): Light {
    const l: Light = { strength: 1, on: true, phase: Math.random() * Math.PI * 2, ...light };
    this.lights.push(l);
    return l;
  }

  /** How many lights gave light in the last frame's view (the counters, B14). */
  get litCount(): number {
    return this.lit.length;
  }

  /** the share a dark storm by day lights the lamps and the windows with (storm-light.ts stormShare) */
  storm = 0;

  /** a measure's lever (`hold=nohourshade`, hold-levers.ts): the hour's shade is not drawn over the view */
  noShade = false;

  /** a measure's lever (`hold=wholelights`, light-box.ts): the added light's two pictures are drawn over the whole view, with light in them or not */
  whole = false;

  /** The shade's alpha inside the ring around the player now: the hour's, or the floor's if that is less. */
  ringAlpha(alpha: number, ink: number): number {
    return Math.min(alpha, readableAlpha(this.read.floor, lumaOf(READ.ground), lumaOf(ink)));
  }

  /**
   * Draws the minute's shade and pools around the view. `player` is the readable ring's centre, `flicker` true
   * with motion on (a flame's pool breathes), `time` the scene's clock for the flicker.
   */
  update(minute: number, view: Phaser.Geom.Rectangle, player: { x: number; y: number } | undefined, time: number, flicker: boolean): void {
    // the wash is a function of the minute alone: read again only when the minute moves
    if (minute !== this.washMinute) {
      this.wash = washAt(this.table, minute);
      this.washMinute = minute;
    }
    const ox = Math.floor(view.x / SNAP) * SNAP;
    const oy = Math.floor(view.y / SNAP) * SNAP;
    const w = (Math.ceil(view.width / SNAP) + 1) * SNAP * ART;
    const h = (Math.ceil(view.height / SNAP) + 1) * SNAP * ART;
    if (w !== this.w || h !== this.h) {
      this.w = w;
      this.h = h;
      this.shade.resize(w, h);
      this.pools.resize(w, h);
      this.heads.resize(w, h);
      this.heads.texture?.setFilter(Phaser.Textures.FilterMode.LINEAR);
    }
    // read on a beat of FLICKER_MS, not every frame, so a still view redraws its layers a few times a second at most
    const beat = Math.floor(time / FLICKER_MS) * FLICKER_MS;
    const lit = this.lit;
    let n = 0;
    for (const l of this.lights) {
      // in fiftieths, so the hour's slow rise redraws the layers a few times an hour, not every minute
      const breath = flicker ? l.breath : undefined;
      const wood = flicker ? l.wood ?? 0 : 0;
      const gate = l.on ? Math.round(50 * poolAt(minute, l.kind, this.storm) * l.strength * (breath?.gain ?? 1) * (1 + 0.55 * wood)) / 50 : 0;
      // a lit window's glass shows with its pool, at the hour's strength
      if (l.glass) l.glass.setVisible(gate > 0).setAlpha(gate);
      if (gate <= 0) continue;
      const [rx, ry] = POOL_RADIUS[l.kind];
      const reach = Math.max(rx, ry) * TILE * (1 + 0.35 * wood) + 16;
      if (l.x + reach < view.x || l.x - reach > view.right || l.y + reach < view.y || l.y - reach > view.bottom + 32) continue;
      // a flame's pool breathes a little (LIGHTING C: the shape a flicker gives the light); a lamp's glass holds it still
      const amp = l.kind === 'fire' ? 0.04 : 0;
      const flick = breath ? Math.round(100 * breath.radius) / 100 : flicker && amp > 0 ? Math.round(100 * (1 + amp * Math.sin(beat / 173 + l.phase) * Math.sin(beat / 419 + l.phase * 1.7))) / 100 : 1;
      const e = (lit[n] ??= { l, gate, flick });
      e.l = l;
      e.gate = gate;
      e.flick = flick * (1 + 0.35 * wood);
      n += 1;
    }
    lit.length = n;
    // the shade: the hour's colour over the view, the pools cut out of it
    const shading = this.wash.alpha > 0;
    this.shade.setVisible(shading && !this.noShade).setPosition(ox, oy);
    // a painted land's lights give their ground to the night pool (`ground` false), so with those alone nothing is ever laid in the pools' picture: it is not drawn
    const poolsOn = n > 0 && (this.whole || lit.some(({ l }) => l.ground !== false));
    this.pools.setVisible(poolsOn).setPosition(ox, oy);
    // the smooth heads' layer shows only where a painted lamp's head glows: the classic door and a land with no such lamp draw no empty full-view layer
    const headsOn = lit.some(({ l }) => l.head !== undefined && l.ground === false);
    this.heads.setVisible(headsOn).setPosition(ox, oy);
    // the ring is drawn only while the hour's shade is darker than the floor allows (the night): only then does it move the layer
    const keep = this.ringAlpha(this.wash.alpha, this.wash.tint);
    const ring = player && shading && keep < this.wash.alpha ? player : undefined;
    const rx = ring ? Math.round((ring.x - ox) * ART) : -1;
    const ry = ring ? Math.round((ring.y - oy) * ART) : -1;
    // each texture redraws on its own inputs: the view and the lights are both's, the hour's colour and the ring are the shade's alone, so a walk through the night moves the ring and leaves the pools as they are
    const lights = this.key.lights;
    let same = n * 4 === this.keyLen;
    const next = (this.keyNow.length >= n * 4 ? this.keyNow : (this.keyNow = new Float64Array(n * 4 + 16)));
    for (let i = 0; i < n; i += 1) {
      const e = lit[i]!;
      const o = i * 4;
      next[o] = e.l.x;
      next[o + 1] = e.l.y;
      next[o + 2] = e.gate;
      next[o + 3] = e.flick;
      if (same && (lights[o] !== e.l.x || lights[o + 1] !== e.l.y || lights[o + 2] !== e.gate || lights[o + 3] !== e.flick)) same = false;
    }
    const k = this.key;
    const view4 = k.ox === ox && k.oy === oy && k.w === w && k.h === h;
    const poolsSame = view4 && same;
    const shadeSame = poolsSame && k.tint === this.wash.tint && k.alpha === this.wash.alpha && k.rx === rx && k.ry === ry;
    // nothing moved since the last draw: the textures already hold this frame
    if (shadeSame) return;
    k.ox = ox;
    k.oy = oy;
    k.w = w;
    k.h = h;
    k.tint = this.wash.tint;
    k.alpha = this.wash.alpha;
    k.rx = rx;
    k.ry = ry;
    this.keyLen = n * 4;
    k.lights = next;
    this.keyNow = lights;
    const at = (x: number, y: number) => ({ x: Math.round((x - ox) * ART), y: Math.round((y - oy) * ART) });
    if (shading) {
      this.shade.clear();
      // opaque, at the multiply's own factor (1 - a + a x colour a channel): the layer then multiplies the valley by it
      // exactly, and a cut that takes alpha away leaves the valley as it is
      this.shade.fill(shadeFactor(this.wash.tint, this.wash.alpha), 1);
      // the ring around the player keeps the ground at the floor: the readable shade there, never darker; drawn first,
      // so a pool inside the ring still cuts it
      if (ring) this.shade.stamp('light-ring', undefined, rx, ry, { tint: shadeFactor(this.wash.tint, keep) });
      for (const { l, gate, flick } of lit) {
        if (l.ground === false) continue;
        const p = at(l.x, l.y);
        this.shade.stamp(l.kind === 'lamp' ? LAMP_MASK : `light-cut-${l.kind}`, undefined, p.x, p.y, { alpha: gate, scale: flick, blendMode: Phaser.BlendModes.ERASE });
      }
      this.shade.render();
    }
    // the pools: every light's outermost step first, the innermost last, so the brightest step that reaches a pixel wins (the heads' smooth glow is one stamp each, in its own layer)
    if (n === 0 || poolsSame) return;
    if (poolsOn) this.pools.clear();
    if (headsOn) {
      this.heads.clear();
      // drawn only where a glow lies: its stamp reaches HEAD_REACH texels from the head, and the picture is read between its texels, one further. No glow in the picture: an empty corner of it
      const glows = lit.flatMap(({ l }) => (l.head && l.ground === false ? [[at(l.head.x, l.head.y).x, at(l.head.x, l.head.y).y] as const] : []));
      const b = this.whole ? { x: 0, y: 0, w, h } : (boxRound(glows, HEAD_REACH + 2, w, h) ?? { x: 0, y: 0, w: 1, h: 1 });
      this.heads.setCrop(b.x, b.y, b.w, b.h);
    }
    for (let i = POOL_STEPS.length - 1; i >= 0; i -= 1) {
      const step = POOL_STEPS[i]!;
      for (const { l, gate, flick } of lit) {
        if (l.kind === 'lamp' || l.ground === false) continue;
        const p = at(l.x, l.y);
        this.pools.stamp(`light-pool-${l.kind}-${i}`, undefined, p.x, p.y, { tint: poolColour(step, gate), scale: flick });
      }
    }
    for (const { l, gate } of lit) {
      if (l.kind !== 'lamp' || l.ground === false) continue;
      const p = at(l.x, l.y);
      this.pools.stamp(LAMP_MASK, undefined, p.x, p.y, { tint: poolColour(POOL_STEPS[0]!, gate), blendMode: this.lampBlend });
    }
    for (const { l, gate } of lit) {
      if (!l.head) continue;
      const p = at(l.head.x, l.head.y);
      // on a painted land (its ground lit by the night pool) the glow is one smooth stamp at the centre the steps show (headGlowPct)
      if (l.ground === false) {
        this.heads.stamp(HEAD_SMOOTH, undefined, p.x, p.y, { tint: poolColour({ edge: 1, tint: l.head.tint ?? HEAD_GLOW.tint, pct: headGlowPct(0) }, gate) });
        continue;
      }
      for (const [j, s] of HEAD_GLOW.steps.map((s, j) => [j, s] as const).reverse()) {
        this.pools.stamp(`light-head-${j}`, undefined, p.x, p.y, { tint: poolColour({ edge: 1, tint: HEAD_GLOW.tint, pct: s.pct }, gate) });
      }
    }
    if (poolsOn) this.pools.render();
    if (headsOn) this.heads.render();
  }

  /**
   * The sun of the light whose pool the feet at (x, y) stand in, by night (STYLE 4): the nearest lit pool that holds
   * them. A light's own post (its foot within a quarter tile) casts nothing from it. The sun carries the light the pool adds at the
   * feet (the painted pool's step there, her-shadow.ts herSuns' same sum), which a painted land's shadow takes away.
   */
  nightSun(x: number, y: number, minute: number, alpha: number): Sun | undefined {
    // the nearest light whose pool holds the feet is found first, and its sun made once: the lights are many and a caster stands in the reach of few
    let from: Light | undefined;
    let near = Infinity;
    let gateOf = 0;
    let reach = 0;
    for (const l of this.lights) {
      const wood = l.wood ?? 0;
      const gate = l.on ? poolAt(minute, l.kind, this.storm) * l.strength * (1 + 0.55 * wood) : 0;
      if (gate <= 0) continue;
      const r = POOL_RADIUS[l.kind][0] * TILE * (1 + 0.35 * wood);
      // the pool's reach on the ground, at the camera's slant (light.ts poolGroundDistance): the feet's distance down counts 1 / SQUASH
      const dx = x - l.x;
      const dy = (y - l.y) / SQUASH;
      // a distance is never under either of its legs: a light whose box (by more than a millionth) the feet lie outside is out of reach without the root
      const wide = r * 1.000001;
      if (Math.abs(dx) > wide || Math.abs(dy) > wide) continue;
      const d = Math.hypot(dx, dy);
      if (d < TILE / 4 || d > r || d >= near) continue;
      near = d;
      from = l;
      gateOf = gate;
      reach = r;
    }
    if (!from) return undefined;
    const sun = poolSun(x - from.x, y - from.y, reach, alpha, gateOf, near);
    // the pool's step at the feet, in art px about its centre (the pool's radius in art px is ART per world px)
    const c = Math.round(reach * ART);
    const level = paintedPoolTexel(Math.round(c + (x - from.x) * ART - 0.5), Math.round(c + (y - from.y) * ART - 0.5), c, reach * ART);
    // every kind of the layer is a row of the night pool's table: a lit window's colour is its glass's (track #1204)
    const lamp = PAINTED_LIGHTS[from.kind].lamp;
    return sun && { ...sun, thick: NIGHT_THICK, soft: true, add: [lamp[0]! * gateOf * level, lamp[1]! * gateOf * level, lamp[2]! * gateOf * level] };
  }

  /** Hides both layers, for the plain valley or a scene that is leaving. */
  hide(): void {
    this.key.ox = Number.NaN;
    this.shade.setVisible(false);
    this.pools.setVisible(false);
    this.heads.setVisible(false);
  }

  /** The discs every light is drawn with, made once: a texture per pool step and kind, a cut per kind, the heads, the ring. */
  private makeTextures(): void {
    const tex = this.scene.textures;
    const make = (key: string, w: number, h: number, fill: (x: number, y: number) => number) => {
      if (tex.exists(key)) return;
      const t = tex.createCanvas(key, w, h);
      if (!t) return;
      const img = t.getContext().createImageData(w, h);
      for (let y = 0; y < h; y += 1) {
        for (let x = 0; x < w; x += 1) {
          const a = fill(x, y);
          if (a <= 0) continue;
          const i = 4 * (y * w + x);
          img.data[i] = 255;
          img.data[i + 1] = 255;
          img.data[i + 2] = 255;
          img.data[i + 3] = Math.round(255 * a);
        }
      }
      t.getContext().putImageData(img, 0, 0);
      t.refresh();
      t.setFilter(Phaser.Textures.FilterMode.NEAREST);
    };
    for (const kind of Object.keys(POOL_RADIUS) as LightKind[]) {
      const [rx, ry] = POOL_RADIUS[kind].map((r) => r * TILE * ART) as [number, number];
      const w = 2 * Math.ceil(rx) + 1;
      const h = 2 * Math.ceil(ry) + 1;
      const distance = (x: number, y: number) => Math.hypot((x - (w - 1) / 2) / rx, (y - (h - 1) / 2) / ry);
      if (kind === 'lamp') {
        make(LAMP_MASK, w, h, (x, y) => lampPoolWeight(distance(x, y)));
        continue;
      }
      for (let i = 0; i < POOL_STEPS.length; i += 1) {
        const d = poolDisc(rx, ry, i);
        make(`light-pool-${kind}-${i}`, d.w, d.h, (x, y) => d.mask[y * d.w + x]!);
      }
      // the cut is the share of the shade a pixel loses: all of it inside, half in the ring (STYLE 5)
      make(`light-cut-${kind}`, w, h, (x, y) => 1 - cutAt(distance(x, y), (x + y) % 2 === 1));
    }
    // the smooth head glow, its share of its centre at each texel (headGlowPct), one art px past its end on every side
    const hr = HEAD_REACH;
    make(HEAD_SMOOTH, 2 * hr + 1, 2 * hr + 1, (x, y) => headGlowPct(Math.hypot(x - hr, y - hr)) / headGlowPct(0));
    HEAD_GLOW.steps.forEach((s, j) => {
      const n = 2 * s.r + 1;
      make(`light-head-${j}`, n, n, (x, y) => (Math.hypot(x - s.r, y - s.r) <= s.r ? 1 : 0));
    });
    const r = READ.ring * TILE * ART;
    const n = 2 * r + 1;
    // the ring's edge steps like a pool's, checkered over the dither, so its rim is whole pixels too
    make('light-ring', n, n, (x, y) => (cutAt(Math.hypot(x - r, y - r) / r, (x + y) % 2 === 1) < 1 ? 1 : 0));
  }
}

/** The colour a multiply of `tint` at `alpha` multiplies by, as one opaque colour: 1 - a + a x tint, a channel. */
export function shadeFactor(tint: number, alpha: number): number {
  const ch = (shift: number) => Math.round(255 * (1 - alpha) + ((tint >> shift) & 0xff) * alpha);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/**
 * A lit window drawn in code (no new sprite, STYLE 5): the building's own sprite with only its glass kept, the dark
 * pane in `#eda83a` and the light one in `#f8de62`. Undefined when the sprite holds no glass. The texture is made once
 * per sprite and frame and kept; the box is the glass's bounds in the frame's pixels, for the pool in front of it.
 */
export function litWindow(scene: Phaser.Scene, key: string, frame?: string | number): { key: string; box: { x: number; y: number; w: number; h: number } } | undefined {
  const out = `${key}#lit`;
  const f = scene.textures.getFrame(key, frame);
  if (!f) return undefined;
  const source = f.source.image as CanvasImageSource | null;
  if (!source) return undefined;
  const canvas = document.createElement('canvas');
  canvas.width = f.cutWidth;
  canvas.height = f.cutHeight;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return undefined;
  ctx.drawImage(source, f.cutX, f.cutY, f.cutWidth, f.cutHeight, 0, 0, f.cutWidth, f.cutHeight);
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = img.data;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -1;
  let y1 = -1;
  for (let i = 0; i < d.length; i += 4) {
    const rgb = ((d[i] ?? 0) << 16) | ((d[i + 1] ?? 0) << 8) | (d[i + 2] ?? 0);
    const g = (d[i + 3] ?? 0) >= 128 ? WINDOW.glass.indexOf(rgb as (typeof WINDOW.glass)[number]) : -1;
    if (g < 0) {
      d[i + 3] = 0;
      continue;
    }
    const c = WINDOW.lit[g]!;
    d[i] = (c >> 16) & 0xff;
    d[i + 1] = (c >> 8) & 0xff;
    d[i + 2] = c & 0xff;
    d[i + 3] = 255;
    const p = i / 4;
    const x = p % canvas.width;
    const y = Math.floor(p / canvas.width);
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  if (x1 < 0) return undefined;
  if (!scene.textures.exists(out)) {
    const t = scene.textures.createCanvas(out, canvas.width, canvas.height);
    if (!t) return undefined;
    t.getContext().putImageData(img, 0, 0);
    t.refresh();
    t.setFilter(Phaser.Textures.FilterMode.NEAREST);
  }
  return { key: out, box: { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 } };
}
