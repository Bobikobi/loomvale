import { fireVoice, type FireAir, type FireCrack } from '../fire-cracks';
import { FIRE_POP, FIRE_RATE, FIRE_ROAR, FIRE_SNAP, FIRE_TICK, ROAR_PACE } from './fire-cuts';

export const FIRE_FILE = 'sounds/fire-synced.wav';
export const FIRE_VOICES = 12;
/** Two fires, each with a join under way. The cracks have the rest: a cut under 84 ms, at most one in 17 ms, needs five. */
const ROAR_VOICES = 4;
/** The roar is long takes laid one into the next, s: no short piece, so nothing in it beats. */
export const ROAR_TAKE = [4, 7] as const;
export const ROAR_JOIN = 1.5;
const ROAR_AHEAD = 0.5;
/** A take starts at least this far from the two before it, s of the recording. */
const ROAR_APART = 5;
/** Set by the balance of the recording itself: its roar stands 19 dB over its crackle. */
const ROAR_LEVEL = 0.09;
/** The roar follows the flame's heat, the wood and the wind this slowly, s. */
const ROAR_GLIDE = 1;
/** An equal-power fade in straight pieces. */
const FADE = Array.from({ length: 6 }, (_, i) => Math.sin(((i + 1) / 6) * Math.PI / 2));
const CUTS = { tick: FIRE_TICK, snap: FIRE_SNAP, pop: FIRE_POP } as const;
const CUT_LEVEL = { tick: 0.36, snap: 0.62, pop: 0.86 } as const;
export const CALM_FIRE: FireAir = { strength: 1, wind: 0, rain: 0 };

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
const GLIDE = 0.25;
const RISE = 0.7;

interface Take {
  source: AudioBufferSourceNode;
  level: GainNode;
  destination: AudioNode;
  roar: boolean;
  endsAt: number;
}

/** The recording and voice limit for one audio context, shared by every fire. */
export class FireFile {
  buffer: AudioBuffer | null = null;
  private since = 0;
  private heardAt = -Infinity;
  private askFrom = 0;
  private lastCut = -1;
  private lastKind?: FireCrack['kind'];
  private readonly voices = new Set<Take>();
  private readonly roarStarts = [-Infinity, -Infinity];

  constructor(private readonly context: BaseAudioContext, private readonly fetcher: typeof fetch = (input, init) => fetch(input, init)) {}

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

  crack(event: FireCrack, destination: AudioNode, draw: () => number): void {
    if (!this.ready() || this.sounding(false) >= FIRE_VOICES - ROAR_VOICES) return;
    const cuts = CUTS[event.kind];
    const last = this.lastKind === event.kind ? this.lastCut : -1;
    const pick = Math.floor(draw() * (cuts.length - Number(last >= 0)));
    const cut = last >= 0 && pick >= last ? pick + 1 : pick;
    const [from, frames] = cuts[cut]!;
    this.play(destination, this.context.currentTime, from / FIRE_RATE, frames / FIRE_RATE,
      0.96 + 0.08 * draw(), event.gain * CUT_LEVEL[event.kind], false);
    this.lastKind = event.kind;
    this.lastCut = cut;
  }

  /** Lays one long take of the roar from `at`; gives back when the next one joins it. */
  roar(at: number, destination: AudioNode, draw: () => number): number | undefined {
    if (!this.ready() || this.sounding(true) >= ROAR_VOICES) return;
    const [first, frames] = FIRE_ROAR;
    const seconds = ROAR_TAKE[0] + draw() * (ROAR_TAKE[1] - ROAR_TAKE[0]);
    const room = frames / FIRE_RATE / ROAR_PACE - seconds;
    let from = draw() * room;
    for (let i = 0; i < 12 && this.roarStarts.some((start) => Math.abs(start - from) < ROAR_APART); i++) from = draw() * room;
    this.roarStarts.shift();
    this.roarStarts.push(from);
    this.play(destination, at, first / FIRE_RATE + from * ROAR_PACE, seconds * ROAR_PACE, ROAR_PACE, 1, true);
    return at + seconds - ROAR_JOIN;
  }

  stop(destination: AudioNode): void {
    for (const take of this.voices) {
      if (take.destination !== destination) continue;
      this.release(take);
      take.source.stop(this.context.currentTime);
    }
  }

  private sounding(roar: boolean): number {
    let count = 0;
    for (const take of this.voices) if (take.roar === roar) count++;
    return count;
  }

  private ready(): boolean {
    if (!this.buffer || this.context.state !== 'running' || globalThis.document?.hidden) return false;
    const now = this.context.currentTime;
    for (const take of this.voices) if (take.endsAt <= now) this.release(take);
    return true;
  }

  private play(destination: AudioNode, at: number, from: number, duration: number, pitch: number, gain: number, roar: boolean): void {
    const source = this.context.createBufferSource();
    const level = this.context.createGain();
    source.buffer = this.buffer;
    source.playbackRate.value = pitch;
    const seconds = duration / pitch;
    level.gain.value = 0;
    level.gain.setValueAtTime(0, at);
    if (roar) {
      const step = ROAR_JOIN / FADE.length;
      FADE.forEach((share, i) => level.gain.linearRampToValueAtTime(gain * share, at + (i + 1) * step));
      level.gain.setValueAtTime(gain, at + seconds - ROAR_JOIN);
      for (let i = FADE.length - 2; i >= 0; i--) level.gain.linearRampToValueAtTime(gain * FADE[i]!, at + seconds - (i + 1) * step);
    } else {
      level.gain.linearRampToValueAtTime(gain, at + 0.0005);
      level.gain.setValueAtTime(gain, at + seconds - 0.0005);
    }
    level.gain.linearRampToValueAtTime(0, at + seconds);
    source.connect(level).connect(destination);
    const take = { source, level, destination, roar, endsAt: at + seconds };
    this.voices.add(take);
    source.onended = () => this.release(take);
    source.start(at, from, duration);
  }

  private release(take: Take): void {
    this.voices.delete(take);
    take.source.onended = null;
    take.source.disconnect();
    take.level.disconnect();
  }

  private async load(): Promise<void> {
    const answer = await this.fetcher(FIRE_FILE);
    if (!answer.ok) throw new Error(`${FIRE_FILE}: ${answer.status}`);
    this.buffer = await this.context.decodeAudioData(await answer.arrayBuffer());
  }
}

interface Voice {
  gain: GainNode;
  roar: GainNode;
  pan: StereoPannerNode;
  tone: BiquadFilterNode;
  filters: BiquadFilterNode[];
  rising: number;
}

export class FireSound {
  private voice: Voice | null = null;
  private nextRoar = 0;
  private id?: string;

  constructor(
    private readonly context: BaseAudioContext,
    private readonly destination: AudioNode,
    private readonly file: FireFile,
    private readonly draw: () => number = Math.random,
    private readonly rumble?: number,
  ) {}

  /** Refresh while heard. The roar's next take is laid half a second before it joins. */
  set(level: number, pan = 0, cutoff?: number, air = CALM_FIRE, id?: string): void {
    if (id !== this.id) {
      this.silence();
      this.id = id;
    }
    if (level <= 0 || air.stage === 'out' || air.strength <= 0 || this.context.state !== 'running' || globalThis.document?.hidden) {
      this.silence();
      return;
    }
    if (!this.file.buffer) {
      this.file.near();
      return;
    }
    const now = this.context.currentTime;
    const voice = this.voice ?? this.start(now, cutoff);
    voice.tone.frequency.setTargetAtTime(cutoff ?? this.context.sampleRate / 2, now, GLIDE);
    voice.gain.gain.setTargetAtTime(Math.min(1, level) * FIRE_TOP, now, now < voice.rising ? RISE : GLIDE);
    voice.pan.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), now, GLIDE);

    voice.roar.gain.setTargetAtTime(Math.min(1, level) * FIRE_TOP * fireVoice(air).breath * ROAR_LEVEL, now, ROAR_GLIDE);
    if (this.nextRoar <= now + ROAR_AHEAD) {
      this.nextRoar = this.file.roar(Math.max(now, this.nextRoar), voice.roar, this.draw) ?? this.nextRoar;
    }
  }

  crack(event: FireCrack): void {
    if (this.voice) this.file.crack(event, this.voice.gain, this.draw);
  }

  silence(): void {
    const { voice } = this;
    if (!voice) return;
    this.voice = null;
    this.nextRoar = 0;
    this.file.stop(voice.gain);
    this.file.stop(voice.roar);
    voice.roar.disconnect();
    voice.gain.disconnect();
    for (const filter of voice.filters) filter.disconnect();
    voice.pan.disconnect();
  }

  private start(now: number, cutoff?: number): Voice {
    const gain = this.context.createGain();
    const pan = this.context.createStereoPanner();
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
    // the roar has a level of its own, slower than the cracks': it goes by the flame's heat, not by its flicker
    const roar = this.context.createGain();
    roar.gain.value = 0;
    roar.connect(filters[0]!);
    let end: AudioNode = gain;
    for (const node of filters) end = end.connect(node);
    end.connect(pan).connect(this.destination);
    const voice = { gain, roar, pan, tone, filters, rising: now + 3 * RISE };
    this.voice = voice;
    return voice;
  }
}
