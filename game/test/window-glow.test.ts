import { describe, expect, it } from 'vitest';
import { PANE_GLOW, paneGlow } from '../src/window-glow';

// a painted pane 12 by 10: grey-blue glass, a dark cross of bars through its middle
const W = 12;
const H = 10;
const painted = new Uint8ClampedArray(W * H * 4);
for (let y = 0; y < H; y += 1) {
  for (let x = 0; x < W; x += 1) {
    const o = (y * W + x) * 4;
    const isBar = x === 6 || y === 5;
    const c = isBar ? [40, 30, 25] : x < 3 ? [110, 118, 140] : [140, 148, 170];
    painted.set([...c, 255], o);
  }
}
const at = (g: ReturnType<typeof paneGlow>, x: number, y: number): number[] => [...g.data.slice(((y + 1) * g.w + x + 1) * 4, ((y + 1) * g.w + x + 2) * 4)];
const luma = (c: number[]): number => 0.299 * c[0]! + 0.587 * c[1]! + 0.114 * c[2]!;

describe('a lit window`s glass from its painted pane', () => {
  const g = paneGlow(painted, W, H);
  it('is the box and a one px spill ring, opaque over the box and faint round it', () => {
    expect([g.w, g.h]).toEqual([W + 2, H + 2]);
    expect(at(g, -1, -1)[3]).toBe(PANE_GLOW.spillAlpha);
    expect(at(g, W, 3)[3]).toBe(PANE_GLOW.spillAlpha);
    for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) expect(at(g, x, y)[3]).toBe(255);
  });
  it('keeps the painting`s bars as bars, a warm brown darker than any glass', () => {
    const bar = at(g, 6, 2);
    expect(bar[0]).toBeGreaterThan(bar[2]!);
    const glass = [at(g, 2, 2), at(g, 9, 2), at(g, 9, 8)];
    for (const c of glass) expect(luma(c)).toBeGreaterThan(luma(bar));
  });
  it('lights the glass in the reference`s band: a darker rim by the bars and the box, palest in the middle of the brighter pane', () => {
    expect(at(g, 0, 0).slice(0, 3)).toEqual([...PANE_GLOW.glass[0]]);
    expect(at(g, 5, 2).slice(0, 3)).toEqual([...PANE_GLOW.glass[0]]);
    expect(at(g, 9, 2).slice(0, 3)).toEqual([...PANE_GLOW.glass[2]]);
    expect(at(g, 1, 2).slice(0, 3)).toEqual([...PANE_GLOW.glass[1]]);
    const glassL: number[] = [];
    for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) if (x !== 6 && y !== 5) glassL.push(luma(at(g, x, y)));
    const mean = glassL.reduce((a, b) => a + b, 0) / glassL.length;
    expect(mean).toBeGreaterThan(100);
    expect(mean).toBeLessThan(200);
    expect(Math.max(...glassL)).toBeLessThan(220);
  });
  it('gives the same pane for the same pixels', () => {
    expect(paneGlow(painted, W, H).data).toEqual(g.data);
  });
});
