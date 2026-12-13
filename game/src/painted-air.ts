/**
 * The painted page's own air (air-core.ts) on the screen: one soft light per kind, baked at the screen's density and filtered linearly, and a
 * small pool of images that fly over their ground points. The classic door's emitters stay cut here (painted.ts `hideAir`): their art is 16 px,
 * squares of twelve screen pixels at this camera. `?hold=air` draws none of it (a measure's before).
 */
import * as Phaser from 'phaser';
import { AirFlight, DUST, FLY, MOTE, pieceAt, shaftSpot, type AirSpec } from './air-core';
import { ambientOf } from './ambient';
import { RICH, T } from './config';
import { PAINTED_SCREEN_PX_PER_ART_PX } from './contact';
import { seeded } from './flicker';
import { NIGHT_LAYERS, SHAFT } from './light';

/** art px to a world px */
const ART = 4;
/** a texel of a baked light is a screen pixel at the game's own camera */
const TEXELS = ART * PAINTED_SCREEN_PX_PER_ART_PX;
/** over the night's pool and the lamps' heads, under its fog (light.ts NIGHT_LAYERS) */
const LIT_DEPTH = NIGHT_LAYERS.pool + 0.3;

/** the middle of the tile row a ground lies in, a fraction off any piece's own foot so the row's specks stay side by side */
const rowDepth = (ground: number): number => (Math.floor(ground / T) + 0.5) * T + 0.25;

export interface AirNow {
  /** ms on the scene's clock */
  time: number;
  view: { x: number; y: number; width: number; height: number };
  night: boolean;
  /** the sun shaft's line while the shaft lies across the view */
  shaft?: Phaser.Geom.Line;
}

interface Kind {
  spec: AirSpec;
  flight: AirFlight;
  imgs: Phaser.GameObjects.Image[];
}

function bake(scene: Phaser.Scene, spec: AirSpec): void {
  if (scene.textures.exists(spec.key)) return;
  const size = Math.round((spec.glow.across * TEXELS) / ART);
  const tex = scene.textures.createCanvas(spec.key, size, size);
  if (!tex) return;
  const g = tex.getContext();
  const half = size / 2;
  const [core, halo] = spec.glow.ink;
  const css = (c: number, a: number): string => `rgba(${(c >> 16) & 255}, ${(c >> 8) & 255}, ${c & 255}, ${a})`;
  const fill = g.createRadialGradient(half, half, 0, half, half, half);
  fill.addColorStop(0, css(core, 1));
  fill.addColorStop(spec.glow.core, css(core, 0.95));
  fill.addColorStop((1 + spec.glow.core) / 2, css(halo, 0.35));
  fill.addColorStop(1, css(halo, 0));
  g.fillStyle = fill;
  g.fillRect(0, 0, size, size);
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

export class PaintedAir {
  private readonly rng = seeded(1307);
  private readonly mote: Kind;
  private readonly dust: Kind;
  private readonly fly: Kind;

  constructor(
    private readonly scene: Phaser.Scene,
    /** whether something standing on a nearer row than `ground` covers the world point */
    private readonly covered: (x: number, y: number, ground: number) => boolean,
  ) {
    const amb = ambientOf(RICH);
    const kind = (spec: AirSpec, rate: { every: number; cap: number }): Kind => {
      bake(scene, spec);
      const crowd = spec.crowd ?? 1;
      return { spec, flight: new AirFlight(spec, { every: rate.every / crowd, cap: rate.cap * crowd }, this.rng), imgs: [] };
    };
    this.mote = kind(MOTE, amb.motes);
    this.dust = kind(DUST, amb.dust);
    this.fly = kind(FLY, amb.flies);
  }

  hide(): void {
    for (const k of [this.mote, this.dust, this.fly]) for (const img of k.imgs) img?.setVisible(false);
  }

  step({ time, view, night, shaft }: AirNow): void {
    const inView = (): [number, number] => [view.x + this.rng() * view.width, view.y + this.rng() * view.height];
    this.draw(this.mote, time, !night, inView);
    this.draw(this.fly, time, night, inView);
    this.draw(this.dust, time, !!shaft, () => shaftSpot(this.rng, [shaft!.x1, shaft!.y1, shaft!.x2, shaft!.y2], SHAFT.width * T));
  }

  private draw({ spec, flight, imgs }: Kind, time: number, emitting: boolean, spot: () => readonly [number, number]): void {
    flight.step(time, emitting, spot);
    for (let i = 0; i < flight.slots.length; i++) {
      const piece = flight.slots[i];
      const now = piece && pieceAt(piece, spec, time);
      let img = imgs[i];
      if (!now) {
        img?.setVisible(false);
        continue;
      }
      if (!img) {
        img = imgs[i] = this.scene.add.image(0, 0, spec.key).setScale(1 / TEXELS);
        // a medium moves by the screen's pixels: never rounded to a coarser grid
        img.vertexRoundMode = 'off';
        if (spec.glow.add) img.setBlendMode(Phaser.BlendModes.ADD);
      }
      img
        .setPosition(now.x, now.y)
        .setAlpha(now.alpha)
        .setDepth(spec.lit ? LIT_DEPTH : spec.byRow ? rowDepth(piece.ground) : piece.ground)
        .setVisible(!spec.lit || !this.covered(now.x, now.y, piece.ground));
    }
  }
}
