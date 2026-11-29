/**
 * The numbers of the painted gate's golden screens (public #1013): three per screen, taken from the stills by code, no eye.
 *
 *  1. luma p5 / p50 / p95 of the still (0 to 255, BT.601), so a frame gone dark or flat shows in a number;
 *  2. the detail ratio against the painting: the median of the 32 x 32 art-pixel blocks' Laplacian variance in the still, over the same median in the painting's
 *     own ground and walls at the same art pixels. Unmasked: every block that lies on the land counts, so no choice of "same content" pixels can bias it;
 *  3. the figure's lightness gap to the ground under her: the ground's mean luma in a ring round her (her own pixels and a margin left out) minus her mean luma,
 *     both read from two stills of one frame, with her and without. Positive: she is darker than her ground.
 *
 * Pure functions, so a test pins them; the page work is in painted-gate.ts.
 */

export interface Rgba {
  width: number;
  height: number;
  data: Uint8Array;
}

export interface Percentiles {
  p5: number;
  p50: number;
  p95: number;
}

const luma = (d: Uint8Array, i: number): number => 0.299 * d[i]! + 0.587 * d[i + 1]! + 0.114 * d[i + 2]!;

/** The p5, p50 and p95 of a still's luma (nearest rank). */
export function lumaPercentiles(png: Rgba): Percentiles {
  const n = png.width * png.height;
  const v = new Float32Array(n);
  for (let i = 0; i < n; i++) v[i] = luma(png.data, i * 4);
  v.sort();
  const at = (p: number): number => v[Math.min(n - 1, Math.max(0, Math.ceil((p / 100) * n) - 1))]!;
  return { p5: round1(at(5)), p50: round1(at(50)), p95: round1(at(95)) };
}

/** A still's luma read at the centres of `cols` x `rows` art pixels (nearest, the engine draws one art pixel as a square of device pixels). The grid starts `off` art pixels into a view `span` art pixels wide and tall. NaN where a picture has no pixel (alpha under 255). */
export function lumaAtArt(png: Rgba, cols: number, rows: number, off: [number, number] = [0, 0], span: [number, number] = [cols, rows]): Float32Array {
  const out = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    const y = Math.min(png.height - 1, Math.floor(((off[1] + r + 0.5) / span[1]) * png.height));
    for (let c = 0; c < cols; c++) {
      const x = Math.min(png.width - 1, Math.floor(((off[0] + c + 0.5) / span[0]) * png.width));
      const i = (y * png.width + x) * 4;
      out[r * cols + c] = png.data[i + 3]! < 255 ? NaN : luma(png.data, i);
    }
  }
  return out;
}

/** The variance of the 4-neighbour Laplacian over every whole `block` x `block` block of a luma grid; a block that holds a NaN is left out. */
export function blockLapVars(g: Float32Array, cols: number, rows: number, block = 32): number[] {
  const out: number[] = [];
  for (let by = 0; by + block <= rows; by += block) {
    for (let bx = 0; bx + block <= cols; bx += block) {
      let s = 0, s2 = 0, n = 0, bad = false;
      for (let y = by + 1; y < by + block - 1 && !bad; y++) {
        for (let x = bx + 1; x < bx + block - 1; x++) {
          const l = 4 * g[y * cols + x]! - g[(y - 1) * cols + x]! - g[(y + 1) * cols + x]! - g[y * cols + x - 1]! - g[y * cols + x + 1]!;
          if (Number.isNaN(l)) { bad = true; break; }
          s += l; s2 += l * l; n++;
        }
      }
      if (!bad && n > 0) out.push(s2 / n - (s / n) ** 2);
    }
  }
  return out;
}

/** How many whole blocks a luma grid holds, and how many of them are kept (no NaN): what the detail ratio's median is taken over. */
export function blockCount(g: Float32Array, cols: number, rows: number, block = 32): { kept: number; total: number } {
  return { kept: blockLapVars(g, cols, rows, block).length, total: Math.floor(rows / block) * Math.floor(cols / block) };
}

const median = (v: number[]): number => {
  if (!v.length) return NaN;
  const s = [...v].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

/** Detail of the still over the painting's (1 is the painting's own; under 1 is blurrier). NaN when no block lies on the land or the painting is flat. */
export function lapvarRatio(still: Float32Array, painting: Float32Array, cols: number, rows: number): number {
  // blocks are taken on the painting's valid area only: a NaN in the painting leaves the same block out of the still's count
  const masked = Float32Array.from(still, (v, i) => (Number.isNaN(painting[i]!) ? NaN : v));
  const a = median(blockLapVars(masked, cols, rows));
  const b = median(blockLapVars(painting, cols, rows));
  return b > 0 ? round2(a / b) : NaN;
}

/** Marks every pixel within `r` (a square window) of a marked pixel. */
export function dilate(mask: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const pass = (src: Uint8Array, horizontal: boolean): Uint8Array => {
    const out = new Uint8Array(w * h);
    const len = horizontal ? w : h;
    const lines = horizontal ? h : w;
    const pre = new Int32Array(len + 1);
    for (let l = 0; l < lines; l++) {
      for (let i = 0; i < len; i++) pre[i + 1] = pre[i]! + src[horizontal ? l * w + i : i * w + l]!;
      for (let i = 0; i < len; i++) {
        const lo = Math.max(0, i - r), hi = Math.min(len, i + r + 1);
        if (pre[hi]! - pre[lo]! > 0) out[horizontal ? l * w + i : i * w + l] = 1;
      }
    }
    return out;
  };
  return pass(pass(mask, true), false);
}

export interface FigureGap {
  /** her own pixels (those that differ between the two stills) */
  pixels: number;
  figure: number;
  ground: number;
  /** ground minus figure: positive when she is darker than the ground round her */
  gap: number;
}

/** The figure's lightness against the ground round her, from the same frame with her (`withFig`) and without (`bare`). `scale` is device pixels per art pixel; the ring is 80 art-pixel-thirds (80 device px at zoom 3) wide and leaves a margin of 8 round her. */
export function figureGap(withFig: Rgba, bare: Rgba, scale: number): FigureGap | undefined {
  const { width: w, height: h } = withFig;
  const mask = new Uint8Array(w * h);
  let pixels = 0;
  for (let i = 0; i < w * h; i++) {
    const j = i * 4;
    const d = Math.max(Math.abs(withFig.data[j]! - bare.data[j]!), Math.abs(withFig.data[j + 1]! - bare.data[j + 1]!), Math.abs(withFig.data[j + 2]! - bare.data[j + 2]!));
    if (d > 6) { mask[i] = 1; pixels++; }
  }
  if (pixels === 0) return undefined;
  const k = scale / 3;
  const near = dilate(mask, w, h, Math.round(80 * k));
  const margin = dilate(mask, w, h, Math.round(8 * k));
  let fs = 0, gs = 0, gn = 0;
  for (let i = 0; i < w * h; i++) {
    if (mask[i]) fs += luma(withFig.data, i * 4);
    else if (near[i] && !margin[i]) { gs += luma(bare.data, i * 4); gn++; }
  }
  if (gn === 0) return undefined;
  const figure = fs / pixels, ground = gs / gn;
  return { pixels, figure: round1(figure), ground: round1(ground), gap: round1(ground - figure) };
}

const round1 = (v: number): number => Math.round(v * 10) / 10;
const round2 = (v: number): number => Math.round(v * 100) / 100;
