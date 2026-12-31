/**
 * What an ear would say of a sound, in numbers (the owner, 26.12: no harsh noise like a river or a wind). It reads samples alone, so a sound made by code and a recording are asked
 * the same questions. It never says that a sound is pleasant: that is the owner's ear.
 */
import { decibels, spectrum, steadyTones } from './offline';

export interface Heard {
  /** from the first sample over -60 dB under the peak to the last one */
  seconds: number;
  /** the loudest 50 ms, dB of a full scale */
  loud: number;
  /** 0 a tone, 1 noise: how even the spectrum is inside each third of an octave, weighed by the energy there; of a sound shorter than 0.15 s it says little */
  noise: number;
  /** the share of the energy in 2 to 5 kHz, where an ear is sharpest */
  harsh: number;
  /** the share under 200 Hz */
  low: number;
  /** the longest time it goes on without falling 12 dB under its loudest, s */
  steady: number;
  /** how much the levels of its octaves move, as a share of what still noise moves by itself: 1 is still noise */
  life: number;
  /** steady hum lines, Hz */
  hums: number[];
  /** the level of its last 5 ms against its loudest 50 ms, dB: near 0 it is cut off, far under it falls away */
  end: number;
}

const power = (x: Float32Array, from: number, to: number): number => {
  let sum = 0;
  for (let i = from; i < to; i += 1) sum += x[i]! ** 2;
  return sum / Math.max(1, to - from);
};

/** The samples between the first and the last that can be heard. */
function sounding(samples: Float32Array): Float32Array {
  let top = 0;
  for (const v of samples) top = Math.max(top, Math.abs(v));
  const floor = Math.max(1e-6, top / 1_000);
  let from = 0;
  let to = samples.length;
  while (from < to && Math.abs(samples[from]!) < floor) from += 1;
  while (to > from && Math.abs(samples[to - 1]!) < floor) to -= 1;
  return samples.slice(from, to);
}

const OCTAVES = [125, 250, 500, 1_000, 2_000, 4_000];

export function listen(samples: Float32Array, rate: number): Heard {
  const x = sounding(samples);
  const seconds = x.length / rate;
  const none: Heard = { seconds: 0, loud: -Infinity, noise: 0, harsh: 0, low: 0, steady: 0, life: 0, hums: [], end: -Infinity };
  if (x.length < 16) return none;
  const span = Math.round(rate * 0.05);
  const levels: number[] = [];
  for (let at = 0; at === 0 || at + span <= x.length; at += span) levels.push(power(x, at, Math.min(x.length, at + span)));
  const top = Math.max(...levels);

  const size = 2_048;
  const padded = x.length % (size / 2) === 0 && x.length >= size ? x : new Float32Array(Math.max(size, Math.ceil(x.length / (size / 2)) * (size / 2)));
  if (padded !== x) padded.set(x);
  const hz = rate / size;
  let [all, sharp, deep, even] = [0, 0, 0, 0];
  const bands = OCTAVES.map(() => [] as number[]);
  for (let at = 0; at + size <= padded.length; at += size / 2) {
    const p = spectrum(padded, at, size);
    for (let i = Math.ceil(30 / hz); i < p.length; i += 1) {
      const f = i * hz;
      all += p[i]!;
      if (f >= 2_000 && f < 5_000) sharp += p[i]!;
      if (f < 200) deep += p[i]!;
    }
    for (let from = 100; from < Math.min(16_000, rate / 2.6); from *= 2 ** (1 / 3)) {
      const [a, b] = [Math.ceil(from / hz), Math.max(Math.ceil(from / hz) + 4, Math.ceil((from * 2 ** (1 / 3)) / hz))];
      let [sum, logs] = [0, 0];
      for (let i = a; i < b; i += 1) { sum += p[i]!; logs += Math.log(p[i]! + 1e-20); }
      // noise's own spectrum in one look has a geometric mean 0.56 of its plain one
      even += sum * Math.min(1, Math.exp(logs / (b - a)) / (sum / (b - a) + 1e-20) / 0.56);
    }
    // looks that lie side by side, so each is a draw of its own
    if ((at / (size / 2)) % 2 === 0) OCTAVES.forEach((o, k) => { let sum = 0; for (let i = Math.ceil(o / Math.SQRT2 / hz); i < (o * Math.SQRT2) / hz; i += 1) sum += p[i]!; bands[k]!.push(sum); });
  }

  let [run, steady] = [0, 0];
  for (const level of levels) { run = level > top / 16 ? run + 1 : 0; steady = Math.max(steady, run); }

  const means = bands.map((b) => b.reduce((a, v) => a + v, 0) / b.length);
  const loudBand = Math.max(...means);
  const lives: number[] = [];
  bands.forEach((b, k) => {
    if (b.length < 12 || means[k]! < loudBand / 300) return;
    const db = b.map(decibels);
    const mean = db.reduce((a, v) => a + v, 0) / db.length;
    const moved = Math.sqrt(db.reduce((a, v) => a + (v - mean) ** 2, 0) / db.length);
    // still noise through a Hann look: about bins / 1.5 draws of its own, each adding its chance
    lives.push(moved / (4.34 / Math.sqrt((OCTAVES[k]! / Math.SQRT2) / hz / 1.5)));
  });
  lives.sort((a, b) => a - b);

  return {
    seconds, loud: decibels(top), noise: Math.min(1, even / (all + 1e-20)), harsh: sharp / (all + 1e-20), low: deep / (all + 1e-20),
    steady: Math.min(seconds, steady * 0.05), life: lives.length ? lives[lives.length >> 1]! : Infinity,
    hums: seconds >= 3 ? steadyTones(x, rate) : [], end: decibels(power(x, Math.max(0, x.length - Math.round(rate * 0.005)), x.length)) - decibels(top),
  };
}

/** A tone that never stops under a take of 1 s or more: of the pitches that stand 6 dB or more over their neighbours at their quietest tenth, the strongest, and how far under the whole take it lies, dB. */
export function drone(samples: Float32Array, rate: number): { hz: number; under: number } | undefined {
  const x = sounding(samples);
  const size = 8_192;
  const hop = size / 4;
  if (x.length < Math.max(rate, size)) return undefined;
  const looks: Float64Array[] = [];
  for (let at = 0; at + size <= x.length; at += hop) looks.push(spectrum(x, at, size));
  const mean = looks.reduce((all, p) => all + p.reduce((a, v) => a + v, 0), 0) / looks.length;
  const low = Float64Array.from({ length: size / 2 }, (_, i) => looks.map((p) => p[i]!).sort((a, b) => a - b)[Math.floor((looks.length - 1) * 0.1)]!);
  const hz = rate / size;
  let found: { hz: number; under: number } | undefined;
  for (let i = Math.ceil(60 / hz); i * hz < Math.min(9_000, rate / 2.6); i += 1) {
    const beside: number[] = [];
    for (let k = Math.floor(i / 1.26); k < i * 1.26 + 3 && k < low.length; k += 1) if (Math.abs(k - i) > 3) beside.push(low[k]!);
    const over = decibels(low[i]!) - decibels(beside.sort((a, b) => a - b)[beside.length >> 1]!);
    let sum = 0;
    for (let k = i - 2; k <= i + 2; k += 1) sum += low[k]!;
    const under = decibels(sum) - decibels(mean);
    if (over >= 6 && under > (found?.under ?? -99)) found = { hz: Math.round(i * hz), under };
  }
  return found;
}

/** Where a sound stops being let in. Where each bar comes from: docs/design/SOUND.md, "The watch". */
export const BARS = {
  /** a noise that goes on this long (s) without falling, is this much noise, and moves less than this */
  steady: 1.2, noise: 0.5, life: 2.5,
  /** a real rain is noise that moves less than anything else let in: the owner's three (26.12) read 2.1 to 2.7 without their fades, and the rain and river made by code 1.6 at most */
  rainLife: 1.8,
  /** this share of the energy in 2 to 5 kHz, in a sound this loud that is at least this much noise (a bird's clean note lives there too, and is not harsh) */
  harsh: 0.5, harshFrom: -45, harshNoise: 0.3,
  /** a tone that never falls lower than this under its take (dB) drones: the frog take the owner refused read -22, the nearest approved call -27 */
  drone: -25,
} as const;

export type Verdict = 'GOOD' | 'HARSH' | 'NOISE';

export function verdict(h: Heard, life: number = BARS.life): { mark: Verdict; why: string } {
  if (h.hums.length > 0) return { mark: 'NOISE', why: `hums at ${h.hums.slice(0, 3).join(', ')} Hz` };
  if (h.steady >= BARS.steady && h.noise >= BARS.noise && h.life < life) return { mark: 'NOISE', why: `still noise for ${h.steady.toFixed(1)} s` };
  if (h.harsh >= BARS.harsh && h.loud >= BARS.harshFrom && h.noise >= BARS.harshNoise) return { mark: 'HARSH', why: `${Math.round(h.harsh * 100)}% in 2-5 kHz` };
  return { mark: 'GOOD', why: '' };
}
