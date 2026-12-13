/**
 * A lit window's glass on a painted land (track #1204, the owner's L13 and his word of 29.11): the pane's own painted pixels become the pattern of a lit pane. The painting's dark
 * pixels inside the glass's box are its bars and frame and stay bars, lit a warm brown; the rest is glass, lit in three warm steps, darker where it meets a bar or the box's edge
 * and palest at its brightest painted pixels. The steps are the night reference's lit pane (fire-light-night, the pier at night: glass mean luma 113 to 141, peaks 205 to 217,
 * bars about 87). One art px wide around the box, a faint warm spill on the wall. Pure, so a test holds it with no scene; the scene draws it over the night's shade at the
 * house's own share (light.ts houseLit) and shows the painting as it is while the house is dark.
 */

/** The lit glass's three steps, from the rim to the brightest, and the bars' warm brown: rgb. */
export const PANE_GLOW = {
  glass: [
    [160, 122, 72],
    [216, 176, 101],
    [242, 208, 125],
  ],
  bar: [118, 80, 34],
  /** a pixel darker than this share of the box's middle luma is a bar */
  barBelow: 0.62,
  /** the spill on the wall round the box: its colour and alpha (0-255) */
  spill: [200, 150, 70],
  spillAlpha: 70,
} as const;

const luma = (d: ArrayLike<number>, i: number): number => 0.299 * d[i]! + 0.587 * d[i + 1]! + 0.114 * d[i + 2]!;

/**
 * The lit pane for a window's box: `rgba` is the box's painted pixels, `w` by `h`. The result is `w + 2` by `h + 2` rgba (the box and its one px spill ring), opaque over the box.
 * Same pixels in, same pane out.
 */
export function paneGlow(rgba: ArrayLike<number>, w: number, h: number): { w: number; h: number; data: Uint8ClampedArray } {
  const n = w * h;
  const L = new Float32Array(n);
  for (let p = 0; p < n; p += 1) L[p] = luma(rgba, p * 4);
  const mid = [...L].sort((a, b) => a - b)[n >> 1] ?? 0;
  const bar = new Uint8Array(n);
  for (let p = 0; p < n; p += 1) bar[p] = L[p]! < PANE_GLOW.barBelow * mid ? 1 : 0;
  // the glass's own middle: its brighter half is the palest step
  const glassL = [...L].filter((_, p) => !bar[p]).sort((a, b) => a - b);
  const glassMid = glassL[glassL.length >> 1] ?? mid;
  const barL = [...L].filter((_, p) => bar[p]);
  const barMean = barL.length ? barL.reduce((a, b) => a + b, 0) / barL.length : 1;
  const W = w + 2;
  const H = h + 2;
  const out = new Uint8ClampedArray(W * H * 4);
  const put = (x: number, y: number, c: readonly number[], a: number): void => {
    const o = ((y + 1) * W + (x + 1)) * 4;
    out[o] = c[0]!;
    out[o + 1] = c[1]!;
    out[o + 2] = c[2]!;
    out[o + 3] = a;
  };
  for (let x = -1; x <= w; x += 1) {
    put(x, -1, PANE_GLOW.spill, PANE_GLOW.spillAlpha);
    put(x, h, PANE_GLOW.spill, PANE_GLOW.spillAlpha);
  }
  for (let y = 0; y < h; y += 1) {
    put(-1, y, PANE_GLOW.spill, PANE_GLOW.spillAlpha);
    put(w, y, PANE_GLOW.spill, PANE_GLOW.spillAlpha);
  }
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const p = y * w + x;
      if (bar[p]) {
        // the bar keeps the painting's grain: its own luma against the bars' mean, held near the warm brown
        const k = Math.min(1.2, Math.max(0.7, L[p]! / barMean));
        put(x, y, PANE_GLOW.bar.map((c) => Math.round(c * k)), 255);
        continue;
      }
      const rim = x === 0 || y === 0 || x === w - 1 || y === h - 1 || bar[p - 1] || bar[p + 1] || (y > 0 && bar[p - w]) || (y < h - 1 && bar[p + w]);
      put(x, y, PANE_GLOW.glass[rim ? 0 : L[p]! >= glassMid ? 2 : 1]!, 255);
    }
  }
  return { w: W, h: H, data: out };
}
