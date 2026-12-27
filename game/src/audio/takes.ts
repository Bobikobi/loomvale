/**
 * A kind of sound that is a few real recordings: its takes lie in one file, one is drawn each time, never the same one twice in a row, a little higher or lower. The file is asked for
 * once, when the kind is first near the player; until it has come `play` says no, and the caller stands in for it or stays silent.
 */
export interface TakeSet {
  /** under game/public, an mp3: every browser decodes it, where an older Safari has no ogg */
  file: string;
  /** Where each take lies in the file: its start and its length, s. Silence stands between two, so a decoder that lays the start a little late cuts into none. */
  takes: readonly (readonly [from: number, seconds: number])[];
  /** the level the takes were approved at, the buses they pass taken back */
  gain: number;
  /** how far a take's pace wanders to each side, a share: its pitch and its length together */
  pace: number;
  /** how far a take's level wanders, a share: for a kind of one or two takes, so a row of them is no stamp */
  swell?: number;
}

export interface TakeOptions {
  gain?: number;
  pan?: number;
  /** A low-pass cutoff in Hz: the sound as heard from far off. */
  lowpass?: number;
  /** The take's pace under its own wandering: 1 as recorded. */
  rate?: number;
  /** The share of the take that is heard; it fades over its last part. */
  share?: number;
  /** When it starts, on the context's clock: now, when left out. */
  at?: number;
}

/** After a file that would not come, the wait to the next try, s. */
const RETRY = 60;
/** The fade of a take that is cut short, s. */
const FADE = 0.05;

/** How long a moment waits for a file that is still on its way, ms: later than that the sound would come after its cause. */
export const WAIT_MS = 600;

/** The take after `last` of `count`: any but the same one again. */
export function nextTake(last: number | undefined, count: number, draw: () => number): number {
  if (last === undefined) return Math.min(count - 1, Math.floor(draw() * count));
  if (count < 2) return 0;
  return (last + 1 + Math.min(count - 2, Math.floor(draw() * (count - 1)))) % count;
}

export class TakePlayer {
  private buffer: AudioBuffer | null = null;
  private askFrom = 0;
  private last: number | undefined;
  private coming: Promise<void> | undefined;

  constructor(
    private readonly context: BaseAudioContext,
    private readonly set: TakeSet,
    private readonly fetcher: typeof fetch = (input, init) => fetch(input, init),
    private readonly draw: () => number = Math.random,
    /** The kind this one is the end of: it plays the take of the same number, since the two were heard and approved together. */
    private readonly start?: TakePlayer,
  ) {}

  /** One is about to sound: asks once for the file, and after a while again if it would not come. */
  near(): void {
    if (this.context.currentTime < this.askFrom) return;
    this.askFrom = Infinity;
    this.coming = this.load().catch(() => {
      this.askFrom = this.context.currentTime + RETRY;
    });
  }

  private async load(): Promise<void> {
    const answer = await this.fetcher(this.set.file);
    if (!answer.ok) throw new Error(`${this.set.file}: ${answer.status}`);
    this.buffer = await this.context.decodeAudioData(await answer.arrayBuffer());
  }

  /** Plays one now, or as its file comes when that is soon; a moment whose file comes later stays silent. */
  soon(destination: AudioNode, options: TakeOptions = {}): void {
    if (this.play(destination, options)) return;
    const from = this.context.currentTime;
    void this.coming?.then(() => {
      if (this.buffer && this.context.currentTime - from <= WAIT_MS / 1_000) this.play(destination, options);
    });
  }

  /** Plays one, and says whether it could: false while the file is still on its way. */
  play(destination: AudioNode, { gain = 1, pan = 0, lowpass, rate = 1, share = 1, at = this.context.currentTime }: TakeOptions = {}): boolean {
    this.near();
    if (!this.buffer) return false;
    const take = this.start?.last ?? nextTake(this.last, this.set.takes.length, this.draw);
    this.last = take;
    const [from, seconds] = this.set.takes[take]!;
    const source = this.context.createBufferSource();
    const level = this.context.createGain();
    const side = this.context.createStereoPanner();
    const air = lowpass === undefined ? undefined : this.context.createBiquadFilter();
    const pace = rate * (1 + (this.draw() * 2 - 1) * this.set.pace);
    source.buffer = this.buffer;
    source.playbackRate.value = pace;
    const loud = Math.max(0, gain) * this.set.gain * (1 + (this.set.swell ? (this.draw() * 2 - 1) * this.set.swell : 0));
    level.gain.value = loud;
    if (share < 1) {
      const end = at + (seconds * share) / pace;
      level.gain.setValueAtTime(loud, Math.max(at, end - FADE));
      level.gain.linearRampToValueAtTime(0, end);
    }
    side.pan.value = Math.max(-1, Math.min(1, pan));
    if (air && lowpass !== undefined) {
      air.type = 'lowpass';
      air.frequency.value = lowpass;
      source.connect(air).connect(level);
    } else source.connect(level);
    level.connect(side).connect(destination);
    source.onended = () => {
      for (const node of [source, air, level, side]) node?.disconnect();
    };
    // a little past its end, for a decoder that lays the file's start late
    source.start(at, from, seconds * share + (share < 1 ? 0 : 0.05));
    return true;
  }
}
