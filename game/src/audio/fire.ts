/**
 * A burning fire: one real recording (game/public/sounds/fire.mp3, the owner's pick of 26.12), its calm stretch looped, and over it single snaps cut from the same recording, seldom and
 * at random. The file is asked for only once a fire has been heard for a while, so it never falls into the first seconds of a game; the browser decodes it off the main thread, and until
 * then a fire is silent. A silent fire holds no node and no timer.
 */

/** An mp3: every browser decodes it, where an older Safari has no ogg. */
export const FIRE_FILE = 'sounds/fire.mp3';
/** Where the loop lies in the file, s; the file goes on past both ends with the loop's own other end, so the join is the recording itself, wherever a decoder lays the file's start. */
export const FIRE_BED = { from: 0.25, to: 32.25 } as const;
/** The snaps after it: where each starts and how long it is, s. */
export const FIRE_POPS: readonly (readonly [from: number, seconds: number])[] = [
  [33, 0.4], [33.5, 0.4], [34, 0.4], [34.5, 0.4], [35, 0.4], [35.5, 0.4], [36, 0.4], [36.5, 0.4], [37, 0.4], [37.5, 0.4],
];

/** The level beside a fire: the ambience bus (0.5) and the master (0.8) taken back, so a fire is as loud as in the file the owner heard. */
export const FIRE_TOP = 2.5;
/**
 * Inside a room the recording loses its rumble under this, Hz: nineteen twentieths of what it is between two crackles, and in a quiet room the ear takes it for noise (the owner, 26.12).
 * Two filters in a row, 4 dB quieter between the crackles than one. OPEN, for the owner's ear. In the open the fire keeps its rumble, approved as it is.
 */
export const ROOM_RUMBLE = 180;
const RUMBLE_CUTS = 2;
/** Each filter's edge, dB: flat, for the browser's own (1) lifts what lies just over the cut, and the small crackles came out up to 3 dB louder. */
const RUMBLE_EDGE = -3;
/** The snaps against the bed's own (they lie in the file at its level); OPEN, for the owner's ear. */
export const POP_GAIN = 2;
/** The silence between two snaps, s, and how far a snap's level (a share) and side wander. */
export const POP_GAP = [6, 25] as const;
const POP_LEVEL = 0.3;
const POP_SIDE = 0.25;

/** A fire is heard this long before its file is asked for, s; after a file that would not come, the wait to the next try. */
export const FIRE_WAIT = 8;
const RETRY = 60;
/** A fire not heard for this long is a new one, and its wait starts again, s. */
const HEARD_GAP = 2;
/** The time constant of a level change, of a fire that starts to sound, and of the fade to silence; when the sources stop after that fade, s. */
const GLIDE = 0.25;
const RISE = 0.7;
const FADE = 0.08;
const STOP_AFTER = 0.6;

/** The recording for one audio context, shared by every fire. */
export class FireFile {
  buffer: AudioBuffer | null = null;
  private since = 0;
  private heardAt = -Infinity;
  private askFrom = 0;

  constructor(private readonly context: BaseAudioContext, private readonly fetcher: typeof fetch = (input, init) => fetch(input, init)) {}

  /** A fire is within hearing now: asks for the file when it is time. */
  near(): void {
    const now = this.context.currentTime;
    if (now - this.heardAt > HEARD_GAP) this.since = now;
    this.heardAt = now;
    if (now < this.askFrom || now - this.since < FIRE_WAIT) return;
    this.askFrom = Infinity;
    this.load().catch(() => {
      this.askFrom = this.context.currentTime + RETRY;
    });
  }

  private async load(): Promise<void> {
    const answer = await this.fetcher(FIRE_FILE);
    if (!answer.ok) throw new Error(`${FIRE_FILE}: ${answer.status}`);
    this.buffer = await this.context.decodeAudioData(await answer.arrayBuffer());
  }
}

/** The snap after `last`: any but the same one again. */
export function nextPop(last: number, draw: () => number): number {
  const count = FIRE_POPS.length;
  if (last < 0) return Math.min(count - 1, Math.floor(draw() * count));
  return (last + 1 + Math.min(count - 2, Math.floor(draw() * (count - 1)))) % count;
}

interface Voice {
  bed: AudioBufferSourceNode;
  gain: GainNode;
  pan: StereoPannerNode;
  tone: BiquadFilterNode;
  timer: ReturnType<typeof setTimeout> | undefined;
  /** until then it still rises, s of the audio clock */
  rising: number;
}

export class FireSound {
  private voice: Voice | null = null;
  private last = -1;

  constructor(
    private readonly context: BaseAudioContext,
    private readonly destination: AudioNode,
    private readonly file: FireFile,
    private readonly draw: () => number = Math.random,
    /** What lies under this is cut, Hz: left out, the recording as it is. */
    private readonly rumble?: number,
  ) {}

  /** The fire at a level 0..1 and a pan -1..1; 0 lets it fade and go. `cutoff` (Hz) is where its highs end: behind iron, or far off. */
  set(level: number, pan = 0, cutoff?: number): void {
    const clamped = Math.max(0, Math.min(1, level));
    if (clamped === 0) {
      this.stop();
      return;
    }
    const { buffer } = this.file;
    if (!buffer) {
      this.file.near();
      return;
    }
    const now = this.context.currentTime;
    const voice = this.voice ?? this.start(buffer, now, cutoff);
    voice.tone.frequency.setTargetAtTime(cutoff ?? this.context.sampleRate / 2, now, GLIDE);
    voice.gain.gain.setTargetAtTime(clamped * FIRE_TOP, now, now < voice.rising ? RISE : GLIDE);
    voice.pan.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), now, GLIDE);
  }

  private start(buffer: AudioBuffer, now: number, cutoff?: number): Voice {
    const gain = this.context.createGain();
    const pan = this.context.createStereoPanner();
    const bed = this.context.createBufferSource();
    gain.gain.value = 0;
    const filters: BiquadFilterNode[] = [];
    if (this.rumble !== undefined) for (let i = 0; i < RUMBLE_CUTS; i += 1) {
      const cut = this.context.createBiquadFilter();
      cut.type = 'highpass';
      cut.frequency.value = this.rumble;
      cut.Q.value = RUMBLE_EDGE;
      filters.push(cut);
    }
    const tone = this.context.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = cutoff ?? this.context.sampleRate / 2;
    filters.push(tone);
    let end: AudioNode = gain;
    for (const node of filters) end = end.connect(node);
    end.connect(pan).connect(this.destination);
    bed.buffer = buffer;
    bed.loop = true;
    bed.loopStart = FIRE_BED.from;
    bed.loopEnd = FIRE_BED.to;
    bed.connect(gain);
    bed.onended = () => {
      bed.disconnect();
      gain.disconnect();
      for (const node of filters) node.disconnect();
      pan.disconnect();
    };
    bed.start(now, FIRE_BED.from + this.draw() * (FIRE_BED.to - FIRE_BED.from));
    const voice: Voice = { bed, gain, pan, tone, timer: undefined, rising: now + 3 * RISE };
    this.voice = voice;
    this.wait(voice);
    return voice;
  }

  private wait(voice: Voice): void {
    voice.timer = setTimeout(() => {
      // a hidden page's clock stands still: a snap started in it would sound on the return
      if (this.context.state === 'running') this.pop(voice);
      this.wait(voice);
    }, (POP_GAP[0] + this.draw() * (POP_GAP[1] - POP_GAP[0])) * 1_000);
  }

  private pop(voice: Voice): void {
    this.last = nextPop(this.last, this.draw);
    const [from, seconds] = FIRE_POPS[this.last]!;
    const source = this.context.createBufferSource();
    const level = this.context.createGain();
    const side = this.context.createStereoPanner();
    source.buffer = voice.bed.buffer;
    level.gain.value = POP_GAIN * (1 - POP_LEVEL + 2 * POP_LEVEL * this.draw());
    side.pan.value = (this.draw() * 2 - 1) * POP_SIDE;
    source.connect(level).connect(side).connect(voice.gain);
    source.onended = () => {
      source.disconnect();
      level.disconnect();
      side.disconnect();
    };
    source.start(this.context.currentTime, from, seconds);
  }

  private stop(): void {
    const { voice } = this;
    if (!voice) return;
    this.voice = null;
    clearTimeout(voice.timer);
    const now = this.context.currentTime;
    voice.gain.gain.setTargetAtTime(0, now, FADE);
    voice.bed.stop(now + STOP_AFTER);
  }
}
