/**
 * The painted page's own air (air-core.ts) on the screen: one soft shape per kind, baked at the screen's density and filtered linearly, and
 * small pools of images that fly over their ground points, or rise from a source (a fire, a chimney). The classic door's
 * emitters stay cut here (painted.ts `hideAir`): their art is 16 px, squares of twelve screen pixels at this camera. `?hold=air` draws none of
 * it (a measure's before). The bodies (a falling leaf, a butterfly) are the exception: kit sprites in art px, never smooth, from the grove's and the
 * meadow's tiles.
 */
import * as Phaser from 'phaser';
import { app } from './app';
import { AirFlight, BUTTERFLY, CAMP_EMBER, bodyInto, duskShade, EMBER, FLY, FLY_STILL, flyInto, hourTint, LEAF, newBodyNow, POP, pieceAt, pieceInto, SMOKE, type AirPiece, type AirSource, type AirSpec, type BodySpec } from './air-core';
import { windSample, type WindAt } from './wind-field';
import { burstLook, landsAt, WATER_RING_GAP_MS, WATER_RINGS, type BitSpec, type WaterRing } from './painted-bursts';
import { MARK_DEPTH } from './painted-rain';
import type { BurstStyle, BurstTexture } from './effects';
import { ambientOf } from './ambient';
import { RICH } from './config';
import { PAINTED_SCREEN_PX_PER_ART_PX } from './contact';
import { FIRE_ANSWER_LOOK } from './fire-answer';
import { newFireSmoke, SMOKE_FULL, SMOKE_LITE, smokeShapes, smokeTexel, smokeTint, stepFireSmoke, WISP_COLUMNS, WISP_COUNT, WISP_HEIGHT, WISP_WIDTH, wispFrames, type FireSmoke } from './fire-smoke';
import { seeded } from './flicker';
import { NIGHT_LAYERS } from './light';
import type { Landing } from './rain';

/** art px to a world px */
const ART = 4;
/** a texel of a baked light is a screen pixel at the game's own camera */
const TEXELS = ART * PAINTED_SCREEN_PX_PER_ART_PX;
/** over the night's pool and the lamps' heads, under its fog (light.ts NIGHT_LAYERS) */
const LIT_DEPTH = NIGHT_LAYERS.pool + 0.3;
/** a source's own lights (embers) at night: over a fire's flame too, which stands there (world.ts `fireNightDepth`) */
const LIT_SOURCE_DEPTH = NIGHT_LAYERS.pool + 0.9;
/** a ring lies on the water: over it (2.6) and the cast shadows, under the first thing that stands (3.6), as the rain's marks (painted-rain.ts `MARK_DEPTH`) */
const RING_DEPTH = MARK_DEPTH;
/** a source this far out of view (world px) gives nothing off: nothing it sends up would be seen */
export const AIR_SOURCE_PAD = 64;

/** Ash takes a small, low wisp of the existing smoke texture. */
export const ASH_WISP: AirSpec = { ...SMOKE, life: [900, 1500], alpha: [0, 0.28, 0.16, 0], size: 0.4, grow: 1.6 };
/**
 * The land is first asked on a lattice this many art px apart: where the four corners around a speck agree, so does what lies between them.
 * A cover narrower than this that falls between the corners is passed over.
 */
export const COVER_LATTICE_ART_PX = 4;
/** an answer of the cover lookup is asked again after this many frames: the land under it changes seldom (a tree falls, a piece streams in) */
export const COVER_KEPT_FRAMES = 600;
/** an answer with a body over the point is kept this long only (ms of the game's clock, the same at 30 and 60 frames a second): painted.ts lists a new body up to half a second late */
export const BODY_KEPT_MS = 500;
/** the bodies near the view are listed again this often (ms), or once the view has moved this far (world px), as painted.ts lists them */
const LIST_MS = 500;
const LIST_MOVE = 32;

/** a puff's lobes: [x, y, radius] in shares of its half, uneven on purpose */
const LOBES = [
  [1, 1.05, 0.75],
  [0.66, 0.92, 0.6],
  [1.3, 0.8, 0.55],
  [1.12, 1.35, 0.52],
  [0.9, 0.64, 0.46],
] as const;
/** the spot of a flight that gives nothing off now */
const NOWHERE = (): readonly [number, number, number] => [0, 0, 0];

/** The tiles a kind of body is born over (the classic door's grove and meadow): how many are in view, and a point over one of them. */
export interface AirZone {
  count: number;
  pick: (rng: () => number) => readonly [number, number];
}

export interface AirNow {
  /** ms on the scene's clock */
  time: number;
  view: { x: number; y: number; width: number; height: number };
  night: boolean;
  /** the hour's shade, 0 by day */
  darkness: number;
  /** how dark it stands at a fire: the hour's shade or a storm's by day (world.ts `fireDark`) */
  fireDark?: number;
  /** what rises from the world's fires, camp fire, quest targets and chimneys now */
  sources: readonly AirSource[];
  /** how wet the air is, 0 dry to 1 from the rain of FULL on (painted-rain.ts `heard`): fireflies rest while it rains, fading with it and born no more past half */
  wet?: number;
  wind?: WindAt;
  /** where leaves and butterflies are born, refreshed to the view; none where the land has no tiles of that kind */
  zones?: { meadow: AirZone; grove: AirZone; bank?: AirZone };
  /** where fireflies are born, given with motion off too */
  flyZones?: AirNow['zones'];
  walker?: { x: number; y: number };
  indoors?: boolean;
  /** the light on a flat patch of ground now, per channel (painted.ts groundLight): what a leaf in the air is seen by */
  ground?: readonly [number, number, number];
}

/** a firefly is dark for most of its life, so this many live for each one the eye is meant to see */
const FLY_LIVES = 34 / 8;
/** tries at a birth in the time of one of ambient.ts's: a life is about 17 s and about half the places tried are covered or are no habitat, so fewer tries never fill the night */
const FLY_BIRTHS = 9;

const SMOKE_TEXTURE = 'fx-air-fire-smoke';
const smokeSeed = Math.floor(Math.random() * 2 ** 32);
const smokeSeeds = seeded(smokeSeed);

export const newPageFireSmoke = (camp = false): FireSmoke => newFireSmoke(seeded(smokeSeeds() * 2 ** 32), camp);

const smokeBaking = new WeakSet<Phaser.Textures.TextureManager>();

function bakeFireSmoke(scene: Phaser.Scene): boolean {
  const textures = scene.textures;
  if (smokeBaking.has(textures)) return false;
  if (textures.exists(SMOKE_TEXTURE)) return true;
  const tex = scene.textures.createCanvas(SMOKE_TEXTURE, WISP_COLUMNS * WISP_WIDTH, Math.ceil(WISP_COUNT / WISP_COLUMNS) * WISP_HEIGHT);
  if (!tex) return false;
  const ctx = tex.getContext();
  const rgba = ctx.createImageData(WISP_WIDTH, WISP_HEIGHT);
  const shapes = smokeShapes(seeded(smokeSeed));
  let i = 0;
  smokeBaking.add(textures);
  const slice = () => {
    if (!textures.exists(SMOKE_TEXTURE)) {
      smokeBaking.delete(textures);
      return;
    }
    const until = performance.now() + 5;
    do {
      for (let y = 0; y < WISP_HEIGHT; y++) {
        for (let x = 0; x < WISP_WIDTH; x++) {
          smokeTexel(shapes[i]!, 2 * (x + 0.5) / WISP_WIDTH - 1, 2 * (y + 0.5) / WISP_HEIGHT - 1, rgba.data, (y * WISP_WIDTH + x) * 4);
        }
      }
      const x = i % WISP_COLUMNS * WISP_WIDTH;
      const y = Math.floor(i / WISP_COLUMNS) * WISP_HEIGHT;
      ctx.putImageData(rgba, x, y);
      tex.add(wispFrames[i]!, 0, x, y, WISP_WIDTH, WISP_HEIGHT);
      i++;
    } while (i < WISP_COUNT && performance.now() < until);
    if (i < WISP_COUNT) {
      requestAnimationFrame(slice);
    } else {
      tex.setFilter(Phaser.Textures.FilterMode.LINEAR);
      tex.refresh();
      smokeBaking.delete(textures);
    }
  };
  requestAnimationFrame(slice);
  return false;
}

export function drawFireSmoke(scene: Phaser.Scene, imgs: Phaser.GameObjects.Image[], smoke: FireSmoke, darkness: number, time: number, ground: number, cover?: CoverLookup): void {
  if (!bakeFireSmoke(scene)) return;
  const cap = RICH.motionFull ? SMOKE_FULL : SMOKE_LITE;
  stepFireSmoke(smoke, time, cap);
  for (let i = 0; i < smoke.wisps.length; i++) {
    const p = smoke.wisps[i]!;
    let img = imgs[i];
    const x = smoke.rootX + p.x;
    const y = smoke.rootY + p.y;
    if (!(p.alpha > 0) || (darkness > 0.15 && cover?.covered(x, y, ground))) {
      img?.setVisible(false);
      continue;
    }
    const frame = wispFrames[p.shape]!;
    if (!img) {
      img = imgs[i] = scene.add.image(0, 0, SMOKE_TEXTURE, frame);
      img.vertexRoundMode = 'off';
    } else if (img.frame.name !== frame) img.setFrame(frame);
    if (img.depth !== smoke.depth) img.setDepth(smoke.depth);
    img.setPosition(x, y).setDisplaySize(p.width, p.height).setRotation(p.rotation).setFlipX(p.mirror)
      .setTint(smokeTint(p, darkness, smoke.glow)).setAlpha(p.alpha).setVisible(true);
  }
}

/** A body's pool: its flight and the images it is drawn on. */
interface BodyKind {
  spec: BodySpec;
  flight: AirFlight;
  imgs: Phaser.GameObjects.Image[];
  /** where its next piece is born, made once: a closure made in each frame would be garbage each frame */
  pick: () => readonly [number, number] | undefined;
}

interface Kind {
  spec: AirSpec;
  flight: AirFlight;
  imgs: Phaser.GameObjects.Image[];
  /** the last burst this flight gave off (a source's) */
  seq?: number;
  /** the tended smoke's last gain still applies when its source is withdrawn */
  smoke?: AirSource;
  /** its pieces are gone once they come down on their ground row (a thrown drop) */
  falls?: boolean;
}

/** What a moment throws, one pool for each texture and flight of the effect layer: smooth lights, or bodies cut from a kit sprite. */
type Thrown = { live: boolean } & ({ kind: 'medium'; of: Kind } | { kind: 'body'; leaf: boolean; spec: BitSpec; flight: AirFlight; imgs: Phaser.GameObjects.Image[] });

/** A frame's box of something that can walk or be carried off, and (once a point has been in it) what of it decides the pixels there. */
interface Box {
  o: Phaser.GameObjects.Sprite;
  left: number;
  top: number;
  right: number;
  bottom: number;
  shows?: string;
}

/** a sprite left on a removed texture: its frame holds nothing, and asking its size throws */
const gone = (o: Phaser.GameObjects.Sprite): boolean => !(o.frame as unknown as { data?: object | null } | undefined)?.data;

/** What the lookup reads of the scene. */
interface CoverScene {
  time: { now: number };
  cameras: { main: { worldView: { x: number; y: number; right: number; bottom: number } } };
  children: { list: readonly unknown[] };
  player?: unknown;
}

/**
 * What covers the air, looked up by art px over one ground row. `covered` walks every standing piece, and asked for every lit speck in every
 * frame it was the whole cost of the night's air (track #1307): the land is asked once at a place and the answer kept. A body (she, anyone
 * else, a thing that can be carried off) is not part of the land: while its frame's box holds the point, the answer is kept under where it
 * stands and which frame it shows, so a body that walks or turns is asked about at once.
 */
class CoverLookup {
  /** the land's answers hold until a frame, a body's until a time: a frame is half a second only at 60 a second */
  private readonly kept = new Map<string, { covered: boolean; until: number; untilMs?: number }>();
  private readonly boxes: Box[] = [];
  private frame = 0;
  /** the frame the boxes were read in: by day nothing asks, and they are not read at all */
  private boxed = -1;
  private listed: Phaser.GameObjects.Sprite[] = [];
  private listedAt = -Infinity;
  private listedX = 0;
  private listedY = 0;

  constructor(
    private readonly scene: CoverScene,
    private readonly ask: (x: number, y: number, ground: number) => boolean,
  ) {}

  /** once a frame, before the specks ask */
  step(): void {
    this.frame++;
  }

  /** where each body stands in this frame, read at the frame's first ask: by day nothing asks and nothing is listed or read */
  private readBoxes(): void {
    this.boxed = this.frame;
    const now = this.scene.time.now;
    const v = this.scene.cameras.main.worldView;
    if (now - this.listedAt >= LIST_MS || Math.abs(v.x - this.listedX) > LIST_MOVE || Math.abs(v.y - this.listedY) > LIST_MOVE) {
      this.listedAt = now;
      this.listedX = v.x;
      this.listedY = v.y;
      this.list(v);
      for (const [key, got] of this.kept) if (!this.fresh(got)) this.kept.delete(key);
    }
    this.boxes.length = 0;
    const player = this.scene.player as Phaser.GameObjects.Sprite | undefined;
    for (const o of player ? [player, ...this.listed] : this.listed) {
      if (!o.active || !o.visible || gone(o)) continue;
      const wide = o.displayWidth;
      const high = o.displayHeight;
      const left = o.x - wide * o.originX;
      const top = o.y - high * o.originY;
      this.boxes.push({ o, left, top, right: left + wide, bottom: top + high });
    }
  }

  /**
   * Everything near the view that could stand over a speck and is not the painting's own: more than painted.ts asks about is harmless (the
   * answer is still its own), less would keep a body's pixels as the land's.
   */
  private list(v: CoverScene['cameras']['main']['worldView']): void {
    this.listed = (this.scene.children.list as Phaser.GameObjects.Sprite[]).filter((o) => {
      const key = o.texture?.key;
      if (!key || o === this.scene.player || !(o.depth < NIGHT_LAYERS.pool) || o.data?.get('rectOf') || gone(o)) return false;
      if (key.startsWith('painted:') || key.startsWith('fx-') || key.startsWith('senses-')) return false;
      const wide = o.displayWidth;
      const high = o.displayHeight;
      return o.x + wide >= v.x - 64 && o.x - wide <= v.right + 64 && o.y + high >= v.y - 64 && o.y - high <= v.bottom + 64;
    });
  }

  private fresh(got: { until: number; untilMs?: number }): boolean {
    return got.untilMs === undefined ? this.frame < got.until : this.scene.time.now < got.untilMs;
  }

  covered(x: number, y: number, ground: number): boolean {
    if (this.boxed !== this.frame) this.readBoxes();
    const ax = Math.floor(x * ART);
    const ay = Math.floor(y * ART);
    const bodies = this.bodiesAt(x, y, ground);
    if (!bodies) {
      const step = COVER_LATTICE_ART_PX;
      const left = Math.floor(ax / step) * step;
      const top = Math.floor(ay / step) * step;
      const first = this.corner(left, top, ground);
      if (first !== undefined && this.corner(left + step, top, ground) === first && this.corner(left, top + step, ground) === first && this.corner(left + step, top + step, ground) === first) return first;
    }
    return this.at(ax, ay, ground, bodies);
  }

  /** the land's answer at a lattice corner; none where a body stands over the corner, for the answer there is not the land's */
  private corner(ax: number, ay: number, ground: number): boolean | undefined {
    // a kept answer was asked with no body over it, and holds whoever stands there now: the speck itself is under none
    const got = this.kept.get(`${ground},${ax},${ay}`);
    if (got && this.fresh(got)) return got.covered;
    return this.bodiesAt((ax + 0.5) / ART, (ay + 0.5) / ART, ground) ? undefined : this.at(ax, ay, ground, '');
  }

  /** what of the bodies nearer than `ground` decides the pixels at the point: empty over the land alone */
  private bodiesAt(x: number, y: number, ground: number): string {
    let bodies = '';
    for (const b of this.boxes) {
      const { o } = b;
      if (x < b.left || x >= b.right || y < b.top || y >= b.bottom || o.depth <= ground) continue;
      bodies += b.shows ??= `|${Math.floor(b.left * ART)},${Math.floor(b.top * ART)},${o.texture.key},${o.frame.name},${o.flipX},${o.alpha >= 0.5}`;
    }
    return bodies;
  }

  /** the answer for one art px, asked at its middle and kept */
  private at(ax: number, ay: number, ground: number, bodies: string): boolean {
    const key = `${ground},${ax},${ay}${bodies}`;
    const got = this.kept.get(key);
    if (got && this.fresh(got)) return got.covered;
    const covered = this.ask((ax + 0.5) / ART, (ay + 0.5) / ART, ground);
    this.kept.set(key, bodies ? { covered, until: 0, untilMs: this.scene.time.now + BODY_KEPT_MS } : { covered, until: this.frame + COVER_KEPT_FRAMES });
    return covered;
  }
}

/** What a body's kit sprite is, cut into the frames of its flight under the air's own key: false while the kit has not loaded it. */
function bakeBody(scene: Phaser.Scene, spec: BodySpec): boolean {
  if (scene.textures.exists(spec.key)) return true;
  if (!scene.textures.exists(spec.ref)) return false;
  const [cw, ch] = spec.cell;
  const tex = scene.textures.createCanvas(spec.key, cw * spec.frames, ch);
  if (!tex) return false;
  tex.getContext().drawImage(scene.textures.get(spec.ref).getSourceImage() as CanvasImageSource, 0, 0);
  tex.refresh();
  for (let i = 0; i < spec.frames; i++) tex.add(i, 0, i * cw, 0, cw, ch);
  // a body is drawn in art px: each a hard square on the screen
  tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
  return true;
}

/** A thrown body's frames, each cut from its kit sprite and laid in the middle of a cell of its own: false while the kit has not loaded it. */
function bakeBits(scene: Phaser.Scene, spec: BitSpec): boolean {
  if (scene.textures.exists(spec.key)) return true;
  if (!scene.textures.exists(spec.ref)) return false;
  const [cw, ch] = spec.cell;
  const tex = scene.textures.createCanvas(spec.key, cw * spec.cuts.length, ch);
  if (!tex) return false;
  const from = scene.textures.getFrame(spec.skinned ? app.painted?.skinOf(spec.ref, 0, 0) ?? spec.ref : spec.ref);
  spec.cuts.forEach(([x, y, w, h], i) => {
    const [left, top] = [i * cw + ((cw - w) >> 1), (ch - h) >> 1];
    tex.getContext().drawImage(from.source.image as CanvasImageSource, from.cutX + x, from.cutY + y, w, h, left, top, w, h);
    spec.shapes?.[i]?.forEach((row, j) => [...row].forEach((c, k) => c === '.' && tex.getContext().clearRect(left + k, top + j, 1, 1)));
    tex.add(i, 0, i * cw, 0, cw, ch);
  });
  tex.refresh();
  tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
  return true;
}

function bake(scene: Phaser.Scene, spec: AirSpec): void {
  if (scene.textures.exists(spec.key)) return;
  if (spec.glow.ring !== undefined) return bakeRing(scene, spec, spec.glow.ring);
  const size = Math.round((spec.glow.across * TEXELS) / ART);
  const tex = scene.textures.createCanvas(spec.key, size, size);
  if (!tex) return;
  const g = tex.getContext();
  const half = size / 2;
  const [core, halo] = spec.glow.ink;
  const { sheen } = spec.glow;
  const css = (c: number, a: number): string => `rgba(${(c >> 16) & 255}, ${(c >> 8) & 255}, ${c & 255}, ${a})`;
  /** one round fade, its middle at (x, y) and `r` out, all in shares of the light's half */
  const disc = ([x, y, r]: readonly [number, number, number]): void => {
    const fill = g.createRadialGradient(x * half, y * half, 0, x * half, y * half, r * half);
    fill.addColorStop(0, css(core, 1));
    fill.addColorStop(spec.glow.core, css(core, 0.95));
    fill.addColorStop((1 + spec.glow.core) / 2, css(halo, 0.35));
    fill.addColorStop(1, css(halo, 0));
    g.fillStyle = fill;
    g.fillRect(0, 0, size, size);
  };
  for (const at of spec.glow.lobes ? LOBES : ([[1, 1, 1]] as const)) disc(at);
  if (sheen !== undefined) {
    const at = half * 0.7;
    const light = g.createRadialGradient(at, at, 0, at, at, half * 0.7);
    light.addColorStop(0, css(sheen, 0.55));
    light.addColorStop(1, css(sheen, 0));
    // only where the puff already is, so the highlight keeps its round edge
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = light;
    g.fillRect(0, 0, size, size);
    g.globalCompositeOperation = 'source-over';
  }
  const { heart } = spec.glow;
  if (heart) {
    // solid over its own width, then one screen px of soft edge
    const r = (heart.across * TEXELS) / ART / 2;
    const point = g.createRadialGradient(half, half, 0, half, half, r + 1);
    point.addColorStop(0, css(heart.ink, 1));
    point.addColorStop(r / (r + 1), css(heart.ink, 1));
    point.addColorStop(1, css(heart.ink, 0));
    g.fillStyle = point;
    g.fillRect(0, 0, size, size);
  }
  tex.refresh();
  tex.setFilter(Phaser.Textures.FilterMode.LINEAR);
}

/** The ring of a kind that lies on water: a soft pale line over a wider, fainter one. */
function bakeRing(scene: Phaser.Scene, spec: AirSpec, squash: number): void {
  const wide = Math.round((spec.glow.across * TEXELS) / ART);
  // the widest line is as thick at the top as at the sides, so the canvas keeps the same 5 px clear all round
  const rim = wide / 2 - 5;
  const high = Math.ceil(rim * squash) * 2 + 10;
  const tex = scene.textures.createCanvas(spec.key, wide, high);
  if (!tex) return;
  const g = tex.getContext();
  const [line, halo] = spec.glow.ink;
  for (const [ink, width, alpha] of [[halo, 9, 0.3], [halo, 6, 0.45], [line, 3, 1]] as const) {
    g.strokeStyle = `rgba(${(ink >> 16) & 255}, ${(ink >> 8) & 255}, ${ink & 255}, ${alpha})`;
    g.lineWidth = width;
    g.beginPath();
    g.ellipse(wide / 2, high / 2, rim, rim * squash, 0, 0, Math.PI * 2);
    g.stroke();
  }
  tex.refresh();
  tex.setFilter(Phaser.Textures.FilterMode.LINEAR);
}

export class PaintedAir {
  private wind?: WindAt;
  private readonly windSample = windSample();

  private carry(piece: AirPiece, now: { x: number; y: number }, time: number, speed: number): number {
    if (!this.wind) return 0;
    const x = piece.windX ?? 0, y = piece.windY ?? 0;
    const wind = this.wind(now.x + x, piece.ground + y, this.windSample);
    const dt = Math.max(0, Math.min(100, time - (piece.windAt ?? piece.born))) / 1000;
    piece.windAt = time;
    piece.windX = x + wind.x * speed * dt;
    piece.windY = y + wind.y * speed * dt * 0.5;
    now.x += piece.windX;
    now.y += piece.windY;
    return wind.strength;
  }
  private readonly rng = seeded(1307);
  /** the sources' own draws, so a fire lit or put out leaves the ambient air's as they were */
  private readonly sourceRng = seeded(1308);
  private readonly sourced = new Map<string, Kind>();
  private readonly smokeImages = new Map<string, Phaser.GameObjects.Image[]>();
  private readonly sourcesHere = new Set<string>();
  /** what the moments throw (a step, a blow, a catch), and their own draws, as the sources have theirs */
  private readonly thrown = new Map<string, Thrown>();
  private readonly throwRng = seeded(1658);
  private readonly fly: Kind;
  private readonly bodies: BodyKind[];
  /** the zones of the frame being drawn, read by the bodies' births, and the one place every body's frame is written into: nothing is allocated per frame */
  private bodyZones: AirNow['zones'];
  private readonly bodyNow = newBodyNow();
  private night = false;
  /** the hour's light as a tint: a leaf or a butterfly gives no light of its own, so by night it is as dark as the ground under it */
  private hour = 0xffffff;
  private readonly bitNow = { x: 0, y: 0, alpha: 0, scale: 1 };
  private readonly cover: CoverLookup;

  constructor(
    private readonly scene: Phaser.Scene,
    /** whether something standing on a nearer row than `ground` covers the world point */
    private readonly covered: (x: number, y: number, ground: number, known?: boolean) => boolean,
    private readonly flyGround?: (x: number, y: number) => Landing | undefined,
  ) {
    this.cover = new CoverLookup(scene as unknown as CoverScene, covered);
    const amb = ambientOf(RICH);
    bake(scene, FLY);
    this.fly = { spec: FLY, flight: new AirFlight(FLY, { every: amb.flies.every / FLY_BIRTHS, cap: Math.ceil(amb.flies.cap * FLY_LIVES) }, this.flyRng), imgs: [] };
    const body = (spec: BodySpec, rate: { every: number; cap: number }): BodyKind => ({
      spec,
      flight: new AirFlight(spec, rate, this.rng),
      imgs: [],
      pick: () => {
        const at = this.bodyZones![spec.zone]!.pick(this.rng);
        const blows = this.wind?.(at[0], at[1], this.windSample).strength ?? 0;
        if (spec === BUTTERFLY && blows >= 1) return undefined;
        // a leaf on a quiet night is one more small thing drifting among the fireflies, and was taken for one: by night only a wind that grounds the flies brings a leaf down
        if (spec === LEAF && this.night && blows < FLY_STILL) return undefined;
        return at;
      },
    });
    this.bodies = [body(LEAF, amb.leaves), body(BUTTERFLY, amb.butterflies)];
  }

  hide(): void {
    for (const imgs of this.smokeImages.values()) for (const img of imgs) img?.setVisible(false);
    for (const k of [this.fly, ...this.bodies, ...this.sourced.values(), ...[...this.thrown.values()].map((t) => (t.kind === 'medium' ? t.of : t))]) for (const img of k.imgs) img?.setVisible(false);
  }

  /** Throws a burst of the effect layer as this land draws it (painted-bursts.ts): `n` bits from (x, y) over the ground row they come down on. False when its picture is not loaded. */
  throwBits(texture: BurstTexture, style: BurstStyle, x: number, y: number, ground: number, n: number): boolean {
    const id = `${texture}|${style}`;
    let t = this.thrown.get(id);
    if (!t) {
      const look = burstLook(texture, style);
      const flight = new AirFlight(look.spec, { every: 0, cap: 0 }, this.throwRng);
      if (look.kind === 'medium') {
        bake(this.scene, look.spec);
        t = { live: false, kind: 'medium', of: { spec: look.spec, flight, imgs: [], falls: (look.spec.ay ?? 0) > 0 } };
      } else {
        if (!bakeBits(this.scene, look.spec)) return false;
        t = { live: false, kind: 'body', leaf: texture === 'fx-leaf', spec: look.spec, flight, imgs: [] };
      }
      this.thrown.set(id, t);
    }
    t.live = true;
    (t.kind === 'medium' ? t.of.flight : t.flight).burst(this.scene.time.now, n, () => [x, y, ground]);
    return true;
  }

  /** Lays `n` rings on the water at (x, y), one after the other (painted-bursts.ts `WATER_RINGS`). */
  throwRings(kind: WaterRing, x: number, y: number, n: number): void {
    const spec = WATER_RINGS[kind];
    const id = `ring|${kind}`;
    let t = this.thrown.get(id);
    if (t?.kind !== 'medium') {
      bake(this.scene, spec);
      t = { live: false, kind: 'medium', of: { spec, flight: new AirFlight(spec, { every: 0, cap: 0 }, this.throwRng), imgs: [] } };
      this.thrown.set(id, t);
    }
    t.live = true;
    t.of.flight.burst(this.scene.time.now, n, () => [x, y, y], WATER_RING_GAP_MS);
  }

  /** The thrown pieces of this frame; a pool with nothing in the air costs one test. */
  private stepThrown(time: number, darkness: number): void {
    for (const t of this.thrown.values()) {
      if (!t.live) continue;
      if (t.kind === 'medium') this.draw(t.of, time, false, NOWHERE, darkness);
      else this.drawBits(t.spec, t.flight, t.imgs, time, t.leaf);
      t.live = (t.kind === 'medium' ? t.of.flight : t.flight).alive(time);
    }
  }

  /** thrown bodies: each turns by quarters while it flies, so its pixels stay on the art grid, and lies where it came down until it fades */
  private drawBits(spec: BitSpec, flight: AirFlight, imgs: Phaser.GameObjects.Image[], time: number, leaf: boolean): void {
    flight.step(time, false, NOWHERE);
    const now = this.bitNow;
    for (let i = 0; i < flight.slots.length; i++) {
      const p = flight.slots[i];
      let img = imgs[i];
      if (!p || !pieceInto(now, p, spec, time)) {
        img?.setVisible(false);
        continue;
      }
      const down = p.born + 1000 * landsAt(p.ground - p.y, p.vy, spec.ay ?? 0);
      const { alpha } = now;
      if (time > down) pieceInto(now, p, spec, down);
      if (leaf) this.carry(p, now, Math.min(time, down), 9);
      img ??= imgs[i] = this.scene.add.image(0, 0, spec.key, 0);
      img
        .setFrame(i % spec.cuts.length)
        .setAngle(90 * (Math.floor(((Math.min(time, down) - p.born) / 1000) * spec.spin + i) % 4))
        .setPosition(now.x, now.y)
        .setScale(1 / ART)
        .setAlpha(alpha)
        .setTint(this.hour)
        .setDepth(p.ground + 0.005)
        .setVisible(true);
    }
  }

  private readonly flyRng = seeded(1307);
  private readonly flyNow = { x: 0, y: 0, ground: 0, alpha: 0 };
  private readonly flyWind = windSample();
  private flyAt = 0;
  private flyZones: AirNow['zones'];
  private readonly pickFly = () => {
    const { meadow, bank } = this.flyZones!;
    const zone = this.flyRng() * (meadow.count + (bank?.count ?? 0)) < meadow.count ? meadow : bank!;
    const at = zone.pick(this.flyRng);
    const ground = this.flyGround?.(at[0], at[1]);
    const habitat = ground === undefined || ground === 'drop' || (zone === bank && ground === 'dimple');
    return habitat && (this.wind?.(at[0], at[1], this.windSample).strength ?? 0) < 1 && !this.covered(at[0], at[1], 0, true) ? at : undefined;
  };

  private drawFly(time: number, view: AirNow['view'], night: boolean, wet: number, walker?: AirNow['walker']): void {
    const { flight, imgs } = this.fly;
    const zones = this.flyZones;
    flight.step(time, !!zones && night && wet < 0.5 && (zones.meadow.count > 0 || !!zones.bank?.count), this.pickFly);
    if (!flight.slots.length) return;
    const wind = this.wind?.(view.x + view.width / 2, view.y + view.height / 2, this.windSample);
    const drift = this.flyWind;
    const ease = 1 - Math.exp(-Math.max(0, time - this.flyAt) / 850);
    this.flyAt = time;
    drift.x += (2 * Math.max(-1, Math.min(1, wind?.x ?? 0)) - drift.x) * ease;
    drift.y += (2 * Math.max(-1, Math.min(1, wind?.y ?? 0)) - drift.y) * ease;
    drift.strength += ((wind?.strength ?? 0) - drift.strength) * ease;
    for (let i = 0; i < flight.slots.length; i++) {
      const p = flight.slots[i], out = this.flyNow;
      let img = imgs[i];
      if (p && night && zones) flyInto(out, p, time, drift, walker, flight.slots);
      if (!p || !night || !zones || !out.alpha || wet >= 1 || out.x < view.x || out.y < view.y || out.x >= view.x + view.width || out.y >= view.y + view.height || this.cover.covered(out.x, out.y, out.ground)) {
        img?.setVisible(false);
        continue;
      }
      if (!img) {
        img = imgs[i] = this.scene.add.image(0, 0, FLY.key).setBlendMode(Phaser.BlendModes.ADD).setDepth(LIT_DEPTH).setScale(1 / TEXELS);
        img.vertexRoundMode = 'off';
      }
      img.setPosition(out.x, out.y).setAlpha(out.alpha * (1 - wet)).setVisible(true);
    }
  }

  step({ time, view, night, darkness, fireDark = darkness, sources, zones, flyZones = zones, wet = 0, wind, walker, indoors, ground }: AirNow): void {
    this.hour = ground ? hourTint(ground) : 0xffffff;
    this.night = night;
    this.wind = wind;
    this.cover.step();
    this.flyZones = flyZones;
    this.drawFly(time, view, night && !indoors, wet, walker);
    this.stepSources(time, view, fireDark, sources);
    this.stepThrown(time, darkness);
    for (const b of this.bodies) this.drawBody(b, time, night, darkness, zones, wet);
  }

  /** a body: a kit sprite drawn on the art grid and placed at the screen's pixel, born over its zone's tiles in view, sorted by its ground row like any piece that stands there */
  private drawBody({ spec, flight, imgs, pick }: BodyKind, time: number, night: boolean, darkness: number, zones: AirNow['zones'], wet = 0): void {
    const zone = zones?.[spec.zone];
    // motion off: the scene gives no zones, and what still flies goes at once, as the classic door's emitters do
    if (!zones) {
      for (const img of imgs) img?.setVisible(false);
      return;
    }
    this.bodyZones = zones;
    // what flies by day rests in the rain as fireflies do: none is born once it rains past half, and what is in the air fades with the rain
    flight.step(time, !!zone && zone.count > 0 && !(spec.day && night) && !(spec.restDarkness !== undefined && darkness >= spec.restDarkness) && !(spec.day && wet >= 0.5) && bakeBody(this.scene, spec), pick);
    for (let i = 0; i < flight.slots.length; i++) {
      const piece = flight.slots[i];
      const now = this.bodyNow;
      let img = imgs[i];
      if (!piece || !bodyInto(now, piece, spec, time)) {
        img?.setVisible(false);
        continue;
      }
      const local = this.carry(piece, now, time, spec === LEAF ? 9 : 4);
      const shelter = spec === BUTTERFLY ? Math.max(0, Math.min(1, (1.2 - local) / 0.4)) : 1;
      img ??= imgs[i] = this.scene.add.image(0, 0, spec.key, 0);
      img
        .setFrame(now.frame)
        .setFlipX(now.flip)
        // free of the art grid: the picture is drawn in art px, but its place moves at the screen's pixel (3 on the valley), the owner's rule of 15.12
        .setPosition(now.x, now.y)
        // a wing-beat narrows the body to whole art px, never to a fraction of one
        .setScale(Math.max(1, Math.round(now.wide * img.width)) / img.width / ART, 1 / ART)
        .setAlpha(now.alpha * (spec.day ? 1 - wet : 1) * shelter)
        .setTint(this.hour)
        .setDepth(piece.ground + 0.005)
        .setVisible(true);
    }
  }

  private stepSources(time: number, view: AirNow['view'], darkness: number, sources: readonly AirSource[]): void {
    const here = this.sourcesHere;
    here.clear();
    for (const s of sources) {
      if (s.x < view.x - AIR_SOURCE_PAD || s.x > view.x + view.width + AIR_SOURCE_PAD || s.y < view.y - AIR_SOURCE_PAD || s.y > view.y + view.height + AIR_SOURCE_PAD) continue;
      here.add(s.key);
      if (s.fireSmoke) {
        // A campfire uses one atlas and the same sorting and occlusion as the old ribbon.
        // The source stays padded for other air. Keep the smoke's cover lookup inside the view.
        if (s.x < view.x || s.x > view.x + view.width || s.ground < view.y || s.ground > view.y + view.height) {
          here.delete(s.key);
          continue;
        }
        let imgs = this.smokeImages.get(s.key);
        if (!imgs) this.smokeImages.set(s.key, imgs = []);
        drawFireSmoke(this.scene, imgs, s.fireSmoke, darkness, time, s.ground, this.cover);
        continue;
      }
      let kind = this.sourced.get(s.key);
      if (!kind || kind.spec !== s.spec) {
        if (kind) for (const img of kind.imgs) img?.destroy();
        bake(this.scene, s.spec);
        // a burst already given before the source came into view is not given again
        kind = { spec: s.spec, flight: new AirFlight(s.spec, s.rate, this.sourceRng), imgs: [], seq: s.burst?.seq, smoke: s.spec === SMOKE ? s : undefined };
        this.sourced.set(s.key, kind);
      }
      kind.flight.rate = s.rate;
      const spot = (): [number, number, number] => [s.x, s.y, s.ground];
      if (s.burst && s.burst.seq !== kind.seq) {
        kind.seq = s.burst.seq;
        kind.flight.burst(time, s.burst.n, spot);
      }
      this.draw(kind, time, s.emitting, spot, darkness, s.gain, s.drift, s.steam);
    }
    // A source gone or out of view lets what it sent up live out, then its images go.
    for (const [key, kind] of this.sourced) {
      if (here.has(key)) continue;
      this.draw(kind, time, false, () => [0, 0, 0], darkness, RICH.motion ? kind.smoke?.gain : 0);
      if (kind.flight.alive(time)) continue;
      for (const img of kind.imgs) img?.destroy();
      this.sourced.delete(key);
    }
    this.smokeImages.forEach(this.removeHiddenSmoke, this);
  }

  private removeHiddenSmoke(imgs: Phaser.GameObjects.Image[], key: string): void {
    if (this.sourcesHere.has(key)) return;
    for (const img of imgs) img?.destroy();
    this.smokeImages.delete(key);
  }

  private draw({ spec, flight, imgs, falls }: Kind, time: number, emitting: boolean, spot: () => readonly [number, number, number?] | undefined, darkness?: number, fade = 1, drift = 0, steam = 0): void {
    flight.step(time, emitting, spot, drift, 1 + steam * FIRE_ANSWER_LOOK.steamRise);
    for (let i = flight.slots.length; i < imgs.length; i++) imgs[i]?.setVisible(false);
    // an ambient light is over the night's pool at every hour; a source's own only once the pool would dim it, and by day it sorts by its row
    // past 0.15 the shade is deep enough that a fire's pieces stand over it (world.ts lifts the classic ones there)
    const lit = spec.lit && (darkness === undefined || darkness > 0.15);
    const dusk = spec.dusk && duskShade(spec.dusk, darkness ?? 0);
    for (let i = 0; i < flight.slots.length; i++) {
      const piece = flight.slots[i];
      const now = piece && pieceAt(piece, spec, time);
      let img = imgs[i];
      if (!now || (falls && now.y > piece.ground)) {
        img?.setVisible(false);
        continue;
      }
      if (spec === EMBER || spec === CAMP_EMBER || spec === POP) {
        this.carry(piece, now, time, spec === POP ? 14 : 6);
      }
      if (!img) {
        img = imgs[i] = this.scene.add.image(0, 0, spec.key);
        // a medium moves by the screen's pixels: never rounded to a coarser grid
        img.vertexRoundMode = 'off';
        if (spec.glow.add) img.setBlendMode(Phaser.BlendModes.ADD);
      }
      if (piece.tint !== undefined) img.setTint(piece.tint);
      else if (dusk) img.setTint(dusk.tint);
      img
        .setPosition(now.x, now.y)
        .setScale((now.scale / TEXELS) * (1 - steam * FIRE_ANSWER_LOOK.steamWidth), now.scale / TEXELS)
        .setAlpha(now.alpha * (dusk?.alpha ?? 1) * fade)
        .setDepth(spec.glow.ring !== undefined ? RING_DEPTH : lit ? (darkness === undefined ? LIT_DEPTH : LIT_SOURCE_DEPTH) : piece.ground + (spec.lit ? 0.02 : 0.005))
        .setVisible(!lit || !this.cover.covered(now.x, now.y, piece.ground));
    }
  }
}
