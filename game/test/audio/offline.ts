/**
 * A small Web Audio renderer for tests: it runs the game's own sound code and gives back the samples a player would hear, with no browser. It covers the nodes that code makes;
 * the compressor passes its input through (every level asked about here is far under its threshold). The clock is the caller's: `tick` moves the timers one block.
 */
const BLOCK = 128;

interface Out { left: Float32Array; right: Float32Array; channels: 1 | 2; silent: boolean }

type Move = { kind: 'set' | 'linear' | 'exponential' | 'target'; value: number; time: number; constant: number };

class Param {
  readonly inputs: Node[] = [];
  private moves: Move[] = [];
  private base: Move;
  constructor(private readonly context: Offline, initial: number) {
    this.base = { kind: 'set', value: initial, time: 0, constant: 0 };
  }

  get value(): number { return this.at(this.context.currentTime); }
  set value(v: number) { this.base = { kind: 'set', value: v, time: this.context.currentTime, constant: 0 }; }

  setValueAtTime(value: number, time: number): this { return this.add({ kind: 'set', value, time, constant: 0 }); }
  linearRampToValueAtTime(value: number, time: number): this { return this.add({ kind: 'linear', value, time, constant: 0 }); }
  exponentialRampToValueAtTime(value: number, time: number): this { return this.add({ kind: 'exponential', value, time, constant: 0 }); }
  setTargetAtTime(value: number, time: number, constant: number): this { return this.add({ kind: 'target', value, time, constant }); }
  cancelScheduledValues(time: number): this { this.moves = this.moves.filter((m) => m.time < time); return this; }

  private add(move: Move): this {
    // a ramp with nothing before it starts where the value stands now
    if (this.moves.length === 0 && this.base.kind === 'set') this.base = { ...this.base, time: Math.max(this.base.time, this.context.currentTime) };
    let i = this.moves.length;
    while (i > 0 && this.moves[i - 1]!.time > move.time) i -= 1;
    this.moves.splice(i, 0, { ...move, time: Math.max(move.time, 0) });
    return this;
  }

  private held(time: number): number {
    const b = this.base;
    return b.kind === 'target' ? b.value + (b.constant - b.value) * Math.exp(-(time - b.time) / this.glide) : b.value;
  }

  private glide = 1;

  /** The value at a time that never goes back; what is past is folded into the base. */
  at(time: number): number {
    for (let next = this.moves[0]; next && next.time <= time; next = this.moves[0]) {
      this.moves.shift();
      if (next.kind === 'target') {
        const from = this.held(next.time);
        this.glide = Math.max(1e-6, next.constant);
        this.base = { kind: 'target', value: next.value, time: next.time, constant: from };
      } else this.base = { kind: 'set', value: next.value, time: next.time, constant: 0 };
    }
    const next = this.moves[0];
    if (next && (next.kind === 'linear' || next.kind === 'exponential') && next.time > this.base.time) {
      const share = Math.max(0, (time - this.base.time) / (next.time - this.base.time));
      const from = this.held(this.base.time);
      return next.kind === 'linear' ? from + (next.value - from) * share : from * (next.value / from) ** share;
    }
    return this.held(time);
  }

  /** One block of values, with what is connected to the parameter added. */
  block(out: Float32Array): Float32Array {
    const { sampleRate, frame } = this.context;
    if (this.moves.length === 0 && this.base.kind === 'set') out.fill(this.base.value);
    else for (let i = 0; i < BLOCK; i += 1) out[i] = this.at((frame + i) / sampleRate);
    for (const node of this.inputs) {
      const from = node.pull();
      if (!from.silent) for (let i = 0; i < BLOCK; i += 1) out[i]! += from.left[i]!;
    }
    return out;
  }
}

class Node {
  readonly inputs: Node[] = [];
  private readonly targets: (Node | Param)[] = [];
  protected readonly out: Out = { left: new Float32Array(BLOCK), right: new Float32Array(BLOCK), channels: 1, silent: true };
  private readonly mixed: Out = { left: new Float32Array(BLOCK), right: new Float32Array(BLOCK), channels: 1, silent: true };
  private done = -1;

  constructor(readonly context: Offline) {}

  connect<T extends Node | Param>(to: T): T {
    if (!to.inputs.includes(this)) { to.inputs.push(this); this.targets.push(to); }
    return to;
  }

  disconnect(): void {
    for (const to of this.targets) to.inputs.splice(to.inputs.indexOf(this), 1);
    this.targets.length = 0;
  }

  pull(): Out {
    if (this.done !== this.context.frame) {
      this.done = this.context.frame;
      this.process();
    }
    return this.out;
  }

  protected mix(): Out {
    const m = this.mixed;
    m.left.fill(0); m.right.fill(0); m.silent = true; m.channels = 1;
    for (const node of [...this.inputs]) {
      const from = node.pull();
      if (from.silent) continue;
      m.silent = false;
      if (from.channels === 2) m.channels = 2;
      for (let i = 0; i < BLOCK; i += 1) { m.left[i]! += from.left[i]!; m.right[i]! += from.right[i]!; }
    }
    return m;
  }

  /** By default what comes in goes out. */
  protected process(): void {
    const from = this.mix();
    this.out.left.set(from.left); this.out.right.set(from.right);
    this.out.channels = from.channels; this.out.silent = from.silent;
  }

  protected quiet(): void { this.out.left.fill(0); this.out.right.fill(0); this.out.silent = true; }
}

class Gain extends Node {
  readonly gain = new Param(this.context, 1);
  private readonly values = new Float32Array(BLOCK);
  protected override process(): void {
    const from = this.mix();
    const g = this.gain.block(this.values);
    if (from.silent) { this.quiet(); return; }
    const { out } = this;
    out.silent = false; out.channels = from.channels;
    for (let i = 0; i < BLOCK; i += 1) { out.left[i] = from.left[i]! * g[i]!; out.right[i] = from.right[i]! * g[i]!; }
  }
}

class Panner extends Node {
  readonly pan = new Param(this.context, 0);
  private readonly values = new Float32Array(BLOCK);
  protected override process(): void {
    const from = this.mix();
    const p = this.pan.block(this.values);
    if (from.silent) { this.quiet(); return; }
    const { out } = this;
    out.silent = false; out.channels = 2;
    for (let i = 0; i < BLOCK; i += 1) {
      const pan = Math.max(-1, Math.min(1, p[i]!));
      const l = from.left[i]!;
      const r = from.right[i]!;
      const angle = ((from.channels === 1 ? (pan + 1) / 2 : pan <= 0 ? pan + 1 : pan) * Math.PI) / 2;
      const [c, s] = [Math.cos(angle), Math.sin(angle)];
      if (from.channels === 1) { out.left[i] = l * c; out.right[i] = l * s; }
      else if (pan <= 0) { out.left[i] = l + r * c; out.right[i] = r * s; }
      else { out.left[i] = l * c; out.right[i] = r + l * s; }
    }
  }
}

class Filter extends Node {
  type: 'lowpass' | 'highpass' | 'bandpass' | 'highshelf' = 'lowpass';
  readonly frequency = new Param(this.context, 350);
  readonly Q = new Param(this.context, 1);
  readonly detune = new Param(this.context, 0);
  readonly gain = new Param(this.context, 0);
  private readonly values = new Float32Array(BLOCK);
  private readonly state = [new Float64Array(4), new Float64Array(4)] as const;
  protected override process(): void {
    const from = this.mix();
    const f = this.frequency.block(this.values)[0]!;
    if (from.silent) { this.quiet(); return; }
    const nyquist = this.context.sampleRate / 2;
    const { out } = this;
    out.silent = false; out.channels = from.channels;
    if (this.type === 'lowpass' && f >= nyquist) { out.left.set(from.left); out.right.set(from.right); return; }
    const w = (Math.PI * Math.max(1, Math.min(nyquist * 0.999, f))) / nyquist;
    const q = this.Q.value;
    // a pass filter's Q is in dB, a band's is plain
    const alpha = Math.sin(w) / (2 * (this.type === 'bandpass' ? q : 10 ** (q / 20)));
    const c = Math.cos(w);
    if (this.type === 'highshelf') { this.shelf(c, w); return; }
    const a0 = 1 + alpha;
    const [b0, b1, b2] = this.type === 'bandpass' ? [alpha, 0, -alpha] : this.type === 'lowpass' ? [(1 - c) / 2, 1 - c, (1 - c) / 2] : [(1 + c) / 2, -(1 + c), (1 + c) / 2];
    for (const [input, output, z] of [[from.left, out.left, this.state[0]], [from.right, out.right, this.state[1]]] as const) {
      for (let i = 0; i < BLOCK; i += 1) {
        const x = input[i]!;
        const y = (b0! * x + b1! * z[0]! + b2! * z[1]! + 2 * c * z[2]! - (1 - alpha) * z[3]!) / a0;
        z[1] = z[0]!; z[0] = x; z[3] = z[2]!; z[2] = y;
        output[i] = y;
      }
    }
  }

  /** The browser's high shelf: its slope is 1 and its Q is not used. */
  private shelf(c: number, w: number): void {
    const a = 10 ** (this.gain.value / 40);
    const q = Math.sqrt(2 * a) * Math.sin(w);
    const [up, down] = [a + 1, a - 1];
    const b = [a * (up + down * c + q), -2 * a * (down + up * c), a * (up + down * c - q)];
    const [a0, a1, a2] = [up - down * c + q, 2 * (down - up * c), up - down * c - q];
    const { left, right } = this.mix();
    for (const [input, output, z] of [[left, this.out.left, this.state[0]], [right, this.out.right, this.state[1]]] as const) {
      for (let i = 0; i < BLOCK; i += 1) {
        const x = input[i]!;
        const y = (b[0]! * x + b[1]! * z[0]! + b[2]! * z[1]! - a1 * z[2]! - a2 * z[3]!) / a0;
        z[1] = z[0]!; z[0] = x; z[3] = z[2]!; z[2] = y;
        output[i] = y;
      }
    }
  }
}

class Delay extends Node {
  readonly delayTime = new Param(this.context, 0);
  private readonly line = new Float32Array(this.context.sampleRate);
  private at = 0;
  protected override process(): void {
    const from = this.mix();
    const back = Math.max(BLOCK, Math.round(this.delayTime.value * this.context.sampleRate));
    for (let i = 0; i < BLOCK; i += 1) {
      this.line[this.at] = from.left[i]!;
      this.out.left[i] = this.out.right[i] = this.line[(this.at - back + this.line.length) % this.line.length]!;
      this.at = (this.at + 1) % this.line.length;
    }
    this.out.silent = false;
  }
}

abstract class Source extends Node {
  onended: (() => void) | null = null;
  protected from = Infinity;
  protected until = Infinity;
  private ended = false;
  protected begin(when: number): void { this.from = Math.max(when, this.context.currentTime); this.context.playing.add(this); }
  stop(when = 0): void { this.until = Math.max(when, this.context.currentTime); }
  protected abstract sample(index: number): number;
  protected over = false;
  protected override process(): void {
    const { frame, sampleRate } = this.context;
    if (this.ended || (frame + BLOCK) / sampleRate <= this.from) { this.quiet(); return; }
    this.prepare();
    for (let i = 0; i < BLOCK; i += 1) {
      const t = (frame + i) / sampleRate;
      this.out.left[i] = this.out.right[i] = t >= this.from && t < this.until && !this.over ? this.sample(i) : 0;
    }
    this.out.silent = false;
  }
  protected abstract prepare(): void;
  /** Whether it has nothing left to play: then it lets go, as a browser's does. */
  finish(now: number): boolean {
    if (this.ended || (now < this.until && !this.over)) return false;
    this.ended = true;
    this.disconnect();
    this.onended?.();
    return true;
  }
}

class Wave { constructor(readonly real: ArrayLike<number>, readonly imag: ArrayLike<number>) {} }
const SHAPES: Record<string, (n: number) => number> = {
  sine: (n) => (n === 1 ? 1 : 0),
  square: (n) => (n % 2 ? 4 / (Math.PI * n) : 0),
  sawtooth: (n) => ((n % 2 ? 1 : -1) * 2) / (Math.PI * n),
  triangle: (n) => (n % 2 ? ((n % 4 === 1 ? 1 : -1) * 8) / (Math.PI * n) ** 2 : 0),
};
const TABLE = 2048;
const tables = new Map<string, Float32Array>();

class Oscillator extends Source {
  type = 'sine';
  readonly frequency = new Param(this.context, 440);
  readonly detune = new Param(this.context, 0);
  private wave: Wave | undefined;
  private table: Float32Array | undefined;
  private phase = 0;
  private readonly f = new Float32Array(BLOCK);
  private readonly d = new Float32Array(BLOCK);
  setPeriodicWave(wave: Wave): void { this.wave = wave; }
  start(when = 0): void { this.begin(when); }
  protected prepare(): void {
    this.frequency.block(this.f); this.detune.block(this.d);
    this.table ??= this.build(Math.max(1, Math.min(64, Math.floor(this.context.sampleRate / 2 / Math.max(1, Math.abs(this.f[0]!))))));
  }
  /** One turn of the wave with no partial over the band. */
  private build(partials: number): Float32Array {
    const key = this.wave ? undefined : `${this.type} ${partials}`;
    const known = key === undefined ? undefined : tables.get(key);
    if (known) return known;
    const table = new Float32Array(TABLE);
    for (let n = 1; n <= partials; n += 1) {
      const re = this.wave ? (this.wave.real[n] ?? 0) : 0;
      const im = this.wave ? (this.wave.imag[n] ?? 0) : SHAPES[this.type]!(n);
      if (re || im) for (let i = 0; i < TABLE; i += 1) table[i]! += re * Math.cos((2 * Math.PI * n * i) / TABLE) + im * Math.sin((2 * Math.PI * n * i) / TABLE);
    }
    if (key !== undefined) tables.set(key, table);
    return table;
  }
  protected sample(i: number): number {
    const at = this.phase * TABLE;
    const k = Math.floor(at);
    const v = this.table![k % TABLE]! * (1 - at + k) + this.table![(k + 1) % TABLE]! * (at - k);
    this.phase = (((this.phase + (this.f[i]! * 2 ** (this.d[i]! / 1200)) / this.context.sampleRate) % 1) + 1) % 1;
    return v;
  }
}

class Samples {
  private readonly data: Float32Array[];
  constructor(readonly numberOfChannels: number, readonly length: number, readonly sampleRate: number) {
    this.data = Array.from({ length: numberOfChannels }, () => new Float32Array(length));
  }
  get duration(): number { return this.length / this.sampleRate; }
  getChannelData(i: number): Float32Array { return this.data[i]!; }
  copyToChannel(from: Float32Array, i: number): void { this.data[i]!.set(from); }
}

class Player extends Source {
  buffer: Samples | null = null;
  loop = false;
  loopStart = 0;
  loopEnd = 0;
  readonly playbackRate = new Param(this.context, 1);
  readonly detune = new Param(this.context, 0);
  private at = 0;
  private step = 1;
  start(when = 0, offset = 0, duration = Infinity): void {
    this.begin(when);
    this.at = offset * (this.buffer?.sampleRate ?? 1);
    if (duration < Infinity) this.until = Math.min(this.until, this.from + duration / this.playbackRate.value);
  }
  protected prepare(): void { this.step = (this.playbackRate.value * 2 ** (this.detune.value / 1200) * (this.buffer?.sampleRate ?? 1)) / this.context.sampleRate; }
  protected sample(): number {
    const { buffer } = this;
    if (!buffer) return 0;
    if (this.loop) {
      const start = this.loopStart * buffer.sampleRate;
      const end = this.loopEnd > this.loopStart ? this.loopEnd * buffer.sampleRate : buffer.length;
      if (this.at >= end) this.at = start + (this.at - end) % (end - start);
    } else if (this.at >= buffer.length) { this.over = true; return 0; }
    const k = Math.floor(this.at);
    let v = 0;
    // a stereo recording is heard here as its middle
    for (let c = 0; c < buffer.numberOfChannels; c += 1) {
      const data = buffer.getChannelData(c);
      const next = k + 1 < buffer.length ? data[k + 1]! : this.loop ? data[0]! : 0;
      v += data[k]! + (next - data[k]!) * (this.at - k);
    }
    this.at += this.step;
    return v / buffer.numberOfChannels;
  }
}

export class Offline {
  state = 'running';
  frame = 0;
  readonly destination = new Node(this);
  readonly playing = new Set<Source>();

  constructor(readonly sampleRate = 24_000) {}

  get currentTime(): number { return this.frame / this.sampleRate; }
  resume(): Promise<void> { return Promise.resolve(); }
  suspend(): Promise<void> { return Promise.resolve(); }
  createGain(): Gain { return new Gain(this); }
  createStereoPanner(): Panner { return new Panner(this); }
  createBiquadFilter(): Filter { return new Filter(this); }
  createOscillator(): Oscillator { return new Oscillator(this); }
  createBufferSource(): Player { return new Player(this); }
  createDelay(): Delay { return new Delay(this); }
  createBuffer(channels: number, length: number, rate: number): Samples { return new Samples(channels, length, rate); }
  createPeriodicWave(real: ArrayLike<number>, imag: ArrayLike<number>): Wave { return new Wave(real, imag); }
  createAnalyser(): Node { return Object.assign(new Node(this), { fftSize: 2048, getFloatTimeDomainData: () => undefined }); }
  createDynamicsCompressor() { return Object.assign(new Node(this), { threshold: new Param(this, -24), ratio: new Param(this, 12), knee: new Param(this, 30), attack: new Param(this, 0.003), release: new Param(this, 0.25) }); }

  /** The next seconds of what is heard, the middle of left and right; `tick` moves the caller's timers by one block (ms). */
  render(seconds: number, tick: (ms: number) => void): Float32Array {
    const heard = new Float32Array(Math.ceil((seconds * this.sampleRate) / BLOCK) * BLOCK);
    for (let at = 0; at < heard.length; at += BLOCK) {
      const { left, right } = this.destination.pull();
      for (let i = 0; i < BLOCK; i += 1) heard[at + i] = (left[i]! + right[i]!) / 2;
      this.frame += BLOCK;
      for (const source of [...this.playing]) if (source.finish(this.currentTime)) this.playing.delete(source);
      tick((BLOCK / this.sampleRate) * 1_000);
    }
    return heard;
  }
}

// ---- what an ear would say of the samples

export const decibels = (power: number): number => 10 * Math.log10(power + 1e-14);

/** The loudest tenth of a second, dB of a full scale. */
export function loudest(samples: Float32Array, rate: number): number {
  const span = Math.round(rate / 10);
  let top = 0;
  for (let at = 0; at + span <= samples.length; at += span) {
    let sum = 0;
    for (let i = at; i < at + span; i += 1) sum += samples[i]! ** 2;
    top = Math.max(top, sum / span);
  }
  return decibels(top);
}

/** Power in each bin of a Hann window, as the square a sine of that bin would have. */
export function spectrum(samples: Float32Array, from: number, size: number): Float64Array {
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  for (let i = 0; i < size; i += 1) re[i] = samples[from + i]! * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size));
  for (let i = 1, j = 0; i < size; i += 1) {
    let bit = size >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j]!, re[i]!]; [im[i], im[j]] = [im[j]!, im[i]!]; }
  }
  for (let len = 2; len <= size; len <<= 1) {
    const angle = (-2 * Math.PI) / len;
    for (let i = 0; i < size; i += len) {
      for (let k = 0; k < len / 2; k += 1) {
        const [c, s] = [Math.cos(angle * k), Math.sin(angle * k)];
        const a = i + k;
        const b = a + len / 2;
        const x = re[b]! * c - im[b]! * s;
        const y = re[b]! * s + im[b]! * c;
        re[b] = re[a]! - x; im[b] = im[a]! - y; re[a]! += x; im[a]! += y;
      }
    }
  }
  return Float64Array.from({ length: size / 2 }, (_, i) => (8 * (re[i]! ** 2 + im[i]! ** 2)) / size ** 2);
}

/**
 * Steady tones: a line `over` dB above the middle of its neighbours (6 to 40 Hz away on both sides), and above -70 dB, in every look for `seconds`. In Hz, the lowest first.
 * 12 dB is over what the game's own one second loop of noise reaches by chance (such a loop is itself a comb of weak lines).
 */
export function steadyTones(samples: Float32Array, rate: number, seconds = 3, over = 12): number[] {
  const size = 2 ** Math.round(Math.log2(rate * 0.6));
  const hop = size / 2;
  const hz = rate / size;
  const [near, far] = [Math.ceil(6 / hz), Math.ceil(40 / hz)];
  const needed = Math.ceil((seconds * rate - size) / hop) + 1;
  const runs = new Int32Array(size / 2);
  const sum = new Float64Array(size / 2);
  const found = new Set<number>();
  for (let at = 0; at + size <= samples.length; at += hop) {
    const power = spectrum(samples, at, size);
    for (let i = Math.ceil(20 / hz); i < power.length - far; i += 1) {
      sum[i]! += power[i]!;
      let line = power[i]! > 1e-7;
      if (line) {
        const around: number[] = [];
        for (let k = near; k <= far; k += 1) { around.push(power[i + k]!); if (i - k > 0) around.push(power[i - k]!); }
        around.sort((a, b) => a - b);
        line = power[i]! > around[around.length >> 1]! * 10 ** (over / 10);
      }
      runs[i] = line ? runs[i]! + 1 : 0;
      if (runs[i]! >= needed) found.add(i);
    }
  }
  // one line covers a few bins side by side: the strongest names it
  const lines: number[][] = [];
  for (const i of [...found].sort((a, b) => a - b)) {
    const last = lines.at(-1);
    if (last && i - last.at(-1)! <= 2) last.push(i);
    else lines.push([i]);
  }
  return lines.map((bins) => Math.round(bins.reduce((a, b) => (sum[b]! > sum[a]! ? b : a)) * hz));
}
