/**
 * The mark on the ground (#1220; the owner's pick of 08.12, the engraved sigil, with changes): two thin rings laid flat under what it marks (a wolf in a fight, the figure in a room),
 * joined by straight lines into a lattice, with a small strong light inside the cuts and a slow glint travelling round it. It takes the place of the arrow over the head.
 *
 * It is the fight's mark alone (the owner, 12.12: "give up the ring and use it only in fights as part of a buff"): outside a fight nothing is drawn (`TargetRings.fight`). The world sets it while a
 * fight runs and draws one ring, under the foe she would hit. The A target is named by the action pill. The layer is kept whole for the fight buff and the school sigils.
 *
 * The light is alive rather than clockwork (the owner, 08.12: "the gold's motion is still robotic"): the glint eases and hurries and swells and thins, the glow inside breathes
 * unevenly and the cut lines flicker a little, all seeded per ring, so no turn repeats the last. None of it is faster or brighter than the picked ring's.
 *
 * It is light, not art: drawn at the screen's own pixels and sampled smooth, off the art-pixel grid. It lies on the ground, so its depth is its own north edge: whatever stands further south
 * and taller than the knee (a prop, a body) covers it. Grass is ground cover and is drawn under it (painted-blades.ts), and where a tall plant covers it the hidden part shows through as a thin
 * faint line, so the ring is never lost (the owner, 08.12). While the ring moves that line is the whole thin ring's picture cropped to the plants' boxes, so a running wolf costs no canvas
 * work and no upload; once it has stood a moment it is cut to the plants' own pixels. With motion off the light stands still.
 *
 * By day it is drawn stronger (the owner, 08.12, on the built ring: "stronger by day"): a wider, warmer line, a deeper groove round it and more light inside; at night it is as picked.
 */
import * as Phaser from 'phaser';
import { app } from './app';
import { BODY_ART_PX } from './contact';
import { keptInPainted } from './idle-air';
import { T } from './config';
import { familyOf } from './nodedrawing';
import { SQUASH } from './ring';

export const RING = {
  /** world px across, under the figure and under a thing: three quarters of the picked still's (the owner: smaller beside the figures) */
  wide: 15,
  /** world px across under a wolf: three quarters of the picked still's too */
  creature: 18,
  /** the inner ring's radius against the outer's */
  inner: 0.7,
  /** how many corners the lattice between them has on each ring */
  corners: 8,
  /** the fastest the glint goes round, as the time of one turn, and the least time between two drawings of it */
  turnMs: 3600,
  stepMs: 33,
  /** the share of its light the ring keeps away from the running light, at night and by day */
  rest: 0.38,
  restByDay: 0.8,
  /** how many steps the day's lift is drawn in, so the canvases are not drawn anew all through dawn and dusk */
  liftSteps: 4,
  /** how long the ring stands before the faint line is cut to the plants' own pixels */
  stillMs: 150,
  /** the plants are looked up anew when the ring is this far from where they were, world px (5 tiles) */
  scanAway: 5 * T,
  /** and when the land's pieces change, at the most this often */
  scanMs: 500,
} as const;

/** A point on the ground circle, radius 1 the outer ring, y toward the viewer. */
export type P = readonly [number, number];
export type Line = readonly [P, P];

const on = (r: number, turn: number): P => [r * Math.cos(turn * 2 * Math.PI), r * Math.sin(turn * 2 * Math.PI)];

/** The straight lines between the two rings: each corner of the inner one is tied to the two outer corners beside it, a zigzag that closes on itself. */
export function lattice(corners: number = RING.corners, inner: number = RING.inner, outer = 0.93): Line[] {
  const out: Line[] = [];
  for (let k = 0; k < corners; k++) {
    // the first outer corner points at the viewer
    const a = 0.25 + k / corners;
    const tip = on(inner, a + 0.5 / corners);
    out.push([on(outer, a), tip], [tip, on(outer, a + 1 / corners)]);
  }
  return out;
}

/** The ring's depth: its north edge on the ground. */
export const ringDepth = (cy: number, wide: number): number => cy - (wide * SQUASH) / 2;

/** What may hide the ring and lets it show through: a plant or a placed thing of the land taller than the knee. A body never does. */
const PLANT = /props\/(reeds|herb_plant|bush|fig_tree|fern|tree|young_tree)|painted:(objects|wind)@/;
/** the knee of the figure, world px (19 of the native 67 art px, at the body's 50/67: 14.2 art px) */
export const KNEE = (19 * BODY_ART_PX) / 4;
/** the strength of the line that shows through */
const THROUGH = 0.3;

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The part of the ring's picture a cover lies over, in the picture's own pixels; none when they do not meet. `at` the ring's middle in the world, `size` the picture. */
export function coveredPart(at: { x: number; y: number }, size: { width: number; height: number }, zoom: number, cover: Rect): Rect | undefined {
  const left = (cover.x - at.x) * zoom + size.width / 2;
  const top = (cover.y - at.y) * zoom + size.height / 2;
  const x = Math.max(0, left);
  const y = Math.max(0, top);
  const width = Math.min(size.width, left + cover.width * zoom) - x;
  const height = Math.min(size.height, top + cover.height * zoom) - y;
  return width > 0 && height > 0 ? { x, y, width, height } : undefined;
}

export interface Cover extends Rect {
  depth: number;
}

/**
 * The covers of a ring that need the faint line, one lot for each depth. Each lot is drawn just over its own plants, so whatever stands nearer than them (a body, a prop, another plant) hides it, and
 * two lots never lighten the same pixel twice.
 */
export function lots<C extends Cover>(covers: readonly C[], ring: number): C[][] {
  const by = new Map<number, C[]>();
  for (const c of covers) if (c.depth > ring) by.set(c.depth, [...(by.get(c.depth) ?? []), c]);
  return [...by.values()];
}

/**
 * The boxes of the faint line while the ring moves, two pictures at the most: the nearest plants' lot, and one for all the rest at the next depth,
 * so the line still shows over the nearest, which hides the others where they overlap.
 */
export function movingLots(at: { x: number; y: number }, size: { width: number; height: number }, zoom: number, covers: readonly Cover[], ring: number): { depth: number; box: Rect }[] {
  const [first, ...rest] = lots(covers, ring).sort((a, b) => b[0]!.depth - a[0]!.depth);
  return [first, rest.flat()].flatMap((lot) => {
    const parts = (lot ?? []).map((c) => coveredPart(at, size, zoom, c)).filter((p) => p !== undefined);
    if (parts.length === 0) return [];
    const x = Math.min(...parts.map((p) => p.x));
    const y = Math.min(...parts.map((p) => p.y));
    const box = { x, y, width: Math.max(...parts.map((p) => p.x + p.width)) - x, height: Math.max(...parts.map((p) => p.y + p.height)) - y };
    return [{ depth: Math.max(...lot!.map((c) => c.depth)), box }];
  });
}

/** Whether a picture's box comes within `reach` of a point, from its own place and size: asked before anything is worked out for it. */
function within(o: Phaser.GameObjects.Image, at: { x: number; y: number }, reach: number): boolean {
  // a hidden picture may still hold a texture that was taken away, and asking its size throws
  if (!o.visible || o.alpha < 0.05 || o.frame?.source === null) return false;
  const left = o.x - o.displayWidth * o.originX;
  const top = o.y - o.displayHeight * o.originY;
  return !(left > at.x + reach || left + o.displayWidth < at.x - reach || top > at.y + reach || top + o.displayHeight < at.y - reach);
}

/** A plant on the scene: its box, the picture whose own pixels cut the faint line, and the texture it showed when it was read. */
type Plant = Cover & { of: Phaser.GameObjects.Image; key: string };

/**
 * One object of the scene as a cover of the ring, if it is one. A painted piece drawn row by row (painted-stand-draw.ts) is listed once, by its own sprite at its foot's
 * depth ('footDepth'), as a piece drawn whole is: its rows ('rectOf') are left out, and its sprite's place in the drawing says nothing of where it stands.
 */
export function plantOf(o: Phaser.GameObjects.Image): Plant | undefined {
  const key = o.texture?.key;
  if (!key || !o.visible || o.alpha < 0.05 || !PLANT.test(familyOf(app.bundle, key)) || o.displayHeight <= KNEE || o.data?.get('rectOf')) return undefined;
  const b = o.getBounds();
  return { x: b.x, y: b.y, width: b.width, height: b.height, depth: (o.data?.get('footDepth') as number | undefined) ?? o.depth, of: o, key };
}

/** A ring lying on the ground this frame. */
export interface Lying {
  x: number;
  y: number;
  wide: number;
  depth: number;
}

export interface RingLight {
  /** where the glint is, 0..1 of a turn */
  turn: number;
  /** the glint's strength over the rest of the ring, 0..1 */
  glint: number;
  /** how much of its light the glow keeps at this moment, 0..1 */
  glow: number;
  /** the same for the cut lines */
  line: number;
}

/** The light with motion off: the glint toward the viewer, everything at full. */
export const STILL_LIGHT: RingLight = { turn: 0.25, glint: 1, glow: 1, line: 1 };

const hash = (n: number): number => {
  const x = Math.sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
};

/** A smooth walk between seeded values, one new value every `every` ms: 0..1, and it never comes round again. */
function drift(ms: number, every: number, seed: number): number {
  const i = Math.floor(ms / every);
  const f = ms / every - i;
  const ease = f * f * (3 - 2 * f);
  return hash(i + seed * 131.7) * (1 - ease) + hash(i + 1 + seed * 131.7) * ease;
}

/** The light of a ring at `ms`. The glint's speed is between a tenth of the fastest and the fastest (`RING.turnMs`), by two waves whose periods do not meet. */
export function lightAt(ms: number, seed: number, lift = 0): RingLight {
  // the way gone is the speed summed over time: a wave's share of it is its own integral
  const way = (period: number, phase: number): number => (-Math.cos((2 * Math.PI * ms) / period + phase) * period) / (2 * Math.PI);
  const gone = (0.55 * ms + 0.27 * way(7300, 6.28 * hash(seed)) + 0.18 * way(4100, 6.28 * hash(seed + 0.5))) / RING.turnMs;
  return {
    turn: (((gone + hash(seed + 0.25)) % 1) + 1) % 1,
    glint: 0.4 + 0.6 * drift(ms, 1900, seed + 1),
    // by day the breath is shallower, so the ring does not sink back into the bright ground
    glow: 1 - (0.34 - 0.18 * lift) * drift(ms, 2300, seed + 2),
    line: 1 - 0.09 * drift(ms, 170, seed + 3),
  };
}

export interface RingAt {
  /** the middle of the ring on the ground, world px */
  x: number;
  y: number;
  /** world px across */
  wide: number;
  /** where the scene's own order of floor and furniture decides; the ring's north edge without it */
  depth?: number;
}

const COLOUR = { groove: 'rgb(18,10,3)', glow: '#e59a36', core: '#fff0c4' } as const;

type Stroke = { width: number; alpha: number };

/** The day's share the ring is drawn with, 0 at full night to 1 by day, in `RING.liftSteps` steps; `night` is light.ts `nightAt`. */
export const liftAt = (night: number): number => Math.round((1 - night) * RING.liftSteps) / RING.liftSteps;

/** What the cut and the light are drawn with: the picked night look at a lift of 0, the day's at 1. Widths in screen px at the 1920 x 1080 frame. */
export function strengths(lift: number) {
  const mix = (night: number, day: number): number => night + (day - night) * lift;
  const stroke = (night: readonly [number, number], day: readonly [number, number]): Stroke => ({ width: mix(night[0], day[0]), alpha: mix(night[1], day[1]) });
  return {
    /** the dark wall of the groove, and how far under its line it lies */
    groove: stroke([2.8, 1], [5.4, 1]),
    grooveFine: stroke([1.7, 0.9], [3.2, 1]),
    grooveDrop: mix(1.7, 0.9),
    grooveDark: mix(0.85, 1),
    cut: stroke([1.2, 0.95], [2.1, 1]),
    cutFine: stroke([0.8, 0.8], [1.3, 1]),
    cutColour: `rgba(${Math.round(mix(214, 255))},${Math.round(mix(180, 188))},${Math.round(mix(112, 48))},${mix(0.9, 1)})`,
    // by day the light stays in the cut: spilled over the groove it washes out the dark edge that sets the line off bright ground
    bleed: stroke([1.8, 0.22], [1.8, 0.12]),
    bleedFine: stroke([0.8, 0.12], [0.8, 0.06]),
    glow: stroke([1.2, 0.6], [1.8, 0.75]),
    glowFine: stroke([0.7, 0.35], [1, 0.5]),
    core: stroke([0.9, 0.9], [0.9, 0.75]),
    coreFine: stroke([0.6, 0.55], [0.6, 0.5]),
    rest: mix(RING.rest, RING.restByDay),
  };
}

/** The ring's lines on a canvas whose origin is its middle; `rx` the outer radius in screen px, `u` one screen px at the 1920 x 1080 frame. */
function strokeAll(c: CanvasRenderingContext2D, rx: number, u: number, colour: string, main: Stroke, fine: Stroke, dy = 0): void {
  const ry = rx * SQUASH;
  const ellipse = (r: number, s: Stroke): void => {
    c.globalAlpha = s.alpha;
    c.lineWidth = s.width * u;
    c.beginPath();
    c.ellipse(0, dy, rx * r, ry * r, 0, 0, 2 * Math.PI);
    c.stroke();
  };
  c.strokeStyle = colour;
  c.lineCap = 'round';
  ellipse(1, main);
  ellipse(0.93, fine);
  ellipse(RING.inner, main);
  c.globalAlpha = fine.alpha;
  c.lineWidth = fine.width * u;
  c.beginPath();
  for (const [from, to] of lattice()) {
    c.moveTo(from[0] * rx, from[1] * ry + dy);
    c.lineTo(to[0] * rx, to[1] * ry + dy);
  }
  c.stroke();
  c.globalAlpha = 1;
}

const canvas = (w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const el = document.createElement('canvas');
  [el.width, el.height] = [w, h];
  return [el, el.getContext('2d')!];
};

/** One ring on the ground: the cut in the earth under it, and the light in the cut over that. */
class Ring {
  private readonly cut: Phaser.GameObjects.Image;
  private readonly light: Phaser.GameObjects.Image;
  private cutTex?: Phaser.Textures.CanvasTexture;
  private lightTex?: Phaser.Textures.CanvasTexture;
  /** the light all round at full strength, from which each drawing takes its share */
  private full?: HTMLCanvasElement;
  private size = '';
  /** the camera's zoom the pictures were drawn for, and the zoom at the last frame shown */
  private drawnFor = 0;
  private seen = 0;
  private rest: number = RING.rest;
  private drawn = -1;
  /** the faint line where tall plants cover the ring: a picture for each depth of plant, as many as have been needed */
  private readonly through: { image: Phaser.GameObjects.Image; tex?: Phaser.Textures.CanvasTexture; key?: string; drawn: string }[] = [];
  /** the whole ring as one thin line, from which each of those takes the plants' pixels */
  private faint?: HTMLCanvasElement;
  /** the same line as a texture of its own, and the pictures of it cropped to the plants' boxes while the ring moves */
  private faintKey = '';
  private readonly moving: Phaser.GameObjects.Image[] = [];
  /** where the ring was last and since when */
  private stood = { x: Number.NaN, y: Number.NaN, since: 0 };
  /** the textures of this size */
  private keys: string[] = [];

  constructor(private readonly scene: Phaser.Scene, private readonly id: string, private readonly seed: number) {
    this.cut = scene.add.image(0, 0, '__DEFAULT').setVisible(false);
    this.light = scene.add.image(0, 0, '__DEFAULT').setVisible(false).setBlendMode(Phaser.BlendModes.ADD);
    keptInPainted.add(this.cut);
    keptInPainted.add(this.light);
  }

  hide(): void {
    this.cut.setVisible(false);
    this.light.setVisible(false);
    for (const line of this.through) line.image.setVisible(false);
    for (const image of this.moving) image.setVisible(false);
  }

  private showMoving(at: RingAt, zoom: number, plants: readonly Plant[]): void {
    const boxes = this.faintKey ? movingLots(at, this.cut, zoom, plants, at.depth ?? ringDepth(at.y, at.wide)) : [];
    for (let i = boxes.length; i < this.moving.length; i++) this.moving[i]!.setVisible(false);
    boxes.forEach(({ depth, box }, i) => {
      let image = this.moving[i];
      if (!image) {
        image = this.moving[i] = this.scene.add.image(0, 0, '__DEFAULT').setAlpha(THROUGH);
        keptInPainted.add(image);
      }
      image.setTexture(this.faintKey).setPosition(at.x, at.y).setScale(1 / zoom).setCrop(box.x, box.y, box.width, box.height).setDepth(depth + 0.005).setVisible(true);
    });
  }

  /** The faint line over what covers the ring, cut to each plant's own pixels, a hair over it. */
  showThrough(at: RingAt, zoom: number, now: number, all: readonly Plant[]): void {
    if (at.x !== this.stood.x || at.y !== this.stood.y) this.stood = { x: at.x, y: at.y, since: now };
    const { width, height } = this.cut;
    // a felled tree, or one gone with its piece, covers nothing until the next look
    const meet = all.filter((p) => p.of.visible && p.of.active !== false && coveredPart(at, this.cut, zoom, p));
    if (now - this.stood.since < RING.stillMs) {
      for (const line of this.through) line.image.setVisible(false);
      this.showMoving(at, zoom, meet);
      return;
    }
    for (const image of this.moving) image.setVisible(false);
    const groups = this.faint ? lots(meet, at.depth ?? ringDepth(at.y, at.wide)) : [];
    for (let i = groups.length; i < this.through.length; i++) this.through[i]!.image.setVisible(false);
    groups.forEach((lot, i) => {
      let line = this.through[i];
      if (!line) {
        line = this.through[i] = { image: this.scene.add.image(0, 0, '__DEFAULT').setAlpha(THROUGH), drawn: '' };
        keptInPainted.add(line.image);
      }
      const place = lot.map((p) => ({ p, x: Math.round((p.x - at.x) * zoom + width / 2), y: Math.round((p.y - at.y) * zoom + height / 2) }));
      const now = `${this.size}|${place.map(({ p, x, y }) => `${p.of.texture.key},${p.of.frame.name},${x},${y}`).join('|')}`;
      if (now !== line.drawn) {
        line.drawn = now;
        const key = `fx-ring-${this.id}-through${i}-${width}x${height}`;
        const textures = this.scene.textures;
        line.tex = textures.exists(key) ? (textures.get(key) as Phaser.Textures.CanvasTexture) : textures.createCanvas(key, width, height)!;
        line.key = key;
        line.tex.setFilter(Phaser.Textures.FilterMode.LINEAR);
        const c = line.tex.getContext();
        c.globalCompositeOperation = 'source-over';
        c.clearRect(0, 0, width, height);
        for (const { p, x, y } of place) {
          const f = p.of.frame;
          c.save();
          c.translate(p.of.flipX ? x + p.width * zoom : x, y);
          c.scale(p.of.flipX ? -1 : 1, 1);
          c.drawImage(f.source.image as CanvasImageSource, f.cutX, f.cutY, f.cutWidth, f.cutHeight, 0, 0, p.width * zoom, p.height * zoom);
          c.restore();
        }
        c.globalCompositeOperation = 'source-in';
        c.drawImage(this.faint!, 0, 0);
        line.tex.refresh();
        line.image.setTexture(key);
      }
      line.image.setPosition(at.x, at.y).setScale(1 / zoom).setDepth(lot[0]!.depth + 0.005).setVisible(true);
    });
  }

  /** The zoom to draw for: while the camera's zoom glides, the last pictures are kept and scale with the world, and new ones are made once it rests. */
  sizedFor(zoom: number): number {
    const rests = zoom === this.seen;
    this.seen = zoom;
    return rests || !this.drawnFor ? zoom : this.drawnFor;
  }

  /** The pictures of a ring of this width at this zoom and lift, drawn once. */
  prepare(wide: number, zoom: number, lift: number): void {
    this.drawnFor = zoom;
    // the lines keep a little weight where the camera stands far (a shop's room), so they do not fade out
    this.build((wide * zoom) / 2, Math.max(0.65, zoom / 12), lift);
  }

  show(at: RingAt, zoom: number, now: number, motion: boolean, lift: number): void {
    this.prepare(at.wide, zoom, lift);
    const depth = at.depth ?? ringDepth(at.y, at.wide);
    this.cut.setPosition(at.x, at.y).setScale(1 / zoom).setDepth(depth).setVisible(true);
    this.light.setPosition(at.x, at.y).setScale(1 / zoom).setDepth(depth + 0.01).setVisible(true);
    const light = motion ? lightAt(now, this.seed, lift) : STILL_LIGHT;
    this.cut.setAlpha(light.line);
    this.light.setAlpha(light.glow * light.line);
    const step = motion ? Math.floor(now / RING.stepMs) : 0;
    if (step !== this.drawn) this.shine(light.turn, light.glint);
    this.drawn = step;
  }

  /** Draws the two canvases for a ring of this size on screen at this much of the day's lift; the same pair is drawn once. */
  private build(rx: number, u: number, lift: number): void {
    const pad = Math.ceil(14 * u);
    const w = Math.ceil(rx) * 2 + pad * 2;
    const h = Math.ceil(rx * SQUASH) * 2 + pad * 2;
    const size = `${w}x${h}-${lift}`;
    if (size === this.size) return;
    this.size = size;
    this.drawn = -1;
    const look = strengths(lift);
    this.rest = look.rest;
    const textures = this.scene.textures;
    const old = this.keys;
    this.keys = [];
    const make = (name: string, image?: Phaser.GameObjects.Image): Phaser.Textures.CanvasTexture => {
      // `fx-` is the scene's word for an effect: it casts no shadow, and the grass in front of it covers it
      const key = `fx-ring-${this.id}-${name}-${size}`;
      const tex = textures.exists(key) ? (textures.get(key) as Phaser.Textures.CanvasTexture) : textures.createCanvas(key, w, h)!;
      tex.setFilter(Phaser.Textures.FilterMode.LINEAR);
      image?.setTexture(key);
      this.keys.push(key);
      return tex;
    };
    this.cutTex = make('cut', this.cut);
    this.lightTex = make('light', this.light);
    const faintTex = make('faint');
    this.faintKey = this.keys[2]!;
    const [faint, t] = canvas(w, h);
    this.faint = faint;
    t.translate(w / 2, h / 2);
    strokeAll(t, rx, u, COLOUR.core, { width: 1.2, alpha: 1 }, { width: 0.7, alpha: 0.6 });
    const whole = faintTex.getContext();
    whole.clearRect(0, 0, w, h);
    whole.drawImage(faint, 0, 0);
    faintTex.refresh();
    for (const image of this.moving) image.setTexture(this.faintKey).setVisible(false);
    // the lines cut to plants are of the old size too
    for (const line of this.through) {
      line.image.setTexture('__DEFAULT').setVisible(false);
      if (line.key) old.push(line.key);
      line.drawn = '';
      line.tex = line.key = undefined;
    }
    // each size and lift had its own pictures: the last ones go
    for (const key of old) if (!this.keys.includes(key) && textures.exists(key)) textures.remove(key);

    const c = this.cutTex.getContext();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, w, h);
    c.translate(w / 2, h / 2);
    // the far wall of the groove under each line, then the line itself: what reads as cut into the earth, by day above all
    strokeAll(c, rx, u, COLOUR.groove, { ...look.groove, alpha: look.groove.alpha * look.grooveDark }, { ...look.grooveFine, alpha: look.grooveFine.alpha * look.grooveDark }, look.grooveDrop * u);
    strokeAll(c, rx, u, look.cutColour, look.cut, look.cutFine);
    this.cutTex.refresh();

    const [full, f] = canvas(w, h);
    f.translate(w / 2, h / 2);
    f.shadowColor = COLOUR.glow;
    // a soft bleed, then the small strong glow close to the line, then the white-gold core of the cut
    f.shadowBlur = 9 * u;
    strokeAll(f, rx, u, COLOUR.glow, look.bleed, look.bleedFine);
    f.shadowBlur = 3.5 * u;
    strokeAll(f, rx, u, COLOUR.glow, look.glow, look.glowFine);
    f.shadowBlur = 0;
    strokeAll(f, rx, u, COLOUR.core, look.core, look.coreFine);
    this.full = full;
  }

  /** The light of this moment: all of the ring a little, and `glint` more round `turn`, trailing behind it. */
  private shine(turn: number, glint: number): void {
    const tex = this.lightTex;
    if (!tex || !this.full) return;
    const c = tex.getContext();
    const { width: w, height: h } = this.full;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'copy';
    c.drawImage(this.full, 0, 0);
    c.globalCompositeOperation = 'destination-in';
    // the sweep is taken on the ground circle, so it runs evenly round the ellipse
    c.translate(w / 2, h / 2);
    c.scale(1, SQUASH);
    const g = c.createConicGradient(turn * 2 * Math.PI, 0, 0);
    const a = (v: number): string => `rgba(0,0,0,${v})`;
    const peak = this.rest + (1 - this.rest) * glint;
    g.addColorStop(0, a(peak));
    g.addColorStop(0.06, a(this.rest));
    g.addColorStop(0.62, a(this.rest));
    g.addColorStop(1, a(peak));
    c.fillStyle = g;
    c.fillRect(-w, -h / SQUASH, 2 * w, (2 * h) / SQUASH);
    c.globalCompositeOperation = 'source-over';
    tex.refresh();
  }
}

/** The rings of a scene: as many as are asked for, each kept for the next frame. */
export class TargetRings {
  private readonly rings: Ring[] = [];
  /** the rings on the ground now: the grass reads it and lies under them */
  lying: readonly Lying[] = [];
  /** whether a fight runs: the fight stage sets it, and outside one `show` draws nothing */
  fight = false;
  private covers: Plant[] = [];
  /** where, when and over which pieces of the land the plants were last looked up */
  private looked: { x: number; y: number; at: number; pieces: number } | undefined;
  /** the camera's zoom at the last `prepare` */
  private seenZoom = 0;

  constructor(private readonly scene: Phaser.Scene) {}

  /**
   * The tall plants a ring round `at` can meet before the next look. They stand still, so the scene is read when the ring first shows, when it is
   * `RING.scanAway` from where it was read, and when the land's pieces change; what is farther than that is left out before anything is worked out for it.
   */
  private tall(at: { x: number; y: number }, now: number): Plant[] {
    const pieces = app.painted?.piecesVersion ?? 0;
    const last = this.looked;
    if (last && Math.hypot(at.x - last.x, at.y - last.y) < RING.scanAway && (pieces === last.pieces || now - last.at < RING.scanMs)) {
      // a felled tree keeps its sprite and shows a stump: what changed its picture is read again, on its own
      if (this.covers.some((p) => p.of.texture?.key !== p.key)) this.covers = this.covers.flatMap((p) => (p.of.texture?.key === p.key ? p : (plantOf(p.of) ?? [])));
      return this.covers;
    }
    this.looked = { x: at.x, y: at.y, at: now, pieces };
    this.covers = [];
    for (const o of this.scene.children.list as Phaser.GameObjects.Image[]) {
      if (!within(o, at, RING.scanAway + RING.creature)) continue;
      const plant = plantOf(o);
      if (plant) this.covers.push(plant);
    }
    return this.covers;
  }

  /** The first ring's pictures, made before a fight needs them; not while the zoom is gliding, when each frame would have its own size. */
  prepare(wide: number, lift: number): void {
    const { zoom } = this.scene.cameras.main;
    if (zoom !== this.seenZoom) {
      this.seenZoom = zoom;
      return;
    }
    (this.rings[0] ??= new Ring(this.scene, `${this.scene.scene.key}-0`, 1)).prepare(wide, zoom, lift);
  }

  /** `lift` is the day's share (`liftAt`); a room is lit its own way and keeps the night's drawing. */
  show(at: readonly RingAt[], now: number, motion: boolean, lift = 0): void {
    if (!this.fight) {
      this.hide();
      return;
    }
    const zoom = this.scene.cameras.main.zoom;
    at.forEach((spot, i) => {
      const ring = (this.rings[i] ??= new Ring(this.scene, `${this.scene.scene.key}-${i}`, i + 1));
      const sized = ring.sizedFor(zoom);
      ring.show(spot, sized, now, motion, lift);
      ring.showThrough(spot, sized, now, this.tall(spot, now));
    });
    for (let i = at.length; i < this.rings.length; i++) this.rings[i]!.hide();
    this.lying = at.map((s) => ({ x: s.x, y: s.y, wide: s.wide, depth: s.depth ?? ringDepth(s.y, s.wide) }));
  }

  hide(): void {
    for (const ring of this.rings) ring.hide();
    this.lying = [];
    this.looked = undefined;
  }

  /** The scene's objects are gone with it. */
  reset(): void {
    this.rings.length = 0;
    this.lying = [];
    this.covers = [];
    this.looked = undefined;
  }
}
