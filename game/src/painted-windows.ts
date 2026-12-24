/**
 * The lit windows of a painted land (track #1204, the owner's L13 and his word of 29.11: from sunset the houses' windows are lit). Every window its pieces draw (painted-openings.ts,
 * keyed by piece id) gets one image over its glass, cut from the piece's own sprite and lit by window-glow.ts paneGlow, shown at its house's share of the night (light.ts houseLit).
 * The image is unlit by the renderer, as a lamp's glass is: it is the light. A dark house shows the painting as it is. The pool each lit window throws is the night pool's
 * (light.ts houseWindowLights, read by the world from `lamps`).
 */
import * as Phaser from 'phaser';
import { HOUSE_NIGHT, houseLit, houseRanks, houseSmoke, poolAt, type HouseRank, type Lamp } from './light';
import { paneGlow, type PaintedWindow } from './window-glow';

const ART = 4;

interface Entry {
  win: PaintedWindow;
  spr: Phaser.GameObjects.Sprite;
  tex: string;
  /** the texture the pane was cut from, or '' */
  built: string;
  img?: Phaser.GameObjects.Image;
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

  private litAt(house: string, minute: number): number {
    return this.own.get(house) ?? this.minutesOf(house, minute);
  }

  /** How lit a house's windows are at `minute` (0-1): the hour's window gate times the house's own share, as `step` shows its panes; 0 when `on` is false. A door's room light reads it. */
  shareOf(house: string, minute: number, on = true): number {
    const gate = on ? poolAt(minute, 'window') : 0;
    return gate > 0 ? gate * this.litAt(house, minute) : 0;
  }

  /** How much smoke the chimney on a house's piece gives at `minute` (light.ts houseSmoke). A piece with no window on record has no hour to sleep by: it smokes on. */
  smokeOf(house: string, minute: number): number {
    const rank = this.ranks.get(house);
    return rank ? houseSmoke(house, minute, this.seed, rank, this.dawn) : 1;
  }

  /** Once a frame: each pane at its house's share at the clock's minute, times the hour's window gate (GATES.window, as its pool), so a pane lit at dusk comes up with the dark; `on` false hides them all. */
  step(minute: number, on = true): void {
    const gate = on ? poolAt(minute, 'window') : 0;
    for (const e of this.entries) {
      const a = gate > 0 ? gate * this.litAt(e.win.house, minute) : 0;
      const key = e.spr.visible ? e.spr.texture.key : '';
      if (a > 0 && key !== e.built) this.rebuild(e, key);
      if (!e.img) continue;
      const show = a > 0 && !!key && e.spr.visible;
      e.img.setVisible(show);
      const [x0, y0, x1, y1] = e.win.box;
      // the pane's ring is one art px outside its box, and lies over what is there too
      if (show) e.img.setAlpha(a).setDepth((this.depthOver?.(e.win.obj, x0 - 1, y0 - 1, x1 + 1, y1 + 1) ?? e.spr.depth) + 0.03);
    }
  }

  /** the pane is cut again from the texture the piece shows now (a streamed piece has none until its unit comes in) */
  private rebuild(e: Entry, key: string): void {
    e.built = key;
    this.drop(e);
    if (!key || key === '__DEFAULT' || e.failed) return;
    const [x0, y0, x1, y1] = e.win.box;
    const w = x1 - x0;
    const h = y1 - y0;
    const frame = e.spr.frame;
    const src = frame.source?.image as CanvasImageSource | undefined;
    if (!src || w < 1 || h < 1) return;
    try {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(src, frame.cutX + x0, frame.cutY + y0, w, h, 0, 0, w, h);
      const pane = paneGlow(ctx.getImageData(0, 0, w, h).data, w, h);
      const out = document.createElement('canvas');
      out.width = pane.w;
      out.height = pane.h;
      out.getContext('2d')!.putImageData(new ImageData(pane.data as unknown as Uint8ClampedArray<ArrayBuffer>, pane.w, pane.h), 0, 0);
      const t = this.world.textures.addCanvas(e.tex, out)!;
      t.setFilter(Phaser.Textures.FilterMode.NEAREST);
      const o = e.spr;
      // the piece's top-left in the world: its sprite stands at (the middle of its frame, the frame's bottom) with the origin there; the pane's ring is one art px outside the box
      const left = o.x - o.displayWidth / 2 + (x0 - 1) / ART;
      const top = o.y - o.displayHeight + (y0 - 1) / ART;
      e.img = this.world.add.image(left, top, e.tex).setOrigin(0, 0).setScale(1 / ART).setDepth(o.depth + 0.03).setVisible(false).setData('laidOn', o);   // the night pool's covers read it (world.ts coversOf)
      this.world.noCast.add(e.img);
    } catch (err) {
      e.failed = true;
      console.warn('painted: a window pane could not be cut', err);
    }
  }

  private drop(e: Entry): void {
    if (e.img) this.world.noCast.delete(e.img);
    e.img?.destroy();
    e.img = undefined;
    if (this.world.textures.exists(e.tex)) this.world.textures.remove(e.tex);
  }

  destroy(): void {
    for (const e of this.entries) this.drop(e);
    this.entries.length = 0;
  }
}
