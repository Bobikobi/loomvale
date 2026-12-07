/**
 * The view-angle ruler (issue #1169): the camera's pitch read from a round thing lying on the ground.
 *
 * A circle on the ground, seen from a camera that looks down at `pitch` degrees from the horizon (0 = level, 90 = straight down), is an
 * ellipse whose short axis over its long axis is sin(pitch). So the pitch of a drawing can be read from a flat round feature in it,
 * whatever the drawing's style, size or place in an index. The reading holds only for a feature that is flat and round: a ring of
 * stones, a pit, a pond, a disc. It does not hold for anything with height (a tall rim reads up to 14 degrees high in the first test),
 * and it says nothing of a tree, a bush, a rock, a figure or a box. The index (`valley-angles.ts`) keeps that line: only the sprites
 * its class list names as flat and round are measured, every other sprite is listed as not measured and never given a number.
 *
 * The ellipse is the one with the same centre and second moments as the opaque pixels (a filled ellipse of semi-axes a, b has a
 * variance of a^2/4 and b^2/4 along its axes), so no outline has to be traced. `fit` is how much of the union that ellipse covers
 * with the real shape: 1 for a perfect ellipse, about 0.8 for a rectangle, about 0.6 for a ring of low-poly stones. It tells a blob
 * from a round thing only roughly; that a feature IS flat and round is the curator's call (`classes.json`), not the fit's.
 */

export interface Mask {
  w: number;
  h: number;
  /** 1 where the pixel is at least half opaque */
  on: Uint8Array;
}

export interface Frame {
  /** the first column of the frame in the sheet, and its width */
  x: number;
  w: number;
}

/** The mask of one frame of an RGBA picture (the whole picture when `frame` is not given). */
export function maskOf(rgba: Uint8Array | Buffer, width: number, height: number, frame?: Frame): Mask {
  const x0 = frame?.x ?? 0;
  const w = frame?.w ?? width;
  const on = new Uint8Array(w * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < w; x++) on[y * w + x] = rgba[((y * width + x0 + x) << 2) + 3]! >= 128 ? 1 : 0;
  }
  return { w, h: height, on };
}

export interface Disc {
  /** short axis over long axis of the ellipse of the shape */
  ratio: number;
  /** asin of the ratio, in degrees: the camera's pitch if the shape is a flat circle */
  pitch: number;
  /** the share of the union of the shape and its ellipse that both cover (1 = the shape is an ellipse) */
  fit: number;
  /** the full axes of the ellipse in pixels */
  major: number;
  minor: number;
  /** the angle of the long axis from the horizontal, in degrees (a flat circle seen from the front has 0) */
  tilt: number;
  /** opaque pixels */
  area: number;
}

export const pitchOfRatio = (ratio: number): number => (Math.asin(Math.min(1, Math.max(0, ratio))) * 180) / Math.PI;

/** The ellipse of the opaque pixels, or null for a shape too small or too thin to read (under 12 pixels, or under 2 pixels across its short way). */
export function discOf(m: Mask): Disc | null {
  let n = 0;
  let sx = 0;
  let sy = 0;
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) if (m.on[y * m.w + x]) { n++; sx += x + 0.5; sy += y + 0.5; }
  if (n < 12) return null;
  const cx = sx / n;
  const cy = sy / n;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (let y = 0; y < m.h; y++) {
    for (let x = 0; x < m.w; x++) {
      if (!m.on[y * m.w + x]) continue;
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      sxx += dx * dx;
      syy += dy * dy;
      sxy += dx * dy;
    }
  }
  // a pixel is a unit square, not a point: its own variance of 1/12 per axis belongs to the shape
  const vxx = sxx / n + 1 / 12;
  const vyy = syy / n + 1 / 12;
  const vxy = sxy / n;
  const mean = (vxx + vyy) / 2;
  const diff = Math.hypot((vxx - vyy) / 2, vxy);
  const l1 = mean + diff;
  const l2 = mean - diff;
  const a = 2 * Math.sqrt(l1);
  const b = 2 * Math.sqrt(l2);
  if (b * 2 < 2) return null; // a line of pixels has no short axis to read
  const theta = 0.5 * Math.atan2(2 * vxy, vxx - vyy);
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  let inter = 0;
  let uni = 0;
  for (let y = 0; y < m.h; y++) {
    for (let x = 0; x < m.w; x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      const u = (dx * c + dy * s) / a;
      const v = (-dx * s + dy * c) / b;
      const inE = u * u + v * v <= 1;
      const inS = m.on[y * m.w + x] === 1;
      if (inE && inS) inter++;
      if (inE || inS) uni++;
    }
  }
  const ratio = b / a;
  return { ratio, pitch: pitchOfRatio(ratio), fit: uni === 0 ? 0 : inter / uni, major: 2 * a, minor: 2 * b, tilt: (theta * 180) / Math.PI, area: n };
}

/**
 * The error band, in degrees, of a reading from a flat round feature. From renders of known pitch (15, 35, 50, 70 degrees) of a flat
 * ring of stones: within 5 degrees at every pitch; the band is kept a little wider because a drawing is less regular than a render.
 */
export const FLAT_BAND_DEG = 6;

export interface Reading {
  pitch: number;
  band: number;
  fit: number;
  /** a reading that should not be trusted, and why; empty when none */
  warn: string[];
}

/** The reading of a flat round feature, with its band and what is wrong with it, if anything. */
export function readFlatRound(m: Mask): Reading | null {
  const d = discOf(m);
  if (d === null) return null;
  const warn: string[] = [];
  if (d.fit < 0.45) warn.push(`the shape fills only ${Math.round(d.fit * 100)}% of its ellipse: not round`);
  if (Math.abs(d.tilt) > 15 && Math.abs(Math.abs(d.tilt) - 180) > 15) warn.push(`the long axis is tilted ${Math.round(d.tilt)} degrees: a flat circle is level`);
  if (Math.min(d.major, d.minor) < 6) warn.push('under 6 pixels across: too small to read');
  return { pitch: d.pitch, band: FLAT_BAND_DEG, fit: d.fit, warn };
}
