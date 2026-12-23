/**
 * What a puddle gives back on the painted page (`?wet=1`), beside the water's own shader (painted-wet.ts): the splash under a foot, the wet prints after it, the small mirror picture of what
 * stands by the water, and the ground's height read off the painting for the CPU's question "is this point under water". The rules are in puddle-core.ts.
 *
 * The splashes and the prints share one small texture, so they batch. The mirror picture is made once and drawn again only when the pieces in it change, at most once in MIRROR_MS.
 */
import * as Phaser from 'phaser';
import { COLOUR_WIDE, MIRROR, NEAR, WIDE, groundHigh, mirrorBox, mirrored, printAlpha, spotWater, waterDepth, POOLED, type MirrorBox, type MirrorCut, type Print, type Stander } from './puddle-core';
import { seeded } from './flicker';
import { PATCH_ART } from './wet-view-core';

const ART = 4;
const MARKS_KEY = 'painted:puddle-marks';
export const MIRROR_KEY = 'painted:puddle-mirror';
/** texels an art px in the marks' texture */
const TEXELS = 3;
/** art px of a cell's side, and the splash's frames */
const CELL = 26;
const SPLASH_FRAMES = 5;
const SPLASH_MS = 460;
const PRINT_FRAME = SPLASH_FRAMES;
export const MIRROR_MS = 250;
/** how strong a fresh print is, and how strong the splash */
const PRINT_ALPHA = 0.8;
const SPLASH_ALPHA = 0.8;

function bakeMarks(scene: Phaser.Scene): void {
  if (scene.textures.exists(MARKS_KEY)) return;
  const tex = scene.textures.createCanvas(MARKS_KEY, CELL * TEXELS * (SPLASH_FRAMES + 1), CELL * TEXELS);
  if (!tex) return;
  const g = tex.getContext();
  g.scale(TEXELS, TEXELS);
  // drops thrown up and out, each on its own arc: a body, so it keeps the art pixel
  const rnd = seeded(1307_9);
  const drops = Array.from({ length: 9 }, (_, i) => ({ way: (i / 8 - 0.5) * 2 + (rnd() - 0.5) * 0.3, high: 4 + rnd() * 5, big: rnd() < 0.35 }));
  for (let k = 0; k < SPLASH_FRAMES; k++) {
    const u = (k + 0.7) / SPLASH_FRAMES;
    for (const d of drops) {
      const x = Math.round(k * CELL + CELL / 2 + d.way * (3 + 9 * u));
      const y = Math.round(CELL * 0.7 + Math.abs(d.way) * 1.5 - d.high * 5.5 * u * (1 - u));
      g.fillStyle = `rgba(214,232,244,${(1 - 0.6 * u).toFixed(2)})`;
      g.fillRect(x, y, 1, d.big && u < 0.6 ? 2 : 1);
    }
  }
  // a bare sole, toes to the right: the ground under it dark and wet, the water's light in its middle
  const sole = (rows: readonly string[], ink: string): void => {
    g.fillStyle = ink;
    rows.forEach((row, y) => [...row].forEach((c, x) => c === '#' && g.fillRect(PRINT_FRAME * CELL + CELL / 2 - 4 + x, CELL / 2 - 2 + y, 1, 1)));
  };
  sole(['.##.####.', '#########', '.########', '.....###.'], 'rgba(20,24,38,0.85)');
  sole(['.........', '.....##..', '.........', '.........'], 'rgba(150,176,198,0.4)');
  tex.refresh();
  for (let k = 0; k <= SPLASH_FRAMES; k++) tex.add(k, 0, k * CELL * TEXELS, 0, CELL * TEXELS, CELL * TEXELS);
  tex.setFilter(Phaser.Textures.FilterMode.LINEAR);
}

interface Splash {
  x: number;
  y: number;
  born: number;
  scale: number;
}

/** The splashes and the prints, art px in, drawn from one pool of images. */
export class PuddleMarks {
  private readonly pool: Phaser.GameObjects.Image[] = [];
  private readonly splashes: Splash[] = [];

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly origin: readonly [number, number],
    private readonly depth: number,
    private readonly noCast: Set<Phaser.GameObjects.GameObject>,
  ) {}

  splash(x: number, y: number, scale: number, born: number): void {
    if (this.splashes.length >= 6) this.splashes.shift();
    this.splashes.push({ x, y, born, scale });
  }

  clear(): void {
    this.splashes.length = 0;
  }

  /** `light`: the hour's light on the ground, which a print and a splash take. */
  step(time: number, prints: readonly Print[], light: readonly [number, number, number]): void {
    if (!prints.length && !this.splashes.length && !this.pool.length) return;
    bakeMarks(this.scene);
    const tint = Phaser.Display.Color.GetColor(...(light.map((v) => Math.min(255, Math.round(v * 255))) as [number, number, number]));
    let n = 0;
    const put = (x: number, y: number, frame: number): Phaser.GameObjects.Image => {
      let img = this.pool[n];
      if (!img) {
        img = this.pool[n] = this.scene.add.image(0, 0, MARKS_KEY, 0);
        this.noCast.add(img);
      }
      n++;
      return img.setFrame(frame).setPosition(this.origin[0] + x / ART, this.origin[1] + y / ART).setTint(tint).setVisible(true);
    };
    for (const p of prints) {
      const a = printAlpha(p, time) * PRINT_ALPHA;
      if (a <= 0.01) continue;
      put(p.x, p.y, PRINT_FRAME).setOrigin(0.5).setRotation(Math.atan2(p.dy, p.dx)).setFlipY(p.left).setScale(1 / (ART * TEXELS)).setAlpha(a).setDepth(this.depth);
    }
    for (let i = this.splashes.length - 1; i >= 0; i--) {
      const s = this.splashes[i]!;
      const u = (time - s.born) / SPLASH_MS;
      if (u >= 1) {
        this.splashes.splice(i, 1);
        continue;
      }
      if (u < 0) continue;
      const y = this.origin[1] + s.y / ART;
      put(s.x, s.y, Math.floor(u * SPLASH_FRAMES)).setOrigin(0.5, 0.7).setRotation(0).setFlipY(false).setScale(s.scale / (ART * TEXELS)).setAlpha(SPLASH_ALPHA).setDepth(y + 1.5);
    }
    for (let i = n; i < this.pool.length; i++) this.pool[i]!.setVisible(false);
  }

  hide(): void {
    for (const img of this.pool) img.setVisible(false);
  }

  destroy(): void {
    for (const img of this.pool) {
      this.noCast.delete(img);
      img.destroy();
    }
    this.pool.length = 0;
  }
}

/** A piece the mirror can show: its box, the row it stands on, and the picture it is drawn from. */
export interface MirrorPiece extends Stander {
  key: string;
  frame: string | number;
  flipX: boolean;
  /** its parts that stand on rows of their own (puddle-core.ts mirrorCuts), asked when it is drawn; nothing for a piece that stands on its one foot row */
  cuts?: () => readonly MirrorCut[] | undefined;
  /** its lit windows, laid over it as they are on the land */
  panes?: readonly MirrorPane[];
}

/** A lit window's picture: its place on the land (art px) and how lit it is, 0 to 1. */
export interface MirrorPane {
  key: string;
  x: number;
  y: number;
  w: number;
  h: number;
  a: number;
}
/** lit windows a mirror can hold */
export const PANES = 6;

/** The picture of what stands by the puddles in view, hung head down from each foot. */
export class PuddleMirror {
  box?: MirrorBox;
  /** times it was drawn, for a counter */
  draws = 0;
  /** the lit windows in the picture: the middle and the half size of each, head down where the water shows it (art px), and how lit it is */
  readonly panes = new Float32Array(PANES * 4);
  readonly lit = new Float32Array(PANES);
  private tex?: Phaser.Textures.DynamicTexture;
  private shown = '';
  private last = -Infinity;

  constructor(private readonly scene: Phaser.Scene) {}

  get ready(): boolean {
    return !!this.tex && !!this.box && this.shown !== '';
  }

  /** `view`: patches, with a margin. Asked when the view or the water changed; draws only when the box or the pieces did. */
  step(time: number, view: { x: number; y: number; w: number; h: number }, water: (x: number, y: number) => number, pieces: () => Iterable<MirrorPiece>): void {
    if (time - this.last < MIRROR_MS) return;
    this.last = time;
    const box = mirrorBox(water, view);
    if (!box) return;
    const found = mirrored(pieces(), box, water);
    const id = `${box.x},${box.y},${box.side}:${found.map((f) => `${f.key}/${f.frame}/${f.x},${f.y}${(f.panes ?? []).map((p) => `+${p.key}*${Math.round(p.a * 8)}`).join('')}`).join(';')}`;
    if (id === this.shown) return;
    this.tex ??= this.scene.textures.addDynamicTexture(MIRROR_KEY, MIRROR, MIRROR, false) ?? undefined;
    if (!this.tex) return;
    this.tex.clear();
    this.lit.fill(0);
    let n = 0;
    // a picture hangs head down from the row it stands on; what lies under that row (roots before the trunk) goes over it and out of the water's sight
    const hang = (key: string, frame: string | number | undefined, x: number, y: number, w: number, h: number, foot: number, alpha: number, flipX = false): void => {
      this.tex!.stamp(key, frame, (x + w / 2 - box.x) * box.scale, (foot - box.y) * box.scale, {
        alpha,
        originX: 0.5,
        originY: (foot - y) / h,
        scaleX: flipX ? -box.scale : box.scale,
        scaleY: -box.scale,
      });
    };
    for (const f of found) {
      const cuts = f.flipX ? undefined : f.cuts?.();
      for (const c of cuts ?? []) hang(f.key, this.cutFrame(f, c), f.x + c.x0, f.y + c.y0, c.x1 - c.x0, c.y1 - c.y0, f.y + c.ground + 1, 1);
      if (!cuts) hang(f.key, f.frame, f.x, f.y, f.w, f.h, f.foot, 1, f.flipX);
      for (const p of f.panes ?? []) {
        const [mx, my] = [p.x + p.w / 2 - f.x, p.y + p.h / 2 - f.y];
        const on = cuts?.find((c) => mx >= c.x0 && mx < c.x1 && my >= c.y0 && my < c.y1);
        const foot = on ? f.y + on.ground + 1 : f.foot;
        hang(p.key, undefined, p.x, p.y, p.w, p.h, foot, p.a);
        if (n >= PANES) continue;
        this.panes.set([p.x + p.w / 2, 2 * foot - (p.y + p.h / 2), p.w / 2, p.h / 2], n * 4);
        this.lit[n++] = p.a;
      }
    }
    this.tex.render();
    this.draws++;
    this.box = box;
    this.shown = id;
  }

  /** the frame of a cut in its piece's own texture, named once; it goes with the texture */
  private cutFrame(f: MirrorPiece, c: MirrorCut): string {
    const name = `cut:${f.frame}:${c.x0},${c.y0},${c.x1},${c.y1}`;
    const tex = this.scene.textures.get(f.key);
    if (!tex.has(name)) {
      const whole = tex.get(f.frame);
      tex.add(name, whole.sourceIndex, whole.cutX + c.x0, whole.cutY + c.y0, c.x1 - c.x0, c.y1 - c.y0);
    }
    return name;
  }

  destroy(): void {
    if (this.tex) this.scene.textures.remove(MIRROR_KEY);
    this.tex = undefined;
    this.box = undefined;
    this.shown = '';
  }
}

/** higher than any water stands */
const GRASS = 9;
/** patches whose height may be read off the painting in one frame */
const READS = 3;

/** The ground's height off the painting, a patch at a time and kept, for the CPU's question. */
export class GroundRead {
  private readonly patches = new Map<string, Float32Array | null>();
  private ctx?: CanvasRenderingContext2D | null;
  private left = READS;

  frame(): void {
    this.left = READS;
  }

  /** Whether the point (art px) is under water: never on what is painted green. `water`: a patch's water; `unitAt`: the ground picture over a point. */
  pooled(x: number, y: number, water: (x: number, y: number) => number, unitAt: (x: number, y: number) => { key: string; x: number; y: number; w: number; h: number } | undefined, textures: Phaser.Textures.TextureManager): boolean {
    const wet = spotWater(water, x, y);
    if (wet <= POOLED) return false;
    const high = this.high(x, y, unitAt, textures);
    // not read yet: only the middle of the spot is sure to be water
    return high === undefined ? wet > 0.5 : waterDepth(wet, x, y, high) > POOLED;
  }

  private high(x: number, y: number, unitAt: (x: number, y: number) => { key: string; x: number; y: number; w: number; h: number } | undefined, textures: Phaser.Textures.TextureManager): number | undefined {
    const [px, py] = [Math.floor(x / PATCH_ART), Math.floor(y / PATCH_ART)];
    const key = `${px},${py}`;
    let got = this.patches.get(key);
    if (got === undefined) {
      if (this.left <= 0) return undefined;
      const u = unitAt(x, y);
      if (!u) return undefined;
      this.left--;
      got = this.read(px, py, u, textures);
      this.patches.set(key, got);
    }
    return got?.[(Math.floor(y) - py * PATCH_ART) * PATCH_ART + Math.floor(x) - px * PATCH_ART];
  }

  private read(px: number, py: number, u: { key: string; x: number; y: number; w: number; h: number }, textures: Phaser.Textures.TextureManager): Float32Array | null {
    const M = 7;
    const S = PATCH_ART + 2 * M;
    if (this.ctx === undefined) {
      const c = document.createElement('canvas');
      c.width = c.height = S;
      this.ctx = c.getContext('2d', { willReadFrequently: true });
    }
    if (!this.ctx) return null;
    try {
      this.ctx.clearRect(0, 0, S, S);
      this.ctx.drawImage(textures.get(u.key).getSourceImage() as CanvasImageSource, u.x - px * PATCH_ART + M, u.y - py * PATCH_ART + M);
      const d = this.ctx.getImageData(0, 0, S, S).data;
      const at = (i: number, j: number): number => {
        // past the picture's edge its last row answers, as in the shader
        const ax = Math.max(u.x, Math.min(u.x + u.w - 1, px * PATCH_ART + i)) - px * PATCH_ART + M;
        const ay = Math.max(u.y, Math.min(u.y + u.h - 1, py * PATCH_ART + j)) - py * PATCH_ART + M;
        return (ay * S + ax) * 4;
      };
      return Float32Array.from({ length: PATCH_ART * PATCH_ART }, (_, k) => {
        const [i, j] = [k % PATCH_ART, Math.floor(k / PATCH_ART)];
        const near = [0, 0, 0];
        const wide = [0, 0, 0];
        for (const [x, y, w] of NEAR) {
          const o = at(i + x, j + y);
          for (let c = 0; c < 3; c++) near[c]! += (d[o + c]! * w) / 255;
        }
        for (const [x, y] of WIDE) {
          const o = at(i + x, j + y);
          for (let c = 0; c < 3; c++) wide[c]! += d[o + c]! / 255 / WIDE.length;
        }
        const [r, g, b] = near.map((v, c) => v + (wide[c]! - v) * COLOUR_WIDE) as [number, number, number];
        if (g - r > -0.02 || 2 * g - r - b > 0.125) return GRASS;
        const light = (v: readonly number[]): number => 0.299 * v[0]! + 0.587 * v[1]! + 0.114 * v[2]!;
        return groundHigh(light(near), light(wide));
      });
    } catch (e) {
      console.warn(`painted: a puddle's ground was not read (${String(e)})`);
      return null;
    }
  }
}
