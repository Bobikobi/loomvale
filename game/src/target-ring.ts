/**
 * The mark on the ground (#1220; the owner's pick of 08.12, the engraved sigil, with changes): two thin rings laid flat under the figure, under what A would act on and under a wolf that hunts
 * the figure, joined by straight lines into a lattice, with a small strong light inside the cuts and a slow light running round. It takes the place of the arrow over the head.
 *
 * It is light, not art: drawn at the screen's own pixels and sampled smooth, off the art-pixel grid. It lies on the ground, so its depth is its own north edge: whatever stands further south
 * (a prop, a tuft of grass, a body) covers it. With motion off the light stands still.
 */
import * as Phaser from 'phaser';
import { keptInPainted } from './idle-air';

/** How much of its width a circle on the ground keeps in height, seen at the game's angle. */
export const GROUND_SQUASH = 0.55;

export const RING = {
  /** world px across, under the figure and under a thing: three quarters of the picked still's (the owner: smaller beside the figures) */
  wide: 15,
  /** world px across under a wolf: three quarters of the picked still's too */
  creature: 18,
  /** the inner ring's radius against the outer's */
  inner: 0.7,
  /** how many corners the lattice between them has on each ring */
  corners: 8,
  /** one turn of the running light, and the least time between two drawings of it */
  turnMs: 3600,
  stepMs: 33,
  /** the share of its light the ring keeps away from the running light */
  rest: 0.38,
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
export const ringDepth = (cy: number, wide: number): number => cy - (wide * GROUND_SQUASH) / 2;

export interface RingAt {
  /** the middle of the ring on the ground, world px */
  x: number;
  y: number;
  /** world px across */
  wide: number;
  /** where the scene's own order of floor and furniture decides; the ring's north edge without it */
  depth?: number;
}

const COLOUR = { groove: 'rgba(18,10,3,0.85)', cut: 'rgba(214,180,112,0.9)', glow: '#e59a36', core: '#fff0c4' } as const;

type Stroke = { width: number; alpha: number };

/** The ring's lines on a canvas whose origin is its middle; `rx` the outer radius in screen px, `u` one screen px at the 1920 x 1080 frame. */
function strokeAll(c: CanvasRenderingContext2D, rx: number, u: number, colour: string, main: Stroke, fine: Stroke, dy = 0): void {
  const ry = rx * GROUND_SQUASH;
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
  private drawn = -1;

  constructor(private readonly scene: Phaser.Scene, private readonly id: string) {
    this.cut = scene.add.image(0, 0, '__DEFAULT').setVisible(false);
    this.light = scene.add.image(0, 0, '__DEFAULT').setVisible(false).setBlendMode(Phaser.BlendModes.ADD);
    keptInPainted.add(this.cut);
    keptInPainted.add(this.light);
  }

  hide(): void {
    this.cut.setVisible(false);
    this.light.setVisible(false);
  }

  show(at: RingAt, zoom: number, now: number, motion: boolean): void {
    const rx = (at.wide * zoom) / 2;
    // the lines keep a little weight where the camera stands far (a shop's room), so they do not fade out
    this.build(rx, Math.max(0.65, zoom / 12));
    const depth = at.depth ?? ringDepth(at.y, at.wide);
    this.cut.setPosition(at.x, at.y).setScale(1 / zoom).setDepth(depth).setVisible(true);
    this.light.setPosition(at.x, at.y).setScale(1 / zoom).setDepth(depth + 0.01).setVisible(true);
    const turn = motion ? (now % RING.turnMs) / RING.turnMs : 0.25;
    const step = motion ? Math.floor(now / RING.stepMs) : 0;
    if (step !== this.drawn) this.shine(turn);
    this.drawn = step;
  }

  /** Draws the two canvases for a ring of this size on screen; the same size is drawn once. */
  private build(rx: number, u: number): void {
    const pad = Math.ceil(14 * u);
    const w = Math.ceil(rx) * 2 + pad * 2;
    const h = Math.ceil(rx * GROUND_SQUASH) * 2 + pad * 2;
    const size = `${w}x${h}`;
    if (size === this.size) return;
    this.size = size;
    this.drawn = -1;
    const textures = this.scene.textures;
    const make = (name: string, image: Phaser.GameObjects.Image): Phaser.Textures.CanvasTexture => {
      // `fx-` is the scene's word for an effect: it casts no shadow, and the grass in front of it covers it
      const key = `fx-ring-${this.id}-${name}-${size}`;
      const tex = textures.exists(key) ? (textures.get(key) as Phaser.Textures.CanvasTexture) : textures.createCanvas(key, w, h)!;
      tex.setFilter(Phaser.Textures.FilterMode.LINEAR);
      image.setTexture(key);
      return tex;
    };
    this.cutTex = make('cut', this.cut);
    this.lightTex = make('light', this.light);

    const c = this.cutTex.getContext();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, w, h);
    c.translate(w / 2, h / 2);
    // the far wall of the groove under each line, then the line itself: what reads as cut into the earth, by day above all
    strokeAll(c, rx, u, COLOUR.groove, { width: 2.8, alpha: 1 }, { width: 1.7, alpha: 0.9 }, 1.7 * u);
    strokeAll(c, rx, u, COLOUR.cut, { width: 1.2, alpha: 0.95 }, { width: 0.8, alpha: 0.8 });
    this.cutTex.refresh();

    const [full, f] = canvas(w, h);
    f.translate(w / 2, h / 2);
    f.shadowColor = COLOUR.glow;
    // a soft bleed, then the small strong glow close to the line, then the white-gold core of the cut
    f.shadowBlur = 9 * u;
    strokeAll(f, rx, u, COLOUR.glow, { width: 1.8, alpha: 0.22 }, { width: 0.8, alpha: 0.12 });
    f.shadowBlur = 3.5 * u;
    strokeAll(f, rx, u, COLOUR.glow, { width: 1.2, alpha: 0.6 }, { width: 0.7, alpha: 0.35 });
    f.shadowBlur = 0;
    strokeAll(f, rx, u, COLOUR.core, { width: 0.9, alpha: 0.9 }, { width: 0.6, alpha: 0.55 });
    this.full = full;
  }

  /** The light of this moment: all of the ring a little, and more round `turn`, trailing behind it. */
  private shine(turn: number): void {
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
    c.scale(1, GROUND_SQUASH);
    const g = c.createConicGradient(turn * 2 * Math.PI, 0, 0);
    const a = (v: number): string => `rgba(0,0,0,${v})`;
    g.addColorStop(0, a(1));
    g.addColorStop(0.06, a(RING.rest));
    g.addColorStop(0.62, a(RING.rest));
    g.addColorStop(1, a(1));
    c.fillStyle = g;
    c.fillRect(-w, -h / GROUND_SQUASH, 2 * w, (2 * h) / GROUND_SQUASH);
    c.globalCompositeOperation = 'source-over';
    tex.refresh();
  }
}

/** The rings of a scene: as many as are asked for, each kept for the next frame. */
export class TargetRings {
  private readonly rings: Ring[] = [];

  constructor(private readonly scene: Phaser.Scene) {}

  show(at: readonly RingAt[], now: number, motion: boolean): void {
    const zoom = this.scene.cameras.main.zoom;
    at.forEach((spot, i) => (this.rings[i] ??= new Ring(this.scene, `${this.scene.scene.key}-${i}`)).show(spot, zoom, now, motion));
    for (let i = at.length; i < this.rings.length; i++) this.rings[i]!.hide();
  }

  hide(): void {
    for (const ring of this.rings) ring.hide();
  }

  /** The scene's objects are gone with it. */
  reset(): void {
    this.rings.length = 0;
  }
}
