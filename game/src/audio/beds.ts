/**
 * Place and weather beds share the ambience bus. Their loops start once, and only those whose switch is on (steady-on.ts).
 */
import { intoHouse, type SoundId } from './distance';
import { steadyOn } from './steady-on';
import { noiseBuffer } from './synth';
import type { TakePlayer } from './takes';

export type BedId = 'fire' | 'stream' | 'prowl';
/** The beds made here; the fire's is a recording, played by the valley's one fire voice (fire.ts). */
export type MadeBed = Exclude<BedId, 'fire'>;
export const BED_IDS: readonly MadeBed[] = ['stream', 'prowl'];

/** The loudest each bed gets at level 1, under the ambience bus. */
const TOP: Record<MadeBed, number> = { stream: 0.45, prowl: 0.9 };
// The level reaches 95% of a new target in about 1.2 seconds.
const WEATHER_GLIDE = 0.4;
/** The prowl's level under which no wolf is near enough to be heard. */
const PROWL_FLOOR = 0.02;
/** What a house's walls and roof leave of the weather outside: the highs go (Hz), and what is left is quieter. */
export const INDOOR_CUTOFF = 1_300;

/** The share of what happens outside (the bell, the owl, a far howl) heard inside a house. */
export const INDOOR_SHARE = 0.5;

/**
 * The two ways a sound made outside takes to the player, both open outside. In a house `steady` is shut: what lies outside without an end (the stream, the crickets, a fire) is not
 * heard in a room, where it was taken for wind. `calls` is what is loud enough for any wall (the bell, the rain on the roof): it comes through the walls quieter and without its highs.
 */
export class Walls {
  readonly steady: GainNode;
  readonly calls: GainNode;
  private readonly tone: BiquadFilterNode;
  private sheltered = false;

  constructor(private readonly context: BaseAudioContext, private readonly destination: AudioNode) {
    this.steady = context.createGain();
    this.calls = context.createGain();
    this.tone = context.createBiquadFilter();
    this.steady.gain.value = 1;
    this.calls.gain.value = 1;
    this.tone.type = 'lowpass';
    this.tone.frequency.value = context.sampleRate / 2;
    this.steady.connect(destination);
    this.calls.connect(this.tone).connect(destination);
  }

  /** The way of a sound that lasts or has no one place, by its row (distance.ts `inside`). */
  way(id: SoundId): AudioNode {
    const into = intoHouse(id, Infinity);
    return into === 'same' ? this.destination : into ? this.calls : this.steady;
  }

  set(sheltered: boolean): void {
    if (sheltered === this.sheltered) return;
    this.sheltered = sheltered;
    const now = this.context.currentTime;
    this.steady.gain.setTargetAtTime(sheltered ? 0 : 1, now, WEATHER_GLIDE);
    this.calls.gain.setTargetAtTime(sheltered ? INDOOR_SHARE : 1, now, WEATHER_GLIDE);
    this.tone.frequency.setTargetAtTime(sheltered ? INDOOR_CUTOFF : this.context.sampleRate / 2, now, WEATHER_GLIDE);
  }
}

/** The wind is heard only when it is strong (the owner, 25.12): the gust under which the bed is silent, and the day's wind strength (air.ts: 1 is the valley's gust as drawn) from which it starts to be heard and is whole. */
export const WIND_GUST_FLOOR = 0.7;
export const WIND_DAY = { silent: 0.9, whole: 1.2 } as const;

const share = (v: number): number => Math.max(0, Math.min(1, v));

/**
 * The wind bed at a gust 0..1 on a day of this wind strength: its gain and the pitch of its band (Hz). A calm or ordinary day is silent under any
 * gust, and on a strong one only the top of a gust is heard, rising from nothing. Inside a house half the gain, and the band stays low: a gust swells there and never whistles.
 */
export function windBedOf(wind: number, sheltered: boolean, strength: number = WIND_DAY.whole): { gain: number; band: number } {
  const heard = share((wind - WIND_GUST_FLOOR) / (1 - WIND_GUST_FLOOR)) * share((strength - WIND_DAY.silent) / (WIND_DAY.whole - WIND_DAY.silent));
  return sheltered ? { gain: heard * 0.16, band: 260 + heard * 420 } : { gain: heard * 0.32, band: 260 + heard * 940 };
}

export interface BedLevel {
  level: number;
  pan: number;
}

export class BedPlayer {
  private readonly gains = new Map<MadeBed, GainNode>();
  private readonly pans = new Map<MadeBed, StereoPannerNode>();
  private readonly windGain: AudioParam;
  private readonly windBand: AudioParam;
  private windBed = { gain: 0, band: 260 };
  private twigs: ReturnType<typeof setTimeout> | undefined;
  private level: Record<MadeBed, number> = { stream: 0, prowl: 0 };

  /** `place`: where the beds of the place itself go (shut out of a house); the wind knows its own way through a roof. `twig`: what breaks under a wolf that is near, none in a muted game. */
  constructor(
    private readonly context: AudioContext,
    private readonly destination: AudioNode,
    place: (id: 'brook' | 'prowl') => AudioNode = () => destination,
    private readonly twig: () => TakePlayer | undefined = () => undefined,
  ) {
    for (const id of BED_IDS) {
      const gain = context.createGain();
      const pan = context.createStereoPanner();
      gain.gain.value = 0;
      gain.connect(pan).connect(place(id === 'stream' ? 'brook' : id));
      this.gains.set(id, gain);
      this.pans.set(id, pan);
    }
    if (steadyOn('river')) this.buildStream(this.gains.get('stream')!);
    if (steadyOn('wolfBreath')) this.buildProwl(this.gains.get('prowl')!);

    const wind = context.createGain();
    const windBand = context.createBiquadFilter();
    wind.gain.value = 0;
    windBand.type = 'bandpass';
    windBand.frequency.value = 260;
    windBand.Q.value = 0.7;
    windBand.connect(wind).connect(destination);
    if (steadyOn('wind')) this.noise().connect(windBand);
    this.windGain = wind.gain;
    this.windBand = windBand.frequency;
  }

  set(id: MadeBed, level: number, pan = 0): void {
    const clamped = Math.max(0, Math.min(1, level));
    this.level[id] = clamped;
    if (id === 'prowl') this.wolf(clamped >= PROWL_FLOOR);
    const now = this.context.currentTime;
    this.gains.get(id)!.gain.setTargetAtTime(clamped * TOP[id], now, 0.25);
    this.pans.get(id)!.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), now, 0.25);
  }

  levels(): Record<MadeBed, number> {
    return { ...this.level };
  }

  setWind(wind: number, sheltered: boolean, strength?: number): void {
    const now = this.context.currentTime;
    const bed = windBedOf(wind, sheltered, strength);
    // under the floor every gust makes the same silent bed: the glide is asked for only when the bed itself changes
    if (bed.gain !== this.windBed.gain || bed.band !== this.windBed.band) {
      this.windGain.setTargetAtTime(bed.gain, now, WEATHER_GLIDE);
      this.windBand.setTargetAtTime(bed.band, now, WEATHER_GLIDE);
      this.windBed = bed;
    }
  }

  private noise(): AudioBufferSourceNode {
    const source = this.context.createBufferSource();
    source.buffer = noiseBuffer(this.context);
    source.loop = true;
    source.start(this.context.currentTime);
    return source;
  }

  private buildStream(out: AudioNode): void {
    const low = this.context.createBiquadFilter();
    const bubbles = this.context.createBiquadFilter();
    const body = this.context.createGain();
    const sparkle = this.context.createGain();
    low.type = 'bandpass';
    low.frequency.value = 800;
    low.Q.value = 0.5;
    bubbles.type = 'bandpass';
    bubbles.frequency.value = 2_300;
    bubbles.Q.value = 3;
    body.gain.value = 0.55;
    sparkle.gain.value = 0.1;
    for (const [rate, depth, target] of [[0.31, 220, low.frequency], [0.77, 140, low.frequency], [2.3, 0.07, sparkle.gain]] as const) {
      const lfo = this.context.createOscillator();
      const amount = this.context.createGain();
      lfo.frequency.value = rate;
      amount.gain.value = depth;
      lfo.connect(amount).connect(target);
      lfo.start(this.context.currentTime);
    }
    const source = this.noise();
    source.connect(low).connect(body).connect(out);
    source.connect(bubbles).connect(sparkle).connect(out);
  }

  /** A wolf is near, or has gone: while it is, a twig breaks under it now and then. A recording, silent until it has come; its paws make no sound, no recording of one is at hand. */
  private wolf(near: boolean): void {
    if (near === (this.twigs !== undefined)) return;
    clearTimeout(this.twigs);
    this.twigs = undefined;
    if (!near) return;
    this.twig()?.near();
    const wait = (): void => {
      this.twigs = setTimeout(() => {
        if (this.context.state === 'running') this.twig()?.play(this.gains.get('prowl')!);
        wait();
      }, 2_500 + Math.random() * 5_000);
    };
    wait();
  }

  /** A slow breath: dark noise through a low band, swelling and easing about every three seconds. */
  private buildProwl(out: AudioNode): void {
    const band = this.context.createBiquadFilter();
    const breath = this.context.createGain();
    const lfo = this.context.createOscillator();
    const amount = this.context.createGain();
    band.type = 'bandpass';
    band.frequency.value = 340;
    band.Q.value = 2.2;
    breath.gain.value = 0.18;
    lfo.frequency.value = 0.33;
    amount.gain.value = 0.16;
    lfo.connect(amount).connect(breath.gain);
    lfo.start(this.context.currentTime);
    this.noise().connect(band).connect(breath).connect(out);
  }
}
