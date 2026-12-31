/**
 * The shine on the painted land (painted-shine-core.ts has the numbers): per reflective piece one ADD image over the piece, cut from its own texels (a hot spot and rim on glass, a lit line on metal, a rim and waterline on wet stone), at the hour's gain times the sun strength
 * where the piece stands (the weather's share and the cloud's shade over it, painted-sun.ts). The piece's own sprite is the source, so a streamed land's piece shines once its picture is there and stops when it goes.
 */
import * as Phaser from 'phaser';
import { IRON_WARM, STAND_TOP, SWEEP, bandAlpha, bandShape, bandTexels, standAlpha, standShape, stoneOf, sunAcross, sweepAt, phaseOf, peakOffset, viewStep, aheadStep, lampGlintGain, streakShape, STREAK_ALPHA, classGain, underStand, wetGains, glintAlpha, glintColour, glintLift, piecesOf, shapeOf, sideOf, type Side, type ShineData, type ShineObject, type ShinePiece } from './painted-shine-core';

const ART = 4;

/** one cut of a piece's masks: their pictures, the textures under them, and what they were cut for */
interface Cut {
  side: Side;
  /** the wet stone's top rim share (tenths) */
  top: number;
  /** where the sun stood across the piece */
  across: number;
  tex: string;
  img?: Phaser.GameObjects.Image;
  /** the standing highlight */
  stand?: Phaser.GameObjects.Image;
  /** the sweep's pictures, one frame each */
  band?: Phaser.GameObjects.Image;
}

interface Entry {
  piece: ShinePiece;
  spr: Phaser.GameObjects.Sprite;
  /** where the piece stands (world px), for the cloud over it */
  at: [number, number];
  /** the texture the masks belong to, or '' when there is none */
  built: string;
  /** the masks that show, undefined while the piece waits for its first cut */
  now?: Cut;
  /** the masks cut for the sun's next place, unseen until every piece has its own */
  next?: Cut;
  /** the piece's own texels, read once a texture: the sun's next place is cut from them again */
  px?: Uint8ClampedArray;
  /** where the view's middle stands, from the piece's column, when its sheen peaks (world px) */
  peak: number;
  /** how far the clock has carried its sweep past the view's own phase (cycles) */
  ahead: number;
  tex: string;
  /** cuts made so far: two of them stand side by side for a while, each on its own textures */
  cuts: number;
  failed?: boolean;
}

/**
 * The piece whose masks are cut this frame. The sun's place moves a tenth across every piece at the same minute, 18 times in a day of twenty minutes, and all of them cut in that one frame held the game 0.35 s.
 * One piece is cut a frame: first a piece that shows none (its picture has just come), then the ones the sun moved on from, and of either kind the one nearest the middle of the view. The new masks wait
 * unseen until every piece has its own, and then all change in one frame: at 10:02 the lit line of a lamp post goes from one edge to the other, and posts side by side never carry it on opposite edges.
 */
function nextCut(waiting: readonly { e: Entry }[], viewX: number | undefined): Entry | undefined {
  let best: Entry | undefined;
  let rank = Infinity;
  for (const { e } of waiting) {
    const far = (e.now ? 1e9 : 0) + (viewX === undefined ? 0 : Math.abs(e.at[0] - viewX));
    if (far < rank) [best, rank] = [e, far];
  }
  return best;
}

/** a rectangle of a picture's texels */
function texelsOf(src: CanvasImageSource, x: number, y: number, w: number, h: number): Uint8ClampedArray {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(src, x, y, w, h, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h).data;
}

export class PaintedShine {
  readonly entries: Entry[] = [];
  /** the strongest glint alpha shown at the last step, per class, for a measurement */
  readonly shown: Record<string, number> = {};
  /** where the view stood last frame, and the sheen's clock then */
  private readonly view = { x: Number.NaN, seconds: 0 };
  /** cuts that no longer show: their pictures and textures go one cut a frame */
  private readonly gone: Cut[] = [];
  /** pieces whose masks wait for their turn after the last step, and with them the change of all; a rig that takes a picture waits for 0 (1 until the first step) */
  waiting = 1;
  /** a rig holds every band at one place of its sweep (a still picture needs a fixed phase) */
  force?: number;

  constructor(
    private readonly world: Phaser.Scene & { noCast: Set<Phaser.GameObjects.GameObject> },
    objects: readonly ShineObject[],
    sprites: readonly (Phaser.GameObjects.Sprite | undefined)[],
    origin: readonly [number, number],
    data: ShineData | undefined,
    private readonly trackDraw?: (image: Phaser.GameObjects.Image) => void,
  ) {
    for (const piece of piecesOf(objects, data)) {
      const spr = sprites[piece.obj];
      const o = objects[piece.obj];
      if (!spr || !o) continue;
      this.entries.push({
        piece,
        spr,
        at: [origin[0] + (o.x0 + piece.rect.x + piece.rect.w / 2) / ART, origin[1] + (o.y0 + piece.rect.y + piece.rect.h / 2) / ART],
        built: '',
        tex: `painted:shine:${this.entries.length}`,
        peak: peakOffset(piece.key),
        ahead: 0,
        cuts: 0,
      });
    }
  }

  /** the depth a glint lies at on a piece that is drawn row by row (painted-stand-draw.ts `over`); nothing for a piece drawn by its sprite */
  depthOver?: (obj: number, x0: number, y0: number, x1: number, y1: number) => number | undefined;

  private under(e: Entry): number {
    const { obj, rect } = e.piece;
    return this.depthOver?.(obj, rect.x, rect.y, rect.x + rect.w, rect.y + rect.h) ?? e.spr.depth;
  }

  /**
   * Once a frame: each glint's alpha and colour from the hour (`elev`, `sun`), and `s(x, y)` the sun strength where the piece stands. `on` false (the shine held off, or the sun down) hides them all.
   */
  step(on: boolean, elev: number, sun: readonly number[], sl: number, s: (x: number, y: number) => number, view?: { x: number; seconds: number; lampPool: number }): void {
    const side = sideOf(sl);
    const colour = glintColour(sun);
    const lift = glintLift(colour);
    const across = sunAcross(sl);
    // the standing highlight blends toward the sun's colour, held under white
    const lit = Phaser.Display.Color.GetColor(...(colour.map((v) => Math.round(v * STAND_TOP * 255)) as [number, number, number]));
    const iron = Phaser.Display.Color.GetColor(...(colour.map((v, k) => Math.round(v * IRON_WARM[k]! * STAND_TOP * 255)) as [number, number, number]));
    const tint = Phaser.Display.Color.GetColor(Math.round(colour[0] * 255), Math.round(colour[1] * 255), Math.round(colour[2] * 255));
    for (const k of ['glass', 'metal', 'wet']) this.shown[k] = 0;
    const moved = view ? viewStep(this.view, view.x, view.seconds) : undefined;
    const stale: { e: Entry; key: string; top: number }[] = [];
    for (const e of this.entries) {
      const key = e.spr.visible ? e.spr.texture.key : '';
      // masks of a picture the piece no longer shows go at once; only the cutting waits its turn
      if (key !== e.built) this.forget(e, key);
      const top = e.piece.cls === 'wet' ? Math.round(wetGains(elev, sun).top * 10) / 10 : 1;
      const last = e.next ?? e.now;
      if (key && (side !== last?.side || top !== last.top || across !== last.across)) stale.push({ e, key, top });
    }
    const next = nextCut(stale, view?.x);
    for (const { e, key, top } of stale) if (e === next) this.rebuild(e, key, side, top, across);
    this.waiting = Math.max(0, stale.length - 1);
    if (this.waiting === 0) this.change();
    const old = this.gone.shift();
    if (old) this.drop(old);
    for (const e of this.entries) {
      const cut = e.now;
      if (!cut) continue;
      const here = on ? s(e.at[0], e.at[1]) : 0;
      const a = on ? Math.min(1, glintAlpha(e.piece.cls, elev, sun, here) * lift) : 0;
      const key = e.spr.visible ? e.spr.texture.key : '';
      if (cut.stand) {
        const h = on && view ? standAlpha(e.piece.cls, elev, sun, here) : 0;
        const up = h > 0.02 && !!key && e.spr.visible;
        cut.stand.setVisible(up);
        if (up) cut.stand.setAlpha(h).setTint(e.piece.cls === 'metal' ? iron : lit).setDepth(this.under(e) + 0.015);
      }
      if (cut.band) {
        let pos = -1;
        if (view && moved) {
          const phase = phaseOf(view.x, e.at[0], e.peak);
          e.ahead = aheadStep(e.ahead, phase, moved);
          pos = this.force ?? sweepAt(phase + e.ahead);
        }
        // a lantern's glass takes a whitening streak that gives way to its own light at dusk; every other piece the added band
        const lantern = e.piece.lit === true;
        const b = !on || pos < 0 ? 0 : lantern
          ? Math.min(1, STREAK_ALPHA * classGain('glass', elev, sun) * Math.min(1, Math.max(0, here)) * lampGlintGain(view!.lampPool))
          : Math.min(1, bandAlpha(e.piece.cls, elev, sun, here) * lift);
        const up = b > 0.002 && !!key && e.spr.visible;
        cut.band.setVisible(up);
        if (up) cut.band.setFrame(Math.round(pos * (SWEEP.frames - 1))).setAlpha(b).setTint(lantern ? 0xfffffa : tint).setDepth(this.under(e) + 0.02);
      }
      if (!cut.img) continue;
      // a post's older still line takes its side from a coarser reading of the sun and at midday lies on the shade edge: the standing line takes its place
      const show = a > 0.002 && !!key && e.spr.visible && !(view && cut.stand && e.piece.cls === 'metal');
      cut.img.setVisible(show);
      if (!show) continue;
      // the sprite's depth moves (a low piece sinks under the figure beside it): the glint goes with it
      cut.img.setAlpha(a).setTint(tint).setDepth(this.under(e) + 0.01);
      this.shown[e.piece.cls] = Math.max(this.shown[e.piece.cls]!, a);
    }
  }

  /** the piece shows another picture now, or none: nothing cut from the last one stays */
  private forget(e: Entry, key: string): void {
    for (const cut of [e.now, e.next]) if (cut) this.drop(cut);
    e.built = key;
    e.px = undefined;
    e.now = e.next = undefined;
  }

  /** every piece that has new masks shows them from this frame on */
  private change(): void {
    for (const e of this.entries) {
      if (!e.next) continue;
      if (e.now) this.retire(e.now);
      e.now = e.next;
      e.next = undefined;
    }
  }

  private retire(cut: Cut): void {
    for (const im of [cut.img, cut.stand, cut.band]) im?.setVisible(false);
    this.gone.push(cut);
  }

  /** the masks are cut again from the texture the piece shows now (a streamed piece has none until its unit comes in) */
  private rebuild(e: Entry, key: string, side: Side, rim: number, across: number): void {
    const made: Cut = { side, top: rim, across, tex: `${e.tex}:${e.cuts++}` };
    if (e.next) this.retire(e.next);
    if (e.now) e.next = made;
    else e.now = made;
    if (key === '__DEFAULT' || e.failed) return;
    const { rect, hole } = e.piece;
    const frame = e.spr.frame;
    const src = frame.source?.image as CanvasImageSource | undefined;
    if (!src || rect.w < 1 || rect.h < 1) return;
    try {
      const cut = (e.px ??= texelsOf(src, frame.cutX + rect.x, frame.cutY + rect.y, rect.w, rect.h));
      const px = e.piece.stone ? stoneOf(cut, rect.w, rect.h) : cut;
      const skip = hole ? (x: number, y: number): boolean => x + rect.x >= hole.x && x + rect.x < hole.x + hole.w && y + rect.y >= hole.y && y + rect.y < hole.y + hole.h : undefined;
      const m = shapeOf(e.piece.cls, px, rect.w, rect.h, side, { lit: e.piece.lit, skip, topScale: rim });
      const o = e.spr;
      // the piece's top-left in the world: its sprite stands at (the middle of its frame, the frame's bottom) with the origin there
      const left = o.x - o.displayWidth / 2 + rect.x / ART;
      const top = o.y - o.displayHeight + rect.y / ART;
      if (m.some((v) => v)) made.img = this.picture(made.tex, [m], rect, left, top, o.depth + 0.01).setVisible(false).setData('laidOn', o);
      const texels = bandTexels(e.piece.cls, px, rect.w, rect.h, { lit: e.piece.lit, skip, side: across < 0.5 ? -1 : 1 });
      if (texels.some((v) => v)) {
        const high = standShape(e.piece.cls, rect.w, rect.h, texels, across, px);
        made.stand = this.picture(`${made.tex}:stand`, [high], rect, left, top, o.depth + 0.015, Phaser.BlendModes.NORMAL).setVisible(false).setData('laidOn', o);
        const under = underStand(e.piece.cls, px, high);
        const at = (k: number): number => k / (SWEEP.frames - 1);
        const frames = Array.from({ length: SWEEP.frames }, (_, k) => (e.piece.lit ? streakShape(px, rect.w, rect.h, at(k)) : bandShape(e.piece.cls, under, rect.w, rect.h, texels, m, at(k))));
        made.band = this.picture(`${made.tex}:band`, frames, rect, left, top, o.depth + 0.02, e.piece.lit ? Phaser.BlendModes.NORMAL : Phaser.BlendModes.ADD).setVisible(false).setData('laidOn', o);
      }
    } catch (err) {
      e.failed = true;
      console.warn('painted: a shine mask could not be cut', err);
    }
  }

  /** masks side by side in one texture (a frame each, named 0 up), laid over the piece with ADD */
  private picture(tex: string, masks: Uint8Array[], rect: { w: number; h: number }, x: number, y: number, depth: number, blend: Phaser.BlendModes = Phaser.BlendModes.ADD): Phaser.GameObjects.Image {
    const c = document.createElement('canvas');
    c.width = rect.w * masks.length;
    c.height = rect.h;
    // Phaser reads the whole canvas back as it makes the texture: on a canvas the card holds that read waits for the card, 5 ms and more a picture
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    masks.forEach((m, k) => {
      const out = ctx.createImageData(rect.w, rect.h);
      for (let i = 0; i < m.length; i++) {
        out.data[i * 4] = out.data[i * 4 + 1] = out.data[i * 4 + 2] = 255;
        out.data[i * 4 + 3] = m[i]!;
      }
      ctx.putImageData(out, k * rect.w, 0);
    });
    const t = this.world.textures.addCanvas(tex, c)!;
    t.setFilter(Phaser.Textures.FilterMode.NEAREST);
    masks.forEach((_, k) => t.add(k, 0, k * rect.w, 0, rect.w, rect.h));
    const img = this.world.add.image(x, y, tex, 0).setOrigin(0, 0).setScale(1 / ART).setBlendMode(blend).setDepth(depth);
    this.world.noCast.add(img);
    this.trackDraw?.(img);
    return img;
  }

  private drop(cut: Cut): void {
    for (const im of [cut.img, cut.stand, cut.band]) im?.destroy();
    for (const k of [cut.tex, `${cut.tex}:stand`, `${cut.tex}:band`]) if (this.world.textures.exists(k)) this.world.textures.remove(k);
  }

  destroy(): void {
    for (const e of this.entries) for (const cut of [e.now, e.next]) if (cut) this.drop(cut);
    for (const cut of this.gone.splice(0)) this.drop(cut);
    this.entries.length = 0;
  }
}
