/**
 * The skeleton's smoke on the screen (race-fx.ts has its rules and numbers): soft puffs, most just behind the body and some just in front, and the trails' links behind it, all of one texture.
 *
 * The puffs stand in two layers a body, at the body's own depth, as the people's twins do (body-twins.ts): they are in no list the scene keeps of its children, so nothing casts, lights,
 * masks or picks them, and a crown in front of the body covers them with it. No filter, no framebuffer, no upload after the one texture is baked: two draws a body.
 */
import * as Phaser from 'phaser';

import type { TwinSource } from './body-twins';
import { type BirthPoints, SMOKE, SMOKE_RULES, SmokeFlight, type RaceFx, birthPoints, linkTexel, puffTexel, smokeHour } from './race-fx';

const KEY = 'fx-race-puff';
/** each of its two drawings across, px: the puff, then the trail's link, with a clear column between them */
const SIZE = 32;
/** art px a world px */
const ART = 4;
/** Under the body and over its outline (painted.ts layEdge, half a step under); over the body and its twin (TWIN_STEP). */
const BEHIND = 0.001;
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
  private made = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly fx: RaceFx,
    /** a frame's own alpha, read once (normal-maps.ts FrameAlpha) */
    private readonly alphaOf: (frame: Phaser.Textures.Frame) => { alpha: Uint8Array; w: number; h: number } | undefined,
  ) {}

  /** Each body's puffs as they stand now (a proof rig's reading). */
  flightOf(src: SmokeSource): SmokeFlight | undefined {
    return this.smokes.get(src)?.flight;
  }

  /** One frame: smoke for each of `bodies`, at the scene's clock `now` and the night's depth; a body gone from the list loses its smoke. */
  update(bodies: readonly SmokeSource[], now: number, night: number): void {
    for (const [src, s] of this.smokes) {
      if (bodies.includes(src) && src.active) continue;
      s.back.destroy();
      s.fore.destroy();
      this.smokes.delete(src);
    }
    for (const src of bodies) {
      if (!src.active) continue;
      let s = this.smokes.get(src);
      if (!s) this.smokes.set(src, (s = this.make()));
      this.lay(s, src, now, night);
    }
  }

  destroy(): void {
    this.update([], 0, 0);
  }

  private pointsOf(frame: Phaser.Textures.Frame): BirthPoints | undefined {
    if (!this.points.has(frame)) {
      const a = this.alphaOf(frame);
      this.points.set(frame, a && birthPoints(a.alpha, a.w, a.h));
    }
    return this.points.get(frame);
  }

  private make(): Smoke {
    if (!this.scene.textures.exists(KEY)) {
      const tex = this.scene.textures.createCanvas(KEY, SIZE * 2 + 2, SIZE)!;
      const g = tex.getContext();
      const data = g.createImageData(SIZE * 2 + 2, SIZE);
      for (const [n, texel] of [puffTexel, linkTexel].entries()) {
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
    const flight = new SmokeFlight(SMOKE[this.fx].puffs, this.made++);
    const imgs: Phaser.GameObjects.Image[] = [];
    // made loose, then put into a layer: the scene's list gains the two layers only
    for (let i = 0; i < flight.count; i++) imgs.push(new Phaser.GameObjects.Image(this.scene, 0, 0, KEY, i < flight.puffs ? 0 : 1).setTint(0x000000));
    const front = (i: number): boolean => i < flight.puffs && i % SMOKE_RULES.front === 0;
    return {
      flight,
      back: this.scene.add.layer(imgs.filter((_, i) => !front(i))),
      fore: this.scene.add.layer(imgs.filter((_, i) => front(i))),
      imgs,
      depth: NaN,
    };
  }

  private lay(s: Smoke, src: SmokeSource, now: number, night: number): void {
    const points = this.pointsOf(src.frame);
    const shown = src.visible && src.alpha > 0 && points !== undefined && points.xs.length > 0;
    s.back.setVisible(shown);
    s.fore.setVisible(shown);
    if (!shown) {
      s.flight.reset();
      return;
    }
    // setting a depth has the scene sort its whole list again, the same depth too
    if (s.depth !== src.depth) {
      s.depth = src.depth;
      s.back.setDepth(src.depth - BEHIND);
      s.fore.setDepth(src.depth + BEFORE);
    }
    const f = s.flight;
    const w = src.frame.cutWidth;
    // the origin in the frame's pixels; a mirrored frame is mirrored about its own middle, so its origin is read from the other side
    const ox = src.flipX ? w - src.originX * w : src.originX * w;
    f.step(now, src.x, src.y, points, ox, src.originY * src.frame.cutHeight, src.flipX ? -src.scaleX : src.scaleX, src.scaleY, ART);
    const hour = smokeHour(night) * src.alpha;
    const dark = SMOKE[this.fx].alpha * hour;
    for (let i = 0; i < f.count; i++) {
      const alpha = f.shade[i]! * (i < f.puffs ? dark : hour);
      const img = s.imgs[i]!.setVisible(alpha > 0);
      if (alpha <= 0) continue;
      img
        .setPosition(src.x + f.x[i]!, src.y + f.y[i]!)
        .setScale(f.long[i]! / SIZE, f.wide[i]! / SIZE)
        .setRotation(f.turn[i]!)
        .setAlpha(alpha);
    }
  }
}
