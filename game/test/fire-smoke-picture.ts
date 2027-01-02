import type { SmokePuff } from '../src/fire-smoke';
import {
  NOISE_SIZE, SMOKE_RADIUS, SMOKE_REACH, SMOKE_SCALE, extendSmokeBounds, projectSmokePuff, smokeRectangle, smokeTexels,
  type SmokeBox,
} from '../src/fire-smoke-shader';

/** How far a puff reached when each one was a quad of its own, the cost this drawing is held to. */
const SEPARATE_REACH = 0.96;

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

const X0 = -130, Y0 = -170, WIDTH = 260, HEIGHT = 200;
const TONES = [[70, 64, 84], [122, 113, 126], [176, 167, 165], [226, 216, 200]] as const;
const WARM = [232, 142, 72], DARK = [-8, -5, 5], WET = [13, 17, 18];

function weight(p: SmokePuff, dx: number, dy: number, cos: number, sin: number, erode: boolean) {
  const n = erode ? noise(p.noise + dx * cos - dy * sin, p.noise * 1.7 + dx * sin + dy * cos) : 0.5;
  const torn = Math.hypot(dx, dy) + 0.5 - n;
  return Math.max(0, 1 - torn * torn);
}

type PictureView = { x: number; y: number; width: number; height: number; pixelSize: number; fieldStep?: number };
const defaultView = { x: X0, y: Y0, width: WIDTH, height: HEIGHT, pixelSize: 1 };

/** Premultiplied RGB (0–255) and alpha from the two smoke shaders, with world units at three screen pixels. */
export function smokePicture(puffs: readonly SmokePuff[], darkness: number, pigment: number,
  view: PictureView = defaultView, opacity = 1, tierWeight = 1, erode = true) {
  const { x, y, width, height, pixelSize } = view;
  const fieldStep = view.fieldStep ?? 1;
  const fw = Math.ceil(width * pixelSize / fieldStep), fh = Math.ceil(height * pixelSize / fieldStep);
  const density = new Float32Array(fw * fh), ages = new Float32Array(fw * fh);
  const warmth = new Float32Array(fw * fh), wet = new Float32Array(fw * fh);
  let left = fw, right = 0, top = fh, bottom = 0;
  for (const p of puffs) {
    if (!p.cover) continue;
    const cos = Math.cos(p.angle) * 20 * 0.38 / NOISE_SIZE;
    const sin = Math.sin(p.angle) * 20 * 0.38 / NOISE_SIZE;
    const xa = Math.max(0, Math.ceil((p.x - p.rx * SMOKE_REACH - x) / fieldStep - 0.5));
    const xb = Math.min(fw, Math.ceil((p.x + p.rx * SMOKE_REACH - x) / fieldStep - 0.5));
    const ya = Math.max(0, Math.ceil((p.y - p.ry * SMOKE_REACH - y) / fieldStep - 0.5));
    const yb = Math.min(fh, Math.ceil((p.y + p.ry * SMOKE_REACH - y) / fieldStep - 0.5));
    left = Math.min(left, xa);
    right = Math.max(right, xb);
    top = Math.min(top, ya);
    bottom = Math.max(bottom, yb);
    const age = p.progress;
    const life = smooth((age + 0.02) / 0.08) * (1 - smooth((age - 0.35) / 0.65)) * p.cover * tierWeight;
    for (let j = ya; j < yb; j++) {
      const dy = ((j + 0.5) * fieldStep + y - p.y) / (p.ry * SMOKE_RADIUS);
      for (let i = xa; i < xb; i++) {
        const dx = ((i + 0.5) * fieldStep + x - p.x) / (p.rx * SMOKE_RADIUS);
        const w = life * weight(p, dx, dy, cos, sin, erode);
        const k = j * fw + i;
        density[k]! += w;
        ages[k]! += w * age;
        warmth[k]! += w * p.warmth;
        wet[k]! += w * p.wet;
      }
    }
  }
  function sample(array: Float32Array, sx: number, sy: number): number {
    sx = Math.min(fw - 1, Math.max(0, sx));
    sy = Math.min(fh - 1, Math.max(0, sy));
    const i = Math.floor(sx), j = Math.floor(sy), k = j * fw + i;
    const u = i + 1 < fw ? 1 : 0, v = j + 1 < fh ? fw : 0;
    return mix(mix(array[k]!, array[k + u]!, sx - i), mix(array[k + v]!, array[k + v + u]!, sx - i), sy - j);
  }
  const cover = new Float32Array(width * height), rgb = new Float32Array(width * height * 3);
  const relief = 8 / (3 * fieldStep);
  const ratio = fieldStep / pixelSize;
  for (let j = Math.max(0, Math.floor((top - 1) * ratio)); j < Math.min(height, Math.ceil((bottom + 1) * ratio)); j++) {
    for (let i = Math.max(0, Math.floor((left - 1) * ratio)); i < Math.min(width, Math.ceil((right + 1) * ratio)); i++) {
      const sx = (i + 0.5) / ratio - 0.5, sy = (j + 0.5) / ratio - 0.5;
      const f = sample(density, sx, sy);
      if (!f) continue;
      const age = sample(ages, sx, sy) / f;
      const alpha = opacity * smooth((Math.sqrt(f) - (0.62 + 0.42 * age)) / (0.10 + 0.25 * age + 0.28 * darkness))
        * mix(mix(0.66, 0.42, darkness), 0.10, smooth((age - 0.08) / 0.47));
      if (!alpha) continue;
      const gx = relief * (Math.sqrt(sample(density, sx + 1, sy)) - Math.sqrt(sample(density, sx - 1, sy)));
      const gy = relief * (Math.sqrt(sample(density, sx, sy + 1)) - Math.sqrt(sample(density, sx, sy - 1)));
      const nz = 1 / Math.hypot(1, gx, gy);
      const lit = ((gy * 0.75 + gx * 0.40) * 0.62 + 0.50) * nz;
      const tone = Math.max(0, Math.min(1, lit * 0.9 + 0.18)) * 3;
      const band = Math.min(2, Math.floor(tone)), blend = smooth((tone - band - 0.30) / 0.40);
      const warm = Math.min(0.8, Math.max(0, sample(warmth, sx, sy) / f * (0.25 + 0.90 * Math.min(1, Math.max(0, -gy * nz)))));
      const damp = sample(wet, sx, sy) / f + pigment * 0.35;
      const dim = 1 - 0.60 * darkness * smooth((age - 0.04) / 0.36);
      const k = j * width + i;
      cover[k] = alpha;
      for (let c = 0; c < 3; c++) {
        const gray = mix(TONES[band]![c]!, TONES[band + 1]![c]!, blend);
        rgb[k * 3 + c] = alpha * (mix(gray, WARM[c]!, warm) * dim + darkness * DARK[c]! + damp * WET[c]!);
      }
    }
  }
  return { cover, rgb, width, height, x, y };
}

export function puffPicture(puffs: readonly SmokePuff[], erode = true): Float32Array {
  return smokePicture(puffs, 0, 0, defaultView, 1, 1, erode).cover;
}

function smokeFragments(box: SmokeBox, width: number, height: number, scale = 1): number {
  const span = (lo: number, hi: number, limit: number) =>
    Math.max(0, Math.min(limit, Math.ceil(hi * scale - 0.5)) - Math.max(0, Math.ceil(lo * scale - 0.5)));
  return span(box.left, box.right, width) * span(box.top, box.bottom, height);
}

/** Compare fragment coverage of the submitted quads and the screen-space shaping rectangle. */
export function smokePixelWork(puffs: readonly SmokePuff[], width: number, height: number, zoom = 3,
  offsetX = 0, offsetY = 0) {
  const fieldWidth = Math.ceil(width / SMOKE_SCALE), fieldHeight = Math.ceil(height / SMOKE_SCALE);
  const matrix = { a: zoom, b: 0, c: 0, d: zoom, getX: (x: number) => x * zoom + offsetX,
    getY: (_x: number, y: number) => y * zoom + offsetY };
  const rect = { left: 0, right: 0, top: 0, bottom: 0 };
  const bounds = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
  let develop = 0, shaped = 0;
  for (const p of puffs) {
    if (!p.cover) continue;
    projectSmokePuff(rect, p, matrix, SEPARATE_REACH);
    develop += smokeFragments(rect, width, height, SMOKE_SCALE);
    projectSmokePuff(rect, p, matrix);
    shaped += smokeFragments(rect, fieldWidth, fieldHeight);
    extendSmokeBounds(bounds, rect, fieldWidth, fieldHeight);
  }
  smokeRectangle(rect, bounds, fieldWidth, fieldHeight);
  if (rect.right > rect.left && rect.bottom > rect.top) {
    shaped += smokeFragments(rect, width, height, SMOKE_SCALE);
  }
  return { develop, shaped };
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
