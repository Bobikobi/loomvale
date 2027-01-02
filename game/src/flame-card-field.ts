import { FLAME_LIFE_LOOK } from './flame-life';
import { fireNoise, FLAME_CLIMB, FLAME_COLOURS, FLAME_CONTRAST, FLAME_WOOD_REACH, LIVE_FLAME, type FlameFieldStep, type FlameWood } from './flame-outline';

const { width, height, centre, left, top: woodTop, woodRow: foot, split } = LIVE_FLAME;
export const FLAME_NOISE_SIDE = 128;
export const FLAME_ROW_BYTES = height * 4;
const SIDE = FLAME_NOISE_SIDE;
/** more lattice rows than the fastest of them climbs between two beats */
const BEAT_ROWS = 4;
const ROW_SCALE = 256;
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (x: number) => x * x * (3 - 2 * x);
const wrap = (x: number) => x - SIDE * Math.floor(x / SIDE);

/** RGBA8 rows hold two unsigned fixed-point numbers. The lattice is baked ahead of the fire, and again when the fire has burnt through it. */
export class FlameCardField {
  readonly rows = new Uint8Array(FLAME_ROW_BYTES);
  readonly crest = new Uint8Array(width).fill(height);
  readonly phase = new Float32Array(4);
  readonly motion = new Float32Array(2);
  readonly shape = new Float32Array(4);
  readonly air = new Float32Array(4);
  noise: Uint8Array | undefined;
  /** how many times the lattice was written: the card sends it when this moves */
  bakes = 0;
  private readonly origin = new Float64Array(5);
  private time = 0;
  private t = 0;
  private climb = 0;
  private rise = 0;

  constructor(private readonly seed: number, wood: FlameWood) {
    this.air[2] = left + wood.from;
    this.air[3] = left + wood.to;
    for (let x = 0; x < wood.crest.length; x++) {
      this.crest[left + x] = Math.min(height, woodTop + wood.crest[x]!);
    }
  }

  step(field: FlameFieldStep): void {
    this.time = field.time;
    this.t = field.t;
    this.climb = field.climb;
    this.rise = FLAME_CLIMB * (1 + 0.5 * field.wind);
    this.shape[0] = field.top;
    this.shape[1] = field.tall;
    this.shape[2] = field.low;
    this.shape[3] = field.cool;
    this.air[0] = field.wind;
    this.air[1] = field.eaten;
    this.motion[1] = field.windblown ? field.coreTaper : 0;
    for (let row = 0; row <= field.top; row++) {
      const middle = Math.round(field.middle[row]! * ROW_SCALE);
      const half = Math.round(field.half[row]! * ROW_SCALE);
      this.rows[row * 4] = middle >>> 8;
      this.rows[row * 4 + 1] = middle;
      this.rows[row * 4 + 2] = half >>> 8;
      this.rows[row * 4 + 3] = half;
    }
    if (!this.noise || this.spent()) this.noise = this.bake(this.t, this.climb);
    this.advance(field.time);
  }

  /** Warm the lattice before the first beat. The initial climb is close to its still-air value. */
  warm(time: number): Uint8Array {
    const t = time * FLAME_LIFE_LOOK.pace / 1000;
    return (this.noise ??= this.bake(t, t * FLAME_CLIMB));
  }

  /** The rows stay on the coarse beat. Its render-clock remainder advances the same rising noise. */
  advance(time: number): void {
    const dt = Math.max(0, time - this.time) * FLAME_LIFE_LOOK.pace / 1000;
    const t = this.t + dt;
    const climb = this.climb + dt * this.rise;
    this.phase[0] = wrap(-climb / 15 - this.origin[0]!);
    this.phase[1] = wrap(-climb / 6.5 - this.origin[1]!);
    this.phase[2] = wrap(t * 0.55 - this.origin[2]!);
    this.phase[3] = wrap(-t * 1.5 - this.origin[3]!);
    this.motion[0] = wrap(t * 0.6 - this.origin[4]!);
  }

  /** Whether a coordinate that time moves comes within a beat of the end of the lattice, or a clock was set back before its start. */
  private spent(): boolean {
    const { t, climb, origin } = this;
    const falling = (at: number) => at < BEAT_ROWS || at > 110 + BEAT_ROWS;
    const rising = (at: number) => at < 0 || at > SIDE - 2 - BEAT_ROWS;
    return falling(-climb / 15 - origin[0]!) || falling(-climb / 6.5 - origin[1]!) || falling(-t * 1.5 - origin[3]!)
      || rising(t * 0.55 - origin[2]!) || rising(t * 0.6 - origin[4]!);
  }

  private bake(t: number, climb: number): Uint8Array {
    this.bakes++;
    const origin = this.origin;
    // The upward-travelling coordinates run backwards through their lattice. Give them room ahead of the beat.
    origin[0] = Math.floor(-climb / 15) - 110;
    origin[1] = Math.floor(-climb / 6.5) - 110;
    origin[2] = Math.floor(t * 0.55) - 8;
    origin[3] = Math.floor(-t * 1.5) - 110;
    origin[4] = Math.floor(t * 0.6) - 8;
    // in place: the texture gives these very bytes back after a lost context
    const bytes = this.noise ?? new Uint8Array(SIDE * SIDE * 4);
    const seed = this.seed;
    for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
      const i = (y * SIDE + x) * 4;
      bytes[i] = Math.round(255 * fireNoise(seed, x - 64, y + origin[0]!));
      bytes[i + 1] = Math.round(255 * fireNoise(seed + 1, x - 64, y + origin[1]!));
      // Reach uses the left of this channel, and the gaps in charring use the right.
      bytes[i + 2] = Math.round(255 * (x < 80
        ? fireNoise(seed + 2, x, y + origin[2]!)
        : fireNoise(seed + 7, x - 102, y + origin[4]!)));
      bytes[i + 3] = Math.round(255 * fireNoise(seed + 6, y + origin[3]!, x - 64));
    }
    return bytes;
  }
}

const palette = FLAME_COLOURS.map(c => (0xff000000 | ((c & 255) << 16) | (c & 0xff00) | (c >> 16)) >>> 0);

/** CPU twin of the card's fragment, using its quantized rows and the same filtered lattice. Coordinates are at art-texel centres. */
export function sampleFlameCard(card: FlameCardField, coarse: Uint8ClampedArray, x: number, y: number, bodyOnly = false): number {
  const ix = Math.round(x), iy = Math.round(y);
  const offset = 4 * (iy * width + ix);
  const [top, tall, low, cool] = card.shape as Float32Array & readonly [number, number, number, number];
  const [wind, eaten, from, to] = card.air as Float32Array & readonly [number, number, number, number];
  const wood = card.crest[ix]!;
  const texel = (coarse[offset]! | (coarse[offset + 1]! << 8) | (coarse[offset + 2]! << 16) | (coarse[offset + 3]! << 24)) >>> 0;
  if (!bodyOnly && iy >= split.row && (texel >>> 24) && (iy >= wood || !palette.includes(texel))) return texel;
  const up = Math.max(0, foot - y);
  const taper = card.motion[1]!;
  if (!card.noise || top < 0 || foot - y >= top || (y > foot + 0.5 && (bodyOnly || wood > foot + FLAME_WOOD_REACH || y > wood + 1.5 || x < from + 2.5 || x > to - 2.5))) return 0;
  if (foot - y + 0.5 < 1.7 * Math.max(0, from - x, x - to)) return 0;
  const at = (u: number, component: number): number => {
    const a = Math.floor(u), b = Math.min(a + 1, top);
    const read = (row: number) => (card.rows[row * 4 + component]! * 256 + card.rows[row * 4 + component + 1]!) / ROW_SCALE;
    return mix(read(a), read(b), u - a);
  };
  const mid = at(up, 0);
  const half = Math.max(0.001, at(up, 2));
  const off = x - mid;
  const r = Math.abs(off) / half;
  if (r > 2) return 0;
  const noise = card.noise;
  const grain = (channel: number, u: number, v: number): number => {
    const i = Math.floor(u), j = Math.floor(v), fu = smooth(u - i), fv = smooth(v - j);
    const n = (dx: number, dy: number) => noise[(wrap(j + dy) * SIDE + wrap(i + dx)) * 4 + channel]! / 255;
    return mix(mix(n(0, 0), n(1, 0), fu), mix(n(0, 1), n(1, 1), fu), fv);
  };
  const gate = low > 0 ? low * 2.2 * smooth(clamp(2.4 * grain(2, (x - centre) / 2.7 + 102, card.motion[0]!) - 0.6)) : 0;
  const reach = 0.62 + 0.42 * clamp(0.5 + 1.3 * (grain(2, off / (3.7 * (1 + 0.45 * wind)) + 40, card.phase[2]!) - 0.5));
  const v = up / tall / reach;
  const body = 0.98 * (1 - r * Math.sqrt(r)) + 0.55 * (1 - v) - 0.22 - 3.2 * Math.max(0, v - 1) - gate * (0.35 + 0.65 * Math.min(1, v * 2));
  const rough = Math.min(1.9, 0.2 + 1.55 * v + 0.6 * v * r) * eaten;
  let core = 0;
  if (taper) {
    const below = at(Math.max(0, up - 1), 0);
    const edge = Math.max(0, x - Math.max(mid, below), Math.min(mid, below) - x);
    core = 0.66 - taper * edge / half - 2.4 * Math.max(0, up / tall - 0.73);
  }
  if (body + rough * 0.171 <= 0 && core <= 0) return 0;
  const warp = 0.5 * grain(3, off / 6 + 64, up / 9 + card.phase[3]!);
  const broad = grain(0, off / (2.9 * (1 + 0.45 * wind)) + 75 + warp, up / 15 + card.phase[0]!);
  const fine = grain(1, off / 1.9 + 67, up / 6.5 + card.phase[1]!);
  const heat = Math.max(core, body - rough * (0.82 * clamp(0.5 + FLAME_CONTRAST * (broad - 0.5)) + 0.18 * fine - 0.12) * 1.42);
  if (heat <= 0) return 0;
  let supported = false;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const sx = ix + dx, sy = iy + dy;
    if (sx >= 0 && sx < width && sy >= 0 && sy < height && coarse[(sy * width + sx) * 4 + 3]) supported = true;
  }
  if (!supported) return 0;
  const high = up / 27;
  const colour = heat > 0.97 + 0.45 * high + cool ? 4 : heat > 0.62 + 0.22 * high + cool ? 3
    : heat > 0.21 + 0.5 * cool ? 2 : heat > 0.06 || taper ? 1 : 0;
  return palette[colour]!;
}
