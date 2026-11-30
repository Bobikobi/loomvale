/**
 * The grade's fit (valley step F3, stage b, public #1030): from an engine still taken with `hold=grade` and a target picture of the same frame, the numbers of one grade row (game/src/grade-shader.ts):
 * a 3 x 3 matrix, a gamma, an S-curve share, a saturation, a shadow and a light tint. The target never enters git; only the numbers do.
 *
 *   npx tsx tools/src/light/grade-fit.ts <engine.png> <target.png> <out-dir> [--mask x0,y0,x1,y1 ...] [--blur N] [--name NAME] [--pool P] [--contrast lo,hi] [--sat lo,hi] [--offdiag V]
 *
 * The pool (the lift round the figure) is hand-set, not fitted: `--pool P` writes it into the grade json so a pasted row keeps it. Both pictures are blurred hard first (default radius 6 px at the engine's size) so a target that redraws a sign, a figure or a leaf (Gemini does) fits by its colour and light and not by its drawing, and
 * the masks leave out what must not count (the figure). The fit is a plain least squares on the sRGB values of a grid of samples, found by Adam on finite differences, with a small pull toward the
 * identity so a few wild samples cannot make a wild matrix. It writes `<name>.grade.json` (the row's `grade` object), `<name>.residual.png` (what the grade could not take, in Lab distance, times 4)
 * and `<name>.report.json` (the distance before and after, and a grid of the remaining residual split into lightness and colour: the map that ranks what is still missing, F4 to F6).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';

import { GRADE_POOL, IDENTITY_GRADE, applyGrade, type GradeRow } from '../../../game/src/grade-shader';

type Img = { data: Float32Array; width: number; height: number };

function readPng(file: string): Img {
  const p = PNG.sync.read(readFileSync(file));
  const data = new Float32Array(p.width * p.height * 3);
  for (let i = 0, j = 0; i < p.data.length; i += 4, j += 3) { data[j] = p.data[i]! / 255; data[j + 1] = p.data[i + 1]! / 255; data[j + 2] = p.data[i + 2]! / 255; }
  return { data, width: p.width, height: p.height };
}

/** Bilinear resize. */
export function resize(src: Img, w: number, h: number): Img {
  if (src.width === w && src.height === h) return src;
  const out = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    const fy = Math.min(src.height - 1, Math.max(0, ((y + 0.5) * src.height) / h - 0.5));
    const y0 = Math.floor(fy), y1 = Math.min(src.height - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = Math.min(src.width - 1, Math.max(0, ((x + 0.5) * src.width) / w - 0.5));
      const x0 = Math.floor(fx), x1 = Math.min(src.width - 1, x0 + 1), tx = fx - x0;
      for (let c = 0; c < 3; c++) {
        const a = src.data[(y0 * src.width + x0) * 3 + c]! * (1 - tx) + src.data[(y0 * src.width + x1) * 3 + c]! * tx;
        const b = src.data[(y1 * src.width + x0) * 3 + c]! * (1 - tx) + src.data[(y1 * src.width + x1) * 3 + c]! * tx;
        out[(y * w + x) * 3 + c] = a * (1 - ty) + b * ty;
      }
    }
  }
  return { data: out, width: w, height: h };
}

/** Box blur by radius `r`, twice (a soft kernel), edges clamped. */
export function blur(src: Img, r: number): Img {
  if (r < 1) return src;
  const { width: w, height: h } = src;
  let a = src.data;
  for (let pass = 0; pass < 2; pass++) {
    const tmp = new Float32Array(a.length);
    for (let y = 0; y < h; y++) for (let c = 0; c < 3; c++) {
      let sum = 0;
      for (let k = -r; k <= r; k++) sum += a[(y * w + Math.min(w - 1, Math.max(0, k))) * 3 + c]!;
      for (let x = 0; x < w; x++) {
        tmp[(y * w + x) * 3 + c] = sum / (2 * r + 1);
        sum += a[(y * w + Math.min(w - 1, x + r + 1)) * 3 + c]! - a[(y * w + Math.max(0, x - r)) * 3 + c]!;
      }
    }
    const out = new Float32Array(a.length);
    for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) {
      let sum = 0;
      for (let k = -r; k <= r; k++) sum += tmp[(Math.min(h - 1, Math.max(0, k)) * w + x) * 3 + c]!;
      for (let y = 0; y < h; y++) {
        out[(y * w + x) * 3 + c] = sum / (2 * r + 1);
        sum += tmp[(Math.min(h - 1, y + r + 1) * w + x) * 3 + c]! - tmp[(Math.max(0, y - r) * w + x) * 3 + c]!;
      }
    }
    a = out;
  }
  return { data: a, width: w, height: h };
}

/** sRGB (0..1) to CIE Lab (D65). */
export function lab(r: number, g: number, b: number): [number, number, number] {
  const lin = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const R = lin(r), G = lin(g), B = lin(b);
  const X = (0.4124564 * R + 0.3575761 * G + 0.1804375 * B) / 0.95047;
  const Y = 0.2126729 * R + 0.7151522 * G + 0.072175 * B;
  const Z = (0.0193339 * R + 0.119192 * G + 0.9503041 * B) / 1.08883;
  const f = (t: number): number => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))];
}

export const deltaE = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);

/** The 18 numbers the fit moves, in the order the vector holds them. The tints sit on their +-0.15 limit in several shipped rows; a refit with +-0.3 (29.11) took at most 0.25 off the distance and still sat on its limit (a tint and the matrix trade off), so the limit stays. */
const N = 18;
const LO = [-1.5, -1.5, -1.5, -1.5, -1.5, -1.5, -1.5, -1.5, -1.5, 0.6, -0.5, 0.4, -0.15, -0.15, -0.15, -0.15, -0.15, -0.15];
const HI = [2.5, 2.5, 2.5, 2.5, 2.5, 2.5, 2.5, 2.5, 2.5, 1.8, 1, 1.6, 0.15, 0.15, 0.15, 0.15, 0.15, 0.15];
const START = [1, 0, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1, 0, 0, 0, 0, 0, 0];

export function rowOf(p: readonly number[], k = 1): GradeRow {
  return { k, mat: p.slice(0, 9), gamma: p[9]!, contrast: p[10]!, sat: p[11]!, shadow: [p[12]!, p[13]!, p[14]!], light: [p[15]!, p[16]!, p[17]!], pool: 0 };
}

/** Narrower limits for a fit that must stay readable: the evening's, where a free fit to a bright target took a flat curve (contrast -0.5) and a wild matrix. */
export interface FitBounds {
  contrast?: [number, number];
  sat?: [number, number];
  /** the largest size of any matrix number off the diagonal */
  offdiag?: number;
}

/** Least squares of the grade on pairs of colours (engine, target), Adam on finite differences, a small pull toward START. */
export function fit(pairs: { from: [number, number, number]; to: [number, number, number] }[], steps = 400, pull = 2e-4, bounds: FitBounds = {}): { p: number[]; mse: number } {
  const lo = LO.slice();
  const hi = HI.slice();
  if (bounds.contrast) [lo[10], hi[10]] = bounds.contrast;
  if (bounds.sat) [lo[11], hi[11]] = bounds.sat;
  if (bounds.offdiag !== undefined) for (const i of [1, 2, 3, 5, 6, 7]) [lo[i], hi[i]] = [-bounds.offdiag, bounds.offdiag];
  const loss = (p: number[]): number => {
    const row = rowOf(p);
    let s = 0;
    for (const q of pairs) {
      const o = applyGrade(q.from, row);
      s += (o[0] - q.to[0]) ** 2 + (o[1] - q.to[1]) ** 2 + (o[2] - q.to[2]) ** 2;
    }
    let reg = 0;
    for (let i = 0; i < N; i++) reg += (p[i]! - START[i]!) ** 2;
    return s / pairs.length / 3 + pull * reg;
  };
  const p = START.slice();
  const m = new Array<number>(N).fill(0), v = new Array<number>(N).fill(0);
  const lr = 0.01;
  for (let t = 1; t <= steps; t++) {
    const g = new Array<number>(N).fill(0);
    const base = loss(p);
    for (let i = 0; i < N; i++) {
      const h = 1e-3;
      const q = p.slice();
      q[i] = p[i]! + h;
      g[i] = (loss(q) - base) / h;
    }
    for (let i = 0; i < N; i++) {
      m[i] = 0.9 * m[i]! + 0.1 * g[i]!;
      v[i] = 0.999 * v[i]! + 0.001 * g[i]! * g[i]!;
      const mh = m[i]! / (1 - 0.9 ** t), vh = v[i]! / (1 - 0.999 ** t);
      p[i] = Math.min(hi[i]!, Math.max(lo[i]!, p[i]! - (lr * mh) / (Math.sqrt(vh) + 1e-8)));
    }
  }
  const row = rowOf(p);
  let s = 0;
  for (const q of pairs) { const o = applyGrade(q.from, row); s += (o[0] - q.to[0]) ** 2 + (o[1] - q.to[1]) ** 2 + (o[2] - q.to[2]) ** 2; }
  return { p, mse: s / pairs.length / 3 };
}

const px = (im: Img, i: number): [number, number, number] => [im.data[i * 3]!, im.data[i * 3 + 1]!, im.data[i * 3 + 2]!];
const round = (v: number, d = 4): number => Math.round(v * 10 ** d) / 10 ** d;

function main(): void {
  const args = process.argv.slice(2);
  const take = (flag: string): string[] => { const out: string[] = []; for (let i = 0; i < args.length; i++) if (args[i] === flag) { out.push(args[i + 1]!); args.splice(i, 2); i--; } return out; };
  const masks = take('--mask').map((s) => s.split(',').map(Number) as [number, number, number, number]);
  const radius = Number(take('--blur')[0] ?? 6);
  const name = take('--name')[0] ?? 'grade';
  const pool = Number(take('--pool')[0] ?? 0);
  const range = (flag: string): [number, number] | undefined => { const v = take(flag)[0]; return v ? (v.split(',').map(Number) as [number, number]) : undefined; };
  const bounds: FitBounds = {};
  const bc = range('--contrast');
  const bs = range('--sat');
  const bo = take('--offdiag')[0];
  if (bc) bounds.contrast = bc;
  if (bs) bounds.sat = bs;
  if (bo !== undefined) bounds.offdiag = Number(bo);
  const [enginePath, targetPath, outDir] = args as [string, string, string];
  if (!enginePath || !targetPath || !outDir) throw new Error('usage: grade-fit.ts <engine.png> <target.png> <out-dir> [--mask x0,y0,x1,y1] [--blur N] [--name NAME]');
  mkdirSync(outDir, { recursive: true });
  const engine0 = readPng(enginePath);
  const target0 = resize(readPng(targetPath), engine0.width, engine0.height);
  const E = blur(engine0, radius), T = blur(target0, radius);
  const { width: w, height: h } = E;
  const out = (x: number, y: number): boolean => masks.some(([x0, y0, x1, y1]) => x >= x0 && x < x1 && y >= y0 && y < y1);
  const pairs: { from: [number, number, number]; to: [number, number, number] }[] = [];
  const step = Math.max(2, Math.round(w / 160));
  for (let y = step >> 1; y < h; y += step) for (let x = step >> 1; x < w; x += step) if (!out(x, y)) pairs.push({ from: px(E, y * w + x), to: px(T, y * w + x) });
  const { p, mse } = fit(pairs, 400, 2e-4, bounds);
  const row = rowOf(p);
  // the report: distance (CIE76 on the blurred pair) before and after, over every unmasked pixel, and a grid of what is left
  const GX = 8, GY = 4;
  const cells = Array.from({ length: GX * GY }, () => ({ n: 0, dL: 0, dC: 0, dE: 0, before: 0 }));
  let b0 = 0, a0 = 0, n = 0;
  const res = new PNG({ width: w, height: h });
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    const e = px(E, i), t = px(T, i);
    const g = applyGrade(e, row);
    const lt = lab(...t), lg = lab(...g), le = lab(...e);
    const d = deltaE(lg, lt);
    const v = Math.min(255, Math.round(d * 4));
    res.data[i * 4] = v; res.data[i * 4 + 1] = v; res.data[i * 4 + 2] = v; res.data[i * 4 + 3] = 255;
    if (out(x, y)) continue;
    n++; b0 += deltaE(le, lt); a0 += d;
    const c = cells[Math.min(GY - 1, Math.floor((y / h) * GY)) * GX + Math.min(GX - 1, Math.floor((x / w) * GX))]!;
    c.n++; c.dE += d; c.before += deltaE(le, lt); c.dL += Math.abs(lg[0] - lt[0]); c.dC += Math.hypot(lg[1] - lt[1], lg[2] - lt[2]);
  }
  writeFileSync(join(outDir, `${name}.residual.png`), PNG.sync.write(res));
  const grade = { k: 1, mat: row.mat.map((v) => round(v)), gamma: round(row.gamma), contrast: round(row.contrast), sat: round(row.sat), shadow: row.shadow.map((v) => round(v)), light: row.light.map((v) => round(v)), pool };
  writeFileSync(join(outDir, `${name}.grade.json`), JSON.stringify(grade, null, 1));
  const grid = cells.map((c) => ({ dE: round(c.dE / Math.max(1, c.n), 2), dL: round(c.dL / Math.max(1, c.n), 2), dC: round(c.dC / Math.max(1, c.n), 2) }));
  writeFileSync(join(outDir, `${name}.report.json`), JSON.stringify({ engine: enginePath, target: targetPath, blur: radius, samples: pairs.length, mse: round(mse, 6), dE_before: round(b0 / n, 2), dE_after: round(a0 / n, 2), pool_radius: GRADE_POOL.radius, grid_8x4_row_major: grid, note: 'dE on the blurred pair; the grid is what the grade could not take, lightness (dL) and colour (dC) apart' }, null, 1));
  console.log(`${name}: dE ${round(b0 / n, 2)} -> ${round(a0 / n, 2)} on ${n} px (${pairs.length} samples), grade -> ${join(outDir, `${name}.grade.json`)}`);
  void IDENTITY_GRADE;
}

if (process.argv[1] && /grade-fit\.[tj]s$/.test(process.argv[1])) main();
