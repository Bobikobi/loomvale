/**
 * The rain's hiss on a burning fire (the fire itself is a recording: fire.ts), rendered once per audio context and looped while it is heard. It holds nothing while silent: a level above 0
 * starts it, and a level of 0 fades it, stops its sources on the audio clock and lets go of every node as they end. It plays into the ambience bus, so the mute and the volume cover it.
 */

/** The time constant of a level change, in seconds, as the position beds glide. */
const GLIDE = 0.25;
/** The fade to silence, and when the sources stop after it (seven fade constants: nothing left to hear). */
const FADE = 0.08;
const STOP_AFTER = 0.6;

/** A fixed-seed generator: the hiss is the same every time it is rendered. */
function rng(seed: number): () => number {
  let x = seed >>> 0;
  return () => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    return x / 4294967296;
  };
}

/** The rain's hiss on a fire: a soft bright noise with no pops, two loops that never line up; rendered once per context. */
const HISS_LOOPS = [{ seconds: 2.3, seed: 0x7a1d }, { seconds: 3.1, seed: 0x3c95 }] as const;
const hissRendered = new WeakMap<BaseAudioContext, AudioBuffer[]>();

function renderHiss(context: BaseAudioContext, seconds: number, seed: number): AudioBuffer {
  const rate = context.sampleRate;
  const length = Math.round(seconds * rate);
  const join = Math.round(0.05 * rate);
  const rand = rng(seed);
  const raw = new Float32Array(length + join);
  let last = 0;
  for (let i = 0; i < raw.length; i++) {
    const white = rand() * 2 - 1;
    raw[i] = (white - last) * 0.35; // a first difference: the low end out, a hiss and not a rumble
    last = white;
  }
  const buffer = context.createBuffer(1, length, rate);
  const out = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) out[i] = i < join ? raw[i]! * (i / join) + raw[length + i]! * (1 - i / join) : raw[i]!;
  return buffer;
}

export function hissBuffers(context: BaseAudioContext): AudioBuffer[] {
  let buffers = hissRendered.get(context);
  if (!buffers) {
    buffers = HISS_LOOPS.map((l) => renderHiss(context, l.seconds, l.seed));
    hissRendered.set(context, buffers);
  }
  return buffers;
}

interface Voice {
  sources: AudioBufferSourceNode[];
  gain: GainNode;
  pan: StereoPannerNode;
}

export class RainHiss {
  private voice: Voice | null = null;

  /** `buffers`: the loops it plays; `top`: its gain at level 1, under the ambience bus. */
  constructor(
    private readonly context: BaseAudioContext,
    private readonly destination: AudioNode,
    private readonly buffers: (context: BaseAudioContext) => AudioBuffer[],
    private readonly top: number,
  ) {}

  /**
   * The hiss at a level 0..1 and a pan -1..1: above 0 it starts if silent and glides there; 0 lets it fade and go.
   */
  set(level: number, pan = 0): void {
    const clamped = Math.max(0, Math.min(1, level));
    if (clamped === 0) {
      this.stop();
      return;
    }
    const now = this.context.currentTime;
    const voice = this.voice ?? this.start(now);
    voice.gain.gain.setTargetAtTime(clamped * this.top, now, GLIDE);
    voice.pan.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), now, GLIDE);
  }

  private start(now: number): Voice {
    const gain = this.context.createGain();
    const pan = this.context.createStereoPanner();
    gain.gain.value = 0;
    gain.connect(pan).connect(this.destination);
    let left = 0;
    const sources = this.buffers(this.context).map((buffer) => {
      const source = this.context.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.connect(gain);
      // each source lets go of itself as it ends, and the last one of the gain and the pan
      source.onended = () => {
        source.disconnect();
        left -= 1;
        if (left > 0) return;
        gain.disconnect();
        pan.disconnect();
      };
      source.start(now, Math.random() * buffer.duration);
      left += 1;
      return source;
    });
    this.voice = { sources, gain, pan };
    return this.voice;
  }

  /** A quick fade, then the sources stop on the audio clock (no timer) and let go of their nodes as they end. */
  private stop(): void {
    const voice = this.voice;
    if (!voice) return;
    this.voice = null;
    const now = this.context.currentTime;
    voice.gain.gain.setTargetAtTime(0, now, FADE);
    for (const source of voice.sources) source.stop(now + STOP_AFTER);
  }
}
