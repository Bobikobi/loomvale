import type { SmokePuff } from '../src/fire-smoke';
import { NOISE_SIZE, smokeTexels } from '../src/fire-smoke-shader';

const pixels = smokeTexels();
const smooth = (x: number) => {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

function noise(u: number, v: number): number {
  const x = u * NOISE_SIZE - 0.5, y = v * NOISE_SIZE - 0.5;
  const ix = Math.floor(x), iy = Math.floor(y), mask = NOISE_SIZE - 1;
  const a = (iy & mask) * NOISE_SIZE, b = ((iy + 1) & mask) * NOISE_SIZE;
  const left = ix & mask, right = (ix + 1) & mask;
  return mix(mix(pixels[a + left]!, pixels[a + right]!, x - ix),
    mix(pixels[b + left]!, pixels[b + right]!, x - ix), y - iy) / 255;
}

function density(p: SmokePuff, x: number, y: number, cos: number, sin: number, erode: boolean): number {
  const d = Math.hypot(x, y);
  if (d >= 1) return 0;
  if (!erode) return smooth((1 - d) / 0.8);
  const n = noise(p.noise + x * cos - y * sin, p.noise * 1.7 + x * sin + y * cos);
  const age = p.progress;
  const torn = d + (0.5 - n) * mix(0.25, 0.60, age);
  return smooth((n * 1.9 + 1 - torn - (0.55 + 0.66 * age)) / (0.52 + 0.30 * age))
    * smooth((1 - d) / 0.80) * smooth((0.91 - torn) / 0.61);
}

const X0 = -130, Y0 = -170, WIDTH = 260, HEIGHT = 200;

export function puffPicture(puffs: readonly SmokePuff[], erode = true): Float32Array {
  const out = new Float32Array(WIDTH * HEIGHT);
  for (const p of puffs) {
    const cos = Math.cos(p.angle) * 20 / NOISE_SIZE, sin = Math.sin(p.angle) * 20 / NOISE_SIZE;
    for (let y = Math.max(Y0, Math.floor(p.y - p.ry)); y < Math.min(Y0 + HEIGHT, Math.ceil(p.y + p.ry)); y++) {
      for (let x = Math.max(X0, Math.floor(p.x - p.rx)); x < Math.min(X0 + WIDTH, Math.ceil(p.x + p.rx)); x++) {
        const a = p.alpha * density(p, (x + 0.5 - p.x) / p.rx, (y + 0.5 - p.y) / p.ry, cos, sin, erode);
        const i = (y - Y0) * WIDTH + x - X0;
        out[i] = a + (1 - a) * out[i]!;
      }
    }
  }
  return out;
}

export const inkOf = (picture: Float32Array): number => picture.reduce((a, b) => a + b, 0);

export function leeInk(picture: Float32Array, x: number): number {
  return picture.reduce((sum, a, i) => sum + (i % WIDTH + X0 >= x ? a : 0), 0);
}

export function plumeWidth(picture: Float32Array, rootY: number): { top: number; ratio: number } {
  const threshold = 0.016;
  const first = picture.findIndex(a => a >= threshold);
  const top = Y0 + Math.floor(first / WIDTH);
  const widthAt = (fraction: number) => {
    const middle = Math.round(mix(rootY, top, fraction)) - Y0;
    let width = 0;
    for (let y = middle - 1; y <= middle + 1; y++) {
      const row = picture.subarray(y * WIDTH, (y + 1) * WIDTH);
      const left = row.findIndex(a => a >= threshold);
      const right = row.findLastIndex(a => a >= threshold);
      if (left >= 0) width += right - left + 1;
    }
    return width / 3;
  };
  return { top, ratio: widthAt(0.75) / Math.max(1, widthAt(0.20)) };
}

/** A smooth disc has the same relative contrast along the entire sampling ellipse. */
export function rimCoverage(p: SmokePuff, erode = true): number {
  const cos = Math.cos(p.angle) * 20 / NOISE_SIZE, sin = Math.sin(p.angle) * 20 / NOISE_SIZE;
  let peak = 0;
  const samples: number[] = [];
  for (let i = 0; i < 32; i++) {
    const a = i * Math.PI / 16, x = Math.cos(a), y = Math.sin(a);
    peak = Math.max(peak, density(p, x * 0.28, y * 0.28, cos, sin, erode));
    samples.push(density(p, x * 0.68, y * 0.68, cos, sin, erode));
  }
  return peak * p.alpha < 0.012 ? 0 : samples.filter(v => v >= 0.22 * peak).length / samples.length;
}
