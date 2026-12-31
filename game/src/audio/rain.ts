/**
 * The rain: three real recordings (the owner's picks of 26.12), a light one, a storm's and a very heavy one, that cross into each other with the strength of the rain that is drawn. One is never the
 * other turned up. A file is asked for when its rain is first due, and never in the first seconds of a game; the browser decodes it off the main thread, and until it has come its rain is silent.
 * A dry sky holds no node, and a recording not due for a while is let go.
 */

/** From light to very heavy: each file at the level it has beside the others, and where on the scale of the drawn rain (rain-scale.ts: 0.65 is an ordinary full rain, 1 the downpour) it is heard alone. */
export const RAINS = [
  { file: 'sounds/rain-light.mp3', at: 0.1 },
  { file: 'sounds/rain-stormy.mp3', at: 0.5 },
  { file: 'sounds/rain-heavy.mp3', at: 0.9 },
] as const;
/** Where the loop lies in each file, s; the file goes on past both ends with the loop's own other end, as the fire's does (fire.ts). */
export const RAIN_LOOP = { from: 0.25, to: 40.25 } as const;
/** The ambience bus (0.5) and the master (0.8) taken back, so the rain is as loud as in the files the owner heard. */
export const RAIN_TOP = 2.5;

/** No file is asked for in the first seconds of the sound, s; after one that would not come, the wait to the next try; and how long a recording is kept after it was last due. */
export const RAIN_FIRST = 8;
const RETRY = 60;
export const RAIN_KEPT = 60;
/** The time constant of the day's own change of level, s. */
const DAY_GLIDE = 0.4;
/** the glide of a level fed every frame (the drops' live intensity): about one frame, so the sound starts and stops with the drops */
export const RAIN_FEED_GLIDE = 0.03;
/** how long a per-frame feed counts as live (s of the audio clock): after it, the 250 ms weather call drives the rain again */
const FEED_FRESH = 0.5;
/** A recording that joins a rain already falling comes in over this long, s. */
const JOIN = 0.7;
/** While a recording is on its way or waits to be let go, a level that stays the same is looked at again this often, s. */
const LOOK = 0.25;
/** A layer nobody hears any more stops after this, s. */
const STOP_AFTER = 4;

/** How much of each recording a rain of this strength has: equal in power all the way, so it swells without a dip, and nothing at 0. */
export function rainMix(level: number): number[] {
  const l = Math.max(0, Math.min(1, level));
  const mix = RAINS.map(() => 0);
  const over = RAINS.findIndex(({ at }) => l < at);
  if (over === 0) mix[0] = l / RAINS[0].at;
  else if (over < 0) mix[RAINS.length - 1] = 1;
  else {
    const [from, to] = [RAINS[over - 1]!.at, RAINS[over]!.at];
    const way = ((l - from) / (to - from)) * (Math.PI / 2);
    mix[over - 1] = Math.cos(way);
    mix[over] = Math.sin(way);
  }
  return mix;
}

interface Layer {
  buffer: AudioBuffer | null;
  askFrom: number;
  /** it came just now and has not been heard yet */
  fresh: boolean;
  /** when it was last due */
  dueAt: number;
  voice: { source: AudioBufferSourceNode; gain: GainNode } | null;
}

export class RainSound {
  private readonly layers: Layer[] = RAINS.map(() => ({ buffer: null, askFrom: RAIN_FIRST, fresh: false, dueAt: -Infinity, voice: null }));
  private fedAt = -Infinity;
  /** until then a recording is coming in, and every layer moves slowly with it */
  private joined = -Infinity;
  private level = 0;
  /** every recording that is due plays at its share and no other is held: the same level again asks for nothing */
  private settled = true;
  private lookAt = -Infinity;

  /** `destination`: the way into a house of what happens outside (beds.ts `Walls`), for the rain is heard through the roof. */
  constructor(
    private readonly context: BaseAudioContext,
    private readonly destination: AudioNode,
    private readonly fetcher: typeof fetch = (input, init) => fetch(input, init),
    private readonly draw: () => number = Math.random,
  ) {}

  cue(level: number, destination: AudioNode, signal: AbortSignal): void {
    rainMix(level).forEach((share, i) => {
      if (!share) return;
      const layer: Layer = { ...this.layers[i]!, voice: null };
      void (layer.buffer ? Promise.resolve(layer.buffer) : this.load(RAINS[i]!.file)).then((buffer) => {
        if (signal.aborted) return;
        this.start(layer, buffer, share, this.context.currentTime, 0.15, destination);
        signal.addEventListener('abort', () => layer.voice?.source.stop(), { once: true });
      }).catch(() => undefined);
    });
  }

  /** The strength of the drops, every frame. */
  feed(level: number): void {
    this.fedAt = this.context.currentTime;
    this.set(level, RAIN_FEED_GLIDE);
  }

  /** How strong the rain is that is heard now, 0..1. */
  get strength(): number {
    return this.level;
  }

  /** The feed ends: the day's strength drives the rain again. */
  endFeed(): void {
    this.fedAt = -Infinity;
  }

  /** The day's strength, a few times a second; while the drops are fed it is their target and not what is heard. */
  day(level: number): void {
    if (this.context.currentTime - this.fedAt >= FEED_FRESH) this.set(level, DAY_GLIDE);
  }

  private set(level: number, glide: number): void {
    const now = this.context.currentTime;
    if (level === this.level && (this.settled || now < this.lookAt)) return;
    this.level = level;
    this.lookAt = now + LOOK;
    const mix = rainMix(level);
    let coming = false;
    this.layers.forEach((layer, i) => {
      if (mix[i]! > 0) {
        layer.dueAt = now;
        if (!layer.buffer) this.ask(layer, RAINS[i]!.file, now);
        else if (layer.fresh) coming = true;
      } else if (now - layer.dueAt > RAIN_KEPT && !layer.voice) layer.buffer = null;
    });
    if (coming) this.joined = now + 3 * JOIN;
    const shares = this.standIn(mix);
    const slow = level > 0 && now < this.joined ? JOIN : glide;
    this.layers.forEach((layer, i) => {
      const share = shares[i]!;
      if (share === 0) this.stop(layer, now, slow);
      else if (!layer.voice) this.start(layer, layer.buffer!, share, now, slow);
      else layer.voice.gain.gain.setTargetAtTime(share * RAIN_TOP, now, slow);
    });
    this.settled = now >= this.joined && this.layers.every((layer, i) => !!layer.voice === !!layer.buffer && !!layer.voice === (mix[i]! > 0));
  }

  /** While a recording that is due has not come, the nearest that is here takes its share, so no falling rain goes silent for a file. */
  private standIn(mix: readonly number[]): number[] {
    const power = mix.map(() => 0);
    mix.forEach((share, i) => {
      if (share === 0) return;
      let to = -1;
      this.layers.forEach((layer, k) => { if (layer.buffer && (to < 0 || Math.abs(k - i) < Math.abs(to - i))) to = k; });
      if (to >= 0) power[to]! += share * share;
    });
    return power.map(Math.sqrt);
  }

  private ask(layer: Layer, file: string, now: number): void {
    if (now < layer.askFrom) return;
    layer.askFrom = Infinity;
    this.load(file).then((buffer) => {
      layer.buffer = buffer;
      layer.fresh = true;
      layer.askFrom = 0;
      // it is heard, or, when its rain ended before it came, let go in its time
      this.settled = false;
      this.lookAt = -Infinity;
    }, () => {
      layer.askFrom = this.context.currentTime + RETRY;
    });
  }

  private async load(file: string): Promise<AudioBuffer> {
    const answer = await this.fetcher(file);
    if (!answer.ok) throw new Error(`${file}: ${answer.status}`);
    return this.context.decodeAudioData(await answer.arrayBuffer());
  }

  private start(layer: Layer, buffer: AudioBuffer, share: number, now: number, glide: number, destination = this.destination): void {
    const source = this.context.createBufferSource();
    const gain = this.context.createGain();
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(share * RAIN_TOP, now, glide);
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = RAIN_LOOP.from;
    source.loopEnd = RAIN_LOOP.to;
    source.connect(gain).connect(destination);
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
    };
    source.start(now, RAIN_LOOP.from + this.draw() * (RAIN_LOOP.to - RAIN_LOOP.from));
    layer.voice = { source, gain };
    layer.fresh = false;
  }

  private stop(layer: Layer, now: number, glide: number): void {
    const { voice } = layer;
    if (!voice) return;
    layer.voice = null;
    layer.dueAt = now;
    voice.gain.gain.setTargetAtTime(0, now, glide);
    voice.source.stop(now + STOP_AFTER);
  }
}
