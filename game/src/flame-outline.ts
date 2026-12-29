import { CAMPFIRE_SPLIT, EFFECTS } from './effects';
import { FLAME_LIFE_LOOK } from './flame-life';

const [width, height] = EFFECTS.campfire.frame;
const foot = CAMPFIRE_SPLIT.row;
const seam = foot - 8;
const centre = EFFECTS.campfire.pivot[0];
const clamp = (n: number) => Math.max(0, Math.min(1, n));
const smooth = (t: number) => t * t * (3 - 2 * t);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export function fireNoise(seed: number, x: number, y = 0): number {
  let n = seed ^ Math.imul(x, 0x9e3779b1) ^ Math.imul(y, 0x85ebca6b);
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function grain(seed: number, x: number, y: number): number {
  const i = Math.floor(x), j = Math.floor(y);
  const u = smooth(x - i), v = smooth(y - j);
  return mix(mix(fireNoise(seed, i, j), fireNoise(seed, i + 1, j), u),
    mix(fireNoise(seed, i, j + 1), fireNoise(seed, i + 1, j + 1), u), v);
}

/** Read only the painted pixels, packed by row so a nearest read stays in the painted tongue. */
export function flameDrawing(data: Uint8ClampedArray) {
  const pixels = new Uint32Array(data.buffer, data.byteOffset, data.byteLength / 4);
  const rows: Uint32Array[] = [];
  for (let y = 0; y <= seam; y++) {
    const opaque = pixels.subarray(y * width, (y + 1) * width).filter((pixel) => pixel >>> 24);
    if (opaque.length) rows.push(opaque);
  }
  return { pixels, rows };
}
export type FlameDrawing = ReturnType<typeof flameDrawing>;

export interface FlameAir {
  heat: number;
  wind: number;
  rain: number;
  flare: number;
  strength: number;
  wild: number;
  cold: number;
}

/** One scratch picture per visible fire. Its clock is independent of the render frame rate. */
export class FlameOutline {
  readonly bytes = new Uint8ClampedArray(width * height * 4);
  private readonly pixels = new Uint32Array(this.bytes.buffer);
  private readonly heights = new Float32Array(width);
  private readonly bends = new Float32Array(seam);
  private readonly necks = new Float32Array(width);
  private readonly tops = new Float32Array(width);
  private beat = -Infinity;
  revision = 0;
  tearX = 0;
  tearY = 0;

  constructor(private readonly seed: number) {}

  step(time: number, air: FlameAir, drawing: FlameDrawing, upload: (bytes: Uint8ClampedArray) => void): boolean {
    // A seeded phase within each hold gives successive holds in the approved range.
    const [short, long] = FLAME_LIFE_LOOK.hold;
    const span = (short + long) / 2;
    const slot = Math.floor(time / span);
    const beat = time - slot * span < (long - short) * fireNoise(this.seed, slot) ? slot - 1 : slot;
    if (beat === this.beat || air.wild <= 0) return false;
    this.beat = beat;
    this.draw(beat * span + (long - short) * fireNoise(this.seed, beat), air, drawing);
    this.revision++;
    upload(this.bytes);
    return true;
  }

  /** Move the reading grid through the art. The travelling trough can cut a tongue across its neck. */
  draw(time: number, air: FlameAir, drawing: FlameDrawing): void {
    const { seed, pixels, heights, bends, necks, tops } = this;
    const wind = Math.min(1, Math.abs(air.wind) / 2.5) * air.wild;
    const wet = air.rain * air.wild;
    const cold = air.cold;
    const t = time / 1000;
    const speed = 0.85 + wind * 0.9;
    const grainWidth = mix(8.9, 5.1, clamp(wind + 0.35 * wet))
      * (0.84 + (0.33 + 0.42 * wind) * grain(seed + 2, 0, t * 0.53) - 0.21 * wind);
    const heat = 0.87 + 0.26 * air.heat;
    const stretch = Math.pow(air.strength, 1.19);
    const reach = (21 + 5 * air.flare) * heat * stretch * (1 - 0.40 * wet - 0.29 * cold);
    const breadth = 12.4 * Math.pow(air.strength, 0.22) * (1 - 0.21 * wet - 0.14 * cold);
    const shear = Math.sign(air.wind) * wind;
    const wander = (grain(seed, 1.5, t * 0.7) - 0.5) * 2;
    const phase = t * speed;
    const tearAt = phase * 1.7;
    const tearBeat = Math.floor(tearAt);
    const tearAge = tearAt - tearBeat;
    const loose = clamp((tearAge - 0.44) / 0.46);
    const tearSide = centre + (fireNoise(seed + 5, tearBeat) - 0.5) * breadth;
    this.tearY = 0;
    for (let x = 0; x < width; x++) {
      const dx = x - centre;
      const u = (dx + 3 * wander) / grainWidth;
      const envelope = clamp(1 - (Math.abs(dx) / Math.max(1, breadth)) ** 2);
      const swell = grain(seed + 1, u, phase);
      const bend = 0.65 * grain(seed + 4, u * 0.69, phase * 0.6);
      const ridge = 0.5 + 0.5 * Math.cos(2 * Math.PI * (u + bend + phase * 0.20));
      const joined = grain(seed + 8, u * 0.55, phase * 0.9);
      const gap = clamp(0.01 + 0.67 * joined - 0.18 * wind - 0.34 * wet - 0.26 * cold);
      heights[x] = reach * envelope * (0.58 + 0.55 * swell) * mix(gap, 1, smooth(ridge));
      const neck = clamp(1 - Math.abs(x - tearSide) / (grainWidth * 0.68));
      necks[x] = neck * smooth(clamp((tearAge - 0.42) * 9));
      tops[x] = heights[x]! * (1 - 0.63 * necks[x]! * smooth(clamp((loose - 0.73) / 0.27)));
    }
    for (let y = 0; y < seam; y++) {
      const up = (seam - y) / seam;
      bends[y] = up * (3.0 * shear + wander * 2.4);
    }
    const rows = drawing.rows;
    pixels.fill(0, 0, seam * width);
    pixels.set(drawing.pixels.subarray(seam * width), seam * width);
    if (!rows.length) return;
    for (let y = 0; y < seam; y++) {
      const up = seam - y - 0.5;
      const blend = smooth(clamp(up / 4));
      const taper = smooth(clamp((up - 0.75) / 5));
      for (let x = 0; x < width; x++) {
        const cx = Math.round(x - bends[y]!);
        const h = tops[cx] ?? 0;
        const neck = necks[cx] ?? 0;
        const rise = loose * 6 * neck;
        const cut = h * (0.60 + 0.28 * loose);
        const detached = neck > 0.57 && loose > 0 && loose < 1;
        const tip = detached && up > cut + 0.8 + rise;
        const sourceUp = tip ? up - rise : up;
        if (sourceUp >= h || (detached && up >= cut - neck && !tip)) continue;
        const v = sourceUp / h;
        const row = rows[Math.round((1 - v) * (rows.length - 1))]!;
        const across = clamp(0.5 + (cx - centre) / (2 * Math.max(1, breadth)));
        const at = y * width + x;
        const original = drawing.pixels[at]!;
        if (!taper && !(original >>> 24)) continue;
        // At the seam, read the original column into the warped row before spreading the colours.
        pixels[at] = blend < 0.55 && original >>> 24 ? original : row[Math.round(across * (row.length - 1))]!;
        if (tip && y >= this.tearY) {
          this.tearX = x;
          this.tearY = y;
        }
      }
    }
  }
}
