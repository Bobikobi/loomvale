/**
 * The painted page's own air (air-core.ts) on the screen: one soft shape per kind, baked at the screen's density and filtered linearly, and
 * small pools of images that fly over their ground points, or rise from a source (a fire, a chimney, a quest target). The classic door's
 * emitters stay cut here (painted.ts `hideAir`): their art is 16 px, squares of twelve screen pixels at this camera. `?hold=air` draws none of
 * it (a measure's before).
 */
import * as Phaser from 'phaser';
import { AirFlight, DUST, duskShade, FLY, MOTE, pieceAt, shaftSpot, type AirPiece, type AirSource, type AirSpec } from './air-core';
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
/** a source's own lights (embers, glints) at night: over a fire's flame too, which stands there (world.ts `fireNightDepth`) */
const LIT_SOURCE_DEPTH = NIGHT_LAYERS.pool + 0.9;
/** a source this far out of view (world px) gives nothing off: nothing it sends up would be seen */
const OUT_OF_VIEW = 64;
/** what covers a speck is asked again once it has moved this far since the last ask, in art px (the cover test itself reads in art px) */
export const ASK_AGAIN_ART_PX = 2;
/** and at least this often in frames, each slot on its own frame: what walks up to a still speck is seen */
export const ASK_AGAIN_FRAMES = 16;

/** a puff's lobes: [x, y, radius] in shares of its half, uneven on purpose */
const LOBES = [
  [1, 1.05, 0.75],
  [0.66, 0.92, 0.6],
  [1.3, 0.8, 0.55],
  [1.12, 1.35, 0.52],
  [0.9, 0.64, 0.46],
] as const;
/** the middle of the tile row a ground lies in, a fraction off any piece's own foot so the row's specks stay side by side */
const rowDepth = (ground: number): number => (Math.floor(ground / T) + 0.5) * T + 0.25;

export interface AirNow {
  /** ms on the scene's clock */
  time: number;
  view: { x: number; y: number; width: number; height: number };
  night: boolean;
  /** the hour's shade, 0 by day */
  darkness: number;
  /** the sun shaft's line while the shaft lies across the view */
  shaft?: Phaser.Geom.Line;
  /** what rises from the world's fires, camp fire, quest targets and chimneys now */
  sources: readonly AirSource[];
}

interface Kind {
  spec: AirSpec;
  flight: AirFlight;
  imgs: Phaser.GameObjects.Image[];
  /** the last burst this flight gave off (a source's) */
  seq?: number;
  /** what the last cover ask of each slot said, for which piece and where */
  asked: (Asked | undefined)[];
}

interface Asked {
  piece: AirPiece;
  x: number;
  y: number;
  covered: boolean;
}

function bake(scene: Phaser.Scene, spec: AirSpec): void {
  if (scene.textures.exists(spec.key)) return;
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
  const { heart, rays } = spec.glow;
  if (rays !== undefined) {
    // each ray is the round fade pressed thin, along one axis and then the other
    for (const [sx, sy] of [[1, 0.16], [0.16, 1]] as const) {
      g.save();
      g.translate(half, half);
      g.scale(sx, sy);
      const ray = g.createRadialGradient(0, 0, 0, 0, 0, half);
      ray.addColorStop(0, css(rays, 1));
      ray.addColorStop(0.5, css(rays, 0.85));
      ray.addColorStop(1, css(rays, 0));
      g.fillStyle = ray;
      g.fillRect(-half, -half, size, size);
      g.restore();
    }
  }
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
  /** the sources' own draws, so a fire lit or put out leaves the ambient air's as they were */
  private readonly sourceRng = seeded(1308);
  private readonly sourced = new Map<string, Kind>();
  private readonly mote: Kind;
  private readonly dust: Kind;
  private readonly fly: Kind;
  /** steps taken, for the slots' beat */
  private frame = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    /** whether something standing on a nearer row than `ground` covers the world point */
    private readonly covered: (x: number, y: number, ground: number) => boolean,
  ) {
    const amb = ambientOf(RICH);
    const kind = (spec: AirSpec, rate: { every: number; cap: number }): Kind => {
      bake(scene, spec);
      const crowd = spec.crowd ?? 1;
      return { spec, flight: new AirFlight(spec, { every: rate.every / crowd, cap: rate.cap * crowd }, this.rng), imgs: [], asked: [] };
    };
    this.mote = kind(MOTE, amb.motes);
    this.dust = kind(DUST, amb.dust);
    this.fly = kind(FLY, amb.flies);
  }

  hide(): void {
    for (const k of [this.mote, this.dust, this.fly, ...this.sourced.values()]) for (const img of k.imgs) img?.setVisible(false);
  }

  step({ time, view, night, darkness, shaft, sources }: AirNow): void {
    this.frame++;
    const inView = (): [number, number] => [view.x + this.rng() * view.width, view.y + this.rng() * view.height];
    this.draw(this.mote, time, !night, inView);
    this.draw(this.fly, time, night, inView);
    this.draw(this.dust, time, !!shaft, () => shaftSpot(this.rng, [shaft!.x1, shaft!.y1, shaft!.x2, shaft!.y2], SHAFT.width * T));
    this.stepSources(time, view, darkness, sources);
  }

  private stepSources(time: number, view: AirNow['view'], darkness: number, sources: readonly AirSource[]): void {
    const here = new Set<string>();
    for (const s of sources) {
      if (s.x < view.x - OUT_OF_VIEW || s.x > view.x + view.width + OUT_OF_VIEW || s.y < view.y - OUT_OF_VIEW || s.y > view.y + view.height + OUT_OF_VIEW) continue;
      here.add(s.key);
      let kind = this.sourced.get(s.key);
      if (!kind || kind.spec !== s.spec) {
        if (kind) for (const img of kind.imgs) img?.destroy();
        bake(this.scene, s.spec);
        // a burst already given before the source came into view is not given again
        kind = { spec: s.spec, flight: new AirFlight(s.spec, s.rate, this.sourceRng), imgs: [], asked: [], seq: s.burst?.seq };
        this.sourced.set(s.key, kind);
      }
      kind.flight.rate = s.rate;
      const spot = (): [number, number, number] => [s.x, s.y, s.ground];
      if (s.burst && s.burst.seq !== kind.seq) {
        kind.seq = s.burst.seq;
        kind.flight.burst(time, s.burst.n, spot);
      }
      this.draw(kind, time, s.emitting, spot, darkness);
    }
    // a source gone or out of view lets what it sent up live out, then its images go
    for (const [key, kind] of this.sourced) {
      if (here.has(key)) continue;
      this.draw(kind, time, false, () => [0, 0, 0], darkness);
      if (kind.flight.alive(time)) continue;
      for (const img of kind.imgs) img?.destroy();
      this.sourced.delete(key);
    }
  }

  private draw(kind: Kind, time: number, emitting: boolean, spot: () => readonly [number, number, number?], darkness?: number): void {
    const { spec, flight, imgs } = kind;
    flight.step(time, emitting, spot);
    // an ambient light is over the night's pool at every hour; a source's own only once the pool would dim it, and by day it sorts by its row
    // past 0.15 the shade is deep enough that a fire's pieces stand over it (world.ts lifts the classic ones there)
    const lit = spec.lit && (darkness === undefined || darkness > 0.15);
    const dusk = spec.dusk && duskShade(spec.dusk, darkness ?? 0);
    for (let i = 0; i < flight.slots.length; i++) {
      const piece = flight.slots[i];
      const now = piece && pieceAt(piece, spec, time);
      let img = imgs[i];
      if (!now) {
        img?.setVisible(false);
        continue;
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
        .setScale(now.scale / TEXELS)
        .setAlpha(now.alpha * (dusk?.alpha ?? 1))
        .setDepth(lit ? (darkness === undefined ? LIT_DEPTH : LIT_SOURCE_DEPTH) : spec.byRow ? rowDepth(piece.ground) : piece.ground + (spec.lit ? 0.02 : 0.005))
        .setVisible(!lit || !this.isCovered(kind, i, piece, now.x, now.y));
    }
  }

  /**
   * `covered` for one speck, kept from frame to frame: it walks every standing piece, and asked for every lit speck in every frame it was the
   * whole cost of the night's air. Asked at birth, then once the speck has moved, or on its slot's beat.
   */
  private isCovered({ asked }: Kind, slot: number, piece: AirPiece, x: number, y: number): boolean {
    const a = asked[slot];
    if (a && a.piece === piece && (this.frame + slot) % ASK_AGAIN_FRAMES !== 0 && Math.hypot(x - a.x, y - a.y) * ART < ASK_AGAIN_ART_PX) return a.covered;
    const covered = this.covered(x, y, piece.ground);
    if (!a) asked[slot] = { piece, x, y, covered };
    else Object.assign(a, { piece, x, y, covered });
    return covered;
  }
}
