/** The quiet bed and ordered (small to large) cracks share a lossless cut sheet. See sounds/LICENSE.txt. */
export const FIRE_FILE = 'sounds/fire-synced.wav';
export const FIRE_BED = { from: 0.01, to: 3.724285714285714 } as const;
export const FIRE_POPS: readonly (readonly [from: number, seconds: number])[] = Array.from(
  { length: 12 }, (_, i) => [FIRE_BED.to + 0.01 + i * 0.07, 0.06],
);

/** The loop's trim matches the old recording. Banks of wood fill it out as the last embers go quiet. */
export const fireBedGain = (wood: number): number => Math.min(1.14, Math.max(0, wood) ** 0.55) * 1.17;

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
  private last = -1;
  private readonly cracks = new Set<AudioBufferSourceNode>();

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

  crack(strength: number, destination: AudioNode, draw: () => number): void {
    if (!this.buffer || this.context.state !== 'running' || globalThis.document?.hidden || this.cracks.size >= 3) return;
    this.last = nextPop(this.last, strength, draw);
    const [from, seconds] = FIRE_POPS[this.last]!;
    const source = this.context.createBufferSource();
    const gain = this.context.createGain();
    source.buffer = this.buffer;
    source.playbackRate.value = 0.96 + 0.08 * draw();
    gain.gain.value = 0.3 + 0.9 * strength;
    source.connect(gain).connect(destination);
    this.cracks.add(source);
    source.onended = () => {
      this.cracks.delete(source);
      source.disconnect();
      gain.disconnect();
    };
    source.start(this.context.currentTime, from, seconds);
  }

  stopCracks(): void {
    for (const source of this.cracks) {
      source.disconnect();
      source.stop(this.context.currentTime);
    }
    this.cracks.clear();
  }

  private async load(): Promise<void> {
    const answer = await this.fetcher(FIRE_FILE);
    if (!answer.ok) throw new Error(`${FIRE_FILE}: ${answer.status}`);
    this.buffer = await this.context.decodeAudioData(await answer.arrayBuffer());
  }
}

/** Draw from the four cuts around this size, leaving out the last cut. */
export function nextPop(last: number, strength: number, draw: () => number): number {
  const first = Math.round(Math.max(0, Math.min(1, strength)) * (FIRE_POPS.length - 4));
  const excludesLast = last >= first && last < first + 4;
  const index = first + Math.floor(draw() * (excludesLast ? 3 : 4));
  return excludesLast && index >= last ? index + 1 : index;
}

interface Voice {
  bed: AudioBufferSourceNode;
  gain: GainNode;
  pan: StereoPannerNode;
  tone: BiquadFilterNode;
  /** until then it still rises, s of the audio clock */
  rising: number;
}

export class FireSound {
  private voice: Voice | null = null;

  constructor(
    private readonly context: BaseAudioContext,
    private readonly destination: AudioNode,
    private readonly file: FireFile,
    private readonly draw: () => number = Math.random,
    /** What lies under this is cut, Hz: left out, the recording as it is. */
    private readonly rumble?: number,
  ) {}

  /** The fire at a level 0..1 and a pan -1..1; 0 lets it fade and go. `cutoff` (Hz) is where its highs end: behind iron, or far off. */
  set(level: number, pan = 0, cutoff?: number, wood?: number): void {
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
    voice.gain.gain.setTargetAtTime(clamped * FIRE_TOP * (wood === undefined ? 1 : fireBedGain(wood)), now, now < voice.rising ? RISE : GLIDE);
    voice.pan.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), now, GLIDE);
  }

  crack(strength: number): void {
    if (this.voice) this.file.crack(strength, this.voice.gain, this.draw);
  }

  silence(): void {
    this.stop(true);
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
    const voice: Voice = { bed, gain, pan, tone, rising: now + 3 * RISE };
    this.voice = voice;
    return voice;
  }

  private stop(immediate = false): void {
    const { voice } = this;
    if (!voice) return;
    this.voice = null;
    const now = this.context.currentTime;
    if (immediate) voice.gain.disconnect();
    else voice.gain.gain.setTargetAtTime(0, now, FADE);
    voice.bed.stop(immediate ? now : now + STOP_AFTER);
  }
}
