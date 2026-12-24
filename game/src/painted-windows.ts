/**
 * The lit windows of a painted land (track #1204, the owner's L13 and his word of 29.11: from sunset the houses' windows are lit). Every window its pieces draw (painted-openings.ts,
 * keyed by piece id) gets one image over its glass, cut from the piece's own sprite and lit by window-glow.ts paneGlow, shown at its house's share of the night (light.ts houseLit).
 * The image is unlit by the renderer, as a lamp's glass is: it is the light. A dark house shows the painting as it is. The pool each lit window throws is the night pool's
 * (light.ts houseWindowLights, read by the world from `lamps`).
 * In a storm by day a second image lies over each pane in the storm's colours (storm-light.ts STORM_PANE), as strong as the storm is dark. All of them are cut into one texture while the storm gathers.
 */
import * as Phaser from 'phaser';
import { HOUSE_NIGHT, houseLit, houseRanks, houseShare, houseSmoke, type HouseRank, type Lamp } from './light';
import { STORM_PANE } from './storm-light';
import { paneGlow, type PaintedWindow, type PaneLook } from './window-glow';

const ART = 4;
/** The one texture of the land's storm panes, and its width: the panes stand in rows, one empty texel between two. */
const STORM_TEX = 'painted:window:storm';
const STORM_WIDE = 256;

/** Where each pane (its box and the ring round it) lies in the storm's texture, row by row in the windows' order, and the texture's height. */
export function paneCells(boxes: readonly (readonly [number, number, number, number])[], wide = STORM_WIDE): { cells: [number, number][]; high: number } {
  let x = 0;
  let y = 0;
  let row = 0;
  const cells = boxes.map(([x0, y0, x1, y1]): [number, number] => {
    const w = x1 - x0 + 2;
    const h = y1 - y0 + 2;
    if (x > 0 && x + w > wide) {
      x = 0;
      y += row + 1;
      row = 0;
    }
    const at: [number, number] = [x, y];
    x += w + 1;
    row = Math.max(row, h);
    return at;
  });
  return { cells, high: Math.max(1, y + row) };
}

interface Entry {
  win: PaintedWindow;
  spr: Phaser.GameObjects.Sprite;
  tex: string;
  /** the texture the pane was cut from, or '' */
  built: string;
  img?: Phaser.GameObjects.Image;
  /** the storm's pane over it, once a storm by day has gathered */
  storm?: Phaser.GameObjects.Image;
  failed?: boolean;
}

export class PaintedWindows {
  readonly entries: Entry[] = [];
  /** the depth a pane lies at on a piece that is drawn row by row (painted-stand-draw.ts `over`); nothing for a piece drawn by its sprite */
  depthOver?: (obj: number, x0: number, y0: number, x1: number, y1: number) => number | undefined;
  /** the houses whose windows follow the one who lives there (home-hours.ts homeLamp), 0 to 1, in place of the house's own minutes */
  readonly own = new Map<string, number>();
  /** each house's place among the land's houses, so the land holds the night's profile (light.ts HouseRank) */
  private readonly ranks: Map<string, HouseRank>;
  private stormTex?: { tex: Phaser.Textures.CanvasTexture; cells: [number, number][] };

  constructor(
    private readonly world: Phaser.Scene & { noCast: Set<Phaser.GameObjects.GameObject> },
    windows: readonly PaintedWindow[],
    sprites: readonly (Phaser.GameObjects.Sprite | undefined)[],
    private readonly seed: number,
    /** the minute the land's last windows are out by (painted-table.ts dawnOf) */
    private readonly dawn: number,
  ) {
    this.ranks = houseRanks(windows.map((w) => w.house), seed);
    for (const win of windows) {
      const spr = sprites[win.obj];
      if (spr) this.entries.push({ win, spr, tex: `painted:window:${this.entries.length}`, built: '' });
    }
  }

  /** The windows' pools and lights, world px, each with its house for the night pool's share. */
  lamps(): (Lamp & { house: string; rank?: HouseRank; own?: number; piece: number; glass: readonly [number, number] })[] {
    return this.entries.map((e) => ({ ...e.win.lamp, house: e.win.house, rank: this.ranks.get(e.win.house), own: this.own.get(e.win.house), piece: e.win.piece, glass: [(e.win.box[2] - e.win.box[0]) / 2, (e.win.box[3] - e.win.box[1]) / 2] as const }));
  }

  /** Brings a house's windows to the share the one who lives there gives them: at once, or one step of a house's own fade nearer, so a house lit by its minutes does not snap dark as they take it over, nor back. An undefined share gives the house back to its own minutes the same way. */
  follow(house: string, share: number | undefined, minute: number, atOnce: boolean): void {
    const now = this.own.get(house);
    if (now === undefined && share === undefined) return;
    const from = now ?? this.minutesOf(house, minute);
    const to = share ?? this.minutesOf(house, minute);
    const by = 1 / HOUSE_NIGHT.fade;
    if (!atOnce && Math.abs(to - from) > by + 1e-6) this.own.set(house, from + Math.sign(to - from) * by);
    else if (share === undefined) this.own.delete(house);
    else this.own.set(house, share);
  }

  private minutesOf(house: string, minute: number): number {
    return houseLit(house, minute, this.seed, this.ranks.get(house), this.dawn);
  }

  /** How lit a house's windows are at `minute` (0-1): the hour's window gate times the house's own share, as `step` shows its panes; 0 when `on` is false. A door's room light reads it. */
  shareOf(house: string, minute: number, on = true, storm = 0): number {
    return on ? houseShare(house, minute, this.seed, this.ranks.get(house), this.dawn, storm, this.own.get(house)) : 0;
  }

  /** How much smoke the chimney on a house's piece gives at `minute` (light.ts houseSmoke). A piece with no window on record has no hour to sleep by: it smokes on. */
  smokeOf(house: string, minute: number): number {
    const rank = this.ranks.get(house);
    return rank ? houseSmoke(house, minute, this.seed, rank, this.dawn) : 1;
  }

  /** Once a frame: each pane at its house's share at the clock's minute, times the hour's window gate (GATES.window, as its pool), so a pane lit at dusk comes up with the dark; `on` false hides them all, `storm` lights every house (houseShare).
   * `dark` is the storm itself (dayGloom): from its first step the panes are made, one a frame until they are wanted, and the storm's pane covers the night's as far as it is dark. */
  step(minute: number, on = true, storm = 0, dark = 0): void {
    let ahead = on && dark > 0 && storm <= 0;
    for (const e of this.entries) {
      const a = this.shareOf(e.win.house, minute, on, storm);
      const key = e.spr.visible ? e.spr.texture.key : '';
      if ((a > 0 || ahead) && key !== e.built) {
        this.rebuild(e, key);
        ahead = false;
      }
      if (dark > 0 && (a > 0 || ahead) && e.img && !e.storm && !e.failed) {
        this.addStorm(e);
        ahead = false;
      }
      if (!e.img) continue;
      const show = a > 0 && !!key && e.spr.visible;
      const over = show && !!e.storm && dark > 0;
      // the storm's pane whole over the night's: the one under it is not drawn
      e.img.setVisible(show && !(over && a * dark >= 1));
      e.storm?.setVisible(over);
      const [x0, y0, x1, y1] = e.win.box;
      // the pane's ring is one art px outside its box, and lies over what is there too
      if (!show) continue;
      const depth = (this.depthOver?.(e.win.obj, x0 - 1, y0 - 1, x1 + 1, y1 + 1) ?? e.spr.depth) + 0.03;
      e.img.setAlpha(a).setDepth(depth);
      if (over) e.storm!.setAlpha(a * dark).setDepth(depth + 0.001);
    }
  }

  /** the pane is cut again from the texture the piece shows now (a streamed piece has none until its unit comes in) */
  private rebuild(e: Entry, key: string): void {
    e.built = key;
    this.drop(e);
    if (!key || key === '__DEFAULT' || e.failed) return;
    try {
      const pane = this.paneOf(e);
      if (!pane) return;
      const out = document.createElement('canvas');
      out.width = pane.width;
      out.height = pane.height;
      out.getContext('2d')!.putImageData(pane, 0, 0);
      const t = this.world.textures.addCanvas(e.tex, out)!;
      t.setFilter(Phaser.Textures.FilterMode.NEAREST);
      e.img = this.lay(e, e.tex);
    } catch (err) {
      e.failed = true;
      console.warn('painted: a window pane could not be cut', err);
    }
  }

  /** The storm's pane of a window, in its cell of the one texture all of them share. */
  private addStorm(e: Entry): void {
    try {
      const pane = this.paneOf(e, STORM_PANE);
      if (!pane) return;
      const s = (this.stormTex ??= this.makeStormTex());
      const k = this.entries.indexOf(e);
      const [x, y] = s.cells[k]!;
      s.tex.getContext().putImageData(pane, x, y);
      s.tex.refresh();
      if (!s.tex.has(`${k}`)) s.tex.add(`${k}`, 0, x, y, pane.width, pane.height);
      e.storm = this.lay(e, STORM_TEX, `${k}`);
    } catch (err) {
      e.failed = true;
      console.warn("painted: a storm's window pane could not be cut", err);
    }
  }

  private makeStormTex(): { tex: Phaser.Textures.CanvasTexture; cells: [number, number][] } {
    const { cells, high } = paneCells(this.entries.map((e) => e.win.box));
    if (this.world.textures.exists(STORM_TEX)) this.world.textures.remove(STORM_TEX);
    const tex = this.world.textures.createCanvas(STORM_TEX, STORM_WIDE, high)!;
    tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
    return { tex, cells };
  }

  /** A window's lit pane from the painting its piece shows now, the ring of spill round it. */
  private paneOf(e: Entry, look?: PaneLook): ImageData | undefined {
    const [x0, y0, x1, y1] = e.win.box;
    const w = x1 - x0;
    const h = y1 - y0;
    const frame = e.spr.frame;
    const src = frame.source?.image as CanvasImageSource | undefined;
    if (!src || w < 1 || h < 1) return undefined;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(src, frame.cutX + x0, frame.cutY + y0, w, h, 0, 0, w, h);
    const pane = paneGlow(ctx.getImageData(0, 0, w, h).data, w, h, look);
    return new ImageData(pane.data as unknown as Uint8ClampedArray<ArrayBuffer>, pane.w, pane.h);
  }

  /** An image of a pane where its window stands, hidden. */
  private lay(e: Entry, key: string, frame?: string): Phaser.GameObjects.Image {
    const o = e.spr;
    // the piece's top-left in the world: its sprite stands at (the middle of its frame, the frame's bottom) with the origin there; the pane's ring is one art px outside the box
    const left = o.x - o.displayWidth / 2 + (e.win.box[0] - 1) / ART;
    const top = o.y - o.displayHeight + (e.win.box[1] - 1) / ART;
    const img = this.world.add.image(left, top, key, frame).setOrigin(0, 0).setScale(1 / ART).setDepth(o.depth + 0.03).setVisible(false).setData('laidOn', o);   // the night pool's covers read it (world.ts coversOf)
    this.world.noCast.add(img);
    return img;
  }

  private drop(e: Entry): void {
    if (e.img) this.world.noCast.delete(e.img);
    e.img?.destroy();
    e.img = undefined;
    if (e.storm) this.world.noCast.delete(e.storm);
    e.storm?.destroy();
    e.storm = undefined;
    if (this.world.textures.exists(e.tex)) this.world.textures.remove(e.tex);
  }

  destroy(): void {
    for (const e of this.entries) this.drop(e);
    if (this.stormTex && this.world.textures.exists(STORM_TEX)) this.world.textures.remove(STORM_TEX);
    this.stormTex = undefined;
    this.entries.length = 0;
  }
}
