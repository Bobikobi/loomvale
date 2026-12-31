/**
 * The lit windows of a painted land (track #1204, the owner's L13 and his word of 29.11: from sunset the houses' windows are lit). Every window its pieces draw (painted-openings.ts,
 * keyed by piece id) gets one image over its glass, cut from the piece's own sprite and lit by window-glow.ts paneGlow, shown at its house's share of the night (light.ts houseLit).
 * The image is unlit by the renderer, as a lamp's glass is: it is the light. A dark house shows the painting as it is. The pool each lit window throws is the night pool's
 * (light.ts houseWindowLights, read by the world from `lamps`).
 * In a storm by day an image in the storm's colours (storm-light.ts STORM_PANE) takes each pane's place. All of them are cut into one texture while the storm gathers.
 */
import * as Phaser from 'phaser';
import { HOUSE_NIGHT, houseLit, houseRanks, houseShare, houseSmoke, nightAt, poolAt, type HouseRank, type Lamp } from './light';
import { SHADE_MS, SHADE_SUB, SHADE_W, shadePass, shadePixels } from './window-shade';
import { STORM_LAMP, STORM_PANE } from './storm-light';
import { PANES_WIDE, glassMask, lampGlow, paneCells, paneGlow, type PaintedWindow, type PaneLook } from './window-glow';

const ART = 4;
/** The one texture of the land's storm panes. */
const STORM_TEX = 'painted:window:storm';
type PaneRender = (renderer: unknown, image: Phaser.GameObjects.Image, ...rest: unknown[]) => void;
/** Phaser's WebGL draws a picture by the steps it kept when the picture was made (RenderSteps), never by its `renderWebGL`. */
type PaneImage = Phaser.GameObjects.Image & { renderCanvas?: PaneRender; _renderSteps?: PaneRender[] };

interface Entry {
  win: PaintedWindow;
  spr: Phaser.GameObjects.Sprite;
  tex: string;
  /** the texture the pane was cut from, or '' */
  built: string;
  img?: Phaser.GameObjects.Image;
  bars?: Uint8Array;
  shadeFrames?: Phaser.Textures.Frame[];
  /** the storm's pane over it, once a storm by day has gathered */
  storm?: Phaser.GameObjects.Image;
  /** its storm pane could not be cut: the night's stays */
  noStorm?: boolean;
  failed?: boolean;
}

/** A lamp's lit glass, for its picture in a storm by day: the piece that draws it (`obj`, `w` by `h`), its box [x, y, w, h] in the piece's pixels and where its light stands. */
export interface LampGlass {
  obj: number;
  w: number;
  h: number;
  box: readonly number[];
  at: readonly number[];
}

interface Head {
  /** its box as a window's, [x0, y0, x1, y1], inside the piece */
  box: readonly [number, number, number, number];
  obj: number;
  at: readonly number[];
  spr: Phaser.GameObjects.Sprite;
  /** the texture it was cut from, or '' */
  built: string;
  storm?: Phaser.GameObjects.Image;
}

export class PaintedWindows {
  readonly entries: Entry[] = [];
  private readonly byPiece = new Map<number, Entry[]>();
  /** the lamps' glass, which has a picture of its own only in a storm by day: at night the pool lights it (pool-casters.ts glassTexel) */
  readonly heads: Head[] = [];
  /** the depth a pane lies at on a piece that is drawn row by row (painted-stand-draw.ts `over`); nothing for a piece drawn by its sprite */
  depthOver?: (obj: number, x0: number, y0: number, x1: number, y1: number) => number | undefined;
  /** the houses whose windows follow the one who lives there (home-hours.ts homeLamp), 0 to 1, in place of the house's own minutes */
  readonly own = new Map<string, number>();
  /** each house's place among the land's houses, so the land holds the night's profile (light.ts HouseRank) */
  private readonly ranks: Map<string, HouseRank>;
  readonly awake = new Map<string, boolean>();
  private shadeSlot = -1;
  private shade?: { entry: Entry; img: PaneImage; start: number; direction: number; frame: Phaser.Textures.Frame; steps?: PaneRender[] };
  private stormTex?: { tex: Phaser.Textures.CanvasTexture; cells: [number, number][] };

  constructor(
    private readonly world: Phaser.Scene & { noCast: Set<Phaser.GameObjects.GameObject> },
    windows: readonly PaintedWindow[],
    sprites: readonly (Phaser.GameObjects.Sprite | undefined)[],
    private readonly seed: number,
    /** the minute the land's last windows are out by (painted-table.ts dawnOf) */
    private readonly dawn: number,
    private readonly trackDraw?: (image: Phaser.GameObjects.Image) => void,
    private readonly minuteMs = 0,
    private readonly film?: string,
    private readonly inTown?: (win: PaintedWindow) => boolean,
  ) {
    this.ranks = houseRanks(windows.map((w) => w.house), seed);
    for (const win of windows) {
      const spr = sprites[win.obj];
      if (!spr) continue;
      const e: Entry = { win, spr, tex: `painted:window:${this.entries.length}`, built: '' };
      this.entries.push(e);
      const on = this.byPiece.get(win.obj);
      if (on) on.push(e);
      else this.byPiece.set(win.obj, [e]);
    }
  }

  /** The land's lamps, once, before the storm's texture is made. */
  addHeads(list: readonly LampGlass[], sprites: readonly (Phaser.GameObjects.Sprite | undefined)[]): void {
    for (const { obj, w, h, box, at } of list) {
      const spr = sprites[obj];
      const [x, y, bw, bh] = box as [number, number, number, number];
      const [x0, y0] = [Math.max(0, x), Math.max(0, y)];
      if (spr) this.heads.push({ obj, at: [at[0]! - x0, at[1]! - y0], spr, built: '', box: [x0, y0, Math.min(w, x + bw), Math.min(h, y + bh)] });
    }
  }

  /** The windows' pools and lights, world px, each with its house for the night pool's share. */
  lamps(): (Lamp & { house: string; rank?: HouseRank; own?: number; piece: number; glass: readonly [number, number] })[] {
    return this.entries.map((e) => ({ ...e.win.lamp, house: e.win.house, rank: this.ranks.get(e.win.house), own: this.own.get(e.win.house), piece: e.win.piece, glass: [(e.win.box[2] - e.win.box[0]) / 2, (e.win.box[3] - e.win.box[1]) / 2] as const }));
  }

  /** Brings a house's windows to the share the one who lives there gives them: at once, or one step of a house's own fade nearer, so a house lit by its minutes does not snap dark as they take it over, nor back. An undefined share gives the house back to its own minutes the same way. */
  follow(house: string, share: number | undefined, minute: number, atOnce: boolean): void {
    this.awake.set(house, (share ?? 0) > 0);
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

  /** The lit panes a piece shows now, world px, each with how lit it is (a puddle's mirror picture lays them over the piece). */
  shownOn(obj: number): { key: string; x: number; y: number; w: number; h: number; a: number }[] {
    return (this.byPiece.get(obj) ?? []).flatMap(({ img }) => (img?.visible ? [{ key: img.texture.key, x: img.x, y: img.y, w: img.displayWidth, h: img.displayHeight, a: img.alpha }] : []));
  }

  /** How much smoke the chimney on a house's piece gives at `minute` (light.ts houseSmoke). A piece with no window on record has no hour to sleep by: it smokes on. */
  smokeOf(house: string, minute: number): number {
    const rank = this.ranks.get(house);
    return rank ? houseSmoke(house, minute, this.seed, rank, this.dawn) : 1;
  }

  /** Once a frame: each pane at its house's share at the clock's minute, times the hour's window gate (GATES.window, as its pool), so a pane lit at dusk comes up with the dark; `on` false hides them all, `storm` lights every house (houseShare).
   * `dark` is the storm itself (dayGloom): from its first step the panes and the lamps' glass are made, one a frame, and where the storm lights them the storm's pane shows in the night's place. */
  step(minute: number, on = true, storm = 0, dark = 0, shadeTick?: number): void {
    const ahead = on && dark > 0;
    // one picture cut a frame in a storm by day, a storm she wakes into too
    let cuts = ahead ? 1 : Infinity;
    for (const e of this.entries) {
      const a = this.shareOf(e.win.house, minute, on, storm);
      const key = e.spr.visible ? e.spr.texture.key : '';
      if ((a > 0 || ahead) && key !== e.built && (cuts > 0 || !key)) {
        this.rebuild(e, key);
        if (key) cuts--;
      }
      if (ahead && cuts > 0 && e.img && !e.storm && !e.noStorm && !e.failed) {
        this.addStorm(e);
        cuts--;
      }
      if (!e.img) continue;
      const show = a > 0 && !!key && e.spr.visible;
      const over = show && !!e.storm && dark > 0;
      // from where a storm lights a window by day (air.ts gloomShare) the storm's pane stands alone; only as dusk falls in a storm do the two cross
      e.img.setVisible(show && !(over && dark >= 0.4));
      e.storm?.setVisible(over);
      const [x0, y0, x1, y1] = e.win.box;
      // the pane's ring is one art px outside its box, and lies over what is there too
      if (!show) continue;
      const depth = (this.depthOver?.(e.win.obj, x0 - 1, y0 - 1, x1 + 1, y1 + 1) ?? e.spr.depth) + 0.03;
      e.img.setAlpha(a).setDepth(depth);
      if (!over) continue;
      const covers = a * Math.min(1, dark / 0.4);
      if (e.storm!.alpha !== covers) e.storm!.setAlpha(covers);
      e.storm!.setDepth(depth + 0.001);
    }
    this.stepShade(on ? shadeTick : undefined, minute);
    this.stepHeads(ahead ? poolAt(minute, 'lamp', storm) * Math.min(1, dark / 0.4) : 0, ahead, cuts);
  }

  private stepShade(tick: number | undefined, minute: number): void {
    if (tick === undefined) {
      this.shadeSlot = -1;
      return this.endShade();
    }
    const span = this.film ? 6000 : this.minuteMs;
    const slot = Math.floor(tick / span);
    const current = this.shade;
    if (current && (tick < current.start || tick - current.start >= SHADE_MS || !current.img.visible ||
      current.entry.storm?.visible || this.awake.get(current.entry.win.house) === false)) this.endShade();
    if (slot !== this.shadeSlot) {
      this.shadeSlot = slot;
      if (!this.shade && tick - slot * span < SHADE_MS && nightAt(minute) > 0) for (const e of this.entries) {
        if (!e.img?.visible || e.storm?.visible || this.inTown?.(e.win) === false) continue;
        const house = e.win.house;
        const light = this.shareOf(house, minute);
        const awake = this.awake.get(house);
        const direction = this.film
          ? house === this.film && light > 0 && awake !== false && (slot % 2 ? 1 : -1)
          : shadePass(house, this.ranks.get(house)!, slot, this.minuteMs, light, awake);
        if (direction) {
          this.beginShade(e, e.img, slot * span, direction);
          break;
        }
      }
    }
    const shade = this.shade;
    if (!shade) return;
    const frames = shade.entry.shadeFrames!;
    const step = Math.floor(((tick - shade.start) / SHADE_MS) * (frames.length - 1));
    shade.frame = frames[shade.direction > 0 ? step : frames.length - 1 - step]!;
  }
  private beginShade(e: Entry, img: PaneImage, start: number, direction: number): void {
    const frames = e.shadeFrames ??= this.makeShadeFrames(e, img);
    const shade = this.shade = { entry: e, img, start, direction, frame: frames[0]!, steps: img._renderSteps };
    // Only the pane's own draw sees the alternate frame. Covers and reflections keep the base pane.
    const withShade = (draw: PaneRender): PaneRender => (renderer, image, ...rest) => {
      const base = image.frame;
      image.frame = shade.frame;
      try { draw.call(image, renderer, image, ...rest); }
      finally { image.frame = base; }
    };
    if (shade.steps) img._renderSteps = shade.steps.map(withShade);
    if (img.renderCanvas) img.renderCanvas = withShade(img.renderCanvas);
  }
  private endShade(): void {
    if (!this.shade) return;
    const { img, steps } = this.shade;
    if (steps) img._renderSteps = steps;
    delete img.renderCanvas;
    this.shade = undefined;
  }
  private makeShadeFrames(e: Entry, img: PaneImage): Phaser.Textures.Frame[] {
    const tex = img.texture as Phaser.Textures.CanvasTexture;
    const ctx = tex.getContext();
    const { cutWidth: w, cutHeight: h } = img.frame;
    const base = ctx.getImageData(0, 0, w, h);
    const next = ctx.createImageData(w, h);
    const count = (w + SHADE_W - 2) * SHADE_SUB + 1;
    tex.setSize(w, h * (count + 1));
    ctx.putImageData(base, 0, 0);
    img.frame.updateUVs();
    const frames = Array.from({ length: count }, (_, k) => {
      next.data.set(base.data);
      shadePixels({ w, h, data: base.data, bars: e.bars! }, next.data, k / SHADE_SUB - SHADE_W);
      ctx.putImageData(next, 0, h * (k + 1));
      return tex.add(`shade:${k}`, 0, 0, h * (k + 1), w, h)!;
    });
    tex.refresh();
    return frames;
  }

  private stepHeads(a: number, ahead: boolean, cuts: number): void {
    for (const [k, e] of this.heads.entries()) {
      const key = e.spr.visible ? e.spr.texture.key : '';
      if (ahead && cuts > 0 && key && key !== e.built) {
        this.cutHead(e, key, this.entries.length + k);
        cuts--;
      }
      if (!e.storm) continue;
      const show = a > 0 && key === e.built;
      e.storm.setVisible(show);
      if (!show) continue;
      if (e.storm.alpha !== a) e.storm.setAlpha(a);
      const [x0, y0, x1, y1] = e.box;
      e.storm.setDepth((this.depthOver?.(e.obj, x0, y0, x1, y1) ?? e.spr.depth) + 0.03);
    }
  }

  /** A lamp's glass cut from the texture its piece shows now, into its cell of the storm's texture. */
  private cutHead(e: Head, key: string, cell: number): void {
    e.built = key;
    this.dropHead(e);
    if (key === '__DEFAULT') return;
    try {
      const px = this.pixelsOf(e.spr, e.box);
      if (!px) return;
      const mask = glassMask(px.data, px.width, px.height, [{ box: [0, 0, px.width, px.height], at: e.at }]);
      const lit = lampGlow(px.data, mask, px.width, px.height, STORM_LAMP);
      e.storm = this.lay(e.spr, e.box, STORM_TEX, this.putStorm(cell, new ImageData(lit.data as unknown as Uint8ClampedArray<ArrayBuffer>, lit.w, lit.h)));
    } catch (err) {
      console.warn("painted: a lamp's glass could not be cut", err);
    }
  }

  private dropHead(e: Head): void {
    if (e.storm) this.world.noCast.delete(e.storm);
    e.storm?.destroy();
    e.storm = undefined;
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
      t.add('pane', 0, 0, 0, pane.width, pane.height);
      e.img = this.lay(e.spr, e.win.box, e.tex);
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
      e.storm = this.lay(e.spr, e.win.box, STORM_TEX, this.putStorm(this.entries.indexOf(e), pane));
    } catch (err) {
      e.noStorm = true;
      console.warn("painted: a storm's window pane could not be cut", err);
    }
  }

  /** A picture into cell `k` of the storm's texture; its frame's name. */
  private putStorm(k: number, pane: ImageData): string {
    const s = (this.stormTex ??= this.makeStormTex());
    const [x, y] = s.cells[k]!;
    s.tex.getContext().putImageData(pane, x, y);
    s.tex.refresh();
    if (!s.tex.has(`${k}`)) s.tex.add(`${k}`, 0, x, y, pane.width, pane.height);
    return `${k}`;
  }

  private makeStormTex(): { tex: Phaser.Textures.CanvasTexture; cells: [number, number][] } {
    const { cells, high } = paneCells([...this.entries.map((e) => e.win.box), ...this.heads.map((e) => e.box)]);
    if (this.world.textures.exists(STORM_TEX)) this.world.textures.remove(STORM_TEX);
    const tex = this.world.textures.createCanvas(STORM_TEX, PANES_WIDE, high)!;
    tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
    return { tex, cells };
  }

  /** A window's lit pane from the painting its piece shows now, the ring of spill round it. */
  private paneOf(e: Entry, look?: PaneLook): ImageData | undefined {
    const px = this.pixelsOf(e.spr, e.win.box);
    if (!px) return undefined;
    const pane = paneGlow(px.data, px.width, px.height, look);
    if (!look) e.bars = pane.bars;
    return new ImageData(pane.data as unknown as Uint8ClampedArray<ArrayBuffer>, pane.w, pane.h);
  }

  /** A box of a piece's painting as it shows now. */
  private pixelsOf(spr: Phaser.GameObjects.Sprite, [x0, y0, x1, y1]: readonly [number, number, number, number]): ImageData | undefined {
    const w = x1 - x0;
    const h = y1 - y0;
    const frame = spr.frame;
    const src = frame.source?.image as CanvasImageSource | undefined;
    if (!src || w < 1 || h < 1) return undefined;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(src, frame.cutX + x0, frame.cutY + y0, w, h, 0, 0, w, h);
    return ctx.getImageData(0, 0, w, h);
  }

  /** An image of a pane or a lamp's glass over its box of the piece `o`, hidden. */
  private lay(o: Phaser.GameObjects.Sprite, box: readonly [number, number, number, number], key: string, frame?: string): Phaser.GameObjects.Image {
    // the piece's top-left in the world: its sprite stands at (the middle of its frame, the frame's bottom) with the origin there; the pane's ring is one art px outside the box
    const left = o.x - o.displayWidth / 2 + (box[0] - 1) / ART;
    const top = o.y - o.displayHeight + (box[1] - 1) / ART;
    const img = this.world.add.image(left, top, key, frame).setOrigin(0, 0).setScale(1 / ART).setDepth(o.depth + 0.03).setVisible(false).setData('laidOn', o);   // the night pool's covers read it (world.ts coversOf)
    this.world.noCast.add(img);
    this.trackDraw?.(img);
    return img;
  }

  private drop(e: Entry): void {
    if (this.shade?.entry === e) this.endShade();
    e.shadeFrames = e.bars = undefined;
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
    for (const e of this.heads) this.dropHead(e);
    this.heads.length = 0;
    if (this.stormTex && this.world.textures.exists(STORM_TEX)) this.world.textures.remove(STORM_TEX);
    this.stormTex = undefined;
    this.entries.length = 0;
    this.byPiece.clear();
  }
}
