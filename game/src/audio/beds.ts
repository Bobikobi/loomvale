/**
 * Place and weather beds share the ambience bus. Their loops start once.
 */
import { noiseBuffer, wavePeriodic } from './synth';

export type BedId = 'fire' | 'stream' | 'dread' | 'prowl';
export const BED_IDS: readonly BedId[] = ['fire', 'stream', 'dread', 'prowl'];

/** The loudest each bed gets at level 1, under the ambience bus. */
const TOP: Record<BedId, number> = { fire: 0.9, stream: 0.45, dread: 0.8, prowl: 0.9 };
// The level reaches 95% of a new target in about 1.2 seconds.
const WEATHER_GLIDE = 0.4;
/** the glide of a rain level fed every frame (painted rain's live intensity): about one frame, so the sound starts and stops with the drops */
export const RAIN_FEED_GLIDE = 0.03;
/** how long a per-frame feed counts as live (s of the audio clock): after it, the 250 ms weather call drives the rain again */
const FEED_FRESH = 0.5;

/** What a house's walls and roof leave of the weather outside: the highs go (Hz), and what is left is quieter. */
export const INDOOR_CUTOFF = 1_300;
/** The share of the thunder heard inside a house. */
export const INDOOR_THUNDER = 0.4;

/** The share of what happens outside (the bell, the owl, a far howl) heard inside a house. */
export const INDOOR_SHARE = 0.5;

/**
 * The two ways a sound made outside takes to the player, both open outside. In a house `steady` is shut: what lies outside without an end (the stream, the crickets, a fire) is not
 * heard in a room, where it was taken for wind. `calls` is what happens outside (the bell, the owl): it comes through the walls quieter and without its highs.
 */
export class Walls {
  readonly steady: GainNode;
  readonly calls: GainNode;
  private readonly tone: BiquadFilterNode;
  private sheltered = false;

  constructor(private readonly context: BaseAudioContext, destination: AudioNode) {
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

/** The rain bed's gain at a rain level 0..1 (the live intensity of the drops, or the day's level when nothing is fed): zero at zero, rising with it, half of it sheltered. */
export function rainGainOf(level: number, sheltered: boolean): number {
  return Math.max(0, Math.min(1, level)) * (sheltered ? 0.17 : 0.34);
}

export interface BedLevel {
  level: number;
  pan: number;
}

export class BedPlayer {
  private readonly gains = new Map<BedId, GainNode>();
  private readonly pans = new Map<BedId, StereoPannerNode>();
  private readonly rainGain: AudioParam;
  private readonly rainCutoff: AudioParam;
  private readonly dripGain: AudioParam;
  private readonly windGain: AudioParam;
  private readonly windBand: AudioParam;
  private rainLevel = 0;
  private fedAt = -1;
  private windBed = { gain: 0, band: 260 };
  private sheltered = false;
  private nextDrip = 0;
  private pops: ReturnType<typeof setTimeout> | null = null;
  private prowls: ReturnType<typeof setTimeout> | null = null;
  private level: Record<BedId, number> = { fire: 0, stream: 0, dread: 0, prowl: 0 };

  /** `place`: where the beds of the place itself go (shut out of a house); the rain and the wind know their own way through a roof. */
  constructor(
    private readonly context: AudioContext,
    private readonly destination: AudioNode,
    place: AudioNode = destination,
  ) {
    for (const id of BED_IDS) {
      const gain = context.createGain();
      const pan = context.createStereoPanner();
      gain.gain.value = 0;
      gain.connect(pan).connect(place);
      this.gains.set(id, gain);
      this.pans.set(id, pan);
    }
    this.buildFire(this.gains.get('fire')!);
    this.buildStream(this.gains.get('stream')!);
    this.buildDread(this.gains.get('dread')!);
    this.buildProwl(this.gains.get('prowl')!);

    const rain = context.createGain();
    const rainCutoff = context.createBiquadFilter();
    const rainBody = context.createBiquadFilter();
    const dripBand = context.createBiquadFilter();
    const drip = context.createGain();
    rain.gain.value = 0;
    drip.gain.value = 0;
    rainBody.type = 'highpass';
    rainBody.frequency.value = 450;
    rainCutoff.type = 'lowpass';
    rainCutoff.frequency.value = 3_800;
    dripBand.type = 'bandpass';
    dripBand.frequency.value = 2_000;
    dripBand.Q.value = 3;
    const drops = this.noise();
    drops.connect(rainBody).connect(rainCutoff);
    drops.connect(dripBand).connect(drip).connect(rainCutoff);
    rainCutoff.connect(rain).connect(destination);
    this.rainGain = rain.gain;
    this.rainCutoff = rainCutoff.frequency;
    this.dripGain = drip.gain;

    const wind = context.createGain();
    const windBand = context.createBiquadFilter();
    wind.gain.value = 0;
    windBand.type = 'bandpass';
    windBand.frequency.value = 260;
    windBand.Q.value = 0.7;
    this.noise().connect(windBand).connect(wind).connect(destination);
    this.windGain = wind.gain;
    this.windBand = windBand.frequency;

    this.schedulePop();
    this.scheduleProwl();
  }

  set(id: BedId, level: number, pan = 0): void {
    const clamped = Math.max(0, Math.min(1, level));
    this.level[id] = clamped;
    const now = this.context.currentTime;
    this.gains.get(id)!.gain.setTargetAtTime(clamped * TOP[id], now, 0.25);
    this.pans.get(id)!.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), now, 0.25);
  }

  levels(): Record<BedId, number> {
    return { ...this.level };
  }

  /** The feed from the drops ends: the day's level drives the gain again from the next weather call. */
  endRain(): void {
    this.fedAt = -1;
  }

  /** The rain's level from the drops, every frame: the gain follows it with about a frame's glide, so the sound and the drops start and stop together. */
  setRain(rain: number, sheltered: boolean): void {
    const now = this.context.currentTime;
    this.fedAt = now;
    this.applyRain(rain, sheltered, RAIN_FEED_GLIDE, now);
  }

  private applyRain(rain: number, sheltered: boolean, glide: number, now: number): void {
    if (rain !== this.rainLevel || sheltered !== this.sheltered) {
      this.rainGain.setTargetAtTime(rainGainOf(rain, sheltered), now, glide);
      // the cutoff is the roof's alone: the level's own change, every frame while the drops ease, leaves it
      if (sheltered !== this.sheltered) this.rainCutoff.setTargetAtTime(sheltered ? INDOOR_CUTOFF : 3_800, now, WEATHER_GLIDE);
      this.rainLevel = rain;
      this.sheltered = sheltered;
    }
  }

  setWeather(rain: number, wind: number, sheltered: boolean, strength?: number): void {
    const now = this.context.currentTime;
    // a rain level fed this half second is the live one: the 250 ms call passes the day's level, which must not pull the gain back
    const fed = this.fedAt >= 0 && now - this.fedAt < FEED_FRESH;
    if (!fed) this.applyRain(rain, sheltered, WEATHER_GLIDE, now);
    else if (sheltered !== this.sheltered) this.applyRain(this.rainLevel, sheltered, RAIN_FEED_GLIDE, now);
    const bed = windBedOf(wind, sheltered, strength);
    // under the floor every gust makes the same silent bed: the glide is asked for only when the bed itself changes
    if (bed.gain !== this.windBed.gain || bed.band !== this.windBed.band) {
      this.windGain.setTargetAtTime(bed.gain, now, WEATHER_GLIDE);
      this.windBand.setTargetAtTime(bed.band, now, WEATHER_GLIDE);
      this.windBed = bed;
    }
    // Briefly open the drip band on the rain loop.
    if (rain === 0) this.nextDrip = 0;
    else if (now >= this.nextDrip) {
      if (this.nextDrip > 0) {
        const at = now + 0.01;
        this.dripGain.setValueAtTime(0, at);
        this.dripGain.linearRampToValueAtTime(0.65, at + 0.004);
        this.dripGain.exponentialRampToValueAtTime(0.0001, at + 0.05);
        this.dripGain.setValueAtTime(0, at + 0.051);
      }
      this.nextDrip = now + 0.65 + Math.random() * 1.4;
    }
  }

  private noise(): AudioBufferSourceNode {
    const source = this.context.createBufferSource();
    source.buffer = noiseBuffer(this.context);
    source.loop = true;
    source.start(this.context.currentTime);
    return source;
  }

  /** A low hush under the pops, which `schedulePop` throws in at random. */
  private buildFire(out: AudioNode): void {
    const filter = this.context.createBiquadFilter();
    const hush = this.context.createGain();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    hush.gain.value = 0.22;
    this.noise().connect(filter).connect(hush).connect(out);
  }

  private schedulePop(): void {
    const next = (): void => {
      this.pops = setTimeout(next, 40 + Math.random() * 220);
      if (this.context.state !== 'running' || this.level.fire < 0.02) return;
      const at = this.context.currentTime + 0.01;
      const length = 0.012 + Math.random() * 0.03;
      const filter = this.context.createBiquadFilter();
      const envelope = this.context.createGain();
      const source = this.context.createBufferSource();
      filter.type = 'bandpass';
      filter.frequency.value = 1_400 + Math.random() * 3_200;
      filter.Q.value = 1.2;
      envelope.gain.setValueAtTime(0.25 + Math.random() * 0.55, at);
      envelope.gain.exponentialRampToValueAtTime(0.0001, at + length);
      source.buffer = noiseBuffer(this.context);
      source.connect(filter).connect(envelope).connect(this.gains.get('fire')!);
      source.start(at, Math.random() * 0.8);
      source.stop(at + length);
    };
    next();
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

  /** Two sub-bass pitches a hair apart beat slowly, with a breath of dark noise over them. */
  private buildDread(out: AudioNode): void {
    const low = this.context.createBiquadFilter();
    const drone = this.context.createGain();
    low.type = 'lowpass';
    low.frequency.value = 180;
    drone.gain.value = 0.5;
    for (const frequency of [41.2, 43.4]) {
      const oscillator = this.context.createOscillator();
      oscillator.setPeriodicWave(wavePeriodic(this.context));
      oscillator.frequency.value = frequency;
      oscillator.connect(low);
      oscillator.start(this.context.currentTime);
    }
    low.connect(drone).connect(out);
    const breath = this.context.createBiquadFilter();
    const air = this.context.createGain();
    const lfo = this.context.createOscillator();
    const amount = this.context.createGain();
    breath.type = 'bandpass';
    breath.frequency.value = 260;
    breath.Q.value = 1.4;
    air.gain.value = 0.12;
    lfo.frequency.value = 0.13;
    amount.gain.value = 0.1;
    lfo.connect(amount).connect(air.gain);
    lfo.start(this.context.currentTime);
    this.noise().connect(breath).connect(air).connect(out);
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

  /** Now and then over the breath: a twig snapping (a bright tick) or a pad on the ground (a soft low knock). */
  private scheduleProwl(): void {
    const next = (): void => {
      this.prowls = setTimeout(next, 700 + Math.random() * 1_600);
      if (this.context.state !== 'running' || this.level.prowl < 0.02) return;
      const at = this.context.currentTime + 0.01;
      const twig = Math.random() < 0.3;
      const length = twig ? 0.025 : 0.09;
      const filter = this.context.createBiquadFilter();
      const envelope = this.context.createGain();
      const source = this.context.createBufferSource();
      filter.type = twig ? 'highpass' : 'lowpass';
      filter.frequency.value = twig ? 2_400 : 220;
      envelope.gain.setValueAtTime(twig ? 0.5 : 0.8, at);
      envelope.gain.exponentialRampToValueAtTime(0.0001, at + length);
      source.buffer = noiseBuffer(this.context);
      source.connect(filter).connect(envelope).connect(this.gains.get('prowl')!);
      source.start(at, Math.random() * 0.8);
      source.stop(at + length);
    };
    next();
  }

  dispose(): void {
    if (this.pops) clearTimeout(this.pops);
    this.pops = null;
    if (this.prowls) clearTimeout(this.prowls);
    this.prowls = null;
  }
}
