/**
 * The wet ground on the painted page (`?wet=1`, off without it): one quad over each ground unit in view, over the ground and under everything that stands, that
 * darkens the wet patches and lays the standing water. The patches come from one small texture (wet-view-core.ts), written only where a patch's step changed, and the
 * shader bends their edges by noise and by the ground picture's own grain. Nothing is made before the first wet day, and a dry view draws no quad and uploads nothing.
 *
 * How dark, how shiny and how a puddle looks are the owner's to pick from pictures: the numbers are in LOOK.
 */
import * as Phaser from 'phaser';
import type { CoverMasks } from './painted-cover';
import type { GroundKinds } from './painted-kinds';
import { BEAT_MS, weatherAt, type RainDays } from './wet-core';
import { DARK_SHARE, NO_PUDDLE, PATCH_ART, RegionWetField, WET_TEX, WetWindow, patchKind, patchRegions, patchView } from './wet-view-core';

/** art px to a world px */
const ART = 4;
/** over the ground (0.5), under the cloud's and the cover's shade (0.52), the walls (0.55) and everything that stands */
export const WET_DEPTH = 0.51;
export const WET_KEY = 'painted:wet-patches';
export const LOOK = {
  /** the share of the light a fully wet stone loses */
  dark: 0.34,
  /** the share of the ground a puddle covers over, on top of the darkening: what smooths the grain */
  puddle: 0.3,
  /** the sky's light on a puddle under a cloudy sky, and what the sun adds at full strength */
  sky: 0.2,
  sun: 0.14,
} as const;
/** the sky a puddle throws back, before the hour's light: a pale cool blue */
const SKY_RGB = [0.62, 0.78, 0.92] as const;
const RECTS = 8;

export const WET_FS = `
precision highp float;
uniform sampler2D uPlate;
uniform sampler2D uData;
uniform sampler2D uWater;
uniform vec4 uUnit;
uniform vec3 uFlips; // plate stored flipped, water mask read, water mask's height in art px
uniform vec2 uWaterSize;
uniform vec3 uSky;
uniform vec4 uDry[${RECTS}];
varying vec2 outTexCoord;
float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
vec2 patchAtIndex(vec2 i) { return texture2D(uData, (mod(i, ${WET_TEX}.0) + 0.5) / ${WET_TEX}.0).rg; }
vec3 plateAt(vec2 local) {
  vec2 uv = clamp(local / uUnit.zw, 0.0, 1.0);
  return texture2D(uPlate, vec2(uv.x, uFlips.x > 0.5 ? 1.0 - uv.y : uv.y)).rgb;
}
void main () {
  // the art pixel, from the unit's top left
  vec2 local = floor(vec2(outTexCoord.x, 1.0 - outTexCoord.y) * uUnit.zw) + 0.5;
  vec2 art = uUnit.xy + local;
  // the edges wander by two octaves of noise, so no side of a patch is straight
  vec2 bent = art + (vec2(noise(art / 37.0), noise(art / 37.0 + 19.7)) - 0.5) * 36.0 + (vec2(noise(art / 11.0 + 5.1), noise(art / 11.0 + 41.3)) - 0.5) * 12.0;
  vec2 g = bent / ${PATCH_ART}.0 - 0.5;
  vec2 i = floor(g);
  vec2 f = g - i;
  f = f * f * (3.0 - 2.0 * f);
  vec2 wet = mix(mix(patchAtIndex(i), patchAtIndex(i + vec2(1.0, 0.0)), f.x), mix(patchAtIndex(i + vec2(0.0, 1.0)), patchAtIndex(i + vec2(1.0, 1.0)), f.x), f.y);
  gl_FragColor = vec4(0.0);
  if (wet.r + wet.g <= 0.004) return;
  if (uFlips.y > 0.5 && texture2D(uWater, vec2(art.x / uWaterSize.x, (uFlips.z - art.y) / uWaterSize.y)).a > 0.5) return;
  vec3 here = plateAt(local);
  vec3 near = (here * 2.0 + plateAt(local + vec2(3.0, 0.0)) + plateAt(local - vec2(3.0, 0.0)) + plateAt(local + vec2(0.0, 3.0)) + plateAt(local - vec2(0.0, 3.0))) / 6.0;
  float grain = dot(here - near, vec3(0.299, 0.587, 0.114));
  // a half-wet patch fills the low dark grain first
  float dark = clamp(wet.r - grain * 3.0 * wet.r * (1.0 - wet.r), 0.0, 1.0);
  // water: on stone and earth, never on what is painted green, on a stair, the bridge or the sand
  float level = wet.g + (noise(art / 14.0 + 3.0) - 0.5) * 0.14 + (noise(art / 5.0 + 9.0) - 0.5) * 0.05 - grain * 0.5;
  // the painting's grass is often golden, red as high as green: it is told from stone and earth by how far green stands over both others
  float open = (1.0 - smoothstep(-0.06, 0.02, near.g - near.r)) * (1.0 - smoothstep(0.09, 0.16, 2.0 * near.g - near.r - near.b));
  for (int k = 0; k < ${RECTS}; k++) {
    vec4 r = uDry[k];
    vec2 d = max(r.xy - art, art - r.zw);
    open *= smoothstep(-2.0, 8.0, max(d.x, d.y));
  }
  float has = step(0.004, wet.g);
  // no water stands by a shore: the list has no letter for sand, and a bank drains into the river (read only where a puddle would be)
  if (uFlips.y > 0.5 && open * has > 0.0 && level > 0.0) {
    for (int k = 0; k < 8; k++) {
      float a = float(k) * 0.7853982;
      vec2 way = vec2(cos(a), sin(a));
      for (int step = 1; step <= 3; step++) {
        vec2 p = bent + way * (float(step) * 44.0);
        open *= 1.0 - smoothstep(0.3, 0.7, texture2D(uWater, vec2(p.x / uWaterSize.x, (uFlips.z - p.y) / uWaterSize.y)).a);
      }
    }
  }
  float pool = smoothstep(0.045, 0.1, level) * open * has;
  float halo = smoothstep(0.0, 0.085, level) * open * has;
  float alpha = dark * ${LOOK.dark.toFixed(3)} + halo * 0.08 + pool * ${LOOK.puddle.toFixed(3)};
  // the sky lies a little uneven over the water: long soft bands, no sharp mirror
  float sheen = 0.75 + 0.5 * noise(vec2(art.x / 46.0, art.y / 13.0));
  vec3 rgb = vec3(0.0, 0.012, 0.035) * dark + uSky * pool * sheen;
  gl_FragColor = vec4(rgb, alpha);
}
`;

/** A ground unit in view, in the painting's art px. */
export interface WetUnit {
  key: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface WetNow {
  tick: number;
  /** the camera's view in the painting's art px */
  view: { x: number; y: number; w: number; h: number };
  /** asked only when something is wet */
  units: () => readonly WetUnit[];
  /** the hour's light on flat ground, and the sun's strength by the weather (painted-sun.ts) */
  light: readonly [number, number, number];
  sun: number;
  /** the still water's mask texture, once the land has it, with its size in art px and the painting's height */
  water?: { key: string; w: number; h: number; top: number };
}

export interface WetLand {
  seed: number;
  width: number;
  height: number;
  ground: GroundKinds;
  cover: CoverMasks | undefined;
  /** the map region of a painting point (art px): each has its own sky */
  regionAt: (x: number, y: number) => string;
  scene: string;
}

/** how much of a patch stands under a canopy, 0 to 1 */
export function coverOfPatch(m: CoverMasks, x: number, y: number): number {
  const side = PATCH_ART / m.cfg.half;
  let sum = 0;
  let n = 0;
  for (let j = y * side; j < (y + 1) * side; j += 2) {
    for (let i = x * side; i < (x + 1) * side; i += 2) {
      if (i < 0 || j < 0 || i >= m.w || j >= m.h) continue;
      n++;
      sum += m.ray[j * m.w + i] ? 1 : m.wood[j * m.w + i] ? 0.7 : 0;
    }
  }
  return n ? sum / n : 0;
}

interface TexGL {
  gl: WebGLRenderingContext;
  glTextureUnits: { bind(t: unknown, unit: number): void };
  glWrapper: { updateTexturing(s: { texturing: { flipY: boolean; premultiplyAlpha: boolean } }): void };
}

export class PaintedWet {
  private field?: RegionWetField;
  private shares = new Float32Array(0);
  private madeFor?: WetLand;
  private regions: string[] = [];
  /** a tile's middle in each region, to ask its sky by */
  private readonly at = new Map<string, readonly [number, number]>();
  private readonly window = new WetWindow();
  private readonly quads = new Map<string, { q: Phaser.GameObjects.Shader; plate: Phaser.Textures.Texture }>();
  /** the days' rain seen or asked, by region and day: a server's game knows only today's sky over the player, so what was played through is kept here */
  private readonly seen = new Map<string, number>();
  private beat = -1;
  private raining = false;
  private sky: [number, number, number] = [0, 0, 0];
  private water: WetNow['water'];
  private readonly today = new Map<string, string>();
  private readonly restored = (): void => this.window.forget(true);
  private readonly shutdown = (): void => this.destroy();

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly origin: readonly [number, number],
    private readonly dayMs: number,
    /** the day's rain strength over a painting point (art px), undefined where and when nobody knows it */
    private readonly strengthOn: (day: number, x: number, y: number) => number | undefined,
    private readonly noCast: Set<Phaser.GameObjects.GameObject>,
  ) {
    scene.game.renderer.on('restorewebgl', this.restored);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, this.shutdown);
  }

  /** How many patches in view show anything, for a test rig. */
  get wet(): number {
    return this.window.wet;
  }

  hide(): void {
    for (const { q } of this.quads.values()) q.setVisible(false);
  }

  private rainOf(region: string): RainDays {
    return {
      dayMs: this.dayMs,
      strength: (day) => {
        const key = `${region}:${day}`;
        const known = this.strengthOn(day, ...this.at.get(region)!);
        if (known !== undefined) this.seen.set(key, known);
        return known ?? this.seen.get(key) ?? 0;
      },
    };
  }

  /** Once a beat, shown or not (indoors too): today's sky over every region is taken note of. */
  note(land: WetLand, tick: number): void {
    const beat = Math.floor(tick / BEAT_MS);
    if (beat === this.beat && this.madeFor?.ground === land.ground && this.madeFor.cover === land.cover) return;
    this.beat = beat;
    if (this.madeFor?.ground !== land.ground || this.madeFor.cover !== land.cover) this.lay(land);
    const day = Math.floor(tick / this.dayMs);
    this.raining = false;
    for (const id of this.at.keys()) {
      const rain = this.rainOf(id);
      const now = `${day}:${rain.strength(day)}`;
      const was = this.today.get(id);
      // the sky's answer for today changed (a server's first word, a forced sky): the region's patches are worked out again
      if (was !== now && was?.startsWith(`${day}:`)) this.field?.refresh(id);
      this.today.set(id, now);
      if (!this.field) this.raining ||= weatherAt(rain, beat * BEAT_MS).dose > 0;
    }
  }

  /** the land's patches by region, once a land */
  private lay(land: WetLand): void {
    const rect = { x: 0, y: 0, w: Math.ceil(land.width / PATCH_ART), h: Math.ceil(land.height / PATCH_ART) };
    this.regions = patchRegions(land.seed, rect, (tx, ty) => land.regionAt(tx * PATCH_ART * 2, ty * PATCH_ART * 2));
    this.at.clear();
    this.today.clear();
    for (let y = 0; y < rect.h; y++) {
      for (let x = 0; x < rect.w; x++) {
        const [px, py] = [(x + 0.5) * PATCH_ART, (y + 0.5) * PATCH_ART];
        const id = land.regionAt(px, py);
        if (!this.at.has(id)) this.at.set(id, [px, py]);
      }
    }
    for (const id of this.regions) if (!this.at.has(id)) this.at.set(id, [0, 0]);
    this.field = undefined;
    this.madeFor = land;
  }

  step(land: WetLand, now: WetNow): void {
    this.note(land, now.tick);
    // no field before the first rain: a dry valley works out nothing but the day's weather
    if (!this.field) {
      if (!this.raining) return this.hide();
      this.make(land);
    }
    const field = this.field!;
    field.advance(now.tick);
    const writes = this.window.sync(field, this.shares, patchView(now.view.x, now.view.y, now.view.w, now.view.h));
    if (writes.length) this.upload(writes);
    if (!this.window.wet) return this.hide();
    this.light(now);
    // the water's mask came after the quads were made: they are made again with it
    if (now.water?.key !== this.water?.key) this.remake();
    this.water = now.water;
    const shown = new Set<string>();
    for (const u of now.units()) {
      shown.add(u.key);
      let had = this.quads.get(u.key);
      // a unit streamed out and back in has a new texture under the old name
      if (had && had.plate !== this.scene.textures.get(u.key)) {
        had.q.destroy();
        had = undefined;
      }
      (had?.q ?? this.quad(land, u)).setVisible(true);
    }
    for (const [key, { q }] of this.quads) {
      if (shown.has(key)) continue;
      q.setVisible(false);
      if (!this.scene.textures.exists(key)) {
        q.destroy();
        this.quads.delete(key);
      }
    }
  }

  private make(land: WetLand): void {
    const rect = { x: 0, y: 0, w: Math.ceil(land.width / PATCH_ART), h: Math.ceil(land.height / PATCH_ART) };
    const kinds = Array.from({ length: rect.w * rect.h }, (_, i) => patchKind(land.ground, land.seed, i % rect.w, Math.floor(i / rect.w)));
    this.shares = Float32Array.from(kinds, (k) => (k === 'water' ? 0 : DARK_SHARE[k]));
    const cover = land.cover;
    this.field = new RegionWetField(
      land.seed,
      rect,
      this.regions,
      (x, y) => kinds[y * rect.w + x]!,
      (x, y) => (cover ? coverOfPatch(cover, x, y) : 0),
      (id) => this.rainOf(id),
    );
    if (!this.scene.textures.exists(WET_KEY)) this.scene.textures.createCanvas(WET_KEY, WET_TEX, WET_TEX)?.setFilter(Phaser.Textures.FilterMode.NEAREST);
  }

  private upload(writes: ReturnType<WetWindow['sync']>): void {
    const r = this.scene.game.renderer as unknown as TexGL;
    const tex = this.scene.textures.get(WET_KEY).source[0]?.glTexture;
    if (!tex || !r.gl) return;
    r.glTextureUnits.bind(tex, 0);
    r.glWrapper.updateTexturing({ texturing: { flipY: false, premultiplyAlpha: false } });
    for (const w of writes) r.gl.texSubImage2D(r.gl.TEXTURE_2D, 0, w.x, w.y, w.w, 1, r.gl.RGBA, r.gl.UNSIGNED_BYTE, w.data);
  }

  /** the sky a puddle shows now: the hour's light on the ground, brighter and warmer the more sun the weather lets through */
  private light({ light, sun }: WetNow): void {
    const luma = 0.299 * light[0] + 0.587 * light[1] + 0.114 * light[2];
    const k = LOOK.sky + LOOK.sun * sun;
    for (let c = 0; c < 3; c++) this.sky[c] = k * SKY_RGB[c]! * (luma + (light[c]! - luma) * (0.4 + 0.6 * sun));
  }

  private quad(land: WetLand, u: WetUnit): Phaser.GameObjects.Shader {
    const dry = [...(NO_PUDDLE[land.scene] ?? [])];
    const rects = Array.from({ length: RECTS }, (_, i) => [...(dry[i] ?? [-1e4, -1e4, -1e4, -1e4])]).flat();
    const plate = this.scene.textures.get(u.key).source[0]!;
    const textures = [u.key, WET_KEY, this.water?.key ?? u.key];
    const hasWater = !!this.water;
    const q = this.scene.add.shader(
      {
        name: 'painted-wet',
        fragmentSource: WET_FS,
        setupUniforms: (set: (name: string, value: unknown) => void) => {
          const w = this.water;
          set('uPlate', 0);
          set('uData', 1);
          set('uWater', 2);
          set('uUnit', [u.x, u.y, u.w, u.h]);
          set('uFlips', [(plate.glTexture as unknown as { flipY?: boolean }).flipY ? 1 : 0, hasWater ? 1 : 0, w?.top ?? 0]);
          set('uWaterSize', [w?.w ?? 1, w?.h ?? 1]);
          set('uSky', this.sky);
          set('uDry[0]', rects);
        },
      } as unknown as Phaser.Types.GameObjects.Shader.ShaderQuadConfig,
      this.origin[0] + u.x / ART,
      this.origin[1] + u.y / ART,
      u.w / ART,
      u.h / ART,
      textures,
    );
    q.setOrigin(0).setDepth(WET_DEPTH);
    this.noCast.add(q);
    this.quads.set(u.key, { q, plate: this.scene.textures.get(u.key) });
    return q;
  }

  private remake(): void {
    for (const { q } of this.quads.values()) q.destroy();
    this.quads.clear();
  }

  destroy(): void {
    this.scene.game.renderer.off('restorewebgl', this.restored);
    this.scene.events.off(Phaser.Scenes.Events.SHUTDOWN, this.shutdown);
    this.remake();
    // the next one counts on a texture of zeros
    if (this.scene.textures.exists(WET_KEY)) this.scene.textures.remove(WET_KEY);
  }
}
