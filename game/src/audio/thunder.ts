/**
 * Thunder: real recordings (game/public/sounds/), one row a take. A strike draws a take of its own distance, never the one that sounded last, and its distance sets how loud and how dull
 * it is. The files are asked for when a storm begins, and the browser decodes them off the main thread; a strike with no file yet passes silently, its flash and all else as ever.
 */
import { seeded } from '../flicker';
import { STRIKE_DISTANCE, type ThunderStrike } from './nature-schedule';
import { falloff } from './spatial';

/** What a strike sounds like from here: it tears the sky overhead, claps and rolls near by, or rolls low far off. */
export const THUNDER_REACH = ['overhead', 'near', 'far'] as const;
export type ThunderReach = (typeof THUNDER_REACH)[number];

export interface ThunderTake {
  file: string;
  reach: ThunderReach;
}

/** Every take the owner has approved. A new one is one more row here, its file (an mp3: every browser decodes it), and its line in `sounds/LICENSE.txt` and in the credits. */
export const THUNDER_TAKES: readonly ThunderTake[] = [
  { file: 'sounds/thunder-near-1.mp3', reach: 'near' },
  { file: 'sounds/thunder-far-1.mp3', reach: 'far' },
];

/** Up to this many metres a strike is overhead, and up to this many near. */
export const OVERHEAD_METRES = 700;
export const NEAR_METRES = 1_300;
export const reachOf = (metres: number): ThunderReach => (metres <= OVERHEAD_METRES ? 'overhead' : metres <= NEAR_METRES ? 'near' : 'far');

/** The level of the nearest strike: the ambience bus (0.5) and the master (0.8) taken back, so it is as loud as the file the owner heard. The farthest keeps a share of it. */
export const THUNDER_TOP = 2.5;
export const FAR_SHARE = 0.55;
/** The highs the air leaves of the farthest strike and of the nearest, Hz: a near take that stands in for a far one rolls low. */
export const AIR_CUTOFF = [900, 14_000] as const;
/** After a file that would not come, the wait to the next try, s. */
const RETRY = 60;

/** The take of a strike: one of its own reach but the last heard, or else of the reach beside it. */
export function pickTake<T extends { reach: ThunderReach }>(strike: ThunderStrike, takes: readonly T[], last?: T): T | undefined {
  const own = THUNDER_REACH.indexOf(reachOf(strike.distanceMetres));
  const off = (take: T) => Math.abs(THUNDER_REACH.indexOf(take.reach) - own);
  const fresh = takes.filter((take) => take !== last);
  const closest = Math.min(...fresh.map(off));
  const choices = fresh.filter((take) => off(take) === closest);
  return choices[Math.floor(seeded(strike.seed ^ 0xec6b25ad)() * choices.length)] ?? last;
}

/** How a strike's distance shapes its take: the level, the highs left (Hz) and a small change of pace, so one file is never quite the same thunder. */
export function thunderShape(strike: ThunderStrike): { level: number; cutoff: number; rate: number } {
  const near = falloff(strike.distanceMetres, ...STRIKE_DISTANCE);
  const [dull, bright] = AIR_CUTOFF;
  return { level: THUNDER_TOP * (FAR_SHARE + (1 - FAR_SHARE) * near), cutoff: dull * (bright / dull) ** near, rate: 0.92 + 0.12 * seeded(strike.seed ^ 0x3fd158b5)() };
}

interface Loaded extends ThunderTake {
  buffer: AudioBuffer;
}

export class ThunderSound {
  private readonly loaded: Loaded[] = [];
  private readonly retryAt = new Map<ThunderTake, number>();
  private last: Loaded | undefined;

  constructor(
    private readonly context: BaseAudioContext,
    private readonly destination: AudioNode,
    private readonly fetcher: typeof fetch = (input, init) => fetch(input, init),
    private readonly takes: readonly ThunderTake[] = THUNDER_TAKES,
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

  play(strike: ThunderStrike): void {
    const take = pickTake(strike, this.loaded, this.last);
    if (!take) return;
    this.last = take;
    const { level, cutoff, rate } = thunderShape(strike);
    const source = this.context.createBufferSource();
    const air = this.context.createBiquadFilter();
    const gain = this.context.createGain();
    const pan = this.context.createStereoPanner();
    source.buffer = take.buffer;
    source.playbackRate.value = rate;
    air.type = 'lowpass';
    air.frequency.value = cutoff;
    gain.gain.value = level;
    pan.pan.value = strike.pan;
    source.connect(air).connect(gain).connect(pan).connect(this.destination);
    source.onended = () => [source, air, gain, pan].forEach((node) => node.disconnect());
    source.start();
  }
}
