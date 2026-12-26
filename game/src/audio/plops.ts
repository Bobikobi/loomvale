/**
 * What falls into water, or comes out of it: fourteen real takes in one file (game/public/sounds/plops.mp3, the owner's picks of 26.12), a set for each kind, so a stone and a fish never
 * sound the same. A kind never plays the same take twice in a row, and each time a little higher or lower. The file is asked for when a stone is thrown or a line is cast, or by the
 * first of them to sound; until it has come the caller plays the plop made by code.
 */
import type { SfxId } from './sfx';

/** An mp3: every browser decodes it, where an older Safari has no ogg. */
export const PLOP_FILE = 'sounds/plops.mp3';
/** Where each take lies in the file: its start and its length, s. A tenth of a second of silence or more stands between two, so a decoder that lays the start a little late cuts into none. */
const STONES = [[0.1, 0.6], [0.9, 0.7], [1.8, 0.6], [2.6, 0.6]] as const;
export const PLOP_TAKES = {
  /** a small stone thrown in */
  stoneplop: { takes: STONES, gain: 1 },
  /** a large one pushed in, with the low thump of its weight */
  boulderplop: { takes: [[3.4, 1.88], [5.45, 1.94], [7.55, 1.88], [9.6, 2.08], [11.85, 0.97]], gain: 1 },
  /** a fish touches the surface from below */
  fishrise: { takes: [[13, 0.6], [13.8, 0.5], [14.5, 0.45]], gain: 1 },
  /** a fish is drawn out of the water */
  fishout: { takes: [[15.15, 0.9], [16.25, 1]], gain: 1 },
  /** the float of a line comes down: the two smallest stones, quieter */
  floatplop: { takes: [STONES[0], STONES[2]], gain: 0.5 },
} as const satisfies Partial<Record<SfxId, { takes: readonly (readonly [from: number, seconds: number])[]; gain: number }>>;
export type PlopId = keyof typeof PLOP_TAKES;
export const isPlop = (id: SfxId): id is PlopId => id in PLOP_TAKES;

/** How far each is heard, tiles: whole up to the first, gone at the second. A row for each, among the neighbours the owner's distances were agreed by. */
export const PLOP_REACH: Readonly<Record<PlopId, readonly [whole: number, gone: number]>> = {
  stoneplop: [1.5, 7], boulderplop: [2, 14], fishrise: [1.5, 7], fishout: [1.5, 7], floatplop: [1, 5],
};

/** The level: the effects bus (0.8) and the master (0.8) taken back, so a plop is as loud as in the file the owner heard. */
export const PLOP_TOP = 1.5625;
/** How far a take's pace wanders to each side, a share: its pitch and its length together. */
export const PLOP_PACE = 0.06;
/** After a file that would not come, the wait to the next try, s. */
const RETRY = 60;

/** The take after `last` of `count`: any but the same one again. */
export function nextTake(last: number | undefined, count: number, draw: () => number): number {
  if (last === undefined) return Math.min(count - 1, Math.floor(draw() * count));
  return (last + 1 + Math.min(count - 2, Math.floor(draw() * (count - 1)))) % count;
}

export class PlopSound {
  private buffer: AudioBuffer | null = null;
  private askFrom = 0;
  private readonly last = new Map<PlopId, number>();

  constructor(
    private readonly context: BaseAudioContext,
    private readonly destination: AudioNode,
    private readonly fetcher: typeof fetch = (input, init) => fetch(input, init),
    private readonly draw: () => number = Math.random,
  ) {}

  /** One is about to sound: asks once for the file, and after a while again if it would not come. */
  near(): void {
    if (this.context.currentTime < this.askFrom) return;
    this.askFrom = Infinity;
    this.load().catch(() => {
      this.askFrom = this.context.currentTime + RETRY;
    });
  }

  private async load(): Promise<void> {
    const answer = await this.fetcher(PLOP_FILE);
    if (!answer.ok) throw new Error(`${PLOP_FILE}: ${answer.status}`);
    this.buffer = await this.context.decodeAudioData(await answer.arrayBuffer());
  }

  /** Plays one, and says whether it could: false while the file is still on its way. */
  play(id: PlopId, { gain = 1, pan = 0, lowpass }: { gain?: number; pan?: number; lowpass?: number } = {}): boolean {
    this.near();
    if (!this.buffer) return false;
    const { takes, gain: own } = PLOP_TAKES[id];
    const take = nextTake(this.last.get(id), takes.length, this.draw);
    this.last.set(id, take);
    const [from, seconds] = takes[take]!;
    const source = this.context.createBufferSource();
    const level = this.context.createGain();
    const side = this.context.createStereoPanner();
    const air = lowpass === undefined ? undefined : this.context.createBiquadFilter();
    source.buffer = this.buffer;
    source.playbackRate.value = 1 + (this.draw() * 2 - 1) * PLOP_PACE;
    level.gain.value = Math.max(0, Math.min(1, gain)) * own * PLOP_TOP;
    side.pan.value = Math.max(-1, Math.min(1, pan));
    if (air && lowpass !== undefined) {
      air.type = 'lowpass';
      air.frequency.value = lowpass;
      source.connect(air).connect(level);
    } else source.connect(level);
    level.connect(side).connect(this.destination);
    source.onended = () => {
      for (const node of [source, air, level, side]) node?.disconnect();
    };
    // a little past its end, for a decoder that lays the file's start late
    source.start(this.context.currentTime, from, seconds + 0.05);
    return true;
  }
}
