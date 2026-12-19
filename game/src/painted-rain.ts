/**
 * The painted page's rain on the screen (rain-core.ts holds the drops): fine streaks baked at the screen's pixel and drawn over the world, and the marks the drops leave on the ground,
 * baked from the classic's marks (rain.ts) and drawn in art px under every standing piece. Two textures, so a rain frame costs two draws (streaks, then marks) and a dry one none: the
 * object is not even made until a rain day, and the classic door's emitters stay cut here (idle-air.ts). The images are a pool that grows to the most drops alive and is then reused.
 */
import * as Phaser from 'phaser';
import { ambientOf } from './ambient';
import { RICH } from './config';
import { NIGHT_LAYERS, RAMPS } from './light';
import { BANDS, dropInto, markLife, newDropNow, RainField, STREAK_PX, type KindAt } from './rain-core';
import { FIRST_SHARE, firstRingPixels, LANDINGS, paintedMarkPixels, RAIN_HEAD, RAIN_TAIL } from './rain';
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
/** the streak's width in texels (screen px), the bright core being the middle two */
const STREAK_W = 4;
/** the rain's own steps of the shared ramps: the cool blue's lighter two, the head paler */
const TAIL_RGB = RAMPS[3]![3]!;
const HEAD_RGB = RAMPS[3]![4]!;
/** away from every light the night's streak keeps this share of its opacity (the manager, 19.12: about a third down); a light lights the streaks that fall near it back to the day's */
const NIGHT_ALPHA = 0.67;

/**
 * By day the streak takes the pale tone of the night's, with a slight cool lean and no saturated blue (the manager, 19.12, after the 1:1 read: a mid blue had almost the cobbles' own
 * brightness, so only its colour differed). Eight steps from the day's tint to white at night.
 */
const DAY_TINT = [0xe4, 0xf1, 0xff] as const;
const TINT_STEPS = 8;
export function tintOf(night: number): number {
  const k = Math.round(night * TINT_STEPS) / TINT_STEPS;
  const c = (v: number): number => Math.round(v + (255 - v) * k);
  return (c(DAY_TINT[0]) << 16) | (c(DAY_TINT[1]) << 8) | c(DAY_TINT[2]);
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

/** The frame of the stone ring's first moment: the one after the kinds'. */
export const FIRST_FRAME = LANDINGS.length;
const RING = LANDINGS.indexOf('ring');

/** The marks side by side in one sheet, a frame each in the order of LANDINGS and then the stone ring's first, one art px a texel. */
function bakeMarks(scene: Phaser.Scene): void {
  if (scene.textures.exists(MARKS_KEY)) return;
  const cells = [...LANDINGS.map((k) => paintedMarkPixels(k)), firstRingPixels()];
  const cw = Math.max(...cells.map((c) => c.w));
  const ch = Math.max(...cells.map((c) => c.h));
  const tex = scene.textures.createCanvas(MARKS_KEY, cw * cells.length, ch);
  if (!tex) return;
  const g = tex.getContext();
  cells.forEach((cell, i) => {
    for (const p of cell.px) {
      g.fillStyle = `rgba(${channel(p.rgb, 16)}, ${channel(p.rgb, 8)}, ${channel(p.rgb, 0)}, ${p.a})`;
      g.fillRect(i * cw + p.x, p.y, 1, 1);
    }
  });
  tex.refresh();
  for (let i = 0; i < cells.length; i++) tex.add(i, 0, i * cw, 0, cw, ch);
  tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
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
  /** the wind field's x (wind.ts) */
  windX: number;
  /** the hour's shade, 0 by day */
  darkness: number;
  /** the pool's lights now: a streak that falls near one is lit by it (no pass of its own: the pool's own curve at the streak's place) */
  lights: readonly RainLight[];
}

/** How much of a light's pool lies at a world point, 0 to 1: the pool's own ground curve at the distance in art px. */
export function litBy(l: RainLight, x: number, y: number): number {
  return Math.min(1, l.strength * poolGroundLevel(Math.hypot(x - l.x, y - l.y) * ART, l.radius));
}

export class PaintedRain {
  private readonly field: RainField;
  private readonly streaks: Phaser.GameObjects.Image[] = [];
  private readonly marks: Phaser.GameObjects.Image[] = [];
  /** one place every drop's frame is written into: nothing is allocated per drop per frame */
  private readonly now = newDropNow();
  private readonly share = ambientOf(RICH).rain;

  constructor(
    private readonly scene: Phaser.Scene,
    kindAt: KindAt,
    /** whether anything drawn over the ground has a pixel at the world point (painted.ts `standsOver`) */
    covered: (x: number, y: number) => boolean,
  ) {
    this.field = new RainField(seeded(1307_2), kindAt, covered);
  }

  /** Whether it has anything to draw or to ease: a dry day is false, and then nothing here runs. */
  get busy(): boolean {
    return this.field.busy;
  }

  hide(): void {
    for (const img of this.streaks) img.setVisible(false);
    for (const img of this.marks) img.setVisible(false);
  }

  /** How wet the air is, 0 on a dry day to 1 at the day's full rain, easing with the rain: what pollen and fireflies rest by. */
  get wet(): number {
    return Math.min(1, this.field.level / Math.max(this.share, 1e-6));
  }

  step({ time, view, rain, windX, darkness, lights }: RainNow): void {
    const zoom = this.scene.cameras.main.zoom;
    if (rain > 0) {
      bakeStreak(this.scene);
      bakeMarks(this.scene);
    }
    if (!this.scene.textures.exists(STREAK_KEY) || !this.scene.textures.exists(MARKS_KEY)) return;
    const f = this.field;
    f.step({ now: time, view, zoom, target: rain * this.share, windX });
    const lean = f.lean;
    // the streak's long axis along (lean, 1): a rotation that turns it clockwise from straight down
    const angle = Math.atan2(-lean, 1);
    const night = Math.min(1, Math.max(0, (darkness - 0.15) / 0.35));
    const dim = 1 + (NIGHT_ALPHA - 1) * night;
    const tint = tintOf(night);
    const drops = f.drops;
    for (let i = 0; i < drops.length; i++) {
      const d = drops[i]!;
      let img = this.streaks[i];
      if (!d.live || !dropInto(this.now, d, time, zoom, lean)) {
        img?.setVisible(false);
        continue;
      }
      if (!img) {
        img = this.streaks[i] = this.scene.add.image(0, 0, STREAK_KEY).setOrigin(0.5, 1).setDepth(STREAK_DEPTH);
        // a medium moves by the screen's pixels: never rounded to a coarser grid
        img.vertexRoundMode = 'off';
      }
      const band = BANDS[this.now.band]!;
      let lit = 0;
      if (night > 0) for (let k = 0; k < lights.length; k++) lit = Math.max(lit, litBy(lights[k]!, this.now.x, this.now.y));
      if (img.tintTopLeft !== tint) img.setTint(tint);
      img
        .setPosition(this.now.x, this.now.y)
        .setRotation(angle)
        .setScale(band.width / zoom, band.length / zoom)
        .setAlpha(this.now.alpha * (dim + (1 - dim) * lit))
        .setVisible(true);
    }
    const marks = f.marks;
    for (let i = 0; i < marks.length; i++) {
      const m = marks[i]!;
      let img = this.marks[i];
      const u = (time - m.born) / markLife(m.kind);
      if (!m.live || u < 0 || u >= 1) {
        img?.setVisible(false);
        continue;
      }
      img ??= this.marks[i] = this.scene.add.image(0, 0, MARKS_KEY, m.kind).setDepth(MARK_DEPTH).setScale(1 / ART);
      let lit = 0;
      if (night > 0) for (let k = 0; k < lights.length; k++) lit = Math.max(lit, litBy(lights[k]!, m.x, m.y));
      img
        // a stone ring shows its small first frame, then opens
        .setFrame(m.kind === RING && u < FIRST_SHARE ? FIRST_FRAME : m.kind)
        // a mark is a thing drawn in art px, set on the art grid: a frame of odd width or height is centred on a half art px, so its position takes that half back
        .setPosition(Math.round(m.x * ART) / ART + ((img.frame.realWidth & 1) * 0.5) / ART, Math.round(m.y * ART) / ART + ((img.frame.realHeight & 1) * 0.5) / ART)
        // the classic's fade, from full to a fifth
        // the streaks' night factor and the pool's light, so a splash is not the brightest thing on a dark square
        .setAlpha((1 - 0.8 * u) * (dim + (1 - dim) * lit))
        .setVisible(true);
    }
  }
}
