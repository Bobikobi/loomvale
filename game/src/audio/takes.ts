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
  /** The last take is the one to be known by: it comes about every second time, and the others share the rest. */
  lastOften?: true;
  /** This many takes at the end are the long ones: one comes about one time in ten, never two running, and the others share the rest. */
  seldom?: number;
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
  signal?: AbortSignal;
}

/** After a file that would not come, the wait to the next try, s. */
const RETRY = 60;
/** The fade of a take that is cut short, s. */
const FADE = 0.05;

/** How often a `lastOften` take follows another: 0.9 of the times makes it 0.9 / 1.9, or 47%, of all, and no fixed turn. */
const OFTEN = 0.9;
/** How long a moment waits for a file that is still on its way, ms: later than that the sound would come after its cause. */
export const WAIT_MS = 600;

/** The take after `last` of `count`: any but the same one again. */
export function nextTake(last: number | undefined, count: number, draw: () => number): number {
  if (last === undefined) return Math.min(count - 1, Math.floor(draw() * count));
  if (count < 2) return 0;
  return (last + 1 + Math.min(count - 2, Math.floor(draw() * (count - 1)))) % count;
}

/** The next take of a set whose last one comes about every second time; never one twice in a row. */
export function nextOften(last: number | undefined, count: number, draw: () => number): number {
  const often = count - 1;
  if (last !== often && draw() < OFTEN) return often;
  return nextTake(last === often ? undefined : last, often, draw);
}

/** One play in this many is a `seldom` take. */
const SELDOM = 10;

/** The next take of a set whose last `seldom` ones come rarely: never two of those running, and never one take twice in a row. */
export function nextSeldom(last: number | undefined, count: number, seldom: number, draw: () => number): number {
  const usual = count - seldom;
  const was = last !== undefined && last >= usual;
  // after a long one none follows, so the others draw a little more often to keep one in SELDOM of all
  if (!was && draw() < 1 / (SELDOM - 1)) return usual + nextTake(undefined, seldom, draw);
  return nextTake(was ? undefined : last, usual, draw);
}

/** A take under way. */
export interface Playing {
  /** when it ends, on the context's clock */
  until: number;
  /** She or its source has moved: the level, the side and the highs glide to where it is heard from now. */
  move(heard: { level: number; pan: number; highs?: number }): void;
}
/** How fast a moved take follows, a time constant in s: smooth between two looks a quarter second apart. */
const FOLLOW = 0.08;
/** The filter's cutoff while the highs are whole, Hz. */
const OPEN_HZ = 18_000;

export class TakePlayer {
  private buffer: AudioBuffer | null = null;
  private askFrom = 0;
  private last: number | undefined;
  /** how long the take played last sounds, s */
  lasts = 0;
  private coming: Promise<void> | undefined;

  constructor(
    private readonly context: BaseAudioContext,
    private readonly set: TakeSet,
    private readonly fetcher: typeof fetch = (input, init) => fetch(input, init),
    private readonly draw: () => number = Math.random,
    /** The kind this one is the end of: it plays the take of the same number, since the two were heard and approved together. */
    private readonly first?: TakePlayer,
  ) {}

  /** One is about to sound: asks once for the file, and after a while again if it would not come. */
  near(): void {
    if (this.context.currentTime < this.askFrom) return;
    this.askFrom = Infinity;
    this.coming = this.load().catch(() => {
      this.askFrom = this.context.currentTime + RETRY;
    });
  }

  /** Asks for it as `near` does, and settles when it is here, or would not come. */
  async fetched(): Promise<void> {
    this.near();
    await this.coming;
  }

  private async load(): Promise<void> {
    const answer = await this.fetcher(this.set.file);
    if (!answer.ok) throw new Error(`${this.set.file}: ${answer.status}`);
    this.buffer = await this.context.decodeAudioData(await answer.arrayBuffer());
  }

  /** Plays one now or as its file arrives within the wait. Calls onStart once the take has been scheduled. */
  soon(destination: AudioNode, options: TakeOptions = {}, onStart?: (playing: Playing) => void): void {
    const playing = this.start(destination, options);
    if (playing) {
      onStart?.(playing);
      return;
    }
    const from = this.context.currentTime;
    void this.coming?.then(() => {
      if (!this.buffer || this.context.currentTime - from > WAIT_MS / 1_000) return;
      const started = this.start(destination, options);
      if (started) onStart?.(started);
    });
  }

  /** Plays one, and says whether it could: false while the file is still on its way. */
  play(destination: AudioNode, options: TakeOptions = {}): boolean {
    return this.start(destination, options) !== undefined;
  }

  /** The same, and hands back the take so that it can follow the player; undefined while the file is still on its way. */
  start(destination: AudioNode, { gain = 1, pan = 0, lowpass, rate = 1, share = 1, at = this.context.currentTime, signal }: TakeOptions = {}, follows = false): Playing | undefined {
    this.near();
    if (!this.buffer || signal?.aborted) return undefined;
    const count = this.set.takes.length;
    const take = this.first?.last ?? (this.set.seldom ? nextSeldom(this.last, count, this.set.seldom, this.draw) : (this.set.lastOften ? nextOften : nextTake)(this.last, count, this.draw));
    this.last = take;
    const [from, seconds] = this.set.takes[take]!;
    const source = this.context.createBufferSource();
    const level = this.context.createGain();
    const side = this.context.createStereoPanner();
    const air = lowpass === undefined && !follows ? undefined : this.context.createBiquadFilter();
    const pace = rate * (1 + (this.draw() * 2 - 1) * this.set.pace);
    source.buffer = this.buffer;
    source.playbackRate.value = pace;
    this.lasts = (seconds * share) / pace;
    const loud = Math.max(0, gain) * this.set.gain * (1 + (this.set.swell ? (this.draw() * 2 - 1) * this.set.swell : 0));
    level.gain.value = loud;
    if (share < 1) {
      const end = at + (seconds * share) / pace;
      level.gain.setValueAtTime(loud, Math.max(at, end - FADE));
      level.gain.linearRampToValueAtTime(0, end);
    }
    side.pan.value = Math.max(-1, Math.min(1, pan));
    if (air) {
      air.type = 'lowpass';
      air.frequency.value = lowpass ?? OPEN_HZ;
      source.connect(air).connect(level);
    } else source.connect(level);
    level.connect(side).connect(destination);
    const stop = () => source.stop();
    signal?.addEventListener('abort', stop, { once: true });
    source.onended = () => {
      signal?.removeEventListener('abort', stop);
      for (const node of [source, air, level, side]) node?.disconnect();
    };
    // a little past its end, for a decoder that lays the file's start late
    source.start(at, from, seconds * share + (share < 1 ? 0 : 0.05));
    return {
      until: at + this.lasts,
      move: (heard) => {
        const now = this.context.currentTime;
        level.gain.setTargetAtTime(Math.max(0, heard.level) * this.set.gain, now, FOLLOW);
        side.pan.setTargetAtTime(Math.max(-1, Math.min(1, heard.pan)), now, FOLLOW);
        air?.frequency.setTargetAtTime(heard.highs ?? OPEN_HZ, now, FOLLOW);
      },
    };
  }
}
