/**
 * How a gain looks (the owner's ruling of 2027-01-02): the item's picture stands just over the head, pops up a little with a soft ease, hangs, and fades where it is. It goes
 * with the figure if she walks. Gains that hang at once stand side by side. One rule for every item; its numbers are all here. Pure: the world hands in the pictures and the clock.
 */

/** Lengths are shares of the standing figure's drawn height, so they fit every figure; times are ms. */
export const GAIN = {
  /** between the crown of the head and the picture's lowest drawn row, where it starts */
  gap: 0.04,
  /** how far it pops up: under half a head */
  rise: 0.14,
  popMs: 280,
  hangMs: 620,
  fadeMs: 500,
  /** between two pictures that hang at once */
  apart: 0.06,
  /** between one picture of the same moment and the next */
  staggerMs: 120,
} as const;

/** A picture's whole time on screen, ms. */
export const GAIN_MS = GAIN.popMs + GAIN.hangMs + GAIN.fadeMs;

/** How much of the rise a picture has taken `age` ms after its turn came, 0 to 1. Without motion none: it stands. */
export function gainRisen(age: number, motion: boolean): number {
  if (!motion || age <= 0) return 0;
  const left = 1 - Math.min(1, age / GAIN.popMs);
  return 1 - left ** 3;
}

/** How much of the picture shows then: nothing before its turn or after its time, and it fades over the last `fadeMs`. */
export function gainAlpha(age: number): number {
  return age < 0 ? 0 : Math.max(0, Math.min(1, (GAIN_MS - age) / GAIN.fadeMs));
}

export interface GainPicture {
  setPosition(x: number, y: number): unknown;
  setAlpha(alpha: number): unknown;
  destroy(): unknown;
}

interface GainLight<Picture> {
  image: Picture;
  groundX: number;
  ground: number;
  before: true;
}

interface Hung<Picture> extends GainLight<Picture> {
  from: number;
  /** from the figure's middle, world units: set when it comes and kept, so a picture never jumps sideways for another's coming or going */
  dx: number;
  /** the drawn width, and how far the lowest drawn row lies under the picture's own middle, world units */
  width: number;
  below: number;
}

export class GainFloats<Picture extends GainPicture = GainPicture> {
  private hung: Hung<Picture>[] = [];

  appendLightBodies(out: { push(body: GainLight<Picture>): unknown }, groundX: number, ground: number): void {
    for (let i = 0; i < this.hung.length; i++) {
      const hung = this.hung[i]!;
      hung.groundX = groundX;
      hung.ground = ground;
      out.push(hung);
    }
  }

  /** `turn`: the picture's number among those of the same moment. `tall`: the figure's standing height, world units. */
  add(picture: Picture, drawn: { width: number; below: number }, now: number, turn: number, tall: number): void {
    picture.setAlpha(0);
    this.hung.push({ image: picture, groundX: 0, ground: 0, before: true, from: now + turn * GAIN.staggerMs, dx: this.room(drawn.width, GAIN.apart * tall), ...drawn });
  }

  /** The place nearest over the head where a picture this wide meets none that hangs: over it, then beside one of them, the right one of two as near. */
  private room(width: number, apart: number): number {
    const free = (x: number): boolean => this.hung.every((h) => Math.abs(h.dx - x) >= (h.width + width) / 2 + apart - 1e-6);
    if (free(0)) return 0;
    let best = Infinity;
    for (const h of this.hung) {
      for (const side of [1, -1]) {
        const x = h.dx + side * ((h.width + width) / 2 + apart);
        const nearer = Math.abs(x) - Math.abs(best);
        if ((nearer < -1e-6 || (nearer <= 1e-6 && x > best)) && free(x)) best = x;
      }
    }
    return best;
  }

  get any(): boolean {
    return this.hung.length > 0;
  }

  /** Every frame, after the figure has moved: `x` its middle, `crown` the top of its head, `tall` its standing height, world units. Nothing is allocated. */
  step(now: number, x: number, crown: number, tall: number, motion: boolean): void {
    let kept = 0;
    for (const h of this.hung) {
      const age = now - h.from;
      if (age >= GAIN_MS) {
        h.image.destroy();
        continue;
      }
      h.image.setPosition(x + h.dx, crown - (GAIN.gap + GAIN.rise * gainRisen(age, motion)) * tall - h.below);
      h.image.setAlpha(gainAlpha(age));
      this.hung[kept++] = h;
    }
    this.hung.length = kept;
  }

  /** The scene is going: its pictures go with it. */
  clear(): void {
    this.hung = [];
  }
}
