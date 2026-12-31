import { seeded } from '../src/flicker';
import type { FireSmoke } from '../src/fire-smoke';
import { smokeCases } from './fire-smoke-cases';

const GROUND = 64;
const VISIBLE = 5; // 8-bit luma levels against grey
export const FIRE_WIDTH = 28; // nominal 7 world px at four art px per world px
export const PICTURE = { width: 288, height: 208, x: 72, y: 180 };

export interface PicturePuff {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  shape: number;
  blend?: number;
  mirror: boolean;
  alpha: number;
}

/** The CPU equivalent of Phaser's linear sample, tint multiply and source-over blend on opaque ground. */
export function paintSmoke(
  pixels: Float32Array, stamps: Uint8ClampedArray[], width: number, height: number,
  puffs: readonly PicturePuff[], tint: (index: number) => number,
  bounds?: readonly { width: number; height: number }[],
) {
  const box = PICTURE;
  pixels.fill(GROUND);
  let count = 0, area = 0;
  for (const [i, p] of puffs.entries()) {
    if (!(p.alpha > 0)) continue;
    const color = tint(i);
    const luma = (0.2126 * (color >>> 16) + 0.7152 * ((color >>> 8) & 255) + 0.0722 * (color & 255)) / 255;
    const wide = p.width * 4, tall = p.height * 4;
    const cx = box.x + p.x * 4, cy = box.y + p.y * 4;
    const cos = Math.cos(p.rotation), sin = Math.sin(p.rotation);
    const rx = (Math.abs(cos) * wide + Math.abs(sin) * tall) / 2;
    const ry = (Math.abs(sin) * wide + Math.abs(cos) * tall) / 2;
    const mix = p.blend ?? 0;
    const first = stamps[p.shape]!;
    const next = stamps[p.shape + 1];
    const a = p.alpha * (1 - mix), b = p.alpha * mix;
    const firstBounds = bounds?.[p.shape], nextBounds = bounds?.[p.shape + 1];
    if (a > 0) {
      count++;
      area += wide * tall * (firstBounds ? firstBounds.width * firstBounds.height / (width * height) : 1);
    }
    if (b > 0) {
      count++;
      area += wide * tall * (nextBounds ? nextBounds.width * nextBounds.height / (width * height) : 1);
    }
    for (let y = Math.max(0, Math.floor(cy - ry)); y < Math.min(box.height, cy + ry); y++) {
      for (let x = Math.max(0, Math.floor(cx - rx)); x < Math.min(box.width, cx + rx); x++) {
        const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
        const u = ((dx * cos + dy * sin) / wide * (p.mirror ? -1 : 1) + 0.5) * width;
        const v = (0.5 + (dy * cos - dx * sin) / tall) * height;
        if (u < 0 || u >= width || v < 0 || v >= height) continue;
        const sx = Math.max(0, Math.min(width - 1, u - 0.5)), sy = Math.max(0, Math.min(height - 1, v - 0.5));
        const ix = Math.floor(sx), iy = Math.floor(sy);
        const rx = (Math.min(width - 1, ix + 1) - ix) * 4;
        const ry = (Math.min(height - 1, iy + 1) - iy) * width * 4;
        const at = (iy * width + ix) * 4;
        const tx = sx - ix, ty = sy - iy;
        const tl = (1 - tx) * (1 - ty), tr = tx * (1 - ty), bl = (1 - tx) * ty, br = tx * ty;
        const pixel = y * box.width + x;
        const over = (value: number, stamp: Uint8ClampedArray, opacity: number) => {
          const right = at + rx, bottom = at + ry, corner = at + rx + ry;
          const da = stamp[at + 3]! * tl, db = stamp[right + 3]! * tr;
          const dc = stamp[bottom + 3]! * bl, dd = stamp[corner + 3]! * br;
          const alpha = da + db + dc + dd;
          const light = stamp[at]! * da + stamp[right]! * db + stamp[bottom]! * dc + stamp[corner]! * dd;
          return value + (luma * light - value * alpha) * opacity / 255;
        };
        const value = over(pixels[pixel]!, first, a);
        pixels[pixel] = b > 0 && next ? over(value, next, b) : value;
      }
    }
  }
  return { count, area };
}

const median = (list: number[]) => list.sort((a, b) => a - b)[list.length >> 1]!;

function plumeRows(pixels: Float32Array) {
  const rows: { width: number; torn: boolean }[] = [];
  let downwind = 0, height = 0;
  const box = PICTURE;
  for (let up = 1; up <= box.y; up++) {
    const start = (box.y - up) * box.width;
    let run = 0, first = -1, last = -1, torn = false;
    for (let x = 0; x < box.width; x++) {
      run = Math.abs(pixels[start + x]! - GROUND) >= VISIBLE ? run + 1 : 0;
      if (run < 2) continue;
      if (first < 0) first = x - 1;
      if (last >= 0 && x - 1 - last >= 3) torn = true;
      last = x;
    }
    rows.push({ width: first < 0 ? 0 : last - first + 1, torn });
    if (first < 0) continue;
    height = up;
    if (up > 4) downwind = Math.max(downwind, last - box.x);
  }
  const band = (from: number, to: number) => median(rows.slice(from - 1, Math.max(from, to)).map(row => row.width));
  const aloft = rows.slice(Math.floor(height / 3), height);
  return {
    height, downwind, foot: band(5, 12), middle: band(Math.round(height / 2), Math.round(2 * height / 3)),
    open: band(Math.round(2 * height / 3) - 4, Math.round(2 * height / 3) + 4),
    top: band(Math.round(2 * height / 3), Math.round(5 * height / 6)),
    gaps: aloft.filter(row => row.torn).length / Math.max(1, aloft.length),
  };
}

export function pictureAir(strength: number) {
  return { ...smokeCases[1]!.air, dark: 0.2, wind: { strength, direction: 0, gustiness: 0.35 } };
}

export interface PictureSmoke {
  air: FireSmoke['air'];
  lean: number;
  tipRise?: number;
  windAtHeight?: (x: number, y: number, height: number) => number;
  rootX: number;
  rootY: number;
  glow: number;
  wisps: PicturePuff[];
}

export function plumePicture<S extends PictureSmoke>(
  make: (seed: () => number, camp: boolean) => S, step: (smoke: S, time: number, cap: number) => void,
  render: (smoke: S, pixels: Float32Array) => { count: number; area: number }, strength: number, hz: number, cap: number,
  sheet?: (pixels: Float32Array, frame: number) => void,
) {
  const rows: ReturnType<typeof plumeRows>[] = [];
  let count = 0, area = 0, jump = 0, jumpAt = { seed: 0, time: 0 };
  for (const seed of sheet ? [19] : [5, 19, 38]) {
    const smoke = make(seeded(seed), true);
    smoke.air = pictureAir(strength);
    smoke.tipRise = 1;
    let time = 0;
    smoke.windAtHeight = (x, _y, height) => strength * (1 + 0.16 * Math.sin(time / 520 - height / 33 + x / 28));
    let previous = new Float32Array(PICTURE.width * PICTURE.height);
    let pixels = new Float32Array(previous.length);
    const begin = 8 * hz;
    for (let frame = 0; frame < begin + (sheet ? 1.8 : 2.4) * hz; frame++) {
      time = frame * 1000 / hz;
      smoke.lean = smoke.windAtHeight(0, 0, 0);
      step(smoke, time, cap);
      if (frame < begin) continue;
      const stats = render(smoke, pixels);
      if ((frame - begin) % (hz / 10) === 0) {
        rows.push(plumeRows(pixels));
        sheet?.(pixels, (frame - begin) / (hz / 10));
      }
      count = Math.max(count, stats.count);
      area = Math.max(area, stats.area);
      if (frame > begin) {
        let square = 0, n = 0;
        for (let i = 0; i < pixels.length; i++) {
          const a = pixels[i]!, b = previous[i]!;
          if (Math.abs(a - GROUND) < VISIBLE && Math.abs(b - GROUND) < VISIBLE) continue;
          square += (a - b) ** 2;
          n++;
        }
        const rms = Math.sqrt(square / (n || 1));
        if (rms > jump) {
          jump = rms;
          jumpAt = { seed, time };
        }
      }
      [pixels, previous] = [previous, pixels];
    }
  }
  const read = (key: keyof typeof rows[number]) => median(rows.map(r => r[key]));
  return {
    height: read('height'), downwind: read('downwind'), foot: read('foot'), middle: read('middle'),
    open: read('open'), top: read('top'), gaps: read('gaps'), count, area, jump, jumpAt,
    frames: rows.length,
  };
}
