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

/** The picture `age` ms after its turn came: how much of the rise it has taken (0 to 1) and how much of it shows; undefined when it is over. Without motion it stands and fades. */
export function gainPose(age: number, motion: boolean): { risen: number; alpha: number } | undefined {
  if (age >= GAIN_MS) return undefined;
  if (age < 0) return { risen: 0, alpha: 0 };
  const left = 1 - Math.min(1, age / GAIN.popMs);
  return { risen: motion ? 1 - left ** 3 : 0, alpha: Math.min(1, (GAIN_MS - age) / GAIN.fadeMs) };
}

/** Where the n-th place beside the figure lies, in pictures' widths: over the head, then right and left by turns. */
const beside = (n: number): number => (n % 2 === 1 ? 1 : -1) * Math.ceil(n / 2);

export interface GainPicture {
  setPosition(x: number, y: number): unknown;
  setAlpha(alpha: number): unknown;
  destroy(): unknown;
}

/** The figure a gain hangs over, world units: where it stands, the crown of its head and its standing height. */
export interface GainFigure { x: number; crown: number; tall: number }

interface Hung {
  picture: GainPicture;
  from: number;
  place: number;
  /** the drawn width, and how far the lowest drawn row lies under the picture's own middle, world units */
  width: number;
  below: number;
}

export class GainFloats {
  private hung: Hung[] = [];

  /** `turn`: the picture's number among those of the same moment. */
  add(picture: GainPicture, drawn: { width: number; below: number }, now: number, turn: number): void {
    let place = 0;
    while (this.hung.some((h) => h.place === place)) place++;
    picture.setAlpha(0);
    this.hung.push({ picture, from: now + turn * GAIN.staggerMs, place, ...drawn });
  }

  get any(): boolean {
    return this.hung.length > 0;
  }

  /** Every frame, after the figure has moved. */
  step(now: number, figure: GainFigure, motion: boolean): void {
    const widest = this.hung.reduce((w, h) => Math.max(w, h.width), 0);
    this.hung = this.hung.filter((h) => {
      const pose = gainPose(now - h.from, motion);
      if (!pose) {
        h.picture.destroy();
        return false;
      }
      const x = figure.x + beside(h.place) * (widest + GAIN.apart * figure.tall);
      h.picture.setPosition(x, figure.crown - (GAIN.gap + GAIN.rise * pose.risen) * figure.tall - h.below);
      h.picture.setAlpha(pose.alpha);
      return true;
    });
  }

  /** The scene is going: its pictures go with it. */
  clear(): void {
    this.hung = [];
  }
}
