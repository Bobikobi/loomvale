/**
 * Plate joins: a long straight cut where two painted regions of the plate meet, a dark wood against a light meadow, say. It is the same at every hour, it is dark on one side, and it
 * is no shadow: the tall pine frame of the valley has one (a straight 45 degree edge in plate unit 0-1, ground-0-1.webp, local x 680 to 780, y 150 to 235), and a measure that reads
 * "dark and the same at both hours" as a painted shadow counts the dark side of it against the pieces that stand beside it.
 *
 * Found by scanning straight lines over the plates at the art pixel's own scale (a third of the frame): along a line, at every step, the light a little to one side against the light a little to
 * the other; a chain of steps of the same sign and of `minStep` levels or more, at least `minLength` frame pixels long (gaps of `gap` allowed, and most of it seen), is a straight edge. An
 * edge is a join when it does not lie beside a piece's base: a shadow's edge is where the shadow ends, on a piece's own side of the ground, and the shadow's dark side always touches the piece
 * along its whole length (a wall's shadow runs along the wall); a plate's cut between two painted regions runs where it likes. A forest's texture has edges aplenty but none that stay straight
 * and one-sided for 150 pixels outside the pieces.
 */
import { boxMean, type Gray } from './image';

export interface Join {
  /** the chain's middle, in frame pixels */
  x: number;
  y: number;
  /** the line's direction in degrees, 0 to 180 (0 is along the screen's x) */
  deg: number;
  /** the chain's length in frame pixels */
  length: number;
  /** the mean light on the dark side over the lit side's, 0 to 1 (1 is no step at all) */
  ratio: number;
  /** the line's unit normal, pointing to the dark side, and the chain's extent along the line either side of its middle (frame pixels) */
  nx: number;
  ny: number;
  t0: number;
  t1: number;
  /** the share of the chain with a piece's base within `baseReach` of it */
  nearBase: number;
}

export const JOIN = {
  /** the scan works on frames shrunk by this factor (the camera draws 3 frame pixels to an art pixel) */
  shrink: 3,
  /** the edge must run straight for this many frame pixels (the cut of the pine frame is about 250) */
  minLength: 150,
  /** the longest gap in a chain, in frame pixels (a piece standing over the cut breaks it), and the share of the chain that must be seen */
  gap: 18,
  seenMin: 0.6,
  /** the step across the edge, in levels of luma, read 3 shrunk pixels (9 frame pixels) either side */
  minStep: 18,
  reach: 3,
  /**
   * both sides must hold for this many frame pixels more (the light 14 shrunk pixels out stays within half of the step of the light at `reach`): a cut is a wide region against a wide
   * region, where a lamp post, a sign's arm or a thin shadow is dark for a few pixels and then light again
   */
  deep: 63,
  /** a piece's base within this many frame pixels of the edge makes it that piece's shadow's edge, when it holds for at least this share of the chain */
  baseReach: 36,
  nearMax: 0.4,
  /** the dark side's share of the lit side's light at most: a shadow is a fifth or a quarter darker, a cut between two painted regions can be far steeper, but the bar is the base test */
  maxRatio: 0.85,
} as const;

export interface JoinInput {
  w: number;
  h: number;
  /** the plates' luma at the two hours, 0 to 255 (the scan reads their mean: a cut that is the plate's is there at both) */
  lumas: readonly Gray[];
  /** the pieces' pixels, one byte a pixel */
  covered: Uint8Array;
  /** for every frame pixel, the distance in frame pixels to the nearest piece base (any large number where there is none) */
  baseDist: Float32Array;
}

/** Shrinks a frame by an integer factor, taking the mean of each block. */
function shrunk(g: Float32Array, w: number, h: number, k: number): { data: Float32Array; w: number; h: number } {
  const sw = Math.floor(w / k);
  const sh = Math.floor(h / k);
  const out = new Float32Array(sw * sh);
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      let s = 0;
      for (let dy = 0; dy < k; dy++) for (let dx = 0; dx < k; dx++) s += g[(y * k + dy) * w + x * k + dx]!;
      out[y * sw + x] = s / (k * k);
    }
  }
  return { data: out, w: sw, h: sh };
}

/** The joins of a plate frame. */
export function findJoins(input: JoinInput, trace?: (c: Join & { seen: number; accepted: boolean }) => void): Join[] {
  const { w, h, lumas, covered, baseDist } = input;
  const k = JOIN.shrink;
  const mean = new Float32Array(w * h);
  for (const g of lumas) for (let i = 0; i < mean.length; i++) mean[i]! += g.data[i]! / lumas.length;
  const S = shrunk(boxMean({ w, h, data: mean }, 1).data, w, h, k);
  const unknown = new Uint8Array(S.w * S.h);
  const near = new Float32Array(S.w * S.h);
  for (let y = 0; y < S.h; y++) {
    for (let x = 0; x < S.w; x++) {
      // a shrunk pixel is unknown when any of its block is under a piece
      let cov = 0;
      for (let dy = 0; dy < k && !cov; dy++) for (let dx = 0; dx < k; dx++) cov |= covered[(y * k + dy) * w + x * k + dx]!;
      unknown[y * S.w + x] = cov;
      near[y * S.w + x] = baseDist[(y * k + 1) * w + x * k + 1]!;
    }
  }
  const gap = Math.ceil(JOIN.gap / k);
  const minLen = JOIN.minLength / k;
  const nearReach = JOIN.baseReach / k;
  const R = JOIN.reach;
  const D = Math.round(JOIN.deep / k);
  const cand: Join[] = [];
  const TH = 180;
  const diag = Math.ceil(Math.hypot(S.w, S.h));
  const at = (x: number, y: number): number => y * S.w + x;
  for (let t = 0; t < TH; t++) {
    const th = (t / TH) * Math.PI;
    const cs = Math.cos(th);
    const sn = Math.sin(th);
    for (let rho = -S.w; rho <= diag; rho++) {
      const px0 = rho * cs;
      const py0 = rho * sn;
      // the span of the line inside the frame (kept R + 1 from the edge so the side samples exist)
      let u0 = -diag;
      let u1 = diag;
      let empty = false;
      const clip = (p: number, d: number, lo: number, hi: number): void => {
        if (Math.abs(d) < 1e-9) {
          if (p < lo || p > hi) empty = true;
          return;
        }
        const a = (lo - p) / d;
        const b = (hi - p) / d;
        u0 = Math.max(u0, Math.min(a, b));
        u1 = Math.min(u1, Math.max(a, b));
      };
      clip(px0, -sn, 1, S.w - 2);
      clip(py0, cs, 1, S.h - 2);
      if (empty || u1 - u0 < minLen) continue;
      let first = -1;
      let last = -1;
      let strong = 0;
      let sign = 0;
      let nearN = 0;
      let darkSum = 0;
      let litSum = 0;
      const flush = (): void => {
        if (first >= 0 && last - first >= minLen && strong / (last - first + 1) >= JOIN.seenMin) {
          const ratio = litSum > 0 ? darkSum / litSum : 1;
          const nearBase = nearN / strong;
          const um = (first + last) / 2;
          const dark = sign < 0 ? 1 : -1;
          const accepted = ratio <= JOIN.maxRatio && nearBase <= JOIN.nearMax;
          if (trace) trace({ x: (px0 - sn * um) * k + k / 2, y: (py0 + cs * um) * k + k / 2, deg: ((th * 180) / Math.PI + 90) % 180, length: (last - first) * k, ratio, nx: cs * dark, ny: sn * dark, t0: (first - um) * k, t1: (last - um) * k, nearBase, seen: strong / (last - first + 1), accepted });
          if (accepted) {
            cand.push({ x: (px0 - sn * um) * k + k / 2, y: (py0 + cs * um) * k + k / 2, deg: ((th * 180) / Math.PI + 90) % 180, length: (last - first) * k, ratio, nx: cs * dark, ny: sn * dark, t0: (first - um) * k, t1: (last - um) * k, nearBase });
          }
        }
        first = -1;
        last = -1;
        strong = 0;
        sign = 0;
        nearN = 0;
        darkSum = 0;
        litSum = 0;
      };
      for (let u = Math.ceil(u0); u <= u1; u++) {
        const x = Math.round(px0 - sn * u);
        const y = Math.round(py0 + cs * u);
        const xa = Math.round(px0 - sn * u + cs * R);
        const ya = Math.round(py0 + cs * u + sn * R);
        const xb = Math.round(px0 - sn * u - cs * R);
        const yb = Math.round(py0 + cs * u - sn * R);
        const xA = Math.round(px0 - sn * u + cs * D);
        const yA = Math.round(py0 + cs * u + sn * D);
        const xB = Math.round(px0 - sn * u - cs * D);
        const yB = Math.round(py0 + cs * u - sn * D);
        let s = 0;
        if (xa >= 0 && xb >= 0 && xA >= 0 && xB >= 0 && ya >= 0 && yb >= 0 && yA >= 0 && yB >= 0 && xa < S.w && xb < S.w && xA < S.w && xB < S.w && ya < S.h && yb < S.h && yA < S.h && yB < S.h) {
          const ia = at(xa, ya);
          const ib = at(xb, yb);
          if (!unknown[at(x, y)] && !unknown[ia] && !unknown[ib]) {
            const step = S.data[ia]! - S.data[ib]!;
            // a deep sample under a piece says nothing (a forest has pieces all through it); one that is seen must hold the side's light
            const okA = unknown[at(xA, yA)] || Math.abs(S.data[at(xA, yA)]! - S.data[ia]!) <= 0.5 * Math.abs(step);
            const okB = unknown[at(xB, yB)] || Math.abs(S.data[at(xB, yB)]! - S.data[ib]!) <= 0.5 * Math.abs(step);
            if (Math.abs(step) >= JOIN.minStep && okA && okB) s = step < 0 ? -1 : 1;
          }
        }
        const ia = Math.max(0, Math.min(S.w * S.h - 1, at(Math.max(0, Math.min(S.w - 1, xa)), Math.max(0, Math.min(S.h - 1, ya)))));
        const ib = Math.max(0, Math.min(S.w * S.h - 1, at(Math.max(0, Math.min(S.w - 1, xb)), Math.max(0, Math.min(S.h - 1, yb)))));
        if (s !== 0 && (sign === 0 || s === sign)) {
          if (first < 0) first = u;
          sign = s;
          last = u;
          strong++;
          if (near[at(x, y)]! <= nearReach) nearN++;
          const dk = s < 0 ? ia : ib;
          const lt = s < 0 ? ib : ia;
          darkSum += S.data[dk]!;
          litSum += S.data[lt]!;
        } else if (s !== 0 || (first >= 0 && u - last > gap)) {
          flush();
          if (s !== 0) {
            first = u;
            last = u;
            strong = 1;
            sign = s;
            if (near[at(x, y)]! <= nearReach) nearN++;
            darkSum += S.data[s < 0 ? ia : ib]!;
            litSum += S.data[s < 0 ? ib : ia]!;
          }
        }
      }
      flush();
    }
  }
  // the longest first; a line that lies on one already taken (a neighbouring angle and distance) is the same edge
  cand.sort((a, b) => b.length - a.length);
  const out: Join[] = [];
  for (const c of cand) {
    const dup = out.some((o) => {
      const dd = Math.abs(o.deg - c.deg);
      const dAng = Math.min(dd, 180 - dd);
      return dAng <= 4 && Math.hypot(o.x - c.x, o.y - c.y) <= Math.max(o.length, c.length) * 0.7 + 12 && Math.abs((c.x - o.x) * o.nx + (c.y - o.y) * o.ny) <= 12;
    });
    if (!dup) out.push(c);
  }
  return out;
}

/** The pixels a set of joins make the dark side of: within `width` pixels of the chain, on its dark side, along its length. */
export function joinMaskOf(joins: readonly Join[], w: number, h: number, width = 14): Uint8Array {
  const out = new Uint8Array(w * h);
  for (const j of joins) {
    const rad = (j.deg * Math.PI) / 180;
    const dx = Math.cos(rad);
    const dy = Math.sin(rad);
    for (let u = j.t0; u <= j.t1; u++) {
      for (let d = -2; d <= width; d++) {
        const x = Math.round(j.x + dx * u + j.nx * d);
        const y = Math.round(j.y + dy * u + j.ny * d);
        if (x >= 0 && y >= 0 && x < w && y < h) out[y * w + x] = 1;
      }
    }
  }
  return out;
}
