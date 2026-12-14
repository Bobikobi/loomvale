/**
 * The painted gate's comparison, pure (public #1013): a still's luma grid against the land's, by correlation. No browser here, so a test can load it alone.
 */

export type Luma = { w: number; h: number; data: Float32Array };

/** a still's match to the ground as painted, at least (a right frame measured 0.41 to 0.64 on 29.11, a turned-over one 0.18) */
export const MIN_MATCH = 0.3;
/**
 * and its lead over the ground turned over must be above this, each still. The turned-over ground of a symmetric unit correlates with a right frame too
 * (unit 1,0's: 0.41 at v0.1.17, 0.38 at v0.1.18 and v0.1.19), so the old per-still bar of 0.15 failed a right valley once the painted score fell to 0.45
 * (v0.1.18's grass, daylight and shadows lie over the ground the gate compares with). A still that is turned over leads by less than nothing: -0.13 to -0.56
 * on all five stills (the v0.1.15 fault, built on 14.12.2026), right ones by 0.06 to 0.66.
 */
export const MIN_LEAD_EACH = 0;
/** and the five stills together must lead by this much on average (right: 0.40 to 0.68 over the four releases and the local runs; turned over: -0.37 on 14.12.2026, -0.48 on 29.11.2026) */
export const MIN_LEAD_MEAN = 0.15;

/** A still's luma, box-averaged onto a grid of cols x rows. */
export function lumaGrid(png: { width: number; height: number; data: Uint8Array }, cols: number, rows: number): Luma {
  const out = new Float32Array(cols * rows);
  const n = new Uint32Array(cols * rows);
  for (let y = 0; y < png.height; y++) {
    const r = Math.min(rows - 1, Math.floor((y * rows) / png.height));
    for (let x = 0; x < png.width; x++) {
      const c = Math.min(cols - 1, Math.floor((x * cols) / png.width));
      const i = (y * png.width + x) * 4;
      out[r * cols + c]! += 0.299 * png.data[i]! + 0.587 * png.data[i + 1]! + 0.114 * png.data[i + 2]!;
      n[r * cols + c]!++;
    }
  }
  for (let i = 0; i < out.length; i++) out[i]! /= Math.max(1, n[i]!);
  return { w: cols, h: rows, data: out };
}

/** The correlation of a still's grid with the land's, over the part of the still's box that lies on the land (-1 to 1). */
export function match(still: Luma, land: Luma, x0: number, y0: number): number {
  const a: number[] = [];
  const b: number[] = [];
  for (let y = 0; y < still.h; y++) {
    const ly = y0 + y;
    if (ly < 0 || ly >= land.h) continue;
    for (let x = 0; x < still.w; x++) {
      const lx = x0 + x;
      if (lx < 0 || lx >= land.w) continue;
      a.push(still.data[y * still.w + x]!);
      b.push(land.data[ly * land.w + lx]!);
    }
  }
  if (a.length < 16) return 0;
  const mean = (v: number[]): number => v.reduce((s, q) => s + q, 0) / v.length;
  const ma = mean(a), mb = mean(b);
  let sab = 0, saa = 0, sbb = 0;
  for (let i = 0; i < a.length; i++) {
    sab += (a[i]! - ma) * (b[i]! - mb);
    saa += (a[i]! - ma) ** 2;
    sbb += (b[i]! - mb) ** 2;
  }
  return saa && sbb ? sab / Math.sqrt(saa * sbb) : 0;
}

/** One still: it matches the painted ground, and the painted ground matches it better than the turned-over one does. */
export const passes = (painted: number, turned: number): boolean => painted >= MIN_MATCH && painted - turned > MIN_LEAD_EACH;

type Numbers = { painted: number; turned: number };

/** The mean of the stills' leads (painted minus turned over). */
export const meanLead = (rows: readonly Numbers[]): number => (rows.length === 0 ? 0 : rows.reduce((s, r) => s + (r.painted - r.turned), 0) / rows.length);

/** The whole run: every still passes on its own, and the stills lead the turned-over ground together by MIN_LEAD_MEAN or more. */
export const passesTogether = (rows: readonly Numbers[]): boolean => rows.length > 0 && rows.every((r) => passes(r.painted, r.turned)) && meanLead(rows) >= MIN_LEAD_MEAN;
