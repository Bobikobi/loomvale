import { fireNoise } from './flame-outline';

export interface FireAir {
  strength: number;
  wind: number;
  rain: number;
  /** The flame's own heat now, 0..1, half at rest: only the roar goes by it. */
  heat?: number;
  /** how high it burns (`FireLevels.loop` in fire-rise.ts): 0 is out, 1 when left out */
  level?: number;
  sheltered?: boolean;
  sinceLit?: number;
  sinceFeed?: number;
  fedAt?: number;
}

export const HEARTH_AIR: FireAir = { strength: 0.8, wind: 0, rain: 0, sheltered: true };

export type CrackKind = 'tick' | 'snap' | 'pop';
export interface FireCrack { kind: CrackKind; gain: number; sparks: number }

/** by the level it burns at: how often it cracks, how large its cracks are and how loud it breathes */
const VOICE = [[0, 0, 0, 0], [0.36, 0.13, 0, 0.11], [0.62, 0.65, 0.45, 0.66], [0.9, 0.9, 0.85, 0.92], [1, 1, 1, 1]] as const;
function voiceAt(level: number, k: 1 | 2 | 3): number {
  let i = 1;
  while (i < VOICE.length - 1 && level > VOICE[i]![0]) i++;
  const low = VOICE[i - 1]!, high = VOICE[i]!;
  return low[k] + (high[k] - low[k]) * Math.max(0, Math.min(1, (level - low[0]) / (high[0] - low[0])));
}

const newVoice = () => ({ rate: 0, pop: 0, snap: 0, gain: 0, breath: 0 });

/** The fire's event rate (per second), size mix, crack level and the roar's. A fire read every frame hands in its own `out`. */
export function fireVoice({ strength, wind, rain, heat = 0.5, level = 1, sheltered, sinceLit = Infinity, sinceFeed = Infinity }: FireAir, out = newVoice()) {
  const pace = voiceAt(level, 1), size = voiceAt(level, 2), breath = voiceAt(level, 3);
  const gust = sheltered ? 0 : Math.min(1, Math.abs(wind) / 2.5);
  const wet = sheltered ? 0 : Math.max(0, Math.min(1, rain));
  const shelter = sheltered ? 0.72 : 1;
  const wood = Math.max(0, Math.min(1.6, strength));
  const fresh = sinceLit >= 0 && sinceLit < 4_500 ? 1 - sinceLit / 4_500 : 0;
  const fed = sinceFeed >= 0 && sinceFeed < 2_200 ? 1 - sinceFeed / 2_200 : 0;
  out.rate = 1.4 * pace * wood ** 0.85 * (1 + 1.05 * gust) * (1 - 0.68 * wet) * (1 + 3 * fresh + 5 * fed) * shelter;
  out.pop = size * (0.055 + 0.12 * gust + 0.09 * fed) * (1 - 0.8 * wet) * (1 - 0.9 * fresh);
  out.snap = size * (0.23 + 0.10 * gust + 0.12 * fed) * (1 - 0.65 * wet) * (1 - 0.72 * fresh);
  out.gain = Math.min(1.15, wood ** 0.5) * (0.65 + 0.25 * gust + 0.10 * fed) * (1 - 0.42 * wet) * shelter;
  // an open fire roars as full as it looks from its first log; its cracks keep the list that was chosen
  out.breath = breath * Math.min(1.18, (sheltered ? 1 : 1.08) * wood ** 0.65) * (1 + 0.33 * gust) * (1 - 0.47 * wet) * shelter * (1 - 0.22 * fresh) * (0.6 + 0.8 * heat);
  return out;
}

export class FireCracks {
  private last = -Infinity;
  private lastEvent = -Infinity;
  private due = 0;
  private serial = 0;
  private fedAt = -Infinity;
  private readonly voice = newVoice();

  constructor(private readonly seed: number) {}

  clear(): void {
    this.last = this.lastEvent = -Infinity;
  }

  /** Integrate the changing rate up to the next randomly drawn gap. Missed frames never pay back cracks. */
  step(time: number, air: FireAir): FireCrack | undefined {
    const voice = fireVoice(air, this.voice);
    if (voice.rate <= 0) {
      this.clear();
      return;
    }
    if (time - this.last > 250 || time < this.last) this.gap();
    else this.due -= (time - this.last) * voice.rate / 1000;
    this.last = time;
    if (air.fedAt !== undefined && air.fedAt !== this.fedAt) {
      this.fedAt = air.fedAt;
      if ((air.sinceFeed ?? Infinity) < 250) {
        this.due = Math.min(this.due, 0.04 + 0.18 * fireNoise(this.seed, this.serial, 5));
      }
    }
    // The longest cut lasts under 84 ms. Five slots cover a new crack every 17 ms.
    if (this.due > 0 || time - this.lastEvent < 17) return;
    this.lastEvent = time;
    const roll = fireNoise(this.seed, this.serial, 1);
    const kind = roll < voice.pop ? 'pop' : roll < voice.pop + voice.snap ? 'snap' : 'tick';
    const gain = voice.gain * (0.85 + 0.30 * fireNoise(this.seed, this.serial, 2));
    this.gap();
    return { kind, gain, sparks: kind === 'pop' ? 9 : kind === 'snap' ? 3 : 0 };
  }

  private gap(): void {
    const n = ++this.serial;
    const run = fireNoise(this.seed, n, 3) < 0.38;
    this.due = (run ? 0.18 : 1.45) * (0.1 - Math.log1p(-fireNoise(this.seed, n, 4)));
  }
}
