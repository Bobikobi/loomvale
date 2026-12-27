/** How a thunder stands over the rain on a small speaker, worked out from the numbers `measure-thunder.ts` took of the files and from the game's own levels. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { INDOOR_CUTOFF, INDOOR_SHARE } from '../../src/audio/beds';
import { STRIKE_DISTANCE } from '../../src/audio/nature-schedule';
import { RAINS, RAIN_TOP, rainMix } from '../../src/audio/rain';
import { CLEAR_FROM, REACH_METRES, THUNDER_REACH, THUNDER_TAKES, throughWalls, thunderShape, type ThunderReach, type ThunderTake } from '../../src/audio/thunder';

/** How far over the rain a thunder stands in its best half second, dB: what the two the owner heard and approved on 27.12 have by this very measure, a far one and any nearer one, outside and in a house. */
export const BAR = { far: { outside: 10, house: 10 }, nearer: { outside: 11, house: 14 } } as const;

const RATE = 48_000;

export const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));
export const { bands: EDGES, files } = JSON.parse(readFileSync(at('./thunder.json'), 'utf8')) as { bands: number[]; files: Record<string, { sha256: string; tone?: string; peak?: number; halves: number[][] }> };
const MIDDLE = EDGES.slice(1).map((to, i) => Math.sqrt(to * EDGES[i]!));
/** The bands are judged by the octave: 250 to 500 Hz, to 1000, to 2000. */
const octaves = (power: number[]) => [0, 3, 6].map((from) => power.slice(from, from + 3).reduce((a, b) => a + b, 0));

/** What a lowpass as the browser makes it (its Q of 1 is in dB) leaves of the power at `hz`. */
const lowpass = (hz: number, cutoff: number) => 1 / ((1 - (hz / cutoff) ** 2) ** 2 + (hz / cutoff / 10 ** (1 / 20)) ** 2);
/** And what a high shelf raised by `db` from `CLEAR_FROM` makes of it. */
function shelf(hz: number, db: number): number {
  const [a, w] = [10 ** (db / 40), (2 * Math.PI * CLEAR_FROM) / RATE];
  const [c, q, z] = [Math.cos(w), Math.sqrt(2 * a) * Math.sin(w), (2 * Math.PI * hz) / RATE];
  const size = (x: number, y: number, v: number) => (x + y * Math.cos(z) + v * Math.cos(2 * z)) ** 2 + (y * Math.sin(z) + v * Math.sin(2 * z)) ** 2;
  return a ** 2 * size(a + 1 + (a - 1) * c + q, -2 * (a - 1 + (a + 1) * c), a + 1 + (a - 1) * c - q) / size(a + 1 - (a - 1) * c + q, 2 * (a - 1 - (a + 1) * c), a + 1 - (a - 1) * c - q);
}
const power = (half: number[], gain: number, cutoffs: number[], clear = 0) => octaves(half.map((db, i) => cutoffs.reduce((p, cutoff) => p * lowpass(MIDDLE[i]!, cutoff), 10 ** (db / 10) * gain ** 2 * shelf(MIDDLE[i]!, clear))));

/** The heaviest rain there is in each octave, of every strength the sky may have. */
function rain(house: boolean): number[] {
  const mean = RAINS.map(({ file }) => {
    const { halves } = files[file]!;
    const each = halves.map((half) => power(half, RAIN_TOP * (house ? INDOOR_SHARE : 1), house ? [INDOOR_CUTOFF] : []));
    return [0, 1, 2].map((o) => each.reduce((sum, half) => sum + half[o]!, 0) / each.length);
  });
  const strengths = Array.from({ length: 21 }, (_, i) => rainMix(i / 20));
  return [0, 1, 2].map((o) => Math.max(...strengths.map((mix) => mix.reduce((sum, share, i) => sum + share ** 2 * mean[i]![o]!, 0))));
}

const [RAIN_OUT, RAIN_IN] = [rain(false), rain(true)];

/** A take in its best half second, dB: how far over that rain, which gives way as the game lets it, and how loud by itself. */
export function heard(take: ThunderTake, metres: number, house: boolean): { over: number; loud: number } {
  const { level, cutoff, roll, rain: left } = thunderShape({ atMs: 0, soundAtMs: 0, seed: 1, distanceMetres: metres, leadMs: 0, pan: 0 });
  const walls = throughWalls(metres);
  const under = (house ? RAIN_IN : RAIN_OUT).map((v) => v * left ** 2);
  const { halves } = files[take.file]!;
  // past `roll` the game lets it die away
  const parts = halves.slice(0, Math.ceil(roll * halves.length)).map((half) => power(half, level * take.gain * (house ? walls.share : 1), [cutoff, ...(house ? [walls.cutoff] : [])], take.clear));
  const best = (of: (part: number[]) => number) => 10 * Math.log10(Math.max(...parts.map(of)));
  return { over: best((part) => Math.max(...part.map((v, o) => v / under[o]!))), loud: best((part) => part.reduce((a, b) => a + b, 0)) };
}

/** What a reach is like: the mean of its takes, as often as each is drawn, over the distances it covers. */
export function reachHeard(reach: ThunderReach, house: boolean): { over: number; loud: number } {
  const [from, to] = ends(reach);
  const sum = { over: 0, loud: 0, of: 0 };
  for (const take of THUNDER_TAKES) {
    const often = take.weight[reach] ?? 0;
    for (let i = 0; often && i <= 8; i += 1) {
      const { over, loud } = heard(take, from! + ((to! - from!) * i) / 8, house);
      sum.over += often * over; sum.loud += often * loud; sum.of += often;
    }
  }
  return { over: sum.over / sum.of, loud: sum.loud / sum.of };
}

/** The distances asked about: where a reach begins and where it ends, for there its strike is loudest and softest. */
export const ends = (reach: ThunderReach): number[] => {
  const i = THUNDER_REACH.indexOf(reach);
  return [i === 0 ? STRIKE_DISTANCE[0] : REACH_METRES[THUNDER_REACH[i - 1]!] + 1, Math.min(REACH_METRES[reach], STRIKE_DISTANCE[1])];
};
/** The tallest sample a take reaches at full volume where its strike is loudest, 1 the most there is; the ambience bus halves it, the master takes 0.8, and a strike heard all the way to one side (0.6) keeps 0.951 in that ear. */
export const top = (take: ThunderTake): number => files[take.file]!.peak! * take.gain * loudest(take).level * 0.5 * 0.8 * 0.951;
export const loudest = (take: ThunderTake) => thunderShape({ atMs: 0, soundAtMs: 0, seed: 1, distanceMetres: ends(THUNDER_REACH.find((reach) => take.weight[reach])!)[0]!, leadMs: 0, pan: 0 });
/** The filters a take passes there, as ffmpeg makes them: its peak was measured behind these, and a change of them asks for a new measuring. */
export const tone = (take: ThunderTake): string => `highshelf=f=${CLEAR_FROM}:t=s:w=1:g=${take.clear ?? 0},lowpass=f=${Math.round(loudest(take).cutoff)}:t=q:w=1.122`;
export const wrong = (take: ThunderTake, reach: ThunderReach, house: boolean) => ends(reach).flatMap((metres) => {
  const bar = BAR[reach === 'far' ? 'far' : 'nearer'][house ? 'house' : 'outside'];
  const { over } = heard(take, metres, house);
  return over >= bar ? [] : [`${take.file} (${reach}, ${metres} m, ${house ? 'in the house' : 'outside'}): ${over.toFixed(1)} dB over the rain, ${bar} wanted`];
});
