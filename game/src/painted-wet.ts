/**
 * The wet ground on the painted page (`?wet=1`, off without it): one quad over each ground unit in view, over the ground and under everything that stands, that
 * darkens the wet patches and lays the standing water. The patches come from one small texture (wet-view-core.ts), written only where a patch's step changed, and the
 * shader bends their edges by noise and by the ground picture's own grain. Nothing is made before the first wet day, and a dry view draws no quad and uploads nothing.
 *
 * Standing water lies by the ground's height as the painting's light tells it (puddle-core.ts): the joints first, a raised stone last. It gives back the hour's sky, the pieces that stand by
 * it (a small mirror picture, painted-puddle.ts) and her (from her own sheet), all broken by the rings of what touches it.
 *
 * How dark, how shiny and how a puddle looks are the owner's to pick from pictures: the numbers are in LOOK.
 */
import * as Phaser from 'phaser';
import { RICH } from './config';
import type { CoverMasks } from './painted-cover';
import { BEAT_MS, weatherAt, type Fall, type RainDays } from './wet-core';
import { GroundRead, PANES, PuddleMarks, PuddleMirror, type MirrorPiece } from './painted-puddle';
import { WetCells, blitConfig, type WetPart } from './painted-wet-cells';
import { MIRROR_KEY, WetGround, type WetTargets } from './painted-wet-ground';
import { BAKED_GLSL, NOISE_GLSL, PRINTS, PuddleRings, RINGS, TOUCH, WetSoles, openBeside, shoreOpen, type MirrorBox, type Print, type Toucher } from './puddle-core';
import type { GroundKinds, WaterMask } from './painted-kinds';
import { DARK_SHARE, NO_PUDDLE, PATCH_ART, RegionWetField, SET_SPOTS, WET_TEX, WetWindow, darkUnder, patchKind, patchRegions, patchView, type WetWrite } from './wet-view-core';

/** art px to a world px */
const ART = 4;
/** over the ground (0.5), under the cloud's and the cover's shade (0.52), the walls (0.55) and everything that stands */
export const WET_DEPTH = 0.51;
export const WET_KEY = 'painted:wet-patches';
export const LOOK = {
  /** the share of the light a fully wet stone loses */
  dark: 0.34,
  /** the share of the light the bed loses under a film of water, and what the depth adds */
  bed: 0.34,
  deep: 0.24,
  /** the wet rim's darkening */
  rim: 0.36,
  /** how much of the picture on the water is the sky's, how much more where something is mirrored */
  mirror: 0.42,
  body: 0.2,
  /**
   * What stands by the water, a wall or a trunk: how much of it the water gives back (the rest stays the sky's), how much of its own drawing's contrast is left, and how far a level ripple
   * throws it aside, art px. With its full drawing, dark outline and all, it read as a piece lying in the puddle.
   */
  piece: 0.8,
  drawing: 0.5,
  ripple: 5,
  /** a lit window in the water: how much more of the picture it is, how much of its own light it keeps (a picture in the water is never brighter than what it shows), how far it is drawn out */
  lamp: 0.2,
  glow: 0.72,
  streak: 1.6,
  /** the sky's light under a cloudy sky, and what the sun adds at full strength */
  sky: 0.9,
  sun: 0.2,
  /** the light on a ring's crest, and on the water's edge */
  crest: 0.35,
  edge: 0.1,
} as const;
/** the pieces that lie on the ground or are sunk in it and get wet with it: without them a loose stone stands out pale from the wet ground. A ruin is one drawing of its wall, the rubble at its foot and at times its floor, and none has a roof: it gets wet whole. */
export const WET_PIECES: ReadonlySet<string> = new Set(['rock', 'snag', 'ruin', 'arch']);
/** the same of the game's own things, by their picture, in whatever copy the land drew it */
export const WET_KIT = /(?:props\/(?:log_fallen|log_mossy|fallen_branches|rock_mossy|rock_small|rock_stones|rubble|pebbles)|items\/(?:stone|stone_small))$/;
/** the share of its colour a piece keeps on ground this dark (0 to 1): the ground's own loss, a little less in blue */
export const wetPiece = (dark: number): [number, number, number] => [1 - LOOK.dark * dark, 1 - (LOOK.dark - 0.01) * dark, 1 - (LOOK.dark - 0.03) * dark];
/** the sky a puddle throws back, before the hour's light: a pale cool blue */
const SKY_RGB = [0.66, 0.78, 0.9] as const;

export const WET_FS = `
precision highp float;
uniform sampler2D uGround; // the ground's height, its share that may hold water and its grain (painted-wet-ground.ts)
uniform sampler2D uData;
uniform sampler2D uWater;
uniform vec4 uUnit;
uniform vec4 uPart; // the part of the unit this quad covers, from its top left (art px)
uniform vec2 uMask; // water mask read, its height in art px
uniform vec2 uWaterSize;
uniform vec3 uSky;
uniform sampler2D uMirror;
uniform sampler2D uHer;
uniform vec4 uMirrorBox; // its place in art px (x, y, side), and 1 when there is one
uniform vec4 uHerBox;    // the frame she is drawn from: its place in art px
uniform vec4 uHerCut;    // the frame's share of her sheet: left, right, top, bottom
uniform vec3 uHerFoot;   // the row she stands on, 1 when her mirror picture may fall on this quad, her sheet stored flipped
uniform vec3 uLight;
uniform vec4 uRings[${RINGS}];
uniform float uRingN;
uniform vec4 uPanes[${PANES}]; // the lit windows in the mirror: middle and half size
uniform float uLit[${PANES}];
varying vec2 outTexCoord;
${NOISE_GLSL}
vec2 patchAtIndex(vec2 i) { return texture2D(uData, (mod(i, ${WET_TEX}.0) + 0.5) / ${WET_TEX}.0).rg; }
${BAKED_GLSL}
// a point of the mirror picture, its colour whole: what is drawn dark (an outline, a joint) weighs next to nothing, so the light beside it fills its place
vec4 pieceAt(vec2 p) {
  vec2 m = (p - uMirrorBox.xy) / uMirrorBox.z;
  vec4 t = texture2D(uMirror, vec2(m.x, 1.0 - m.y));
  vec3 c = t.rgb / max(t.a, 0.01);
  return vec4(c, 1.0) * t.a * (0.02 + smoothstep(0.12, 0.4, dot(c, vec3(0.299, 0.587, 0.114))));
}
float standsAt(vec2 p) {
  vec2 m = (p - uMirrorBox.xy) / uMirrorBox.z;
  return texture2D(uMirror, vec2(m.x, 1.0 - m.y)).a;
}
void main () {
  // the art pixel, from the unit's top left
  vec2 local = floor(uPart.xy + vec2(outTexCoord.x, 1.0 - outTexCoord.y) * uPart.zw) + 0.5;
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
  if (uMask.x > 0.5 && texture2D(uWater, vec2(art.x / uWaterSize.x, (uMask.y - art.y) / uWaterSize.y)).a > 0.5) return;
  vec4 ground = texture2D(uGround, vec2(local.x / uUnit.z, 1.0 - local.y / uUnit.w));
  float grain = bakedGrain(ground);
  // a half-wet patch fills the low dark grain first
  float dark = clamp(wet.r - grain * 3.0 * wet.r * (1.0 - wet.r), 0.0, 1.0);
  float off = 1.0 - dark * ${LOOK.dark.toFixed(3)};
  // the cool of wet ground is the hour's own light given back: by night next to nothing, so warm lamplight on it stays warm
  gl_FragColor = vec4(vec3(0.0, 0.012, 0.035) * uLight * dark, 1.0 - off);
  if (wet.g <= 0.004) return;
  float open = ground.b;
  if (open <= 0.02) return;
  float has = smoothstep(0.0, 0.05, wet.g);
  float depth = (wet.g - bakedHigh(ground)) * has * open - (1.0 - has * open);
  float pool = smoothstep(0.0, 0.035, depth);
  float rim = smoothstep(-0.18, -0.01, depth) * (1.0 - pool);
  off *= 1.0 - ${LOOK.rim.toFixed(3)} * rim;
  if (pool <= 0.0) {
    gl_FragColor.a = 1.0 - off;
    return;
  }
  // the rings bend what the water shows, and their crests take the light
  vec2 bend = vec2(0.0);
  float crest = 0.0;
  for (int k = 0; k < ${RINGS}; k++) {
    if (float(k) >= uRingN) break;
    vec4 r = uRings[k];
    vec2 d = (art - r.xy) * vec2(1.0, 2.0);
    float far = length(d) - r.z;
    bend += d / max(length(d), 1.0) * exp(-far * far / 2.6) * 3.0 * r.w;
    crest += exp(-far * far / 0.7) * r.w;
    // what is heavy sends a second ring after the first
    float after = length(d) - r.z * 0.62;
    crest += exp(-after * after / 0.7) * r.w * 0.5 * step(8.0, r.z);
  }
  // the sky lies a little uneven over the water: long soft bands
  vec3 seen = uSky * (0.8 + 0.4 * noise(vec2(art.x / 60.0, art.y / 9.0)));
  // a film between two stones shows little of what stands by it
  float still = smoothstep(0.02, 0.16, depth);
  float k = ${LOOK.mirror.toFixed(3)} * (0.55 + 0.45 * still);
  // still water is never flat: a row of it sits half an art px aside of the next
  vec2 q = art + bend + vec2(sin(art.y * 0.9) * 0.6, 0.0);
  // what stands by it is thrown aside by level ripples, a row or two high, and the sky shows between them
  vec2 p = q + vec2((noise(vec2(art.x / 40.0, art.y / 2.5)) - 0.5) * ${LOOK.ripple.toFixed(2)}, 0.0);
  vec2 inBox = abs(p - uMirrorBox.xy - 0.5 * uMirrorBox.z);
  if (uMirrorBox.w > 0.5 && max(inBox.x, inBox.y) < 0.5 * uMirrorBox.z - 8.0) {
    float cover = (standsAt(p) * 2.0 + standsAt(p + vec2(2.0, 0.0)) + standsAt(p - vec2(2.0, 0.0)) + standsAt(p + vec2(0.0, 2.0)) + standsAt(p - vec2(0.0, 2.0))) / 6.0;
    if (cover > 0.0) {
      vec4 close = pieceAt(p) * 2.0 + pieceAt(p + vec2(2.0, 0.0)) + pieceAt(p - vec2(2.0, 0.0)) + pieceAt(p + vec2(0.0, 2.0)) + pieceAt(p - vec2(0.0, 2.0));
      vec4 far = close + pieceAt(p + vec2(6.0, 0.0)) + pieceAt(p - vec2(6.0, 0.0)) + pieceAt(p + vec2(0.0, 6.0)) + pieceAt(p - vec2(0.0, 6.0))
        + pieceAt(p + vec2(4.0, 4.0)) + pieceAt(p + vec2(-4.0, 4.0)) + pieceAt(p + vec2(4.0, -4.0)) + pieceAt(p - vec2(4.0, 4.0));
      vec3 body = mix(far.rgb / max(far.a, 0.001), close.rgb / max(close.a, 0.001), ${LOOK.drawing.toFixed(2)});
      // a lit window is its own light, not the hour's
      float lit = 0.0;
      vec2 glass = p;
      for (int n = 0; n < ${PANES}; n++) {
        // drawn out up and down, soft at its rim, as a light is on water that moves
        vec2 d = (abs(p - uPanes[n].xy) - uPanes[n].zw * vec2(1.0, ${LOOK.streak.toFixed(2)})) * vec2(1.0, 0.6);
        float share = uLit[n] * (1.0 - smoothstep(-2.5, 1.5, max(d.x, d.y)));
        if (share <= lit) continue;
        lit = share;
        glass = uPanes[n].xy + clamp((p - uPanes[n].xy) / vec2(1.0, ${LOOK.streak.toFixed(2)}), 1.0 - uPanes[n].zw, uPanes[n].zw - 1.0);
      }
      if (lit > 0.0) {
        vec4 pane = pieceAt(glass) + pieceAt(glass + vec2(0.0, 2.0)) + pieceAt(glass - vec2(0.0, 2.0)) + pieceAt(glass + vec2(1.0, 0.0)) + pieceAt(glass - vec2(1.0, 0.0));
        body = mix(body, pane.rgb / max(pane.a, 0.001) * ${LOOK.glow.toFixed(2)}, lit);
      }
      float level = smoothstep(0.2, 0.5, noise(vec2(art.x / 18.0 + 7.3, art.y / 1.7)));
      float a = smoothstep(0.3, 0.8, cover) * smoothstep(0.0, 0.06, depth) * mix(0.35 + 0.65 * level, 0.15 + 0.85 * level, lit) * ${LOOK.piece.toFixed(3)};
      seen = mix(seen, body * mix(uLight, vec3(1.0), lit), a);
      k += a * (${LOOK.body.toFixed(3)} + ${LOOK.lamp.toFixed(3)} * lit);
    }
  }
  vec2 h = (vec2(q.x, 2.0 * uHerFoot.x - q.y) - uHerBox.xy) / uHerBox.zw;
  if (uHerFoot.y > 0.5 && art.y > uHerFoot.x - 1.0 && h.x > 0.0 && h.y > 0.0 && h.x < 1.0 && h.y < 1.0) {
    vec2 uv = vec2(mix(uHerCut.x, uHerCut.y, h.x), mix(uHerCut.z, uHerCut.w, h.y));
    vec4 her = texture2D(uHer, vec2(uv.x, uHerFoot.z > 0.5 ? 1.0 - uv.y : uv.y)) * still;
    seen = seen * (1.0 - her.a) + her.rgb * uLight;
    k = max(k, mix(k, k + ${LOOK.body.toFixed(3)}, her.a));
  }
  k = min(k, 0.8) * pool;
  float bed = 1.0 - (${LOOK.bed.toFixed(3)} + ${LOOK.deep.toFixed(3)} * clamp(depth / 0.5, 0.0, 1.0)) * pool;
  float edge = smoothstep(0.0, 0.02, depth) * (1.0 - smoothstep(0.02, 0.07, depth)) * ${LOOK.edge.toFixed(3)};
  gl_FragColor = vec4(gl_FragColor.rgb * (1.0 - k) + seen * k + uSky * (edge + crest * ${LOOK.crest.toFixed(3)}) * pool, 1.0 - off * bed * (1.0 - k));
}
`;

/** the wet ground's shader as a quad takes it; without `setupUniforms`, only for its program to be built */
export const WET_PROGRAM = { name: 'painted-wet', fragmentSource: WET_FS, setupUniforms: () => undefined } as unknown as Phaser.Types.GameObjects.Shader.ShaderQuadConfig;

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
  /** asked only when something is wet: the ground units in view, and every one that is loaded */
  units: () => readonly WetUnit[];
  loaded: () => readonly WetUnit[];
  /** she walks: the ground out of view is worked out ahead only while she stands */
  walking: boolean;
  /** the hour's light on flat ground, and the sun's strength by the weather (painted-sun.ts) */
  light: readonly [number, number, number];
  sun: number;
  /** the still water's mask texture, once the land has it, with its size in art px and the painting's height */
  water?: { key: string; w: number; h: number; top: number; mask?: WaterMask };
  /** ms on the scene's clock */
  time: number;
  /** the pieces that stand on the land and could be mirrored, asked at most a few times a second and only with water in view */
  pieces: (box: MirrorBox) => Iterable<MirrorPiece>;
  /** her, as she is drawn now; undefined when she is not on the land */
  her?: WetBody;
  /** the drops' rings on the ground now (x, y, radius, strength each, art px) */
  drops: () => readonly number[];
}

/** A figure as it is drawn now, art px in the painting. */
export interface WetBody {
  sprite: Phaser.GameObjects.Sprite;
  /** the middle of its drawn feet */
  x: number;
  sole: number;
  /** where it stands on the ground, with no step's bob and no frame's own lifted foot: a print's way is read from this */
  ground: readonly [number, number];
  /** the frame's box */
  box: readonly [number, number, number, number];
  /** its way so far and its stride, for the feet */
  walked: number;
  stride: number;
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

const sameFalls = (a: readonly Fall[], b: readonly Fall[]): boolean => a === b || (a.length === b.length && a.every((f, i) => f.from === b[i]!.from && f.to === b[i]!.to && f.strength === b[i]!.strength));

/** A unit's wet layer with what it was made from and for. */
interface WetQuad extends WetPart {
  plate: Phaser.Textures.Texture;
  /** its pictures brought up to this frame */
  dress: () => void;
  /** the quad that works the unit out at every screen pixel, made */
  whole: () => Phaser.GameObjects.Shader;
  /** where wet patches reach on it, and the window's stamp that was read at */
  reach?: WetPart['box'];
  stamp: number;
}

export class PaintedWet {
  private field?: RegionWetField;
  private shares = new Float32Array(0);
  private madeFor?: WetLand;
  private regions: string[] = [];
  /** a tile's middle in each region, to ask its sky by */
  private readonly at = new Map<string, readonly [number, number]>();
  private readonly window = new WetWindow();
  private readonly quads = new Map<string, WetQuad>();
  private readonly cells: WetCells;
  /** the days' rain seen or asked, by region and day: a server's game knows only today's sky over the player, so what was played through is kept here */
  private readonly seen = new Map<string, readonly Fall[]>();
  private beat = -1;
  private raining = false;
  private sky: [number, number, number] = [0, 0, 0];
  private water: WetNow['water'];
  private readonly today = new Map<string, { day: number; falls: readonly Fall[] }>();
  /** the share of a patch's puddle its bank lets stand, NaN until a wet day asks */
  private banks = new Float32Array(0);
  private readonly rings = new PuddleRings();
  private ringCount = 0;
  private readonly soles = new WetSoles();
  private readonly ground = new GroundRead();
  private readonly plates: WetGround;
  private readonly mirror: PuddleMirror;
  private readonly marks: PuddleMarks;
  private hers?: WetBody;
  private hour: readonly [number, number, number] = [1, 1, 1];
  private units: readonly WetUnit[] = [];
  private time = 0;
  private readonly standing = (i: number): number => this.standingAt(i);
  private readonly waterAt = (x: number, y: number): number => {
    const r = this.field?.rect;
    return r && x >= 0 && y >= 0 && x < r.w && y < r.h ? this.standingAt(y * r.w + x) : 0;
  };
  private readonly restored = (): void => {
    this.window.forget(true);
    this.mirror.forget();
    // the quads read the pictures that went with the context: both are made again
    this.remake();
    this.plates.clear();
  };
  private readonly shutdown = (): void => this.destroy();

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly origin: readonly [number, number],
    private readonly dayMs: number,
    /** the day's rain over a painting point (art px), undefined where and when nobody knows it */
    private readonly fallsOn: (day: number, x: number, y: number) => readonly Fall[] | undefined,
    private readonly noCast: Set<Phaser.GameObjects.GameObject>,
    private readonly targets: WetTargets,
  ) {
    this.plates = new WetGround(scene, targets);
    this.mirror = new PuddleMirror(scene, targets.mirror);
    this.cells = new WetCells(scene, origin, targets, this.quads);
    this.marks = new PuddleMarks(scene, origin, WET_DEPTH + 0.005, noCast);
    scene.game.renderer.on('restorewebgl', this.restored);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, this.shutdown);
  }

  /** How many patches in view show anything, for a test rig. */
  get wet(): number {
    return this.window.wet;
  }

  /** Moves on with every change of the land's wetness; 0 before the first rain. */
  get revision(): number {
    return this.field?.revision ?? 0;
  }

  /** How dark the wet ground is round a painting point (art px), 0 to 1. */
  darkAt(x: number, y: number): number {
    return this.field ? darkUnder(this.field, this.shares, x, y) : 0;
  }

  /** How often the mirror picture was drawn, for a counter. */
  get mirrorDraws(): number {
    return this.mirror.draws;
  }

  /** The ground pictures made since the start, and the most bytes of them held at once, for a counter. */
  get bakes(): { made: number; mostBytes: number } {
    return { made: this.plates.bakes, mostBytes: this.plates.mostBytes };
  }

  hide(): void {
    for (const p of this.quads.values()) this.conceal(p);
    this.marks.hide();
    if (!this.plates.held) return;
    if (this.field?.dry) {
      // the whole land has dried: nothing is kept for the next rain
      this.remake();
      this.plates.clear();
      return;
    }
    this.plates.frame();
    this.tidy();
  }

  /** The quads of ground units that streamed out go. */
  private tidy(): void {
    for (const [key, p] of this.quads) {
      if (this.scene.textures.exists(key)) continue;
      this.drop(p);
      this.quads.delete(key);
    }
  }

  /** A patch's standing water, 0 to 255: what the rain left, less what its bank drains. */
  private standingAt(i: number): number {
    const field = this.field!;
    const full = field.puddle[i]!;
    const mask = this.water?.mask;
    if (!full || !mask) return full;
    if (Number.isNaN(this.banks[i]!)) this.banks[i] = shoreOpen(mask, ((i % field.rect.w) + 0.5) * PATCH_ART, (Math.floor(i / field.rect.w) + 0.5) * PATCH_ART);
    return Math.round(full * this.banks[i]!);
  }

  /** Whether a painting point (art px) is under a puddle's water, by the shape that is drawn. */
  pooled(x: number, y: number): boolean {
    if (!this.window.wet || !this.madeFor) return false;
    // under this share the shader draws no water there, however deep the low spot is
    if (openBeside(NO_PUDDLE[this.madeFor.scene] ?? [], x, y) < 0.5) return false;
    return this.ground.pooled(x, y, this.waterAt, (ax, ay) => this.units.find((u) => ax >= u.x && ay >= u.y && ax < u.x + u.w && ay < u.y + u.h), this.scene.textures);
  }

  /** Something touches the ground at a painting point: on a puddle it makes a ring, and what is heavy enough a splash. Says whether there was water. */
  touch(x: number, y: number, by: Toucher): boolean {
    if (!this.pooled(x, y)) return false;
    this.wave(x, y, by);
    return true;
  }

  private wave(x: number, y: number, by: Toucher, born = this.time): void {
    // with motion off the water lies still under her, as the rain does (painted.ts rainAir)
    if (!RICH.motion) return;
    this.rings.add(x, y, TOUCH[by], born);
    if (by === 'step' || by === 'thrown') this.marks.splash(x, y, by === 'step' ? 1 : 1.4, born);
  }

  /** A picture rig's held moment, ms after her step: in a puddle the ring, the splash and two drops' rings; beside one the prints she left on her way out of it. */
  pose?: number;
  private strike({ x, sole }: WetBody, age: number): readonly Print[] {
    const born = this.time - age;
    this.rings.clear();
    this.marks.clear();
    if (this.pooled(x, sole)) {
      this.wave(x + 4, sole, 'step', born);
      let drops = 0;
      for (let k = 0; k < 24 && drops < 3; k++) {
        const [dx, dy] = [Math.cos(k * 2.4) * (26 + k), Math.sin(k * 2.4) * (20 + k)];
        if (this.pooled(x + dx, sole + dy) && ++drops) this.wave(x + dx, sole + dy, 'leaf', born);
      }
      return [];
    }
    for (let far = 8; far < 240; far += 8) {
      for (let k = 0; k < 16; k++) {
        const [dx, dy] = [-Math.cos((k * Math.PI) / 8), -Math.sin((k * Math.PI) / 8)];
        if (!this.pooled(x - dx * far, sole - dy * far)) continue;
        return Array.from({ length: Math.min(PRINTS.steps, Math.floor(far / 32) + 1) }, (_, i) => {
          const side = i % 2 ? 1 : -1;
          const back = far - 8 - i * 32;
          return { x: x - dx * back - dy * side * 3, y: sole - dy * back + dx * side * 1.5, dx, dy, left: side < 0, born, wet: 1 - i / PRINTS.steps };
        });
      }
    }
    return [];
  }

  private rainOf(region: string): RainDays {
    return {
      dayMs: this.dayMs,
      falls: (day) => {
        const key = `${region}:${day}`;
        const known = this.fallsOn(day, ...this.at.get(region)!);
        if (known !== undefined) this.seen.set(key, known);
        return known ?? this.seen.get(key) ?? [];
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
      const falls = rain.falls(day);
      const was = this.today.get(id);
      // the sky's answer for today changed (a server's first word, a forced sky): the region's patches are worked out again
      if (was?.day === day && !sameFalls(was.falls, falls)) this.field?.refresh(id);
      this.today.set(id, { day, falls });
      if (!this.field) this.raining ||= weatherAt(rain, beat * BEAT_MS).course.some((f) => f.strength > 0 && f.from < tick);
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
      // the first wet frames each do one thing: the field, its values, the ground's pictures by pieces, the first quad with its program
      this.make(land);
      return this.hide();
    }
    const field = this.field!;
    const first = field.revision === 0;
    field.advance(now.tick);
    if (first && field.revision > 0) return this.hide();
    // the water's mask came after the quads were made: they are made again with it, and the banks drain
    if (now.water?.key !== this.water?.key) {
      this.remake();
      this.banks.fill(NaN);
      this.window.forget();
    }
    this.water = now.water;
    const view = patchView(now.view.x, now.view.y, now.view.w, now.view.h);
    const write = this.window.sync(field, this.shares, view, this.standing);
    if (write) this.upload(write);
    if (!this.window.wet) return this.hide();
    this.light(now);
    this.units = now.units();
    this.plates.frame();
    const dry = NO_PUDDLE[land.scene] ?? [];
    const ready: [WetUnit, string][] = [];
    for (const u of this.units) {
      const had = this.quads.get(u.key);
      // a unit streamed out and back in has a new texture under the old name
      if (had && had.plate !== this.scene.textures.get(u.key)) {
        this.drop(had);
        this.quads.delete(u.key);
      }
      const ground = this.plates.of(u, dry);
      if (ground) ready.push([u, ground]);
    }
    if (!this.plates.busy && !now.walking) for (const u of now.loaded()) if (!this.plates.of(u, dry)) break;
    // a frame that works on the ground's pictures draws no mirror and reads no ground
    this.touches(now, view, this.plates.busy);
    const shown = new Set<string>();
    const screen = this.cells.route();
    for (const [u, ground] of ready) {
      shown.add(u.key);
      const p = this.quads.get(u.key) ?? this.quad(u, ground);
      p.dress();
      if (p.stamp !== this.window.stamp) {
        p.stamp = this.window.stamp;
        p.reach = this.window.reach(u);
      }
      p.box = p.reach;
      if (screen) (p.screen ??= p.whole()).setVisible(!!p.box);
      else p.screen?.setVisible(false);
      // the cells' quad shows itself once the frame's view is known
      if (screen) p.blit.setVisible(false);
    }
    for (const [key, p] of this.quads) if (!shown.has(key)) this.conceal(p);
    this.tidy();
  }

  /** What stands by the water and what touches it, this frame. */
  private touches(now: WetNow, view: { x: number; y: number; w: number; h: number }, busy: boolean): void {
    this.time = now.time;
    this.hour = now.light;
    this.hers = now.her;
    // what stands past the view's edge is still in the water
    const drew = !busy && this.mirror.step(now.time, { x: view.x - 1, y: view.y - 1, w: view.w + 2, h: view.h + 2 }, this.waterAt, now.pieces);
    // the ground's height is read in a frame of its own
    this.ground.frame(busy || drew);
    const her = now.her;
    if (her) this.soles.step(...her.ground, her.walked, her.stride, now.time, (x, y) => this.pooled(x, y), (x, y) => this.wave(x, y, 'step'));
    const prints = her && this.pose !== undefined ? this.strike(her, this.pose) : this.soles.prints;
    this.ringCount = this.rings.lay(now.time, now.drops());
    this.marks.step(now.time, prints, now.light);
  }

  private make(land: WetLand): void {
    const rect = { x: 0, y: 0, w: Math.ceil(land.width / PATCH_ART), h: Math.ceil(land.height / PATCH_ART) };
    const kinds = Array.from({ length: rect.w * rect.h }, (_, i) => patchKind(land.ground, land.seed, i % rect.w, Math.floor(i / rect.w)));
    this.shares = Float32Array.from(kinds, (k) => (k === 'water' ? 0 : DARK_SHARE[k]));
    this.banks = new Float32Array(rect.w * rect.h).fill(NaN);
    const cover = land.cover;
    this.field = new RegionWetField(
      land.seed,
      rect,
      this.regions,
      (x, y) => kinds[y * rect.w + x]!,
      (x, y) => (cover ? coverOfPatch(cover, x, y) : 0),
      (id) => this.rainOf(id),
      SET_SPOTS[land.scene],
    );
    if (!this.scene.textures.exists(WET_KEY)) this.scene.textures.createCanvas(WET_KEY, WET_TEX, WET_TEX)?.setFilter(Phaser.Textures.FilterMode.NEAREST);
  }

  private upload(w: WetWrite): void {
    const r = this.scene.game.renderer as unknown as TexGL;
    const tex = this.scene.textures.get(WET_KEY).source[0]?.glTexture;
    if (!tex || !r.gl) return;
    r.glTextureUnits.bind(tex, 0);
    r.glWrapper.updateTexturing({ texturing: { flipY: false, premultiplyAlpha: false } });
    r.gl.texSubImage2D(r.gl.TEXTURE_2D, 0, 0, w.y, WET_TEX, w.h, r.gl.RGBA, r.gl.UNSIGNED_BYTE, w.data);
  }

  /** the sky a puddle shows now: the hour's light on the ground, brighter and warmer the more sun the weather lets through */
  private light({ light, sun }: WetNow): void {
    const luma = 0.299 * light[0] + 0.587 * light[1] + 0.114 * light[2];
    const k = LOOK.sky + LOOK.sun * sun;
    for (let c = 0; c < 3; c++) this.sky[c] = k * SKY_RGB[c]! * (luma + (light[c]! - luma) * (0.4 + 0.6 * sun));
  }

  private quad(u: WetUnit, ground: string): WetQuad {
    const key = (name: string): string => (this.scene.textures.exists(name) ? name : u.key);
    const textures = [ground, WET_KEY, this.water?.key ?? u.key, key(MIRROR_KEY), u.key];
    let shown = u.key;
    const hasWater = !!this.water;
    const config = (part: () => readonly number[]): Phaser.Types.GameObjects.Shader.ShaderQuadConfig =>
      ({
        ...WET_PROGRAM,
        setupUniforms: (set: (name: string, value: unknown) => void) => {
          const w = this.water;
          set('uGround', 0);
          set('uData', 1);
          set('uWater', 2);
          set('uUnit', [u.x, u.y, u.w, u.h]);
          set('uPart', part());
          set('uMask', [hasWater ? 1 : 0, w?.top ?? 0]);
          set('uWaterSize', [w?.w ?? 1, w?.h ?? 1]);
          set('uSky', this.sky);
          set('uLight', this.hour);
          set('uRings[0]', this.rings.now);
          set('uRingN', this.ringCount);
          set('uMirror', 3);
          set('uHer', 4);
          const box = this.mirror.ready ? this.mirror.box : undefined;
          set('uPanes[0]', this.mirror.panes);
          set('uLit[0]', this.mirror.lit);
          set('uMirrorBox', box ? [box.x, box.y, box.side, 1] : [0, 0, 1, 0]);
          const her = this.hers;
          const f = her?.sprite.frame;
          const on = !!her && !!f && shown === her.sprite.texture.key;
          set('uHerFoot', [her?.sole ?? 0, on ? 1 : 0, (f?.source.glTexture as unknown as { flipY?: boolean } | undefined)?.flipY ? 1 : 0]);
          if (!her || !f || !on) return;
          set('uHerBox', her.box);
          const [l, r] = [f.cutX / f.source.width, (f.cutX + f.cutWidth) / f.source.width];
          set('uHerCut', [her.sprite.flipX ? r : l, her.sprite.flipX ? l : r, f.cutY / f.source.height, (f.cutY + f.cutHeight) / f.source.height]);
        },
      }) as unknown as Phaser.Types.GameObjects.Shader.ShaderQuadConfig;
    const lay = (c: Phaser.Types.GameObjects.Shader.ShaderQuadConfig, pictures: string[]): Phaser.GameObjects.Shader => {
      const q = this.scene.add.shader(c, this.origin[0] + u.x / ART, this.origin[1] + u.y / ART, u.w / ART, u.h / ART, pictures).setOrigin(0).setDepth(WET_DEPTH).setVisible(false);
      this.noCast.add(q);
      return q;
    };
    // the pictures on the water, before each draw: the mirror once it is made, her sheet only on the quads her mirror picture falls on
    const dress = (): void => {
      const [x, , w, h] = this.hers?.box ?? [0, 0, 0, 0];
      const sole = this.hers?.sole ?? 0;
      const near = !!this.hers && x < u.x + u.w && x + w > u.x && sole < u.y + u.h && sole + h > u.y;
      const want = near ? this.hers!.sprite.texture.key : u.key;
      const mirror = key(MIRROR_KEY);
      if (want === shown && mirror === textures[3]) return;
      shown = want;
      textures[3] = mirror;
      textures[4] = want;
      p.heavy.setTextures(textures);
      p.screen?.setTextures(textures);
    };
    const p: WetQuad = {
      unit: u,
      part: [0, 0, u.w, u.h],
      crop: [0, 0, 1, 1],
      heavy: new Phaser.GameObjects.Shader(this.scene, config(() => p.part), 0, 0, 1, 1, textures).setOrigin(0),
      blit: lay(blitConfig(() => p.crop), [this.targets.cells?.key ?? u.key]),
      whole: () => lay(config(() => [0, 0, u.w, u.h]), textures),
      plate: this.scene.textures.get(u.key),
      dress,
      stamp: -1,
    };
    this.quads.set(u.key, p);
    return p;
  }

  private remake(): void {
    for (const p of this.quads.values()) this.drop(p);
    this.quads.clear();
  }

  private conceal(p: WetQuad): void {
    p.box = undefined;
    p.blit.setVisible(false);
    p.screen?.setVisible(false);
  }

  private drop(p: WetQuad): void {
    for (const q of [p.heavy, p.blit, p.screen]) {
      if (!q) continue;
      this.noCast.delete(q);
      q.destroy();
    }
  }

  destroy(): void {
    this.scene.game.renderer.off('restorewebgl', this.restored);
    this.scene.events.off(Phaser.Scenes.Events.SHUTDOWN, this.shutdown);
    this.cells.destroy();
    this.remake();
    this.plates.destroy();
    this.mirror.destroy();
    this.marks.destroy();
    // the next one counts on a texture of zeros
    if (this.scene.textures.exists(WET_KEY)) this.scene.textures.remove(WET_KEY);
  }
}
