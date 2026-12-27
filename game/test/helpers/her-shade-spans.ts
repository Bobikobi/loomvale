import { FALLOFF, type Sun, bandOf, maskOfAlpha, shadowOf } from '../../src/cast';
import { SHARE_STEPS, composeShadows } from '../../src/her-shadow';
import type { CasterRaster, HerShade } from '../../src/pool-casters';

/** `herShade` as it was before the one pass (develop, 23.12.2026), word for word: the shadow laid as spans, then composed. The judge of her-shade-one-pass.test.ts, never drawn by the game. */
export function herShadeSpans(r: Pick<CasterRaster, 'x' | 'y' | 'w' | 'h' | 'count' | 'lying'>, sun: Sun, mask: Uint8Array, blur = 0, groundFoot?: number, round = false): HerShade | undefined {
  if (r.lying || !r.count) return undefined;
  const m = maskOfAlpha(mask, r.w, r.h);
  if (m.feet < 0) return undefined;
  // her shadow meets her feet: the contact band's rows cast too (a soft sun leaves them out of the cast layer's shadows, where the pool's contact stood in for them), laid one band
  // softer below, so no sharp slab of her own lies at her feet (#1277)
  const hard: Sun = { ...sun, up: true, soft: false };
  const one = shadowOf(m, hard, round ? 'round' : 'standing');
  if (!one.spans.length) return undefined;
  const sh = composeShadows([one], [sun.alpha], [hard]);
  if (!sh.spans.length) return undefined;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const sp of sh.spans) {
    x0 = Math.min(x0, sp.x);
    x1 = Math.max(x1, sp.x + sp.w);
    y0 = Math.min(y0, sp.y);
    y1 = Math.max(y1, sp.y + 1);
  }
  // room round the shadow for the softest band's spread
  const pad = blur > 0 ? Math.ceil(3 * FALLOFF.bands[FALLOFF.bands.length - 1]!.blur * blur) : 0;
  x0 -= pad;
  y0 -= pad;
  const w = x1 + pad - x0;
  const h = y1 + pad - y0;
  // each pixel's share, and the band of the lowest height that throws it (composeShadows keeps one run per share and height)
  const a = new Float32Array(w * h);
  const band = new Int8Array(w * h);
  sh.spans.forEach((sp, i) => {
    const v = sh.a?.[i] ?? 1;
    const b = Math.max(sun.soft ? 1 : 0, bandOf(sh.z?.[i] ?? 0));
    const row = (sp.y - y0) * w - x0;
    for (let x = sp.x; x < sp.x + sp.w; x++) {
      if (v > a[row + x]!) a[row + x] = v;
      band[row + x] = b;
    }
  });
  const out = blur > 0 ? spreadShadeAll(a, band, w, h, blur) : a;
  const s = new Uint8Array(w * h);
  for (let i = 0; i < s.length; i++) s[i] = Math.round(Math.min(1, out[i]!) * SHARE_STEPS);
  return { x: r.x + x0, y: (groundFoot ?? r.y + m.feet) + y0, w, h, s };
}

const KERNELS_1D = new Map<number, { r: number; k: Float32Array }>();
function kernel1Of(sigma: number): { r: number; k: Float32Array } {
  const key = Math.round(sigma * 100);
  let t = KERNELS_1D.get(key);
  if (!t) {
    const r = Math.ceil(3 * sigma);
    const k = new Float32Array(2 * r + 1);
    let sum = 0;
    for (let i = -r; i <= r; i++) sum += k[i + r] = Math.exp(-(i * i) / (2 * sigma * sigma));
    for (let i = 0; i < k.length; i++) k[i]! /= sum;
    t = { r, k };
    KERNELS_1D.set(key, t);
  }
  return t;
}

/** `spreadShade` as it was: every band looked for over the whole grid. */
function spreadShadeAll(a: Float32Array, band: Int8Array, w: number, h: number, blur: number): Float32Array {
  const out = new Float32Array(w * h);
  for (let b = 0; b < FALLOFF.bands.length; b++) {
    const sigma = FALLOFF.bands[b]!.blur * blur;
    if (sigma < 0.1) {
      for (let q = 0; q < out.length; q++) if (band[q] === b && a[q]! > 0) out[q]! += a[q]!;
      continue;
    }
    const { r, k } = kernel1Of(sigma);
    // the band's own pixels; the rows that hold none are skipped in both passes
    const src = new Float32Array(w * h);
    const rowHas = new Uint8Array(h);
    let any = false;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const q = y * w + x;
        if (band[q] === b && a[q]! > 0) {
          src[q] = a[q]!;
          rowHas[y] = 1;
          any = true;
        }
      }
    }
    if (!any) continue;
    const mid = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      if (!rowHas[y]) continue;
      for (let x = 0; x < w; x++) {
        const v = src[y * w + x]!;
        if (v <= 0) continue;
        const i0 = Math.max(-r, -x);
        const i1 = Math.min(r, w - 1 - x);
        for (let i = i0; i <= i1; i++) mid[y * w + x + i]! += v * k[i + r]!;
      }
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const v = mid[y * w + x]!;
        if (v <= 0) continue;
        const j0 = Math.max(-r, -y);
        const j1 = Math.min(r, h - 1 - y);
        for (let j = j0; j <= j1; j++) out[(y + j) * w + x]! += v * k[j + r]!;
      }
    }
  }
  return out;
}
