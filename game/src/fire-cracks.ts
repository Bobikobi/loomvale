import { fireNoise } from './flame-outline';

/** One crack's strength drives both the shower and the recorded snap. */
export const crackSparks = (strength: number): number => Math.ceil(12 * strength);

export class FireCracks {
  private last = -Infinity;
  private left = 0;
  private serial = 0;
  private fed = -Infinity;
  private shower = 0;
  private nextFeed = Infinity;

  constructor(private readonly seed: number) {}

  clear(): void {
    this.last = -Infinity;
    this.shower = 0;
    this.nextFeed = Infinity;
  }

  /** In milliseconds. A missed frame or an inactive fire never pays back missed cracks. */
  step(time: number, wood: number, rain: number, fedAt = -Infinity, sinceFeed = time - fedAt): number {
    if (wood <= 0) {
      this.clear();
      return 0;
    }
    const dry = 1 - 0.85 * rain;
    if (!Number.isFinite(this.last)) this.resetGap();
    else this.left -= Math.min(100, Math.max(0, time - this.last)) * wood * wood * dry;
    this.last = time;
    if (this.fed !== fedAt) {
      this.fed = fedAt;
      if (sinceFeed >= 0 && sinceFeed < 500) {
        this.shower = rain > 0.6 ? 1 : 3;
        this.nextFeed = time;
      }
    }
    if (this.shower && time - this.nextFeed > 500) this.shower = 0;
    if (this.shower && time >= this.nextFeed) {
      const strength = (0.4 + 0.18 * this.shower) * dry;
      this.shower--;
      this.nextFeed = time + 165 / dry;
      this.resetGap();
      return strength;
    }
    if (this.left > 0) return 0;
    const strength = (0.28 + 0.52 * fireNoise(this.seed + 1, this.serial)) * Math.min(1.25, wood) * dry;
    this.resetGap();
    return strength;
  }

  private resetGap(): void {
    this.left = 4_000 + 11_000 * fireNoise(this.seed + 3, ++this.serial);
  }
}
