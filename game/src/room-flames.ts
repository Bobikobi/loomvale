import { FlameOutline, fireNoise, type FlameField } from './flame-outline';

export const ROOM_FLAME_MS = 100;

/** Maru's fire sits in the mouth of the hearth. The crest follows the top of the foreground logs. */
export const HEARTH_FIELD = {
  width: 36, height: 24, foot: 19, logRow: 18, tallScale: 0.36, wideScale: 1.1,
  crest: [-1, -1, -1, 2, 4, 7, 8, 10, 11, 12, 13, 14, 15, 16, 15, 15, 14, 14,
    14, 15, 16, 16, 15, 14, 13, 13, 12, 11, 10, 9, 8, 7, 4, 2, -1, -1],
} satisfies FlameField;

const HEARTH_AIR = { heat: 0.7, wind: 0, rain: 0, flare: 0, strength: 1, wild: 1, burnt: 0 };
const STILL_HEARTH = 1400;

export class HearthFlame {
  readonly outline = new FlameOutline(193, HEARTH_FIELD);
  private shown = -1;

  step(time: number, motion: boolean, visible: boolean): boolean {
    if (!visible) return false;
    const at = motion ? Math.floor(time / ROOM_FLAME_MS) * ROOM_FLAME_MS : STILL_HEARTH;
    if (at === this.shown) return false;
    this.shown = at;
    this.outline.draw(at, HEARTH_AIR);
    return true;
  }

  get height(): number { return this.outline.seenTall / HEARTH_FIELD.logRow; }
}

const EVENING = 20 * 60;
const DAY = 24 * 60;

/** A fresh candle at 20:00. Its dish and a short stub stay through the day. */
export function candleWaxLoss(minute: number): number {
  return Math.min(5, Math.floor(((minute - EVENING + DAY) % DAY) / 90));
}

export const CANDLE_SIZE = { width: 16, height: 19 } as const;
const FLAME_HEIGHT = 5;
/** The wax alone, from its crown down to the dish. The lip already has one drip. */
const WAX_TOP = 4;
const WAX_BOTTOM = 14;
const WAX_LEFT = [5, 4, 4, 4, 4, 5, 5, 5, 5, 5, 5] as const;
const WAX_END = [8, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9] as const;

export class CandleFlame {
  private readonly pixels = new Uint32Array(CANDLE_SIZE.width * CANDLE_SIZE.height);
  readonly bytes = new Uint8ClampedArray(this.pixels.buffer);
  private readonly painted: Uint32Array;
  private readonly flame: Uint32Array;
  private readonly behind: Uint32Array;
  private readonly seed: number;
  private shown = -1;
  private loss = -1;
  lean = 0;
  down = 0;
  strength = 1;

  constructor(index: number, wax: Uint8ClampedArray, flame: Uint8ClampedArray, behind = wax) {
    this.seed = 971 + 97 * index;
    this.painted = new Uint32Array(wax.buffer, wax.byteOffset, wax.length / 4);
    this.flame = new Uint32Array(flame.buffer, flame.byteOffset, flame.length / 4);
    this.behind = new Uint32Array(behind.buffer, behind.byteOffset, behind.length / 4);
  }

  step(time: number, minute: number, motion: boolean, visible: boolean): boolean {
    if (!visible) return false;
    const loss = candleWaxLoss(minute);
    const tick = motion ? Math.floor(time / ROOM_FLAME_MS) : -1;
    if (loss === this.loss && tick === this.shown) return false;
    this.shown = tick;
    const lean = motion ? this.flicker(tick) : 0;
    if (this.loss === loss && this.lean === lean) return false;
    this.loss = loss;
    this.lean = lean;
    this.down = loss + (lean ? 1 : 0);
    this.strength = lean ? 0.88 : 1;
    this.draw(loss, lean);
    return true;
  }

  /** Each candle gets its own occasional disturbance, with its onset, length and direction drawn from its seed. */
  private flicker(tick: number): number {
    const slot = Math.floor(tick / 48);
    const roll = fireNoise(this.seed, slot);
    if (roll < 0.34) return 0;
    const start = 2 + Math.floor(fireNoise(this.seed, slot, 1) * 39);
    const length = 2 + Math.floor(fireNoise(this.seed, slot, 2) * 4);
    const phase = tick - slot * 48 - start;
    return phase >= 0 && phase < length ? (roll < 0.67 ? -1 : 1) : 0;
  }

  private draw(loss: number, lean: number): void {
    const { width } = CANDLE_SIZE;
    const { pixels, painted, flame, behind } = this;
    pixels.set(painted);
    if (loss) {
      // Restore each vacated column from the same painted row, then lay the crown lower.
      for (let y = WAX_TOP; y <= WAX_BOTTOM; y++) {
        const row = y * width;
        const backdrop = painted[row + 3]!;
        for (let x = WAX_LEFT[y - WAX_TOP]!; x < WAX_END[y - WAX_TOP]!; x++) {
          pixels[row + x] = backdrop || behind[row + x]!;
        }
      }
      for (let y = WAX_TOP; y <= WAX_BOTTOM - loss; y++) {
        const row = y * width;
        for (let x = WAX_LEFT[y - WAX_TOP]!; x < WAX_END[y - WAX_TOP]!; x++) {
          pixels[row + loss * width + x] = painted[row + x]!;
        }
      }
    }
    for (let y = lean ? 1 : 0; y < FLAME_HEIGHT; y++) {
      const shift = y < 3 ? lean : 0;
      for (let x = 0; x < width; x++) {
        const colour = flame[y * width + x]!;
        if (colour) pixels[(y + loss) * width + x + shift] = colour;
      }
    }
  }
}
