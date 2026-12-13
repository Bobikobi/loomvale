/**
 * The video mode of the angle ruler: the camera's pitch of a clip, read from a flat round feature (a ring, a platform's top edge)
 * by fitting an ellipse to the EDGE points around it, frame by frame.
 *
 * Why not the alpha ruler (`ruler.ts`): that one reads the outline of the opaque pixels, and a video frame is opaque everywhere, so the
 * answer is the canvas's own ellipse (asin(360/640) = 34.2 on every 640 x 360 frame, whatever it shows). A platform cut out by hand
 * reads its whole outline, side wall included, up to 30 degrees too high. This mode looks only at the edge between the ring (or the
 * platform's top face) and what lies around it.
 *
 * The method, step by step:
 *  1. every 8th frame (the decoder in `video.ts`);
 *  2. a start ellipse: the largest bright blob (the platform), or the saturated ring, or one given by hand (`--init`);
 *  3. Canny edges (blur 1.2 px, thresholds 40 and 110, the strongest colour channel decides) in an annulus 0.9 to 1.1 of the start ellipse;
 *  4. an ellipse fitted to those points, then two rounds of dropping the points more than 1.6 px off it;
 *  5. a frame is kept only when its fit has 40 or more points, a tilt of 6 degrees or less, and a long axis within 30 percent of the
 *     clip's median (the rms residual is reported, not a filter: on S1b a cap of 0.8 px dropped 7 of 15 clean frames and moved nothing);
 *  6. the pitch is asin(short / long) of the median frame, raw, and the same minus the method's measured bias.
 *
 * Known limit, stated and not hidden: a ring that is pale against its floor (the elf's) gives no edge in the annulus, so no fit and no
 * number; such a clip needs a hand fit, good to about 2 degrees. This tool answers "no fit" for it and never a number from a wrong ellipse.
 */

/** An RGB frame, 3 bytes a pixel, row by row. */
export interface Frame {
  w: number;
  h: number;
  rgb: Uint8Array | Buffer;
}

/** The start ellipse: centre and semi-axes, the long one along x (the ring is level). */
export interface Ellipse {
  cx: number;
  cy: number;
  a: number;
  b: number;
}

/** An ellipse by its full axes, as OpenCV names them; `tilt` is the long axis's angle from the horizontal, in degrees (-90..90). */
export interface Fitted {
  cx: number;
  cy: number;
  major: number;
  minor: number;
  tilt: number;
}

export interface Fit extends Fitted {
  /** the camera pitch this frame says: asin(minor / major), degrees */
  pitch: number;
  /** points the last fit used */
  n: number;
  /** root-mean-square distance of those points from the fit, in pixels of the short semi-axis */
  rms: number;
}

/** Canny's thresholds and blur (the verdict method's), the annulus and the outlier rule. */
export const METHOD = { sigma: 1.2, low: 40, high: 110, annulus: [0.9, 1.1], dropPx: 1.6, rounds: 2, minPoints: 40, maxTilt: 6, majorBand: 0.3, maxSpread: 5, every: 8 } as const;

/**
 * The verdict method's own bias on a clean blurred ellipse of true pitch 30 (the edge sits just outside the blurred edge on both axes,
 * which lengthens the short axis more, in proportion, than the long one): 1.2 degrees, measured with the OpenCV original on synthetic
 * ellipses blurred at sigma 1.5 to 2. Subtracted in `calibrated`, never in `raw`. This port reads the same raw numbers as the original
 * on the two real clips it was compared with (S1b 31.1 and 31.1, W1 21.0 and 20.9), and +0.1 on a clean anti-aliased synthetic started
 * from the exact ellipse: so `raw` is the number to compare with earlier readings, and `calibrated` is the original's own correction.
 */
export const BIAS_DEG = 1.2;

// ---------------------------------------------------------------------------------------------------------------------------------
// the ellipse fit: the direct least squares of Halir and Flusser (numerically stable form of Fitzgibbon's), on centred, scaled points

type V3 = [number, number, number];
type M3 = [V3, V3, V3];

const mul = (a: M3, b: M3): M3 => a.map((r) => [0, 1, 2].map((j) => r[0]! * b[0]![j]! + r[1]! * b[1]![j]! + r[2]! * b[2]![j]!)) as M3;

function inv3(m: M3): M3 | null {
  const [[a, b, c], [d, e, f], [g, h, i]] = m;
  const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  if (Math.abs(det) < 1e-300) return null;
  return [
    [(e * i - f * h) / det, (c * h - b * i) / det, (b * f - c * e) / det],
    [(f * g - d * i) / det, (a * i - c * g) / det, (c * d - a * f) / det],
    [(d * h - e * g) / det, (b * g - a * h) / det, (a * e - b * d) / det],
  ];
}

const cross = (u: V3, v: V3): V3 => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
const norm = (v: V3): number => Math.hypot(v[0], v[1], v[2]);

/** The real roots of x^3 + p x^2 + q x + r. */
function cubicRoots(p: number, q: number, r: number): number[] {
  const a = q - (p * p) / 3;
  const b = r - (p * q) / 3 + (2 * p * p * p) / 27;
  const shift = -p / 3;
  const disc = (b * b) / 4 + (a * a * a) / 27;
  if (disc > 0) {
    const s = Math.sqrt(disc);
    return [Math.cbrt(-b / 2 + s) + Math.cbrt(-b / 2 - s) + shift];
  }
  if (a === 0) return [shift];
  const m = 2 * Math.sqrt(-a / 3);
  const arg = Math.max(-1, Math.min(1, (3 * b) / (a * m)));
  const th = Math.acos(arg) / 3;
  return [0, 1, 2].map((k) => m * Math.cos(th - (2 * Math.PI * k) / 3) + shift);
}

/**
 * The ellipse through the points (x, y), or null for fewer than 6 points, a line, or no ellipse.
 * Direct least squares with the ellipse constraint 4ac - b^2 = 1: the conic is the eigenvector of a 3 x 3 matrix with 4ac - b^2 > 0.
 */
export function fitEllipse(points: ArrayLike<readonly [number, number]>): Fitted | null {
  const n = points.length;
  if (n < 6) return null;
  let mx = 0;
  let my = 0;
  for (let i = 0; i < n; i++) {
    mx += points[i]![0];
    my += points[i]![1];
  }
  mx /= n;
  my /= n;
  let s = 0;
  for (let i = 0; i < n; i++) s += Math.hypot(points[i]![0] - mx, points[i]![1] - my);
  s /= n;
  if (!(s > 1e-9)) return null;
  const S1: M3 = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  const S2: M3 = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  const S3: M3 = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let i = 0; i < n; i++) {
    const x = (points[i]![0] - mx) / s;
    const y = (points[i]![1] - my) / s;
    const d1: V3 = [x * x, x * y, y * y];
    const d2: V3 = [x, y, 1];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        S1[r]![c]! += d1[r]! * d1[c]!;
        S2[r]![c]! += d1[r]! * d2[c]!;
        S3[r]![c]! += d2[r]! * d2[c]!;
      }
    }
  }
  const S3i = inv3(S3);
  if (S3i === null) return null;
  // T = -S3^-1 S2^T ; M = S1 + S2 T ; M = C1^-1 M, with C1 = [[0,0,2],[0,-1,0],[2,0,0]]
  const S2t: M3 = [[S2[0]![0]!, S2[1]![0]!, S2[2]![0]!], [S2[0]![1]!, S2[1]![1]!, S2[2]![1]!], [S2[0]![2]!, S2[1]![2]!, S2[2]![2]!]];
  const T = mul(S3i, S2t).map((r) => r.map((v) => -v)) as M3;
  const S2T = mul(S2, T);
  const M0: M3 = [0, 1, 2].map((r) => [0, 1, 2].map((c) => S1[r]![c]! + S2T[r]![c]!)) as M3;
  const M: M3 = [[M0[2]![0]! / 2, M0[2]![1]! / 2, M0[2]![2]! / 2], [-M0[1]![0]!, -M0[1]![1]!, -M0[1]![2]!], [M0[0]![0]! / 2, M0[0]![1]! / 2, M0[0]![2]! / 2]];
  const tr = M[0]![0]! + M[1]![1]! + M[2]![2]!;
  const minors = M[0]![0]! * M[1]![1]! - M[0]![1]! * M[1]![0]! + (M[0]![0]! * M[2]![2]! - M[0]![2]! * M[2]![0]!) + (M[1]![1]! * M[2]![2]! - M[1]![2]! * M[2]![1]!);
  const det = M[0]![0]! * (M[1]![1]! * M[2]![2]! - M[1]![2]! * M[2]![1]!) - M[0]![1]! * (M[1]![0]! * M[2]![2]! - M[1]![2]! * M[2]![0]!) + M[0]![2]! * (M[1]![0]! * M[2]![1]! - M[1]![1]! * M[2]![0]!);
  let best: V3 | null = null;
  for (const lam of cubicRoots(-tr, minors, -det)) {
    const A: M3 = [[M[0]![0]! - lam, M[0]![1]!, M[0]![2]!], [M[1]![0]!, M[1]![1]! - lam, M[1]![2]!], [M[2]![0]!, M[2]![1]!, M[2]![2]! - lam]];
    let v: V3 | null = null;
    let top = 0;
    for (const [i, j] of [[0, 1], [0, 2], [1, 2]] as const) {
      const c = cross(A[i]!, A[j]!);
      const m = norm(c);
      if (m > top) {
        top = m;
        v = c;
      }
    }
    if (v === null || top < 1e-300) continue;
    const cond = 4 * v[0] * v[2] - v[1] * v[1];
    if (cond > 0 && (best === null || cond / (norm(v) ** 2) > (4 * best[0] * best[2] - best[1] * best[1]) / (norm(best) ** 2))) best = v;
  }
  if (best === null) return null;
  const a1 = best;
  const a2: V3 = [0, 1, 2].map((r) => T[r]![0]! * a1[0] + T[r]![1]! * a1[1] + T[r]![2]! * a1[2]) as V3;
  const [A, B, C] = a1;
  const [D, E, F] = a2;
  // the conic A x^2 + B xy + C y^2 + D x + E y + F = 0 in the normalised frame: centre, then axes
  const den = 4 * A * C - B * B;
  if (!(den > 0)) return null;
  const ux = (B * E - 2 * C * D) / den;
  const uy = (B * D - 2 * A * E) / den;
  const F0 = A * ux * ux + B * ux * uy + C * uy * uy + D * ux + E * uy + F;
  const mean = (A + C) / 2;
  const diff = Math.hypot((A - C) / 2, B / 2);
  const l1 = mean + diff;
  const l2 = mean - diff;
  if (!(l1 > 0 && l2 > 0 && -F0 > 0)) return null;
  const semiA = Math.sqrt(-F0 / l2); // the longer one belongs to the smaller eigenvalue
  const semiB = Math.sqrt(-F0 / l1);
  // the long axis lies along the eigenvector of the smaller eigenvalue: a quarter turn from the direction of the larger one
  const theta = 0.5 * Math.atan2(B, A - C) + Math.PI / 2;
  let deg = (theta * 180) / Math.PI;
  deg = ((((deg + 90) % 180) + 180) % 180) - 90;
  return { cx: mx + s * ux, cy: my + s * uy, major: 2 * s * semiA, minor: 2 * s * semiB, tilt: deg };
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Canny on the colour frame, as OpenCV does it: blur, Sobel of every channel, the strongest channel decides, thin by the gradient's
// direction, keep what is above the high threshold and what touches it above the low one

function gauss(sigma: number): Float64Array {
  const radius = ((Math.round(sigma * 6 + 1) | 1) - 1) / 2; // OpenCV's kernel size for a sigma: round(6 sigma + 1), made odd
  const k = new Float64Array(2 * radius + 1);
  let sum = 0;
  for (let i = -radius; i <= radius; i++) {
    k[i + radius] = Math.exp(-(i * i) / (2 * sigma * sigma));
    sum += k[i + radius]!;
  }
  for (let i = 0; i < k.length; i++) k[i]! /= sum;
  return k;
}

/** The plane `ch` (0..2) of the region (x0, y0, w, h) of the frame, blurred, rounded to whole levels, edges mirrored. */
function blurPlane(f: Frame, ch: number, x0: number, y0: number, w: number, h: number, k: Float64Array): Uint8Array {
  const r = (k.length - 1) / 2;
  const tmp = new Float64Array(w * h);
  const at = (x: number, y: number): number => f.rgb[(Math.min(f.h - 1, Math.max(0, y)) * f.w + Math.min(f.w - 1, Math.max(0, x))) * 3 + ch]!;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let i = -r; i <= r; i++) s += k[i + r]! * at(x0 + x + i, y0 + y);
      tmp[y * w + x] = s;
    }
  }
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let i = -r; i <= r; i++) s += k[i + r]! * tmp[Math.min(h - 1, Math.max(0, y + i)) * w + x]!;
      out[y * w + x] = Math.round(s);
    }
  }
  return out;
}

/** The edge map (1 = edge) of the region (x0, y0, w, h) of the frame. */
export function cannyRegion(f: Frame, x0: number, y0: number, w: number, h: number, opts: { sigma?: number; low?: number; high?: number } = {}): Uint8Array {
  const { sigma = METHOD.sigma, low = METHOD.low, high = METHOD.high } = opts;
  const k = gauss(sigma);
  const planes = [0, 1, 2].map((c) => blurPlane(f, c, x0, y0, w, h, k));
  const dx = new Int16Array(w * h);
  const dy = new Int16Array(w * h);
  const mag = new Int32Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      let best = -1;
      for (const p of planes) {
        const i = y * w + x;
        const gx = p[i - w + 1]! - p[i - w - 1]! + 2 * (p[i + 1]! - p[i - 1]!) + p[i + w + 1]! - p[i + w - 1]!;
        const gy = p[i + w - 1]! - p[i - w - 1]! + 2 * (p[i + w]! - p[i - w]!) + p[i + w + 1]! - p[i - w + 1]!;
        const m = Math.abs(gx) + Math.abs(gy);
        if (m > best) {
          best = m;
          dx[i] = gx;
          dy[i] = gy;
          mag[i] = m;
        }
      }
    }
  }
  const TG22 = 0.41421356;
  const TG67 = 2.41421356;
  const edge = new Uint8Array(w * h); // 0 none, 1 weak candidate, 2 strong
  const stack: number[] = [];
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const m = mag[i]!;
      if (m <= low) continue;
      const ax = Math.abs(dx[i]!);
      const ay = Math.abs(dy[i]!);
      let peak: boolean;
      if (ay < ax * TG22) peak = m > mag[i - 1]! && m >= mag[i + 1]!;
      else if (ay > ax * TG67) peak = m > mag[i - w]! && m >= mag[i + w]!;
      else {
        const sgn = (dx[i]! ^ dy[i]!) < 0 ? -1 : 1;
        peak = m > mag[i - w - sgn]! && m >= mag[i + w + sgn]!;
      }
      if (!peak) continue;
      if (m > high) {
        edge[i] = 2;
        stack.push(i);
      } else edge[i] = 1;
    }
  }
  while (stack.length > 0) {
    const i = stack.pop()!;
    for (const j of [i - w - 1, i - w, i - w + 1, i - 1, i + 1, i + w - 1, i + w, i + w + 1]) {
      if (edge[j] === 1) {
        edge[j] = 2;
        stack.push(j);
      }
    }
  }
  const out = new Uint8Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = edge[i] === 2 ? 1 : 0;
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------------------
// the fit in the annulus

/** The pitch of the frame from the ellipse of the edges around `start`, or null when the edges do not make a fit (too few points). */
export function fitAnnulus(f: Frame, start: Ellipse, opts: { minPoints?: number } = {}): Fit | null {
  const minPoints = opts.minPoints ?? METHOD.minPoints;
  const pad = 8;
  const x0 = Math.max(0, Math.floor(start.cx - start.a * 1.15) - pad);
  const y0 = Math.max(0, Math.floor(start.cy - start.b * 1.15) - pad);
  const x1 = Math.min(f.w, Math.ceil(start.cx + start.a * 1.15) + pad);
  const y1 = Math.min(f.h, Math.ceil(start.cy + start.b * 1.15) + pad);
  const w = x1 - x0;
  const h = y1 - y0;
  if (w < 16 || h < 16) return null;
  const edge = cannyRegion(f, x0, y0, w, h);
  let pts: [number, number][] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!edge[y * w + x]) continue;
      const X = x + x0;
      const Y = y + y0;
      const d = Math.hypot((X - start.cx) / start.a, (Y - start.cy) / start.b);
      if (d > METHOD.annulus[0] && d < METHOD.annulus[1]) pts.push([X, Y]);
    }
  }
  if (pts.length < minPoints) return null;
  let e: Fitted | null = null;
  for (let round = 0; round < METHOD.rounds; round++) {
    e = fitEllipse(pts);
    if (e === null) return null;
    const keep = pts.filter((p) => residual(e!, p) < METHOD.dropPx);
    if (keep.length < minPoints) return null;
    pts = keep;
  }
  e = fitEllipse(pts);
  if (e === null) return null;
  let sq = 0;
  for (const p of pts) sq += residual(e, p) ** 2;
  return { ...e, pitch: (Math.asin(Math.min(1, e.minor / e.major)) * 180) / Math.PI, n: pts.length, rms: Math.sqrt(sq / pts.length) };
}

/** How far a point is from the ellipse, as the verdict method counts it: |r - 1| times the short semi-axis, r the point's radius in the ellipse's own frame. */
function residual(e: Fitted, p: readonly [number, number]): number {
  const t = (e.tilt * Math.PI) / 180;
  const X = p[0] - e.cx;
  const Y = p[1] - e.cy;
  const u = X * Math.cos(t) + Y * Math.sin(t);
  const v = -X * Math.sin(t) + Y * Math.cos(t);
  const r = Math.hypot(u / (e.major / 2), v / (e.minor / 2));
  return Math.abs(r - 1) * (e.minor / 2);
}

// ---------------------------------------------------------------------------------------------------------------------------------
// the start ellipse

export type StartMode = 'platform' | 'platform-invert' | 'ring';

function rgbToHsv(r: number, g: number, b: number): [number, number] {
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  return [mx === 0 ? 0 : ((mx - mn) / mx) * 255, mx];
}

/** Otsu's threshold of 256 levels (the level at which the two classes' variance between them is greatest). */
function otsu(hist: Float64Array, total: number): number {
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i]!;
  let wB = 0;
  let sB = 0;
  let best = 0;
  let thr = 0;
  for (let t = 0; t < 256; t++) {
    wB += hist[t]!;
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sB += t * hist[t]!;
    const mB = sB / wB;
    const mF = (sum - sB) / wF;
    const between = wB * wF * (mB - mF) ** 2;
    if (between > best) {
      best = between;
      thr = t;
    }
  }
  return thr;
}

/** The largest 8-connected blob of the mask, as the extreme x of every row it covers (all a hull needs). */
function largestBlobRows(mask: Uint8Array, w: number, h: number): { y: number; x0: number; x1: number }[] | null {
  const lab = new Int32Array(w * h);
  let bestN = 0;
  let bestLab = 0;
  let next = 0;
  const stack: number[] = [];
  for (let s = 0; s < w * h; s++) {
    if (!mask[s] || lab[s]) continue;
    next++;
    let n = 0;
    stack.push(s);
    lab[s] = next;
    while (stack.length > 0) {
      const i = stack.pop()!;
      n++;
      const x = i % w;
      const y = (i - x) / w;
      for (let yy = Math.max(0, y - 1); yy <= Math.min(h - 1, y + 1); yy++) {
        for (let xx = Math.max(0, x - 1); xx <= Math.min(w - 1, x + 1); xx++) {
          const j = yy * w + xx;
          if (mask[j] && !lab[j]) {
            lab[j] = next;
            stack.push(j);
          }
        }
      }
    }
    if (n > bestN) {
      bestN = n;
      bestLab = next;
    }
  }
  if (bestN < 12) return null;
  const rows: { y: number; x0: number; x1: number }[] = [];
  for (let y = 0; y < h; y++) {
    let x0 = -1;
    let x1 = -1;
    for (let x = 0; x < w; x++) {
      if (lab[y * w + x] === bestLab) {
        if (x0 < 0) x0 = x;
        x1 = x;
      }
    }
    if (x0 >= 0) rows.push({ y, x0, x1 });
  }
  return rows;
}

/** The convex hull (Andrew's monotone chain) of points. */
function hull(pts: [number, number][]): [number, number][] {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o: [number, number], a: [number, number], b: [number, number]): number => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: [number, number][] = [];
  for (const q of p) {
    while (lo.length >= 2 && cr(lo[lo.length - 2]!, lo[lo.length - 1]!, q) <= 0) lo.pop();
    lo.push(q);
  }
  const up: [number, number][] = [];
  for (const q of [...p].reverse()) {
    while (up.length >= 2 && cr(up[up.length - 2]!, up[up.length - 1]!, q) <= 0) up.pop();
    up.push(q);
  }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}

/**
 * The start ellipse of a frame, or null when it finds no blob. 'ring': the saturated, bright pixels (a glowing ring), closed by 5 x 5.
 * 'platform': the pixels brighter than 0.6 of Otsu's threshold of the blurred grey frame (a lit platform); 'platform-invert': the darker ones.
 */
export function startEllipse(f: Frame, mode: StartMode): Ellipse | null {
  const { w, h } = f;
  let mask = new Uint8Array(w * h);
  if (mode === 'ring') {
    for (let i = 0; i < w * h; i++) {
      const [s, v] = rgbToHsv(f.rgb[i * 3]!, f.rgb[i * 3 + 1]!, f.rgb[i * 3 + 2]!);
      mask[i] = (s > 110 && v > 150) || v >= 215 ? 1 : 0;
    }
    // close by 5 x 5: dilate, then erode
    const dil = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let on = 0;
        for (let j = Math.max(0, y - 2); j <= Math.min(h - 1, y + 2) && !on; j++) for (let i = Math.max(0, x - 2); i <= Math.min(w - 1, x + 2); i++) if (mask[j * w + i]) { on = 1; break; }
        dil[y * w + x] = on;
      }
    }
    const ero = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let all = 1;
        for (let j = y - 2; j <= y + 2 && all; j++) for (let i = x - 2; i <= x + 2; i++) if (j < 0 || j >= h || i < 0 || i >= w || !dil[j * w + i]) { all = 0; break; }
        ero[y * w + x] = all;
      }
    }
    mask = ero;
  } else {
    const k = gauss(2);
    const grey = new Uint8Array(w * h);
    const plane = [0, 1, 2].map((c) => blurPlane(f, c, 0, 0, w, h, k));
    const hist = new Float64Array(256);
    for (let i = 0; i < w * h; i++) {
      grey[i] = Math.round(0.299 * plane[0]![i]! + 0.587 * plane[1]![i]! + 0.114 * plane[2]![i]!);
      hist[grey[i]!]!++;
    }
    const t = otsu(hist, w * h);
    for (let i = 0; i < w * h; i++) mask[i] = mode === 'platform-invert' ? (grey[i]! < t ? 1 : 0) : grey[i]! > t * 0.6 ? 1 : 0;
  }
  const rows = largestBlobRows(mask, w, h);
  if (rows === null) return null;
  const pts: [number, number][] = [];
  for (const r of rows) pts.push([r.x0, r.y], [r.x1 + 1, r.y], [r.x0, r.y + 1], [r.x1 + 1, r.y + 1]);
  const e = fitEllipse(hull(pts));
  if (e === null) return null;
  return { cx: e.cx, cy: e.cy, a: Math.max(e.major, e.minor) / 2, b: Math.min(e.major, e.minor) / 2 };
}

// ---------------------------------------------------------------------------------------------------------------------------------
// the clip

export interface ReadOptions {
  /** a start ellipse by hand, used for every frame */
  init?: Ellipse;
  /** how to find the start ellipse in each frame when none is given (default 'platform') */
  start?: StartMode;
  /** the bias to subtract for `calibrated` */
  bias?: number;
}

export interface ClipReading {
  /** the median pitch of the kept frames, degrees, as the method gives it */
  raw: number;
  /** the same minus the method's bias */
  calibrated: number;
  bias: number;
  /** the middle half of the kept frames' pitches */
  spread: [number, number];
  tried: number;
  /** frames that gave a fit and passed the filters */
  kept: number;
  /** frames dropped, by the first filter that dropped them */
  dropped: { noStart: number; noFit: number; tilt: number; major: number };
  /** the median rms residual of the kept frames, in pixels */
  rms: number;
  /** the fit of every frame that gave one, with its frame number among those given */
  fits: (Fit & { frame: number })[];
  /** the start ellipse of the first frame that had one */
  start: Ellipse | null;
  /** what makes the number less certain, in words; empty when nothing does */
  warn: string[];
}

const median = (v: number[]): number => {
  const s = [...v].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

/** The pitch of a clip from its sampled frames (see the file header), or null when no frame gives a fit that passes the filters. */
export function readFrames(frames: Frame[], opts: ReadOptions = {}): ClipReading | null {
  const bias = opts.bias ?? BIAS_DEG;
  const dropped = { noStart: 0, noFit: 0, tilt: 0, major: 0 };
  const fits: (Fit & { frame: number })[] = [];
  let first: Ellipse | null = null;
  frames.forEach((f, i) => {
    const s = opts.init ?? startEllipse(f, opts.start ?? 'platform');
    if (s === null) {
      dropped.noStart++;
      return;
    }
    first ??= s;
    const r = fitAnnulus(f, s);
    if (r === null) {
      dropped.noFit++;
      return;
    }
    fits.push({ ...r, frame: i });
  });
  if (fits.length === 0) return null;
  const majorMed = median(fits.map((x) => x.major));
  const kept = fits.filter((x) => {
    if (Math.abs(x.tilt) > METHOD.maxTilt) {
      dropped.tilt++;
      return false;
    }
    if (Math.abs(x.major - majorMed) > METHOD.majorBand * majorMed) {
      dropped.major++;
      return false;
    }
    return true;
  });
  if (kept.length === 0) return null;
  const p = kept.map((x) => x.pitch).sort((a, b) => a - b);
  const raw = median(p);
  const spread: [number, number] = [p[p.length >> 2]!, p[Math.min(p.length - 1, (3 * p.length) >> 2)]!];
  const warn: string[] = [];
  if (kept.length < Math.ceil(frames.length / 2)) warn.push(`only ${kept.length} of ${frames.length} frames give a fit that passes the filters`);
  if (spread[1] - spread[0] > METHOD.maxSpread) warn.push(`the frames disagree: the middle half spans ${spread[0].toFixed(1)} to ${spread[1].toFixed(1)} degrees, wider than ${METHOD.maxSpread} (a pale or broken ring, or a start ellipse that is not the ring: look at it, or give one by hand)`);
  return { raw, calibrated: raw - bias, bias, spread, warn, tried: frames.length, kept: kept.length, dropped, rms: median(kept.map((x) => x.rms)), fits, start: first };
}
