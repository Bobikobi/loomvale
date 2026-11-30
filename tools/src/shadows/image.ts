/**
 * The small image operations the shadows check is made of, on plain typed arrays (no native module, so the check and its tests run anywhere pnpm does):
 * luma, a box mean, a square dilation and erosion, connected components, and the bit masks the capture carries.
 */

export interface Gray {
  w: number;
  h: number;
  data: Float32Array;
}

export interface Rgba {
  width: number;
  height: number;
  data: ArrayLike<number>;
}

/** BT.601 luma, 0 to 255. */
export function lumaOf(img: Rgba): Gray {
  const { width: w, height: h, data } = img;
  const out = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) out[i] = 0.299 * data[i * 4]! + 0.587 * data[i * 4 + 1]! + 0.114 * data[i * 4 + 2]!;
  return { w, h, data: out };
}

/** The mean of the (2r+1)-square window round every pixel, the window clipped at the edges (an integral image: one pass, whatever r). */
export function boxMean(g: Gray, r: number): Gray {
  const { w, h, data } = g;
  const sw = w + 1;
  const sum = new Float64Array(sw * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += data[y * w + x]!;
      sum[(y + 1) * sw + x + 1] = sum[y * sw + x + 1]! + row;
    }
  }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(w, x + r + 1);
      const s = sum[y1 * sw + x1]! - sum[y0 * sw + x1]! - sum[y1 * sw + x0]! + sum[y0 * sw + x0]!;
      out[y * w + x] = s / ((x1 - x0) * (y1 - y0));
    }
  }
  return { w, h, data: out };
}

/** A mask dilated by a square of radius r (separable: a row pass and a column pass). */
export function dilate(mask: Uint8Array, w: number, h: number, r: number): Uint8Array {
  if (r <= 0) return mask;
  const tmp = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let last = -1e9;
    for (let x = 0; x < w; x++) {
      if (mask[row + x]) { last = x; tmp[row + x] = 1; } else if (x - last <= r) tmp[row + x] = 1;
    }
    last = 1e9;
    for (let x = w - 1; x >= 0; x--) {
      if (mask[row + x]) last = x; else if (last - x <= r) tmp[row + x] = 1;
    }
  }
  const out = new Uint8Array(w * h);
  for (let x = 0; x < w; x++) {
    let last = -1e9;
    for (let y = 0; y < h; y++) {
      if (tmp[y * w + x]) { last = y; out[y * w + x] = 1; } else if (y - last <= r) out[y * w + x] = 1;
    }
    last = 1e9;
    for (let y = h - 1; y >= 0; y--) {
      if (tmp[y * w + x]) last = y; else if (last - y <= r) out[y * w + x] = 1;
    }
  }
  return out;
}

/** A mask eroded by a square of radius r (the dilation of its complement, complemented). */
export function erode(mask: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const inv = new Uint8Array(w * h);
  for (let i = 0; i < inv.length; i++) inv[i] = mask[i] ? 0 : 1;
  const d = dilate(inv, w, h, r);
  const out = new Uint8Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = d[i] ? 0 : 1;
  return out;
}

export interface Components {
  /** 0 is the background; the components are labelled from 1 */
  labels: Int32Array;
  /** pixels per label, index 0 unused */
  sizes: number[];
}

/** 4-connected components of a mask. */
export function components(mask: Uint8Array, w: number, h: number): Components {
  const labels = new Int32Array(w * h);
  const sizes: number[] = [0];
  const stack: number[] = [];
  for (let s = 0; s < w * h; s++) {
    if (!mask[s] || labels[s]) continue;
    const id = sizes.length;
    let n = 0;
    labels[s] = id;
    stack.push(s);
    while (stack.length) {
      const p = stack.pop()!;
      const x = p % w;
      n++;
      if (x > 0 && mask[p - 1] && !labels[p - 1]) { labels[p - 1] = id; stack.push(p - 1); }
      if (x < w - 1 && mask[p + 1] && !labels[p + 1]) { labels[p + 1] = id; stack.push(p + 1); }
      if (p >= w && mask[p - w] && !labels[p - w]) { labels[p - w] = id; stack.push(p - w); }
      if (p < w * h - w && mask[p + w] && !labels[p + w]) { labels[p + w] = id; stack.push(p + w); }
    }
    sizes.push(n);
  }
  return { labels, sizes };
}

/** A bit mask (row-major, most significant bit first, base64) back into one byte a pixel. */
export function unpackBits(b64: string, w: number, h: number): Uint8Array {
  const bytes = Buffer.from(b64, 'base64');
  const out = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) out[i] = (bytes[i >> 3]! >> (7 - (i & 7))) & 1;
  return out;
}

/** The inverse of unpackBits, for the fixtures. */
export function packBits(mask: ArrayLike<number>): string {
  const bytes = Buffer.alloc(Math.ceil(mask.length / 8));
  for (let i = 0; i < mask.length; i++) if (mask[i]) bytes[i >> 3]! |= 128 >> (i & 7);
  return bytes.toString('base64');
}

/** The p-th percentile (0 to 1) of a list of numbers, by sorting a copy. */
export function percentile(values: ArrayLike<number>, p: number): number {
  const a = Float32Array.from(values as ArrayLike<number>).sort();
  if (a.length === 0) return 0;
  return a[Math.min(a.length - 1, Math.max(0, Math.floor(p * (a.length - 1))))]!;
}

/**
 * For every pixel of a w x h grid, the vector to the nearest source pixel (the 8SSEDT sweep: two passes that carry the nearest source's offset along, so it is the true nearest in all but
 * the rarest cases, and a pixel's distance is the vector's length). Where there is no source at all the offsets are 9999.
 */
export function nearestOffsets(src: Uint8Array, w: number, h: number): { dx: Int16Array; dy: Int16Array } {
  const dx = new Int16Array(w * h);
  const dy = new Int16Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (src[i]) { dx[i] = 0; dy[i] = 0; } else { dx[i] = 9999; dy[i] = 9999; }
  }
  const d2 = (i: number): number => dx[i]! * dx[i]! + dy[i]! * dy[i]!;
  const take = (i: number, x: number, y: number, ox: number, oy: number): void => {
    const nx = x + ox;
    const ny = y + oy;
    if (nx < 0 || ny < 0 || nx >= w || ny >= h) return;
    const j = ny * w + nx;
    if (dx[j] === 9999) return;
    const cx = dx[j]! - ox;
    const cy = dy[j]! - oy;
    if (cx * cx + cy * cy < d2(i)) { dx[i] = cx; dy[i] = cy; }
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) { const i = y * w + x; take(i, x, y, -1, 0); take(i, x, y, 0, -1); take(i, x, y, -1, -1); take(i, x, y, 1, -1); }
    for (let x = w - 1; x >= 0; x--) take(y * w + x, x, y, 1, 0);
  }
  for (let y = h - 1; y >= 0; y--) {
    for (let x = w - 1; x >= 0; x--) { const i = y * w + x; take(i, x, y, 1, 0); take(i, x, y, 0, 1); take(i, x, y, -1, 1); take(i, x, y, 1, 1); }
    for (let x = 0; x < w; x++) take(y * w + x, x, y, -1, 0);
  }
  return { dx, dy };
}
