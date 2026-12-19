/**
 * A night shadow is cast for less work (speed sweep): the strongest rows first, a row passed over where what is laid already is as strong, the shares read straight off the grid, a band spread from
 * its own box. The proof is the plain way below, the code as it was: every row worked out in full. The two must be equal to the bit, whatever the body, the sun and the blur.
 */
import { describe, expect, it } from 'vitest';
import { FALLOFF, type Shadow, type ShadowSpan, type Sun, bandOf, maskOfAlpha, shadowBox, shadowOf } from '../src/cast';
import { SHARE_STEPS, composeShadows, fadeAlong } from '../src/her-shadow';
import { type CasterRaster, type HerShade, herShade, spreadShade } from '../src/pool-casters';

function plainCompose(shadows: readonly Shadow[], alphas: readonly number[], suns?: readonly Pick<Sun, 'sx' | 'sy' | 'soft'>[]): Shadow {
  const first = shadows[0];
  if (!first) return { spans: [], minX: 0, maxX: -1, height: 0, contact: [], base: 0, z: [] };
  const boxes = shadows.map(shadowBox);
  const x0 = Math.min(...boxes.map((b) => b.x));
  const y0 = Math.min(...boxes.map((b) => b.y));
  const x1 = Math.max(...boxes.map((b) => b.x + b.w));
  const y1 = Math.max(...boxes.map((b) => b.y + b.h));
  const w = x1 - x0;
  const h = y1 - y0;
  // the share each pixel is laid at, in steps of 1 / SHARE_STEPS (0: not in the shadow)
  const on = new Float32Array(w * h);
  // the lowest height that throws each pixel (FALLOFF): a run breaks where its height changes, so each keeps its band
  const zAt = new Float32Array(w * h).fill(Number.POSITIVE_INFINITY);
  shadows.forEach((s, i) => {
    const a = alphas[i] ?? 1;
    const sun = suns?.[i];
    const norm = sun ? Math.hypot(sun.sx, sun.sy) : 0;
    const ux = norm > 0 ? sun!.sx / norm : 0;
    const uy = norm > 0 ? sun!.sy / norm : 0;
    // the shadow's length along the sun's shear, from its first pixel to its last
    let lo = Infinity;
    let hi = -Infinity;
    if (norm > 0) {
      for (const span of s.spans) {
        for (const x of [span.x, span.x + span.w - 1]) {
          const u = x * ux + span.y * uy;
          lo = Math.min(lo, u);
          hi = Math.max(hi, u);
        }
      }
    }
    const run = hi - lo;
    // the height that throws a pixel is how far along the shadow it lies (the shear is per art px of height): the feet are the whole share, the head's end HER_SHADOW.tip of it.
    // A soft sun's rows carry their height a band up (cast.ts shadowOf); the fade reads the height over the ground, so it runs the same with the contact band left to the pool
    const zLow = sun?.soft ? FALLOFF.bands[1].to : 0;
    const zTop = Math.max(0, ...(s.z ?? []).filter(Number.isFinite)) - zLow;
    s.spans.forEach((span, j) => {
      const z = s.z?.[j] ?? 0;
      for (let x = span.x; x < span.x + span.w; x++) {
        const at = (span.y - y0) * w + (x - x0);
        const u = x * ux + span.y * uy;
        const share = norm > 0 && run >= 1 && zTop > 0 ? a * fadeAlong((z - zLow) / zTop, hi - u) : a;
        // laid at its share, in steps, solid: no dot grid (the manager, 12.12; the lit pool's own rule, DECISIONS 2026-12-12); where two shadows meet the stronger holds
        const step = Math.round(Math.min(1, share) * SHARE_STEPS) / SHARE_STEPS;
        if (step > 0) {
          // the pixel's band is the stronger shadow's, so its softness is the one its share comes from
          if (step > on[at]! || (step === on[at]! && z < zAt[at]!)) {
            on[at] = step;
            zAt[at] = z;
          }
        }
      }
    });
  });
  const spans: ShadowSpan[] = [];
  const zs: number[] = [];
  const as: number[] = [];
  let minX = Infinity;
  let maxX = -Infinity;
  let height = 0;
  for (let y = 0; y < h; y++) {
    let x = 0;
    while (x < w) {
      if (!on[y * w + x]) {
        x++;
        continue;
      }
      const a = x;
      const z = zAt[y * w + x]!;
      const share = on[y * w + x]!;
      while (x < w && on[y * w + x] === share && zAt[y * w + x] === z) x++;
      spans.push({ x: a + x0, y: y + y0, w: x - a });
      zs.push(z);
      as.push(share);
      minX = Math.min(minX, a + x0);
      maxX = Math.max(maxX, x - 1 + x0);
      height = Math.max(height, y + y0 + 1);
    }
  }
  return { spans, minX: spans.length ? minX : 0, maxX, height, contact: first.contact, base: first.base, z: zs, a: as };
}

function plainShade(r: Pick<CasterRaster, 'x' | 'y' | 'w' | 'h' | 'count' | 'lying'>, sun: Sun, mask: Uint8Array, blur = 0, groundFoot?: number): HerShade | undefined {
  if (r.lying || !r.count) return undefined;
  const m = maskOfAlpha(mask, r.w, r.h);
  if (m.feet < 0) return undefined;
  // her shadow meets her feet: the contact band's rows cast too (a soft sun leaves them out of the cast layer's shadows, where the pool's contact stood in for them), laid one band
  // softer below, so no sharp slab of her own lies at her feet (#1277)
  const hard: Sun = { ...sun, up: true, soft: false };
  const one = shadowOf(m, hard, 'standing');
  if (!one.spans.length) return undefined;
  const sh = plainCompose([one], [sun.alpha], [hard]);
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
  const out = blur > 0 ? plainSpread(a, band, w, h, blur) : a;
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

function plainSpread(a: Float32Array, band: Int8Array, w: number, h: number, blur: number): Float32Array {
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

/** A body's outline: a crown on a trunk, a bush or a post with a head, its edge broken by a fixed noise. */
function body(kind: 'tree' | 'bush' | 'post', w: number, h: number, seed: number) {
  let s = seed;
  const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  const mask = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const inside = kind === 'tree'
        ? ((x - w / 2) / (w * 0.45)) ** 2 + ((y - h * 0.35) / (h * 0.35)) ** 2 < 1 - 0.25 * rnd() || (Math.abs(x - w / 2) < w * 0.08 && y > h * 0.6)
        : kind === 'post'
          ? Math.abs(x - w / 2) < 3 || (y < h * 0.2 && x > w * 0.2 && x < w * 0.8)
          : ((x - w / 2) / (w * 0.5)) ** 2 + ((y - h) / h) ** 2 < 1 - 0.1 * rnd();
      if (inside) mask[y * w + x] = 1;
    }
  }
  return { mask, raster: { x: 5, y: 7, w, h, count: mask.reduce((a, b) => a + b, 0), lying: false } };
}

const BODIES = [body('tree', 100, 130, 1), body('tree', 40, 60, 2), body('bush', 36, 24, 3), body('bush', 24, 16, 4), body('post', 16, 60, 5), body('bush', 60, 30, 6)];

/** The suns a lamp or a lantern makes (herSuns): sixteen turns, some lengths, the shares in quarters. `every` takes one in so many. */
function suns(every: number): Sun[] {
  const out: Sun[] = [];
  let n = 0;
  for (let t = 0; t < 16; t++) {
    for (const length of [0.1, 0.3, 0.6, 1, 1.7]) {
      for (const alpha of [0.25, 0.5, 0.75, 1]) {
        if (n++ % every) continue;
        const turn = (t / 16) * 2 * Math.PI;
        out.push({ up: true, sx: Math.round(Math.cos(turn) * length * 1000) / 1000, sy: Math.round(Math.sin(turn) * length * 1000) / 1000, length, alpha, thick: 10, soft: t % 2 === 0 });
      }
    }
  }
  return out;
}

const same = (a: HerShade | undefined, b: HerShade | undefined) => a === b || (!!a && !!b && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h && a.s.every((v, i) => v === b.s[i]));

describe('a night shadow cast for less work', () => {
  it('is the plain way\'s shadow to the bit, over bodies, suns and blurs', () => {
    let casts = 0;
    let shown = 0;
    let wrong = 0;
    for (const b of BODIES) {
      for (const sun of suns(7)) {
        for (const blur of [0, 1.8]) {
          const want = plainShade(b.raster, sun, b.mask, blur);
          if (!same(want, herShade(b.raster, sun, b.mask, blur))) wrong++;
          casts++;
          if (want) shown++;
        }
      }
    }
    expect(wrong).toBe(0);
    expect(casts).toBeGreaterThan(500);
    expect(shown).toBe(casts);
  });

  it('lays several shadows as one as the plain way does, with and without their suns', () => {
    const all = suns(23);
    for (const b of BODIES.slice(1)) {
      const m = maskOfAlpha(b.mask, b.raster.w, b.raster.h);
      for (let i = 0; i + 1 < all.length; i++) {
        const pair = [all[i]!, all[i + 1]!];
        const each = pair.map((s) => shadowOf(m, s));
        const alphas = pair.map((s) => s.alpha);
        expect(composeShadows(each, alphas, pair)).toEqual(plainCompose(each, alphas, pair));
        expect(composeShadows(each, alphas)).toEqual(plainCompose(each, alphas));
      }
    }
    expect(composeShadows([], [])).toEqual(plainCompose([], []));
  });

  it('spreads a shade to the same sums, not only the same steps', () => {
    for (const b of BODIES.slice(1)) {
      const { w, h } = b.raster;
      const a = new Float32Array(w * h);
      const band = new Int8Array(w * h);
      for (let i = 0; i < a.length; i++) {
        if (!b.mask[i]) continue;
        a[i] = (1 + ((i * 7) % SHARE_STEPS)) / SHARE_STEPS;
        band[i] = Math.floor(i / 11) % FALLOFF.bands.length;
      }
      for (const blur of [0, 0.8, 1.8]) expect(spreadShade(a, band, w, h, blur)).toEqual(plainSpread(a, band, w, h, blur));
    }
  });
});
