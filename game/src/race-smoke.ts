/**
 * The skeleton's smoke on the screen (race-fx.ts has its rules and numbers): small soft puffs of one texture, most just behind the body, some just in front.
 *
 * The puffs stand in two layers a body, at the body's own depth, as the people's twins do (body-twins.ts): they are in no list the scene keeps of its children, so nothing casts, lights,
 * masks or picks them, and a crown in front of the body covers them with it. No filter, no framebuffer, no upload after the one texture is baked: two draws a body.
 */
import * as Phaser from 'phaser';

import type { TwinSource } from './body-twins';
import { type BirthPoints, SMOKE, SMOKE_RULES, SmokeFlight, type RaceFx, birthPoints, puffFade, smokeHour } from './race-fx';

const KEY = 'fx-race-puff';
/** the puff's texture across, px */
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
}

export class RaceSmoke {
  private readonly smokes = new Map<SmokeSource, Smoke>();
  private readonly points = new Map<string, BirthPoints | undefined>();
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
    const key = `${frame.texture.key}#${frame.name}`;
    if (!this.points.has(key)) {
      const a = this.alphaOf(frame);
      this.points.set(key, a && birthPoints(a.alpha, a.w, a.h));
    }
    return this.points.get(key);
  }

  private make(): Smoke {
    if (!this.scene.textures.exists(KEY)) {
      const tex = this.scene.textures.createCanvas(KEY, SIZE, SIZE)!;
      const g = tex.getContext();
      const fill = g.createRadialGradient(SIZE / 2, SIZE / 2, 0, SIZE / 2, SIZE / 2, SIZE / 2);
      // a smooth fall from the middle: no flat heart and no edge, so many puffs read as one smoke
      for (let i = 0; i <= 8; i++) {
        const q = 1 - i / 8;
        fill.addColorStop(i / 8, `rgba(255,255,255,${q * q * (3 - 2 * q)})`);
      }
      g.fillStyle = fill;
      g.fillRect(0, 0, SIZE, SIZE);
      tex.refresh();
      tex.setFilter(Phaser.Textures.FilterMode.LINEAR);
    }
    const n = SMOKE[this.fx].puffs;
    const imgs: Phaser.GameObjects.Image[] = [];
    // made loose, then put into a layer: the scene's list gains the two layers only
    for (let i = 0; i < n; i++) imgs.push(new Phaser.GameObjects.Image(this.scene, 0, 0, KEY).setTint(0x000000));
    const front = (i: number): boolean => i % SMOKE_RULES.front === 0;
    return {
      flight: new SmokeFlight(n, this.made++, SMOKE[this.fx].held),
      back: this.scene.add.layer(imgs.filter((_, i) => !front(i))),
      fore: this.scene.add.layer(imgs.filter((_, i) => front(i))),
      imgs,
    };
  }

  private lay(s: Smoke, src: SmokeSource, now: number, night: number): void {
    const points = this.pointsOf(src.frame);
    const shown = src.visible && src.alpha > 0 && points !== undefined && points.xs.length > 0;
    s.back.setVisible(shown).setDepth(src.depth - BEHIND);
    s.fore.setVisible(shown).setDepth(src.depth + BEFORE);
    if (!shown) {
      s.flight.reset();
      return;
    }
    const f = s.flight;
    const w = src.frame.cutWidth;
    // the origin in the frame's pixels; a mirrored frame is mirrored about its own middle, so its origin is read from the other side
    const ox = src.flipX ? w - src.originX * w : src.originX * w;
    f.step(now, src.x, src.y, points, ox, src.originY * src.frame.cutHeight, src.flipX ? -src.scaleX : src.scaleX, src.scaleY, ART);
    const [born, gone] = SMOKE_RULES.across;
    const held = SMOKE[this.fx].held;
    const dark = SMOKE[this.fx].alpha * smokeHour(night) * src.alpha;
    for (let i = 0; i < f.puffs; i++) {
      const age = f.age[i]!;
      const img = s.imgs[i]!;
      const across = ((born + (gone - born) * age) * f.wide[i]!) / ART;
      const shade = dark * f.keep[i]! * puffFade(age) * (i % SMOKE_RULES.front === 0 ? SMOKE_RULES.frontShare : 1);
      const lx = f.left[i]!;
      const ly = f.down[i]!;
      const lag = held ? Math.hypot(lx, ly) : 0;
      img.setPosition(src.x + f.x[i]! - (lag && lx / 2), src.y + f.y[i]! - (lag && ly / 2));
      img.setScale((across + lag * SMOKE_RULES.reach) / SIZE, across / SIZE).setRotation(lag && Math.atan2(ly, lx));
      img.setAlpha((shade * across) / (across + lag * SMOKE_RULES.reach * SMOKE_RULES.thin));
    }
  }
}
