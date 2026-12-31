/**
 * The picture of a halo (ground-halo.ts), from the silhouette of its thing to its white band: plain arithmetic on plain memory, made off the main thread (halo-worker.ts).
 */
import { PAINTED_SCREEN_PX_PER_ART_PX } from './contact';

/** the band, art px, and the same in the picture's texels (one a screen px) */
export const HALO_ART = 3;
export const HALO_WIDE = HALO_ART * PAINTED_SCREEN_PX_PER_ART_PX;
/** the empty texels round the silhouette: the band and one over */
export const HALO_ROOM = HALO_WIDE + 1;

/** A halo's picture, RGBA. */
export interface HaloPicture {
  w: number;
  h: number;
  px: Uint8ClampedArray<ArrayBuffer>;
}

/**
 * The band round a silhouette, alpha 0 to 255 a texel: empty on the thing itself (so a halo seen through leaves shows no thing), whole against its outline, falling to nothing `wide` texels out. Distances are a two-pass chamfer's
 * (1 straight, the root of 2 across).
 */
export function haloBand(solid: Uint8Array, w: number, h: number, wide: number): Uint8ClampedArray {
  const far = w + h;
  const dist = new Float32Array(solid.length);
  for (let k = 0; k < dist.length; k++) dist[k] = solid[k] ? 0 : far;
  // plain loops, no call a texel
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const k = y * w + x;
      let d = dist[k]!;
      if (d === 0) continue;
      if (x > 0 && dist[k - 1]! + 1 < d) d = dist[k - 1]! + 1;
      if (y > 0) {
        if (dist[k - w]! + 1 < d) d = dist[k - w]! + 1;
        if (x > 0 && dist[k - w - 1]! + Math.SQRT2 < d) d = dist[k - w - 1]! + Math.SQRT2;
        if (x < w - 1 && dist[k - w + 1]! + Math.SQRT2 < d) d = dist[k - w + 1]! + Math.SQRT2;
      }
      dist[k] = d;
    }
  }
  for (let y = h - 1; y >= 0; y--) {
    for (let x = w - 1; x >= 0; x--) {
      const k = y * w + x;
      let d = dist[k]!;
      if (d === 0) continue;
      if (x < w - 1 && dist[k + 1]! + 1 < d) d = dist[k + 1]! + 1;
      if (y < h - 1) {
        if (dist[k + w]! + 1 < d) d = dist[k + w]! + 1;
        if (x < w - 1 && dist[k + w + 1]! + Math.SQRT2 < d) d = dist[k + w + 1]! + Math.SQRT2;
        if (x > 0 && dist[k + w - 1]! + Math.SQRT2 < d) d = dist[k + w - 1]! + Math.SQRT2;
      }
      dist[k] = d;
    }
  }
  const out = new Uint8ClampedArray(solid.length);
  for (let k = 0; k < out.length; k++) {
    const d = dist[k]!;
    out[k] = d === 0 || d > wide ? 0 : d <= 1 ? 255 : Math.round(255 * ((wide + 1 - d) / wide) ** 1.5);
  }
  return out;
}

/** The halo of a silhouette `w` x `h`, 1 where the thing is: white, its band as the alpha, `HALO_ROOM` texels wider on every side. */
export function haloOfSolid(solid: Uint8Array, w: number, h: number): HaloPicture {
  const [bw, bh] = [w + 2 * HALO_ROOM, h + 2 * HALO_ROOM];
  const wide = new Uint8Array(bw * bh);
  for (let y = 0; y < h; y++) wide.set(solid.subarray(y * w, (y + 1) * w), (y + HALO_ROOM) * bw + HALO_ROOM);
  const band = haloBand(wide, bw, bh, HALO_WIDE);
  const px = new Uint8ClampedArray(bw * bh * 4).fill(255);
  for (let k = 0; k < band.length; k++) px[k * 4 + 3] = band[k]!;
  return { w: bw, h: bh, px };
}

/**
 * The silhouette of a picture's RGBA pixels (`cw` x `ch`) drawn at `w` x `h`: the thing is where its alpha is half or more. A texel takes the pixel its middle falls in, and on a
 * line between two the later one. The browser's own scaling is not asked: on such a line a worker's canvas takes the other pixel than the page's does, up to 90 texels an item.
 */
export function solidOf(rgba: ArrayLike<number>, cw: number, ch: number, w: number, h: number): Uint8Array {
  const solid = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = Math.floor(((2 * y + 1) * ch) / (2 * h)) * cw;
    for (let x = 0; x < w; x++) solid[y * w + x] = rgba[(row + Math.floor(((2 * x + 1) * cw) / (2 * w))) * 4 + 3]! >= 128 ? 1 : 0;
  }
  return solid;
}
