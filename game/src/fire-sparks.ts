import { FireCracks, type FireAir, type FireCrack } from './fire-cracks';
import { fireNoise } from './flame-outline';
import { AIR_PREFIX } from './idle-air';
import { windSample, type WindAt } from './wind-field';

/** One white pixel of the sparks' own. Its key says it is air: by day a spark flies just in front of the fire, and as a cover it had the fire's light worked out again nearly every frame. */
export const FIRE_SPARK_KEY = `${AIR_PREFIX}fire-spark`;
export const FIRE_SPARKS_FULL = 24;
export const FIRE_SPARKS_LITE = 10;
export const FIRE_SPARK_TINTS = [0xfff2bc, 0xffbd54, 0xff842d, 0xd94a21, 0x761c16] as const;
/** a flake of ash among the embers: it never glowed */
export const FIRE_ASH_TINT = 0x665c54;

/** The embers that leave the flame's tip. A proposal: the owner judges their look on the film. */
export const FIRE_EMBERS = {
  /** a second, on one log, between the cracks: in still air, what a storm adds, and how many times over just after a fed log */
  rate: 3.4, gust: 7, fed: 2.2, fedMs: 2600,
  /** they come unevenly: the rate swells and all but stops by a noise that turns this often a second, from `least` of it to `most` */
  turns: 0.7, least: 0.1, most: 2.4,
  /** a crack that throws sparks also sends a small shower up from the tip: how many for one of its sparks, one every so many ms */
  shower: 1.4, showerMs: 34,
  /** a full pool gives an ember the place of a grain past this share of its life, which is nearly out */
  worn: 0.7,
  life: [900, 2100],
  /** world px they climb: the heat carries them fast at first and lets go; a storm lays the climb over */
  rise: [11, 27], laid: 0.45,
  /** world px a second along the wind for a unit of it, the fire's own and the place's they fly over */
  drift: 3.5, along: 4.5,
  /** how many are ash */
  ash: 0.22,
} as const;

export interface FireSpark {
  born: number;
  life: number;
  x: number;
  y: number;
  ground: number;
  vx: number;
  lift: number;
  phase: number;
  /** its size in screen px, a crack's spark alone: an ember is one art px of the flame it left */
  px: number;
  /** it left the tip on the heat: it climbs `lift` and goes out in the air, and never lands */
  up: boolean;
  ash: boolean;
}

const spark = (): FireSpark => ({ born: -Infinity, life: 0, x: 0, y: 0, ground: 0, vx: 0, lift: 0, phase: 0, px: 1, up: false, ash: false });
export const newSparkPlace = () => ({ x: 0, y: 0, alpha: 0, tint: 0, wind: windSample() });
type SparkPlace = ReturnType<typeof newSparkPlace>;

export function sparkPlace(out: SparkPlace, p: FireSpark, time: number, wind?: WindAt): void {
  const age = Math.max(0, Math.min(1, (time - p.born) / p.life));
  const s = age * p.life / 1000;
  if (p.up) {
    emberPlace(out, p, age, s, wind);
    return;
  }
  const drift = p.vx * s + (Math.sin(p.phase + s * 7) - Math.sin(p.phase)) * 0.7;
  const x = p.x + drift;
  const y = p.y + (p.ground - p.y) * age - p.lift * 4 * age * (1 - age);
  const local = wind?.(x, y, out.wind);
  out.x = x + (local?.x ?? 0) * s * 4;
  out.y = y + (local?.y ?? 0) * s * 2 * (1 - age);
  out.tint = FIRE_SPARK_TINTS[Math.min(FIRE_SPARK_TINTS.length - 1, Math.floor(age * FIRE_SPARK_TINTS.length))]!;
  out.alpha = Math.min(1, (1 - age) * 4);
}

function emberPlace(out: SparkPlace, p: FireSpark, age: number, s: number, wind?: WindAt): void {
  const curl = (Math.sin(p.phase + s * 5) - Math.sin(p.phase)) * 1.3 * age;
  const x = p.x + p.vx * s + curl;
  const y = p.y - p.lift * (1 - (1 - age) ** 1.7);
  const local = wind?.(x, y, out.wind);
  out.x = x + (local?.x ?? 0) * s * FIRE_EMBERS.along;
  out.y = y;
  out.tint = p.ash ? FIRE_ASH_TINT : FIRE_SPARK_TINTS[Math.min(FIRE_SPARK_TINTS.length - 1, Math.floor(age * FIRE_SPARK_TINTS.length))]!;
  out.alpha = Math.min(1, (1 - age) * 2.5) * (p.ash ? 0.7 : 1);
}

/** The last ground point of the spark, using the same wind field as its flight. */
export function sparkLanding(p: FireSpark, wind?: WindAt): { x: number; y: number } {
  const out = newSparkPlace();
  sparkPlace(out, p, p.born + p.life, wind);
  return { x: out.x, y: out.y };
}

export interface SparkFire extends FireAir {
  crackAir?: FireAir;
  x: number;
  y: number;
  ground: number;
  heat: number;
  tear: number;
  /** the highest point of the flame as it is drawn now */
  tipX: number;
  tipY: number;
  cap: number;
}

export class FireSparks {
  readonly grains = Array.from({ length: FIRE_SPARKS_FULL }, spark);
  onCrack?: (event: FireCrack) => void;
  private steady = -Infinity;
  /** how much of the next ember is due, and when it was last counted */
  private due = 0;
  private counted = -Infinity;
  /** a crack's shower still to leave the tip, and when its next ember goes */
  private shower = 0;
  private showerAt = -Infinity;
  private readonly cracks: FireCracks;
  private torn = 0;
  private serial = 0;

  constructor(private readonly seed: number) {
    this.cracks = new FireCracks(seed);
  }

  clear(): void {
    for (const p of this.grains) p.born = -Infinity;
    this.steady = this.counted = this.showerAt = -Infinity;
    this.shower = 0;
    this.cracks.clear();
  }

  step(time: number, fire: SparkFire): FireCrack | undefined {
    const gust = Math.min(1, Math.abs(fire.wind) / 2.5);
    const dry = 1 - 0.90 * fire.rain;
    const rate = fire.strength * (0.75 + 0.5 * fire.heat) * (1 + 0.65 * gust) * dry;
    const event = this.cracks.step(time, fire.crackAir ?? fire);
    const paired = event && (!event.sparks || this.emit(time, fire, event.sparks, fire.x, fire.ground - 1, true));
    if (fire.tear !== this.torn) {
      if (fire.tear) this.emit(time, fire, Math.round((2 + 3 * gust) * dry), fire.tipX, fire.tipY, false, true);
      this.torn = fire.tear;
    }
    if (time >= this.steady && rate > 0) {
      this.emit(time, fire, 1, fire.x, fire.y);
      this.steady = time + (235 + 210 * fireNoise(this.seed + 2, this.serial)) / rate;
    }
    const since = fire.sinceFeed ?? Infinity;
    const fed = since >= 0 && since < FIRE_EMBERS.fedMs ? 1 - since / FIRE_EMBERS.fedMs : 0;
    // time that nobody saw (a held page, a visit indoors) owes no embers
    const passed = time > this.counted && time - this.counted < 250 ? (time - this.counted) / 1000 : 0;
    this.counted = time;
    this.due = Math.min(3, this.due + passed * fire.strength * (FIRE_EMBERS.rate + FIRE_EMBERS.gust * gust) * this.swell(time) * (1 + FIRE_EMBERS.fed * fed) * dry * dry);
    if (this.due >= 1) {
      // the next is due after a gap of its own, never at an even beat
      this.due -= 0.4 + 1.2 * fireNoise(this.seed + 3, this.serial);
      this.emit(time, fire, 1, fire.tipX, fire.tipY, false, true);
    }
    if (event?.sparks && paired) {
      this.shower = Math.round(event.sparks * FIRE_EMBERS.shower * Math.min(1, fire.strength) * dry);
      this.showerAt = time;
    }
    if (this.shower > 0 && time >= this.showerAt) {
      this.shower--;
      this.showerAt = time + FIRE_EMBERS.showerMs * (0.4 + 1.2 * fireNoise(this.seed + 4, this.serial));
      this.emit(time, fire, 1, fire.tipX, fire.tipY, false, true);
    }
    for (let i = fire.cap; i < this.grains.length; i++) this.grains[i]!.born = -Infinity;
    if (!event || !paired) return;
    this.onCrack?.(event);
    return event;
  }

  /** How thick the embers come now, on their rate: mostly few, now and then many. */
  private swell(time: number): number {
    const at = time * FIRE_EMBERS.turns / 1000, i = Math.floor(at), f = at - i;
    const from = fireNoise(this.seed + 5, i), to = fireNoise(this.seed + 5, i + 1);
    return FIRE_EMBERS.least + (FIRE_EMBERS.most - FIRE_EMBERS.least) * (from + (to - from) * f * f * (3 - 2 * f)) ** 2;
  }

  private emit(time: number, fire: SparkFire, count: number, x: number, y: number, burst = false, up = false): boolean {
    const requested = count;
    let slot = 0, worn = false;
    while (count > 0) {
      if (slot >= fire.cap) {
        // no free place left: an ember looks once more, for a grain that is nearly out
        if (!up || worn || !fire.cap) break;
        worn = true;
        slot = 0;
      }
      let at = slot++;
      if (burst) {
        // Make room for the crack when a shower or the flying embers have filled the pool.
        for (let i = 0; i < fire.cap; i++) {
          if (this.grains[i]!.born < this.grains[at]!.born) at = i;
        }
      }
      const p = this.grains[at]!;
      if (p.born === time || (!burst && time - p.born < p.life * (worn ? FIRE_EMBERS.worn : 1))) continue;
      const n = ++this.serial;
      p.born = time;
      p.life = 500 + 1500 * fireNoise(this.seed, n, 1);
      p.x = x + (fireNoise(this.seed, n, 2) - 0.5) * 4;
      p.y = y;
      p.ground = fire.ground;
      p.vx = (fireNoise(this.seed, n, 3) - 0.5) * 13 + fire.wind * 1.8;
      p.lift = 3 + fireNoise(this.seed, n, 4) * 9;
      p.phase = fireNoise(this.seed, n, 5) * 6.28;
      p.px = fireNoise(this.seed, n, 6) < 0.7 ? 1 : 2;
      p.up = up;
      p.ash = false;
      if (up) {
        const { life, rise, laid, drift, ash } = FIRE_EMBERS;
        const gust = Math.min(1, Math.abs(fire.wind) / 2.5);
        p.life = (life[0] + (life[1] - life[0]) * fireNoise(this.seed, n, 1)) * (1 - 0.4 * fire.rain);
        p.lift = (rise[0] + (rise[1] - rise[0]) * fireNoise(this.seed, n, 4)) * (1 - laid * gust);
        p.vx = (fireNoise(this.seed, n, 3) - 0.5) * 5 + fire.wind * drift;
        p.x = x + (fireNoise(this.seed, n, 2) - 0.5) * 2;
        p.ash = fireNoise(this.seed, n, 7) < ash;
      }
      count--;
    }
    return count < requested;
  }
}
