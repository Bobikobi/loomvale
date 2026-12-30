import type { WindAt } from './wind-field';
/**
 * The painted page's rain on the screen (rain-core.ts holds the drops): fine streaks baked at the screen's pixel and drawn over the world, and the marks the drops leave on the ground,
 * baked from the classic's marks (rain.ts) and drawn in art px under every standing piece. Two textures, so a rain frame costs two draws (streaks, then marks) and a dry one none: the
 * object is not even made until a rain day, and the classic door's emitters stay cut here (idle-air.ts). The images are a pool that grows to the most drops alive and is then reused.
 */
import * as Phaser from 'phaser';
import { ambientOf } from './ambient';
import { RICH } from './config';
import { NIGHT_LAYERS, PAINTED_POOL, RAMPS } from './light';
import { DROPS_MAX, dropInto, newDropNow, ownLean, RAIN_LOOK, RainField, type KindAt } from './rain-core';
import { GROUND_SQUASH, MARK_FRAMES, MARK_HALF, MARK_INK, markAlpha, markFrame, markScale, rippleRadius, type MarkShape } from './painted-rain-marks';
import { LANDINGS, RAIN_HEAD, RAIN_TAIL } from './rain';
import { rainAnswer } from './air';
import { scaleAt } from './rain-scale';
import { poolGroundLevel } from './light';
import { seeded } from './flicker';
import { AIR_PREFIX } from './idle-air';

/** art px to a world px */
const ART = 4;
/** the streaks' texture and the marks' (the air's prefix keeps the painted page's cut and lists from reading them as a thing that stands) */
export const STREAK_KEY = `${AIR_PREFIX}rain`;
export const MARKS_KEY = `${AIR_PREFIX}rain-marks`;
/** over the night's shade, pool and fog: the rain is not part of what the night dims, and reads against its dark */
export const STREAK_DEPTH = NIGHT_LAYERS.fog + 0.4;
/** over the painted ground (0.5), the water (2.6) and the cast shadows, under the first thing that stands (3.6, the ground cover) */
export const MARK_DEPTH = 3.5;
/** the streak's width in texels (screen px), the bright core being the middle two, and its length: a drop of the reference view shows a share of it */
const STREAK_W = 4;
export const STREAK_PX = 64;
/** the rain's own steps of the shared ramps: the cool blue's lighter two, the head paler */
const TAIL_RGB = RAMPS[3]![3]!;
const HEAD_RGB = RAMPS[3]![4]!;
/** away from every light a night's mark on the ground keeps this share of its opacity (the manager, 19.12: about a third down); a light lights the marks near it back to the band's own */
const NIGHT_MARK = 0.67;

/**
 * How strong a streak is drawn, of its drop's own opacity `own`: `dark` and `day` are the scale's shares of it at full night and by day (rain-scale.ts), held at 1. In a light's pool it rises with the light (`lit`, 0 to 1) from the night's
 * strength to the day's: a night's streak is lost on lit stone in a lamp's pool (24.12).
 */
export function streakAlpha(own: number, night: number, lit: number, dark: number, day: number): number {
  const top = Math.min(1, own * day);
  return top - (top - Math.min(1, own * dark)) * night * (1 - lit);
}

/**
 * By day the streak's own blue is lifted toward white by `RAIN_LOOK.dayLight` (a screen tint: 1 - (1 - texture) x (1 - tint)), a light core with a slight cool lean at its tail: over pale stone and lit
 * grass a mid blue has almost the ground's own brightness (the manager, 19.12; the owner, 22.12). Eight steps from the day's lift to none at night, where the texture is drawn as baked.
 */
const TINT_STEPS = 8;
export function liftOf(night: number): number {
  const v = Math.round(255 * RAIN_LOOK.dayLight * (1 - Math.round(night * TINT_STEPS) / TINT_STEPS));
  return (v << 16) | (v << 8) | v;
}

/**
 * How dark the land is for the rain: the night's share, or the storm's by day where that is more (`storm`, 0 to 1, as the land's light has it). The rain is drawn over the light and not dimmed by it,
 * so it has to be told: at 11:00 under a full storm the grass falls from 75 of 255 to 26 and the streaks stayed at a clear day's 170 to 210 (the owner, 29.12: the rain glares against the dark).
 */
export const rainDark = (night: number, storm: number): number => Math.max(night, STORM_DARK * Math.min(1, Math.max(0, storm)));
/** the darkest storm by day is this much of a night to the rain */
const STORM_DARK = 0.95;
/** the day's lift is gone by this share of a storm; what is past it dims the streak, so the one ends where the other begins and no streak jumps */
const STORM_UNLIT = 0.6;
/** how far a storm has gone past the day's lift, 0 to 1 */
const pastLift = (storm: number): number => Math.max(0, Math.min(1, (storm - STORM_UNLIT) / (1 - STORM_UNLIT)));
/** What `liftOf` takes: the night's share, or the storm's way to the point where the lift is gone. */
export const liftDark = (night: number, storm: number): number => Math.max(night, Math.min(1, Math.max(0, storm) / STORM_UNLIT));

/**
 * What the streak's own blue is multiplied by, for a drop in `lit` (0 to 1) of a fire's or a lamp's light: away from every light a storm by day (`storm`) takes `STORM_DIM` of it, as it takes the land's;
 * at a light's core it is the pool's own lamp colour, warm and with less blue. The night's rain away from a light is drawn as baked (the look the owner took on 24.12). Eight steps of the light.
 */
const STORM_DIM = 0.3;
/** the light's warmth comes in over the last of the dusk, from where the day's lift is gone */
const DUSK_UNLIT = 0.94;
/** the lamp's colour with its strongest channel at 1, softened toward white */
const LAMP_TOP = Math.max(...PAINTED_POOL.lamp);
const LAMP = PAINTED_POOL.lamp.map((c) => Math.sqrt(c / LAMP_TOP));
/** how finely the tints follow the night and the storm: a light's warmth comes in over a sixteenth of the dusk, so a coarse step of it is a jump the eye sees */
export const TINT_FINE = 256;
const LIT_STEPS = 8;
export function litTints(night: number, storm: number, out: number[] = []): number[] {
  const past = pastLift(storm);
  // a storm in the night takes nothing from it: the night's rain is baked for the dark
  const away = 1 - STORM_DIM * past * (1 - night);
  const warm = Math.max(past, Math.max(0, Math.min(1, (night - DUSK_UNLIT) / (1 - DUSK_UNLIT))));
  for (let i = 0; i <= LIT_STEPS; i++) {
    const k = warm * (i / LIT_STEPS);
    let tint = 0;
    for (let c = 0; c < 3; c++) tint = (tint << 8) | Math.round(255 * (away + (LAMP[c]! - away) * k));
    out[i] = tint;
  }
  return out;
}
/** nothing taken and nothing given: a damp spot is a darker ground and catches no light */
const PLAIN: readonly number[] = [0xffffff];
/** Lays the streak's colour on an image: the day's lift over it, or, with none left, what the light it falls through leaves of it. Both are numbers of the image's corners, so the streaks stay one draw. */
function colour(img: Phaser.GameObjects.Image, lift: number, tints: readonly number[], lit: number): void {
  const mode = lift > 0 ? Phaser.TintModes.SCREEN : Phaser.TintModes.MULTIPLY;
  const tint = lift > 0 ? lift : tints[Math.round(lit * LIT_STEPS)]!;
  if (img.tintMode !== mode) img.setTintMode(mode);
  if (img.tintTopLeft !== tint) img.setTint(tint);
}

const channel = (c: number, shift: number): number => (c >> shift) & 255;
const mix = (a: number, b: number, k: number): number => Math.round(a + (b - a) * k);

function bakeStreak(scene: Phaser.Scene): void {
  if (scene.textures.exists(STREAK_KEY)) return;
  const tex = scene.textures.createCanvas(STREAK_KEY, STREAK_W, STREAK_PX);
  if (!tex) return;
  const g = tex.getContext();
  // the shape of a drop's streak as the classic's: faint at the tail, strongest at the head; across it, a bright core and a soft edge
  const edge = [0.3, 1, 1, 0.3];
  for (let y = 0; y < STREAK_PX; y++) {
    const k = y / (STREAK_PX - 1);
    const a = RAIN_TAIL + (RAIN_HEAD - RAIN_TAIL) * k * k;
    const rgb = [16, 8, 0].map((s) => mix(channel(TAIL_RGB, s), channel(HEAD_RGB, s), k));
    for (let x = 0; x < STREAK_W; x++) {
      g.fillStyle = `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${a * edge[x]!})`;
      g.fillRect(x, y, 1, 1);
    }
  }
  tex.refresh();
  tex.setFilter(Phaser.Textures.FilterMode.LINEAR);
}

/** texels an art px in the marks' sheet: the screen's pixel at the reference view (3 screen px an art px), so a mark is drawn at the screen's resolution and never stepped to the art grid */
export const MARK_TEXELS = 3;
const MARK_COLS = 8;
const CELL_W = 2 * MARK_HALF * MARK_TEXELS;
const CELL_H = Math.ceil(2 * MARK_HALF * GROUND_SQUASH * MARK_TEXELS) + 4;
const css = (rgb: number, a: number): string => `rgba(${channel(rgb, 16)}, ${channel(rgb, 8)}, ${channel(rgb, 0)}, ${a})`;

/** a soft round speck (a radial fall from `a` at the middle to 0 at the edge) of half-width `rx` texels, squashed to the ground's ellipse when `flat` */
function speck(g: CanvasRenderingContext2D, x: number, y: number, rx: number, rgb: number, a: number, flat = GROUND_SQUASH): void {
  g.save();
  g.translate(x, y);
  g.scale(1, flat);
  const grad = g.createRadialGradient(0, 0, 0, 0, 0, rx);
  grad.addColorStop(0, css(rgb, a));
  grad.addColorStop(0.5, css(rgb, a * 0.55));
  grad.addColorStop(1, css(rgb, 0));
  g.fillStyle = grad;
  g.beginPath();
  g.arc(0, 0, rx, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

/** one ring of half-width `r` art px on the ground's ellipse: a soft wide stroke under a fine bright one, so its edge is a gradient and not a step */
function ringAt(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, a: number): void {
  const rx = r * MARK_TEXELS;
  for (const [w, k] of [[MARK_TEXELS * 1.5, 0.3], [MARK_TEXELS * 0.75, 1]] as const) {
    g.strokeStyle = css(MARK_INK.ring, a * k);
    g.lineWidth = w;
    g.beginPath();
    g.ellipse(cx, cy, rx, rx * GROUND_SQUASH, 0, 0, Math.PI * 2);
    g.stroke();
  }
}

/** One frame of the marks' sheet drawn at the cell's middle. */
export function drawMark(g: CanvasRenderingContext2D, shape: MarkShape, cx: number, cy: number): void {
  const T = MARK_TEXELS;
  if (shape.t === 'ring') {
    ringAt(g, cx, cy, shape.r, 0.6);
    if (shape.inner > 0) ringAt(g, cx, cy, shape.inner, 0.38);
  } else if (shape.t === 'spray') {
    // droplets at uneven angles and reach about the landing point, each its own size: no ring of equal dots
    const rnd = seeded(shape.seed);
    const turn = rnd() * Math.PI * 2;
    for (let j = 0; j < shape.n; j++) {
      const t = turn + ((j + (rnd() - 0.5) * 0.7) / shape.n) * Math.PI * 2;
      const reach = shape.r * (0.55 + 0.45 * rnd()) * T;
      speck(g, cx + reach * Math.cos(t), cy + reach * Math.sin(t) * GROUND_SQUASH, T * (0.38 + 0.3 * rnd()), MARK_INK.pale, 0.85, 1);
    }
    speck(g, cx, cy, T * 0.9, MARK_INK.pale, 0.35);
  } else if (shape.t === 'damp') {
    speck(g, cx, cy, shape.r * T, MARK_INK.dark, 0.34);
  } else {
    // the leaf's flick: one to three pale specks side by side
    for (let j = 0; j < shape.n; j++) speck(g, cx + (j - (shape.n - 1) / 2) * T * 1.5, cy - (j % 2) * T * 0.4, T * 0.55, MARK_INK.ring, 0.8, 1);
  }
}

/** The marks side by side in a grid, a frame each in the order of `MARK_FRAMES` (painted-rain-marks.ts), each centred in its cell, drawn smooth and filtered linear. */
function bakeMarks(scene: Phaser.Scene): void {
  if (scene.textures.exists(MARKS_KEY)) return;
  const cells = MARK_FRAMES;
  const rows = Math.ceil(cells.length / MARK_COLS);
  const tex = scene.textures.createCanvas(MARKS_KEY, CELL_W * MARK_COLS, CELL_H * rows);
  if (!tex) return;
  const g = tex.getContext();
  cells.forEach((cell, i) => drawMark(g, cell.shape, (i % MARK_COLS) * CELL_W + CELL_W / 2, Math.floor(i / MARK_COLS) * CELL_H + CELL_H / 2));
  tex.refresh();
  for (let i = 0; i < cells.length; i++) tex.add(i, 0, (i % MARK_COLS) * CELL_W, Math.floor(i / MARK_COLS) * CELL_H, CELL_W, CELL_H);
  tex.setFilter(Phaser.Textures.FilterMode.LINEAR);
}

/** A light of the night's pool as the pool laid it last frame: where (world px), how far (art px) and how hard (a share of the night's depth). */
export interface RainLight {
  x: number;
  y: number;
  radius: number;
  strength: number;
}

export interface RainNow {
  time: number;
  view: { x: number; y: number; width: number; height: number };
  /** the strength asked for (0 on a dry day or in a room); the preset's share is not in it */
  rain: number;
  wind: WindAt;
  windMean: number;
  windSpan: number;
  /** the hour's shade, 0 by day */
  darkness: number;
  /** how dark a storm makes the day, 0 to 1, as the land's light has it now (painted.ts `storm`); left out, none */
  storm?: number;
  /** the pool's lights now: a streak that falls near one is lit by it (no pass of its own: the pool's own curve at the streak's place) */
  lights: readonly RainLight[];
}

/** How much of a light's pool lies at a world point, 0 to 1: the pool's own ground curve at the distance in art px. */
export function litBy(l: RainLight, x: number, y: number): number {
  return Math.min(1, l.strength * poolGroundLevel(Math.hypot(x - l.x, y - l.y) * ART, l.radius));
}

/** The most any of the lights gives at a world point. A light whose square does not hold the point is passed over by two subtractions, before its distance is taken. */
export function litAt(lights: readonly RainLight[], x: number, y: number): number {
  let lit = 0;
  for (let k = 0; k < lights.length; k++) {
    const l = lights[k]!;
    const reach = l.radius / ART;
    if (Math.abs(x - l.x) >= reach || Math.abs(y - l.y) >= reach) continue;
    lit = Math.max(lit, litBy(l, x, y));
  }
  return lit;
}

export class PaintedRain {
  private readonly field: RainField;
  private readonly streaks: Phaser.GameObjects.Image[] = [];
  /** the image each drop slot holds now (an index of `streaks`) or -1, and the images no drop holds: an image is held only by a streak that shows, so the pool is the most streaks seen at once */
  private readonly held = new Int32Array(DROPS_MAX).fill(-1);
  private readonly spare: number[] = [];
  private readonly marks: Phaser.GameObjects.Image[] = [];
  /** one place every drop's frame is written into: nothing is allocated per drop per frame */
  private readonly now = newDropNow();
  private readonly share = ambientOf(RICH).rain;
  /** what the streaks are multiplied by for each step of a light, and the storm it was worked out for */
  private readonly tints = litTints(0, 0);
  private tintedFor = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    kindAt: KindAt,
    /** whether anything drawn over the ground has a pixel at the world point (painted.ts `standsOver`) */
    covered: (x: number, y: number) => boolean,
    /** the row a drop comes to rest on (painted.ts `restAt`) */
    rest?: (x: number, y: number) => number,
    /** whether a world point lies on a flight of steps (painted.ts `onSteps`) */
    onSteps?: (x: number, y: number) => boolean,
  ) {
    this.field = new RainField(seeded(1307_2), kindAt, covered, rest, onSteps);
  }

  /** Whether it has anything to draw or to ease: a dry day is false, and then nothing here runs. */
  get busy(): boolean {
    return this.field.busy;
  }

  hide(): void {
    for (const img of this.streaks) img.setVisible(false);
    for (const img of this.marks) img?.setVisible(false);
  }

  /** The image drop slot `i` shows its streak with: the one it holds, or a spare one, or a new one. */
  private hold(i: number): Phaser.GameObjects.Image {
    let at = this.held[i]!;
    if (at < 0) {
      at = this.spare.pop() ?? -1;
      if (at < 0) {
        const img = this.scene.add.image(0, 0, STREAK_KEY).setOrigin(0.5, 1).setDepth(STREAK_DEPTH).setTintMode(Phaser.TintModes.SCREEN);
        // a medium moves by the screen's pixels: never rounded to a coarser grid
        img.vertexRoundMode = 'off';
        at = this.streaks.push(img) - 1;
      }
      this.held[i] = at;
    }
    return this.streaks[at]!;
  }

  /** Drop slot `i` shows nothing now: its image is hidden and left for the next streak that shows. */
  private release(i: number): void {
    const at = this.held[i]!;
    if (at < 0) return;
    this.streaks[at]!.setVisible(false);
    this.spare.push(at);
    this.held[i] = -1;
  }

  /** Where the rain stands on its scale (rain-scale.ts), 0 on a dry day to 1 at the downpour, easing with the rain. */
  get wet(): number {
    return Math.min(1, this.field.level / Math.max(this.share, 1e-6));
  }

  /** The water rings on the ground now, written into `out` as x, y (world px), radius (art px) and strength each: the puddles' water is broken by them (painted-wet.ts). */
  ripples(time: number, out: number[]): number[] {
    out.length = 0;
    for (const m of this.field.marks) {
      const u = (time - m.born) / m.life;
      if (m.live && LANDINGS[m.kind] === 'ripple' && u >= 0 && u < 1) out.push(m.x, m.y, rippleRadius(m.size, u), 1 - u);
    }
    return out;
  }

  /** What answers the rain and is not its drawing (the fires, the fireflies and butterflies at rest): the same answer the classic door gives (air.ts `rainAnswer`), of the eased rain. */
  get heard(): number {
    return rainAnswer(this.wet);
  }

  step({ time, view, rain, wind, windMean, windSpan, darkness, storm = 0, lights }: RainNow): void {
    const zoom = this.scene.cameras.main.zoom;
    if (rain > 0) {
      bakeStreak(this.scene);
      bakeMarks(this.scene);
    }
    if (!this.scene.textures.exists(STREAK_KEY) || !this.scene.textures.exists(MARKS_KEY)) return;
    const night = Math.min(1, Math.max(0, (darkness - 0.15) / 0.35));
    const shade = rainDark(night, storm);
    // the storm eases all the time: its tints are worked out again only at a fine step of it, or of the dusk
    const nightStep = Math.round(night * TINT_FINE);
    const stormStep = Math.round(Math.max(0, Math.min(1, storm)) * TINT_FINE);
    const tinted = nightStep * (TINT_FINE + 1) + stormStep;
    if (tinted !== this.tintedFor) {
      this.tintedFor = tinted;
      litTints(nightStep / TINT_FINE, stormStep / TINT_FINE, this.tints);
    }
    const tints = this.tints;
    const f = this.field;
    // where the rain stands on its scale now: the eased strength
    const s = Math.max(1e-3, this.wet);
    f.step({ now: time, view, zoom, target: rain * this.share, wind, windMean, windSpan, more: scaleAt('drops', s, night) / s });
    const lift = liftOf(liftDark(night, storm));
    const wideK = scaleAt('width', s, shade);
    const dark = scaleAt('streak', s, 1);
    const bright = scaleAt('streak', s, 0);
    const splash = scaleAt('splash', s, shade);
    const damp = scaleAt('damp', s, shade);
    const spread = scaleAt('spread', s, shade);
    const drops = f.drops;
    for (let i = 0; i < drops.length; i++) {
      const d = drops[i]!;
      if (!d.live || !dropInto(this.now, d, time, zoom)) {
        this.release(i);
        continue;
      }
      const n = this.now;
      // a streak wholly off the view is neither made nor drawn: the landings spread past its sides and foot, and a drop that lands below the view still falls through it
      const len = n.length / zoom;
      const own = ownLean(d);
      const tailX = n.x - own * len;
      if (n.y < view.y || n.y - len > view.y + view.height || Math.max(n.x, tailX) < view.x || Math.min(n.x, tailX) > view.x + view.width) {
        this.release(i);
        continue;
      }
      const img = this.hold(i);
      const lit = shade > 0 ? litAt(lights, n.x, n.y) : 0;
      colour(img, lift, tints, lit);
      img
        .setPosition(n.x, n.y)
        // the streak's long axis along its own (lean, 1): a rotation that turns it clockwise from straight down
        .setRotation(Math.atan2(-own, 1))
        // the length is the reference length grown with the zoom (in `step`); the width stays a screen width of 1 to 2 px at any zoom, as a drop's trail is a line, not a body
        .setScale((n.width * wideK) / zoom, (n.length * n.cut) / STREAK_PX / zoom)
        .setAlpha(streakAlpha(n.alpha, shade, lit, dark, bright))
        .setVisible(true);
    }
    const marks = f.marks;
    for (let i = 0; i < marks.length; i++) {
      const m = marks[i]!;
      let img = this.marks[i];
      const u = (time - m.born) / m.life;
      if (!m.live || u < 0 || u >= 1) {
        img?.setVisible(false);
        continue;
      }
      img ??= this.marks[i] = this.scene.add.image(0, 0, MARKS_KEY, 0).setDepth(MARK_DEPTH).setTintMode(Phaser.TintModes.SCREEN);
      img.vertexRoundMode = 'off';
      const lit = shade > 0 ? litAt(lights, m.x, m.y) : 0;
      const frame = markFrame(m.kind, m.size, m.variant, u);
      // the spray is lifted as the streak is, so it holds over pale stone; a ring keeps its blue and a damp spot its dark
      const shape = MARK_FRAMES[frame]!.shape.t;
      if (shape === 'damp') colour(img, 0, PLAIN, 0);
      else colour(img, shape === 'spray' ? lift : 0, tints, lit);
      img
        .setFrame(frame)
        .setFlipX(m.flip)
        // a medium, drawn at the screen's pixels: the landing point itself (no rounding to the art grid) and a scale that follows the age smoothly
        .setPosition(m.x, m.y)
        .setScale((markScale(m.kind, m.size, u) * (shape === 'spray' && !m.tight ? spread : 1)) / (ART * MARK_TEXELS))
        // a light's pool gives back what the night takes, so a splash is not the brightest thing on a dark square
        .setAlpha(Math.min(1, markAlpha(m.kind, u) * (shape === 'damp' ? damp : splash) * (1 + (1 / NIGHT_MARK - 1) * shade * lit)))
        .setVisible(true);
    }
  }
}
