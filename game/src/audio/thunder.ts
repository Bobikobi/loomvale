/**
 * Thunder: real recordings (game/public/sounds/), one row a take. A strike draws a take of its own distance, never the one that sounded last, and its distance, its side and its own seed
 * shape the take, so no two are the same thunder. The files are asked for when a storm begins, and the browser decodes them off the main thread; a strike with no file yet passes
 * silently, its flash and all else as ever.
 */
import { seeded } from '../flicker';
import { NEAREST, STRIKE_DISTANCE, thunderDelayMs, type ThunderStrike } from './nature-schedule';
import { INDOOR_CUTOFF } from './beds';
import { falloff } from './spatial';

/** What a strike is from here: right on the player, close by, near, or far off. */
export type ThunderReach = 'nearest' | 'close' | 'near' | 'far';
/** Up to how many metres each reach goes; `NEAREST` (nature-schedule.ts) says how rare the nearest is, and the rest fall evenly over what is left. */
export const REACH_METRES = { nearest: NEAREST.metres, close: 700, near: 1_400, far: Infinity } as const satisfies Record<ThunderReach, number>;
export const THUNDER_REACH = Object.keys(REACH_METRES) as readonly ThunderReach[];
export const reachOf = (metres: number): ThunderReach => THUNDER_REACH.find((reach) => metres <= REACH_METRES[reach])!;

export interface ThunderTake {
  file: string;
  /** How often a strike of each reach draws it, against the other takes of that reach; a reach not named never does, while it has another. */
  weight: Partial<Record<ThunderReach, number>>;
  /** Its own level. With `clear` it is set so that the take stands over the heaviest rain at every distance it is drawn for and never clips: `thunder-over-rain.test.ts` holds both. close-1, close-2 and close-3 have their tallest spikes held lower in the file (1.6, 4 and 3 dB). */
  gain: number;
  /** How much its part over `CLEAR_FROM` is raised, dB: a take that is nearly all rumble is silent on a laptop's small speaker, and drowns in the rain. */
  clear?: number;
  /** How long it crackles before its blow, s: the blow comes when the sound of the strike does, and the crackle leads up to it. */
  lead?: number;
}

/** Every take the owner has approved. A new one is one more row here, its file (an mp3: every browser decodes it), and its line in `sounds/LICENSE.txt` and in the credits. */
export const THUNDER_TAKES: readonly ThunderTake[] = [
  { file: 'sounds/thunder-tear.mp3', weight: { nearest: 6 }, gain: 0.56, clear: 1, lead: 1.3 },
  { file: 'sounds/thunder-close-1.mp3', weight: { nearest: 1, close: 3, near: 1 }, gain: 0.7 },
  { file: 'sounds/thunder-close-2.mp3', weight: { nearest: 1, close: 3, near: 1 }, gain: 0.9, clear: 2 },
  // too short a clap for a nearest strike
  { file: 'sounds/thunder-close-3.mp3', weight: { close: 3, near: 1 }, gain: 0.66, clear: 6.5 },
  { file: 'sounds/thunder-near-1.mp3', weight: { near: 4, far: 1 }, gain: 0.78, clear: 5 },
  { file: 'sounds/thunder-near-2.mp3', weight: { near: 4, far: 1 }, gain: 0.62, clear: 13 },
  { file: 'sounds/thunder-far-1.mp3', weight: { near: 1, far: 5 }, gain: 0.95, clear: 5 },
  { file: 'sounds/thunder-far-2.mp3', weight: { near: 1, far: 5 }, gain: 0.63, clear: 9.5 },
];

/** The level of the nearest strike, as loud as its takes go without clipping; the ambience bus (0.5) and the master (0.8) are taken back in it. The farthest keeps a share of it: every thunder is heard while the heaviest rain falls (the owner, 27.12). */
export const THUNDER_TOP = 5;
export const FAR_SHARE = 0.67;
/** The highs the air leaves of the farthest strike and of the nearest, Hz, and never fewer than `AIR_LEAST`: under that a far roll is lost in the rain. */
export const AIR_CUTOFF = [900, 14_000] as const;
export const AIR_LEAST = 1_600;
/** From here up a take's `clear` raises it, Hz. */
export const CLEAR_FROM = 300;
/** What a house's walls leave of a thunder, of the farthest and of the nearest: the share of its level, and its highs, Hz. A near clap is still one clap in the room, a far one a dull roll. */
export const THROUGH_WALLS = { share: [0.65, 0.85], cutoff: [INDOOR_CUTOFF, 3_000] } as const;
/** Under a blow this near the rain gives way: up to `whole` metres all of it holds, from `gone` on nothing does, and the rain only dips. */
export const BLOW_NEAR = { whole: 150, gone: 800 } as const;
/** Under ground only a near strike is heard, up to `metres`: its low roll, the share of its level and the highs that are left, Hz. */
export const CELLAR = { metres: BLOW_NEAR.gone, share: 0.5, cutoff: 400 } as const;
/** The rain under the nearest blow: the share of it left (-9 dB), how fast it gives way, how long it stays down, and how slowly it comes back (time constants, s), so nobody hears it pump. */
export const RAIN_UNDER = { left: 0.355, fall: 0.03, hold: 0.7, back: 0.8 } as const;
/** And under every other thunder: a little (-2.5 dB) and slowly, while its loud part lasts, for the two are heard together. */
export const RAIN_DIP = { left: 0.75, fall: 0.3, hold: 3, back: 1.2 } as const;
/** How far a take's pace may wander (its pitch and its length together), and the share of it after which its roll dies away. */
export const PACE = [0.88, 1.12] as const;
export const ROLL_SHARE = [0.6, 1] as const;
const ROLL_FADE = 0.8;
/** How long a roll takes to give way to the next clap, or to a cellar, s. */
export const ROLL_CUT = 0.25;

/** The roll under a clap. The offsets skip into the approved recordings. Shares leave headroom below the clap. */
export const CLAP_ROLL = {
  chance: 1 / 3, // share of near strikes
  startsSeconds: 0.65, // after the blow
  endsSeconds: 8.8, // after the blow
  floorHz: 140, // keep the roll audible on small speakers
  rate: 0.83, // share of the recording's original playback rate
  points: [ // seconds after the blow, share of the roll's gain
    [0.65, 0], [1.05, 1], [3.9, 0.48], [5, 0.72], [7.8, 0.35], [8.8, 0],
  ],
  takes: [
    { file: 'sounds/thunder-near-2.mp3', offsetSeconds: 0.9, share: 0.70 },
    { file: 'sounds/thunder-far-1.mp3', offsetSeconds: 0.24, share: 0.64 },
    { file: 'sounds/thunder-far-2.mp3', offsetSeconds: 0.24, share: 0.60 },
  ],
  // Share of the roll take's level with a clap whose headroom differs from the usual one.
  shareByPair: {
    'sounds/thunder-tear.mp3:sounds/thunder-far-1.mp3': 0.88,
    'sounds/thunder-close-3.mp3:sounds/thunder-far-2.mp3': 0.48,
    'sounds/thunder-close-3.mp3:sounds/thunder-near-2.mp3': 0.58,
    'sounds/thunder-far-1.mp3:sounds/thunder-far-2.mp3': 0.54,
    'sounds/thunder-far-1.mp3:sounds/thunder-near-2.mp3': 0.58,
    'sounds/thunder-far-2.mp3:sounds/thunder-far-1.mp3': 0.59,
  } as Readonly<Record<string, number>>,
} as const;

export function pickRoll(strike: ThunderStrike, clap: ThunderTake): (typeof CLAP_ROLL.takes)[number] | undefined {
  if (strike.distanceMetres > REACH_METRES.near) return;
  const draw = seeded(strike.seed ^ 0xb7e15162);
  if (draw() >= CLAP_ROLL.chance) return;
  // The first far roll would need too much attenuation under the short close clap.
  const choices = CLAP_ROLL.takes.filter(({ file }) => file !== clap.file
    && !(clap.file === 'sounds/thunder-close-3.mp3' && file === 'sounds/thunder-far-1.mp3'));
  return choices[Math.floor(draw() * choices.length)];
}

/** After a file that would not come, the wait to the next try, s. */
const RETRY = 60;

/** So many of the thunders heard last do not come again: with eight takes, a storm of ten minutes has room for it. */
export const REST = 3;

/** The take of a strike: drawn by weight among those of its reach but the ones `heard` last (the latest first); if they are all it has, the one heard longest ago may come again, but never the last. None is left while the files are still coming: that strike is silent, for a take of another reach would be a wrong thunder. */
export function pickTake<T extends Pick<ThunderTake, 'weight'>>(strike: ThunderStrike, takes: readonly T[], heard: readonly T[] = []): T | undefined {
  const reach = reachOf(strike.distanceMetres);
  const weigh = (take: T) => take.weight[reach] ?? 0;
  const own = takes.filter((take) => weigh(take) > 0 && take !== heard[0]);
  let choices: readonly T[] = [];
  for (let rest = Math.min(REST, heard.length); rest >= 0 && choices.length === 0; rest -= 1) choices = own.filter((take) => !heard.slice(0, rest).includes(take));
  let left = seeded(strike.seed ^ 0xec6b25ad)() * choices.reduce((sum, take) => sum + weigh(take), 0);
  return choices.find((take) => (left -= weigh(take)) < 0) ?? choices.at(-1);
}

/** How a strike shapes its take: the level, the highs left (Hz) and the share of the rain left under its blow by its distance, the pace and the length of the roll by its own seed. */
export function thunderShape(strike: ThunderStrike): { level: number; cutoff: number; rate: number; roll: number; rain: number } {
  const near = falloff(strike.distanceMetres, ...STRIKE_DISTANCE);
  const draw = seeded(strike.seed ^ 0x3fd158b5);
  const within = ([from, to]: readonly [number, number]) => from + draw() * (to - from);
  const [dull, bright] = AIR_CUTOFF;
  const blow = falloff(strike.distanceMetres, BLOW_NEAR.whole, BLOW_NEAR.gone);
  return { level: THUNDER_TOP * (FAR_SHARE + (1 - FAR_SHARE) * near), rain: RAIN_DIP.left * (RAIN_UNDER.left / RAIN_DIP.left) ** blow, cutoff: Math.max(AIR_LEAST, dull * (bright / dull) ** near), rate: within(PACE), roll: within(ROLL_SHARE) };
}

/** How the rain gives way under a thunder this far off, s: as under a blow up to `BLOW_NEAR.whole` metres, as under a roll from `gone` on, and little by little between, as its depth does. */
export function rainWay(metres: number): { fall: number; hold: number; back: number } {
  const blow = falloff(metres, BLOW_NEAR.whole, BLOW_NEAR.gone);
  const between = (key: 'fall' | 'hold' | 'back') => RAIN_UNDER[key] * blow + RAIN_DIP[key] * (1 - blow);
  return { fall: between('fall'), hold: between('hold'), back: between('back') };
}

/** How a thunder this far off comes into a house: the share of its level and the highs that are left, Hz. */
export function throughWalls(metres: number): { share: number; cutoff: number } {
  const { share: [low, high], cutoff: [dull, bright] } = THROUGH_WALLS;
  return { share: low + (high - low) * falloff(metres, ...STRIKE_DISTANCE), cutoff: dull * (bright / dull) ** falloff(metres, REACH_METRES.nearest, REACH_METRES.near) };
}

interface Loaded extends ThunderTake {
  buffer: AudioBuffer;
}

export class ThunderSound {
  private readonly loaded: Loaded[] = [];
  private readonly retryAt = new Map<ThunderTake, number>();
  private readonly waiting = new Map<AudioBufferSourceNode, number>();
  private playingRoll?: { source: AudioBufferSourceNode; gate: GainNode; end: number };
  private heard: readonly Loaded[] = [];

  /** `rain`: the level of the way the rain takes, which gives way under a near blow and dips under the others. */
  constructor(
    private readonly context: BaseAudioContext,
    private readonly destination: AudioNode,
    private readonly fetcher: typeof fetch = (input, init) => fetch(input, init),
    private readonly takes: readonly ThunderTake[] = THUNDER_TAKES,
    private readonly rain?: AudioParam,
  ) {}

  /** A storm is charged: asks once for every file, and after a while again for one that would not come. */
  near(): void {
    const now = this.context.currentTime;
    for (const take of this.takes) {
      if (now < (this.retryAt.get(take) ?? 0)) continue;
      this.retryAt.set(take, Infinity);
      this.load(take).catch(() => this.retryAt.set(take, this.context.currentTime + RETRY));
    }
  }

  private async load(take: ThunderTake): Promise<void> {
    const answer = await this.fetcher(take.file);
    if (!answer.ok) throw new Error(`${take.file}: ${answer.status}`);
    this.loaded.push({ ...take, buffer: await this.context.decodeAudioData(await answer.arrayBuffer()) });
  }

  async farRoll(original: ThunderStrike, destination: AudioNode, signal: AbortSignal): Promise<void> {
    const strike = { ...original, distanceMetres: STRIKE_DISTANCE[1], leadMs: 0 };
    const take = pickTake(strike, this.takes);
    if (!take) return;
    if (!this.loaded.some(({ file }) => file === take.file)) await this.load(take).catch(() => undefined);
    if (!signal.aborted) this.strike(strike, { destination, signal, take });
  }

  /** Lay the clap where sound arrives, with any leading crackle beginning nearer the flash. A cue or a cellar plays the original single take. */
  strike(strike: ThunderStrike, cue?: { destination: AudioNode; signal: AbortSignal; take: ThunderTake }, cellar = false): void {
    const take = cue ? this.loaded.find(({ file }) => file === cue.take.file) : pickTake(strike, this.loaded, this.heard);
    if (!take) return;
    if (!cue) this.heard = [take, ...this.heard].slice(0, REST);
    const { level, cutoff, rate, roll, rain } = thunderShape(strike);
    const source = this.context.createBufferSource();
    const air = this.context.createBiquadFilter();
    const gain = this.context.createGain();
    const pan = this.context.createStereoPanner();
    source.buffer = take.buffer;
    source.playbackRate.value = rate;
    air.type = 'lowpass';
    const wall = cue && throughWalls(strike.distanceMetres);
    air.frequency.value = wall ? Math.min(cutoff, wall.cutoff) * 0.8 : cutoff;
    gain.gain.value = level * take.gain * (wall ? wall.share : 1);
    pan.pan.value = strike.pan;
    const clear = take.clear === undefined ? undefined : this.context.createBiquadFilter();
    if (clear) {
      clear.type = 'highshelf';
      clear.frequency.value = CLEAR_FROM;
      clear.gain.value = take.clear!;
    }
    (clear ? source.connect(clear) : source).connect(air).connect(gain).connect(pan).connect(cue?.destination ?? this.destination);
    source.onended = () => {
      this.waiting.delete(source);
      for (const node of [source, clear, air, gain, pan]) node?.disconnect();
    };
    const crackle = (take.lead ?? 0) / rate;
    const at = this.context.currentTime + Math.max(0, (cue ? 0 : (strike.leadMs + thunderDelayMs(strike.distanceMetres)) / 1_000) - crackle);
    const fade = at + roll * take.buffer.duration / rate;
    gain.gain.setTargetAtTime(0, fade, ROLL_FADE);
    if (!cue) this.waiting.set(source, at);
    source.start(at);
    source.stop(fade + ROLL_FADE * 6);
    if (cue) {
      cue.signal.addEventListener('abort', () => source.stop(), { once: true });
      return;
    }
    this.endRoll(at);
    const tail = cellar ? undefined : pickRoll(strike, take);
    const loaded = tail && this.loaded.find(({ file }) => file === tail.file);
    if (tail && loaded) {
      const share = CLAP_ROLL.shareByPair[`${take.file}:${tail.file}`] ?? tail.share;
      this.playRoll(strike.pan, at, at + crackle, loaded, tail.offsetSeconds, level * loaded.gain * share, cutoff);
    }
    const { fall, hold, back } = rainWay(strike.distanceMetres);
    this.rain?.setTargetAtTime(rain, at + crackle, fall);
    this.rain?.setTargetAtTime(1, at + crackle + hold, back);
  }

  /** An arriving clap takes precedence over an old roll, and a cellar keeps its original sound. */
  endRoll(at = this.context.currentTime): void {
    if (!this.playingRoll || at >= this.playingRoll.end) return;
    // eased shut, for a sound cut in the middle clicks
    this.playingRoll.gate.gain.setTargetAtTime(0, at, ROLL_CUT / 5);
    this.playingRoll.source.stop(at + ROLL_CUT);
    this.playingRoll.end = at;
  }

  private playRoll(side: number, clapStart: number, blow: number, take: Loaded, offset: number, level: number, cutoff: number): void {
    const source = this.context.createBufferSource();
    const clear = this.context.createBiquadFilter();
    const floor = this.context.createBiquadFilter();
    const air = this.context.createBiquadFilter();
    const gain = this.context.createGain();
    const pan = this.context.createStereoPanner();
    const gate = this.context.createGain();
    source.buffer = take.buffer;
    source.playbackRate.value = CLAP_ROLL.rate;
    clear.type = 'highshelf';
    clear.frequency.value = CLEAR_FROM;
    clear.gain.value = take.clear ?? 0;
    floor.type = 'highpass';
    floor.frequency.value = CLAP_ROLL.floorHz;
    air.type = 'lowpass';
    air.frequency.value = cutoff;
    gain.gain.value = 0;
    pan.pan.value = side;
    source.connect(clear).connect(floor).connect(air).connect(gain).connect(pan).connect(gate).connect(this.destination);
    const end = blow + CLAP_ROLL.endsSeconds;
    this.playingRoll = { source, gate, end };
    this.waiting.set(source, clapStart);
    source.onended = () => {
      this.waiting.delete(source);
      if (this.playingRoll?.source === source) this.playingRoll = undefined;
      for (const node of [source, clear, floor, air, gain, pan, gate]) node.disconnect();
    };
    for (const [seconds, share] of CLAP_ROLL.points) {
      gain.gain.linearRampToValueAtTime(level * share, blow + seconds);
    }
    source.start(blow + CLAP_ROLL.startsSeconds, offset);
    source.stop(end);
  }

  /** The storm is left (a reset, a mute): a thunder still on its way does not come, and the rain does not give way to it. */
  drop(): void {
    const now = this.context.currentTime;
    for (const [source, at] of this.waiting) {
      if (at <= now) continue;
      source.stop();
      if (this.playingRoll?.source === source) this.playingRoll = undefined;
    }
    this.waiting.clear();
    this.rain?.cancelScheduledValues(now);
    this.rain?.setTargetAtTime(1, now, RAIN_UNDER.back);
  }
}
