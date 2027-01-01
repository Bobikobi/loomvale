import type { SmokePuff } from '../src/fire-smoke';
import { NOISE_SIZE, SMOKE_REACH, smokeTexels } from '../src/fire-smoke-shader';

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

function puffNoise(p: SmokePuff, x: number, y: number, cos: number, sin: number): number {
  return noise(p.noise + x * cos - y * sin, p.noise * 1.7 + x * sin + y * cos);
}

function density(p: SmokePuff, x: number, y: number, n: number, erode: boolean): number {
  const d = Math.hypot(x, y);
  if (d >= 1) return 0;
  if (!erode) return smooth((1 - d) / 0.8);
  const age = p.progress;
  const torn = d + (0.5 - n) * mix(0.78, 1.33, age);
  const grain = n + 0.32 * (0.59 - d);
  const threshold = mix(0.19, 0.56, age);
  return smooth((grain - threshold) / (mix(0.50, 0.72, age) - threshold))
    * smooth((0.96 - d) / 0.70) * smooth((0.89 - torn) / 0.49)
    * mix(1, 0.36, smooth((age - 0.22) / 0.68));
}

const X0 = -130, Y0 = -170, WIDTH = 260, HEIGHT = 200;

/** CPU reference for SMOKE_FS. Premultiplied RGB in 0–255 units, in the smoke batch's blend order. */
export function smokePicture(puffs: readonly SmokePuff[], darkness: number, pigment: number) {
  const rgb = new Float32Array(WIDTH * HEIGHT * 3);
  const cover = puffPicture(puffs, true, rgb, darkness, pigment);
  return { cover, rgb, width: WIDTH, height: HEIGHT, x: X0, y: Y0 };
}

export function plumeProfile(puffs: readonly SmokePuff[], picture: ReturnType<typeof smokePicture>, rootX: number, rootY: number) {
  // A smooth envelope gives a silhouette even where a tear crosses the entire plume.
  const outline = puffPicture(puffs, false);
  const dx = puffs.reduce((sum, p) => sum + p.age * (p.x - rootX), 0);
  const dy = puffs.reduce((sum, p) => sum + p.age * (p.y - rootY), 0);
  const length = Math.hypot(dx, dy);
  const along = (i: number) => (dx * (i % WIDTH + X0 + 0.5 - rootX) +
    dy * (Math.floor(i / WIDTH) + Y0 + 0.5 - rootY)) / length;
  let reach = 0, samples = 0, sum = 0, squares = 0;
  for (let i = 0; i < outline.length; i++) {
    if (outline[i]! > 0.06) reach = Math.max(reach, along(i));
    const a = picture.cover[i]!;
    if (a <= 0.25) continue;
    const tone = (0.2126 * picture.rgb[i * 3]! + 0.7152 * picture.rgb[i * 3 + 1]! +
      0.0722 * picture.rgb[i * 3 + 2]!) / a;
    samples++;
    sum += tone;
    squares += tone * tone;
  }
  const sections = Array.from({ length: 3 }, () => ({ pixels: 0, cover: 0, holes: 0 }));
  if (reach > 0) for (let i = 0; i < outline.length; i++) {
    if (outline[i]! <= 0.06) continue;
    const distance = along(i);
    if (distance < 0) continue;
    const third = sections[Math.min(2, Math.floor(3 * distance / reach))]!;
    const a = picture.cover[i]!;
    third.pixels++;
    third.cover += a;
    if (a < 0.02) third.holes++;
  }
  const tone = samples > 1 ? Math.sqrt(Math.max(0, squares / samples - (sum / samples) ** 2)) : undefined;
  return { tone, sections };
}

export function puffPicture(puffs: readonly SmokePuff[], erode = true, rgb?: Float32Array, darkness = 0, pigment = 0): Float32Array {
  const out = new Float32Array(WIDTH * HEIGHT);
  for (const p of puffs) {
    const cos = Math.cos(p.angle) * 20 / NOISE_SIZE, sin = Math.sin(p.angle) * 20 / NOISE_SIZE;
    for (let y = Math.max(Y0, Math.ceil(p.y - SMOKE_REACH * p.ry - 0.5)); y < Math.min(Y0 + HEIGHT, Math.ceil(p.y + SMOKE_REACH * p.ry - 0.5)); y++) {
      for (let x = Math.max(X0, Math.ceil(p.x - SMOKE_REACH * p.rx - 0.5)); x < Math.min(X0 + WIDTH, Math.ceil(p.x + SMOKE_REACH * p.rx - 0.5)); x++) {
        const dx = (x + 0.5 - p.x) / p.rx, dy = (y + 0.5 - p.y) / p.ry;
        const n = erode ? puffNoise(p, dx, dy, cos, sin) : 0;
        const a = p.alpha * p.cover * density(p, dx, dy, n, erode);
        const i = (y - Y0) * WIDTH + x - X0;
        out[i] = a + (1 - a) * out[i]!;
        if (rgb && a > 0) {
          const wet = p.wet + pigment * 0.35;
          const grain = (n - 0.5) * 12;
          const face = dy + 0.28 * dx + (0.5 - n) * 0.58;
          const day = smooth((0.48 - face) / 1.09), fire = p.warmth * smooth((face + 0.33) / 0.97);
          rgb[i * 3] = a * (141 - 8 * darkness + mix(-57, 35, day) + 13 * p.warmth + 83 * fire + grain + wet * 13) + (1 - a) * rgb[i * 3]!;
          rgb[i * 3 + 1] = a * (145 - 5 * darkness + mix(-50, 36, day) + 3 * p.warmth + 32 * fire + grain + wet * 17) + (1 - a) * rgb[i * 3 + 1]!;
          rgb[i * 3 + 2] = a * (149 + 5 * darkness + mix(-40, 35, day) - 12 * p.warmth - 25 * fire + grain + wet * 18) + (1 - a) * rgb[i * 3 + 2]!;
        }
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
    peak = Math.max(peak, density(p, x * 0.28, y * 0.28, puffNoise(p, x * 0.28, y * 0.28, cos, sin), erode));
    samples.push(density(p, x * 0.68, y * 0.68, puffNoise(p, x * 0.68, y * 0.68, cos, sin), erode));
  }
  return peak * p.alpha < 0.012 ? 0 : samples.filter(v => v >= 0.22 * peak).length / samples.length;
}
