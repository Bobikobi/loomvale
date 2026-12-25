/**
 * A race's air on the screen, the skeleton's smoke or the elf's halo (race-fx.ts has the rules and numbers): soft puffs, most just behind the body and some just in front, and the trails' links behind it, all of one texture.
 *
 * The puffs stand in two layers a body, at the body's own depth, as the people's twins do (body-twins.ts): they are in no list the scene keeps of its children, so nothing casts, lights,
 * masks or picks them, and a crown in front of the body covers them with it. No filter, no framebuffer, no upload after the one texture is baked: two draws a body.
 */
import * as Phaser from 'phaser';

import type { TwinSource } from './body-twins';
import { type AirRules, type BirthPoints, SmokeFlight, airHour, birthPoints, gapPoints, glowTexel, inFront, linkTexel, puffTexel } from './race-fx';

const KEY = 'fx-race-puff';
/** each of its three drawings across, px: the puff, the trail's link, the light's glow, with two clear columns between them */
const SIZE = 32;
/** art px a world px */
const ART = 4;
/** Under the body and over its outline (painted.ts layEdge, half a step under); over the body and its twin (TWIN_STEP). */
const BEHIND = 0.001;
/** a light lies under the outline too, or it would turn it grey */
const BEHIND_OUTLINE = 0.501;
const BEFORE = 0.001;

/** What the smoke reads of a body: where it stands and the frame it shows. */
export interface SmokeSource extends Omit<TwinSource, 'texture' | 'frame'> {
  frame: Phaser.Textures.Frame;
}

interface Smoke {
  flight: SmokeFlight;
  back: Phaser.GameObjects.Layer;
  fore: Phaser.GameObjects.Layer;
  imgs: Phaser.GameObjects.Image[];
  /** the body's depth the two layers stand by */
  depth: number;
}

export class RaceSmoke {
  private readonly smokes = new Map<SmokeSource, Smoke>();
  /** by the frame itself: a key made of its names would be a new string a frame */
  private readonly points = new Map<Phaser.Textures.Frame, BirthPoints | undefined>();
  /** the same for an air born in the gaps of the body: kept only once the sheet's colours are read */
  private readonly gaps = new Map<Phaser.Textures.Frame, BirthPoints>();
  /** a frame's gaps until then: every pixel inside its trunk */
  private readonly inner = new Map<Phaser.Textures.Frame, BirthPoints>();
  private made = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    /** a frame's own alpha, read once (normal-maps.ts FrameAlpha) */
    private readonly alphaOf: (frame: Phaser.Textures.Frame) => { alpha: Uint8Array; w: number; h: number } | undefined,
    /** a frame's painted lightness, once its sheet is read (normal-maps.ts lumaOf) */
    private readonly lumaOf: (frame: Phaser.Textures.Frame) => Uint8Array | undefined = () => undefined,
  ) {}

  /** Each body's puffs as they stand now (a proof rig's reading). */
  flightOf(src: SmokeSource): SmokeFlight | undefined {
    return this.smokes.get(src)?.flight;
  }

  /** One frame: `air` about each of `bodies`, at the scene's clock `now` and the night's depth; a body gone from the list loses its smoke. */
  update(bodies: readonly SmokeSource[], air: AirRules | undefined, now: number, night: number): void {
    for (const [src, s] of this.smokes) {
      if (air === s.flight.air && src.active && bodies.includes(src)) continue;
      s.back.destroy();
      s.fore.destroy();
      this.smokes.delete(src);
    }
    if (!air) return;
    for (const src of bodies) {
      if (!src.active) continue;
      let s = this.smokes.get(src);
      if (!s) this.smokes.set(src, (s = this.make(air)));
      this.lay(s, src, now, night);
    }
  }

  /** Each smoke's two layers take their body's row of this frame. Before the frame is drawn, not in PRE_RENDER: the scene sorts its list ahead of that, so a body coming down the screen would stand before its own smoke. */
  stand(): void {
    for (const [src, s] of this.smokes) if (src.active) this.row(s, src);
  }

  private row(s: Smoke, src: SmokeSource): void {
    // setting a depth has the scene sort its whole list again, the same depth too
    if (s.depth === src.depth) return;
    s.depth = src.depth;
    s.back.setDepth(src.depth - (s.flight.air.light ? BEHIND_OUTLINE : BEHIND));
    s.fore.setDepth(src.depth + BEFORE);
  }

  destroy(): void {
    this.update([], undefined, 0, 0);
  }

  private pointsOf(frame: Phaser.Textures.Frame, air: AirRules): BirthPoints | undefined {
    const gaps = air.gaps ? this.gapsOf(frame) : undefined;
    // a frame with no trunk to be found in it gives its smoke at its edges
    if (gaps?.xs.length) return gaps;
    if (!this.points.has(frame)) {
      const a = this.alphaOf(frame);
      this.points.set(frame, a && birthPoints(a.alpha, a.w, a.h));
    }
    return this.points.get(frame);
  }

  private gapsOf(frame: Phaser.Textures.Frame): BirthPoints | undefined {
    const had = this.gaps.get(frame);
    if (had) return had;
    const inner = this.inner.get(frame);
    const luma = this.lumaOf(frame);
    if (!luma && inner) return inner;
    const a = this.alphaOf(frame);
    if (!a) return undefined;
    const p = gapPoints(a.alpha, luma, a.w, a.h);
    (luma ? this.gaps : this.inner).set(frame, p);
    return p;
  }

  private make(air: AirRules): Smoke {
    if (!this.scene.textures.exists(KEY)) {
      const tex = this.scene.textures.createCanvas(KEY, SIZE * 3 + 4, SIZE)!;
      const g = tex.getContext();
      const data = g.createImageData(SIZE * 3 + 4, SIZE);
      for (const [n, texel] of [puffTexel, linkTexel, glowTexel].entries()) {
        const x0 = n * (SIZE + 2);
        for (let y = 0; y < SIZE; y++) {
          for (let x = 0; x < SIZE; x++) {
            const at = (y * data.width + x0 + x) * 4;
            data.data.fill(255, at, at + 3);
            data.data[at + 3] = Math.round(255 * texel(Math.hypot(x + 0.5 - SIZE / 2, y + 0.5 - SIZE / 2) / (SIZE / 2)));
          }
        }
        tex.add(n, 0, x0, 0, SIZE, SIZE);
      }
      g.putImageData(data, 0, 0);
      tex.refresh();
      tex.setFilter(Phaser.Textures.FilterMode.LINEAR);
    }
    const flight = new SmokeFlight(air, this.made++);
    const imgs: Phaser.GameObjects.Image[] = [];
    // made loose, then put into a layer: the scene's list gains the two layers only
    for (let i = 0; i < flight.count; i++) imgs.push(new Phaser.GameObjects.Image(this.scene, 0, 0, KEY, air.light ? 2 : i < flight.puffs ? 0 : 1).setTint(air.tint).setBlendMode(air.light ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL));
    const front = (i: number): boolean => inFront(air, i);
    return {
      flight,
      back: this.scene.add.layer(imgs.filter((_, i) => !front(i))),
      fore: this.scene.add.layer(imgs.filter((_, i) => front(i))),
      imgs,
      depth: NaN,
    };
  }

  private lay(s: Smoke, src: SmokeSource, now: number, night: number): void {
    const f = s.flight;
    const hour = airHour(f.air, night) * src.alpha;
    const points = hour > 0 ? this.pointsOf(src.frame, f.air) : undefined;
    const shown = src.visible && hour > 0 && points !== undefined && points.xs.length > 0;
    s.back.setVisible(shown);
    s.fore.setVisible(shown);
    if (!shown) {
      f.reset();
      return;
    }
    this.row(s, src);
    const w = src.frame.cutWidth;
    // the origin in the frame's pixels; a mirrored frame is mirrored about its own middle, so its origin is read from the other side
    const ox = src.flipX ? w - src.originX * w : src.originX * w;
    f.step(now, src.x, src.y, points, ox, src.originY * src.frame.cutHeight, src.flipX ? -src.scaleX : src.scaleX, src.scaleY, ART);
    const dark = f.air.alpha * hour;
    for (let i = 0; i < f.count; i++) {
      const alpha = f.shade[i]! * (f.link[i] ? hour : dark);
      const img = s.imgs[i]!.setVisible(alpha > 0);
      if (alpha <= 0) continue;
      // a puff that hangs as a wisp takes the link's drawing, of the same texture
      if (!f.air.light && Number(img.frame.name) !== f.link[i]) img.setFrame(f.link[i]!);
      img
        .setPosition(src.x + f.x[i]!, src.y + f.y[i]!)
        .setScale(f.long[i]! / SIZE, f.wide[i]! / SIZE)
        .setRotation(f.turn[i]!)
        .setAlpha(alpha);
    }
  }
}
