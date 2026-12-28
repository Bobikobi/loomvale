/**
 * The light of a new level at night on a painted land, the one moment that has a light there. By day it is an added picture over the body (EffectLayer.levelLight); at night that picture
 * lay over the figures at its noon strength and under the night's pools, which multiplied it again: a yellow haze. So at night it is a light of the pool instead: it lifts
 * the ground's and the grass's own colour, and no body takes it (painted-pool.ts, `brief`).
 */
import { SUCCESS_LIGHT, SUCCESS_LIGHT_MS } from './jolt';
import type { PoolLight } from './painted-pool';

/** The light's strength at an age, ms: few steps, because each one fills its box again. undefined once it is over. */
export function momentShare(age: number): number | undefined {
  const { rise, hold, fade } = SUCCESS_LIGHT;
  if (age >= SUCCESS_LIGHT_MS) return undefined;
  if (age < rise / 2) return 0.5;
  if (age < rise + hold) return 1;
  return [0.75, 0.5, 0.25][Math.min(2, Math.floor(((age - rise - hold) / fade) * 3))];
}

/** What is left of the added picture at this depth of the night: all by day, none from the middle of dusk on. It goes early and fast: at 19:30 it still turned bare earth to lime and lay on the body. */
export const momentPicture = (night: number): number => (1 - Math.min(1, Math.max(0, night * 2))) ** 3;

/** The light on the ground at a foot, world px, on whole art pixels. */
export function momentPool(x: number, y: number, share = 1): PoolLight {
  return { x: Math.round(x * 4) / 4, y: Math.round(y * 4) / 4, kind: 'moment', share, brief: true };
}

/** The light that burns: it stays where it was born. */
export class MomentLight {
  private now: { x: number; y: number; born?: number } | undefined;

  /** A new level at a foot, world px. */
  start(x: number, y: number): void {
    this.now = { x, y };
  }

  /** Nothing burns (another session is loaded). */
  clear(): void {
    this.now = undefined;
  }

  /** The light this frame. The first look after `start` gives none, so its first box is not filled in the frame that throws the sparks. */
  at(time: number): PoolLight | undefined {
    const m = this.now;
    if (!m) return undefined;
    if (m.born === undefined) {
      m.born = time;
      return undefined;
    }
    const share = momentShare(time - m.born);
    if (share === undefined) {
      this.now = undefined;
      return undefined;
    }
    return momentPool(m.x, m.y, share);
  }
}
