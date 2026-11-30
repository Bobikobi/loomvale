/**
 * What one piece is in a frame, and where the sun says its shadow lies: the piece's alpha as the page drew it (the capture's bit mask), its foot, and the region the
 * engine's own cast rule (game/src/cast.ts: the one place that holds the shear, the length cap and the rounding) puts its shadow in at a minute.
 */
import { maskOfAlpha, shadowOf, sunAt, sunTableOf, type Sun } from '../../../game/src/cast';
import { unpackBits } from './image';

/** one piece of a captured frame, as capture.ts records it */
export interface PieceRecord {
  kind: 'piece' | 'kit' | 'figure';
  id: number | null;
  objKind: string | null;
  tex: string;
  /** frame pixels: left, top, width, height */
  box: [number, number, number, number];
  mass: boolean;
  caster: { mode: string; enabled: boolean; layer: string } | null;
  mask: string;
}

export interface Piece {
  /** `piece 396`, `kit <sprite>`, `figure` */
  name: string;
  rec: PieceRecord;
  /** the alpha, one byte a pixel, over rec.box */
  alpha: Uint8Array;
  /** the lowest solid row and the middle of the solid run(s) on it, in frame pixels; the topmost solid row; the widest row's width */
  foot: { x: number; y: number };
  top: number;
  width: number;
  height: number;
  solid: number;
  /** the piece's base: its solid pixels on its lowest three rows (a foot is rarely one clean row), in frame pixels. A wall's base is the whole length of it, a tree's the trunk. */
  base: { x: number; y: number }[];
}

export function pieceOf(rec: PieceRecord): Piece | undefined {
  const [left, top, w, h] = rec.box;
  const alpha = unpackBits(rec.mask, w, h);
  let feet = -1;
  let first = -1;
  let widest = 0;
  let solid = 0;
  for (let y = 0; y < h; y++) {
    let n = 0;
    for (let x = 0; x < w; x++) n += alpha[y * w + x]!;
    solid += n;
    if (n > 0) {
      if (first < 0) first = y;
      feet = y;
    }
    widest = Math.max(widest, n);
  }
  if (feet < 0) return undefined;
  // the middle of the solid pixels on the lowest rows (the lowest three: a foot is rarely a single clean row)
  let sx = 0;
  let sn = 0;
  const base: { x: number; y: number }[] = [];
  for (let y = Math.max(first, feet - 2); y <= feet; y++) {
    for (let x = 0; x < w; x++) {
      if (alpha[y * w + x]) {
        sx += x;
        sn++;
        base.push({ x: left + x, y: top + y });
      }
    }
  }
  const name = rec.kind === 'piece' ? `piece ${rec.id}` : rec.kind === 'figure' ? 'figure' : `kit ${rec.tex.split('/').pop()}`;
  return { name, rec, alpha, foot: { x: left + sx / sn, y: top + feet }, top: top + first, width: widest, height: feet - first + 1, solid, base };
}

/** The sun at a minute, from the page's own table (a painted land replaces the bundle's with the rows of its light). */
export function sunOf(table: { alpha: number; cap: number; keys: { at: string; right: number; down: number }[] }, minute: number): Sun {
  return sunAt(sunTableOf(table), minute);
}

/** The direction of the shadow on the screen, in degrees (0 = right, 90 = down the screen, -90 = up): the angle of (sx, sy). */
export function sunDegrees(sun: Pick<Sun, 'sx' | 'sy'>): number {
  return (Math.atan2(sun.sy, sun.sx) * 180) / Math.PI;
}

/** The smallest angle between two directions, in degrees (0 to 180). */
export function angleBetween(a: number, b: number): number {
  const d = Math.abs(((a - b) % 360) + 360) % 360;
  return d > 180 ? 360 - d : d;
}

/**
 * How far under the feet a painted land's shadow starts, as a share of the piece's frame height (game/src/cast-layer.ts: "the standard's shadow starts a little under the feet, by 3% of the
 * piece's height", `Math.trunc(frame.cutHeight * 0.03)` layer pixels). The engine keeps the number inline, so a test (shadows.test.ts) reads that line and fails if it changes: this is the one
 * place the check holds it.
 */
export const START_UNDER = 0.03;

/**
 * The region of the frame the engine's rule puts a piece's shadow in at this sun: its alpha sheared by the sun, row by row, from the foot (the lowest solid row), as one byte a
 * pixel over the whole frame. The shadow's own piece is NOT taken out (the caller does that: a nearer piece covers it, and so does the piece itself).
 */
export function expectedCast(p: Piece, sun: Sun, frame: { w: number; h: number }, zoom = 3): Uint8Array {
  const out = new Uint8Array(frame.w * frame.h);
  if (!sun.up) return out;
  const [left, top, w, h] = p.rec.box;
  const mask = maskOfAlpha(p.alpha, w, h);
  const s = shadowOf(mask, sun);
  // the shadow's row 0 lies on the lowest solid row, and a painted land moves it down by START_UNDER of the frame's height, in whole art pixels
  const feetRow = top + mask.feet + Math.round(zoom) * Math.trunc((h / Math.round(zoom)) * START_UNDER);
  for (const sp of s.spans) {
    const y = feetRow + sp.y;
    if (y < 0 || y >= frame.h) continue;
    const x0 = Math.max(0, left + sp.x);
    const x1 = Math.min(frame.w, left + sp.x + sp.w);
    for (let x = x0; x < x1; x++) out[y * frame.w + x] = 1;
  }
  return out;
}

/** The pixels of all the pieces' alpha in one frame-sized mask (what is drawn over the ground: a shadow is not seen under it). */
export function piecesMask(pieces: readonly Piece[], frame: { w: number; h: number }): Uint8Array {
  const out = new Uint8Array(frame.w * frame.h);
  for (const p of pieces) {
    const [left, top, w, h] = p.rec.box;
    for (let y = 0; y < h; y++) {
      const fy = top + y;
      if (fy < 0 || fy >= frame.h) continue;
      for (let x = 0; x < w; x++) {
        const fx = left + x;
        if (fx >= 0 && fx < frame.w && p.alpha[y * w + x]) out[fy * frame.w + fx] = 1;
      }
    }
  }
  return out;
}
