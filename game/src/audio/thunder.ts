/**
 * Thunder: real recordings (game/public/sounds/), one row a take. A strike draws a take of its own distance, never the one that sounded last, and its distance, its side and its own seed
 * shape the take, so no two are the same thunder. The files are asked for when a storm begins, and the browser decodes them off the main thread; a strike with no file yet passes
 * silently, its flash and all else as ever.
 */
import { seeded } from '../flicker';
import { NEAREST, STRIKE_DISTANCE, thunderDelayMs, type ThunderStrike } from './nature-schedule';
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
  /** Its own level, so the takes of a reach strike equally hard: the loudest tenth of a second of the file, brought to -11.5 dB (nearest), -15 (close; the short clap of close-3 -18), -16 (near) and -18 (far). close-1, close-2 and close-3 have their tallest spikes held lower in the file (1.6, 4 and 3 dB), so none clips at `BLOW_TOP`; close-1 and close-2 are then raised until they clear very heavy rain, measured in the built game. */
  gain: number;
  /** How long it crackles before its blow, s: the blow comes when the sound of the strike does, and the crackle leads up to it. */
  lead?: number;
}

/** Every take the owner has approved. A new one is one more row here, its file (an mp3: every browser decodes it), and its line in `sounds/LICENSE.txt` and in the credits. */
export const THUNDER_TAKES: readonly ThunderTake[] = [
  { file: 'sounds/thunder-tear.mp3', weight: { nearest: 6 }, gain: 0.61, lead: 1.3 },
  { file: 'sounds/thunder-close-1.mp3', weight: { nearest: 1, close: 3, near: 1 }, gain: 0.9 },
  { file: 'sounds/thunder-close-2.mp3', weight: { nearest: 1, close: 3, near: 1 }, gain: 1.32 },
  // too short a clap to stand over very heavy rain at its nearest
  { file: 'sounds/thunder-close-3.mp3', weight: { close: 3, near: 1 }, gain: 1 },
  { file: 'sounds/thunder-near-1.mp3', weight: { near: 4, far: 1 }, gain: 0.97 },
  { file: 'sounds/thunder-near-2.mp3', weight: { near: 4, far: 1 }, gain: 0.68 },
  { file: 'sounds/thunder-far-1.mp3', weight: { near: 1, far: 5 }, gain: 1.05 },
  { file: 'sounds/thunder-far-2.mp3', weight: { near: 1, far: 5 }, gain: 0.68 },
];

/** The level of the nearest strike: the ambience bus (0.5) and the master (0.8) taken back, so it is as loud as the file the owner heard. The farthest keeps a share of it. */
export const THUNDER_TOP = 2.5;
export const FAR_SHARE = 0.55;
/** The highs the air leaves of the farthest strike and of the nearest, Hz: a near take that stands in for a far one rolls low. */
export const AIR_CUTOFF = [900, 14_000] as const;
/** A blow this near is far louder than any rain: up to `whole` metres all of it holds, from `gone` on nothing does. */
export const BLOW_NEAR = { whole: 150, gone: 800 } as const;
/** How many times louder the nearest blow is than its take beside the others (6 dB). */
export const BLOW_TOP = 2;
/** The rain under the nearest blow: the share of it left (-9 dB), how fast it gives way, how long it stays down, and how slowly it comes back (time constants, s), so nobody hears it pump. */
export const RAIN_UNDER = { left: 0.355, fall: 0.03, hold: 0.7, back: 0.8 } as const;
/** How far a take's pace may wander (its pitch and its length together), and the share of it after which its roll dies away. */
export const PACE = [0.88, 1.12] as const;
export const ROLL_SHARE = [0.6, 1] as const;
const ROLL_FADE = 0.8;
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
  return { level: THUNDER_TOP * (FAR_SHARE + (1 - FAR_SHARE) * near) * BLOW_TOP ** blow, rain: RAIN_UNDER.left ** blow, cutoff: dull * (bright / dull) ** near, rate: within(PACE), roll: within(ROLL_SHARE) };
}

interface Loaded extends ThunderTake {
  buffer: AudioBuffer;
}

export class ThunderSound {
  private readonly loaded: Loaded[] = [];
  private readonly retryAt = new Map<ThunderTake, number>();
  private readonly waiting = new Map<AudioBufferSourceNode, number>();
  private heard: readonly Loaded[] = [];

  /** `rain`: the level of the way the rain takes, which gives way under a near blow. */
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

  /** The strike flashes now: its blow is laid where its sound arrives, and what crackles before it starts that much sooner, with the first faint flicker for the nearest. */
  strike(strike: ThunderStrike): void {
    const take = pickTake(strike, this.loaded, this.heard);
    if (!take) return;
    this.heard = [take, ...this.heard].slice(0, REST);
    const { level, cutoff, rate, roll, rain } = thunderShape(strike);
    const source = this.context.createBufferSource();
    const air = this.context.createBiquadFilter();
    const gain = this.context.createGain();
    const pan = this.context.createStereoPanner();
    source.buffer = take.buffer;
    source.playbackRate.value = rate;
    air.type = 'lowpass';
    air.frequency.value = cutoff;
    gain.gain.value = level * take.gain;
    pan.pan.value = strike.pan;
    source.connect(air).connect(gain).connect(pan).connect(this.destination);
    source.onended = () => {
      this.waiting.delete(source);
      for (const node of [source, air, gain, pan]) node.disconnect();
    };
    const crackle = (take.lead ?? 0) / rate;
    const at = this.context.currentTime + Math.max(0, (strike.leadMs + thunderDelayMs(strike.distanceMetres)) / 1_000 - crackle);
    const fade = at + roll * take.buffer.duration / rate;
    gain.gain.setTargetAtTime(0, fade, ROLL_FADE);
    this.waiting.set(source, at);
    source.start(at);
    source.stop(fade + ROLL_FADE * 6);
    if (rain < 1) {
      this.rain?.setTargetAtTime(rain, at + crackle, RAIN_UNDER.fall);
      this.rain?.setTargetAtTime(1, at + crackle + RAIN_UNDER.hold, RAIN_UNDER.back);
    }
  }

  /** The storm is left (a reset, a mute): a thunder still on its way does not come, and the rain does not give way to it. */
  drop(): void {
    const now = this.context.currentTime;
    for (const [source, at] of this.waiting) if (at > now) source.stop();
    this.waiting.clear();
    this.rain?.cancelScheduledValues(now);
    this.rain?.setTargetAtTime(1, now, RAIN_UNDER.back);
  }
}
