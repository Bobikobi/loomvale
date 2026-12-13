import { describe, expect, it } from 'vitest';
import { PANE_GLOW, paintedWindows, paneGlow } from '../src/window-glow';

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

describe("a pane painted as the valley's are: dark glass in a brighter wooden frame", () => {
  // glass 0x1e1e21 (red less blue -3), the frame and a cross of wooden bars 0x593c2d (44): the bars are the warm pixels, not the dark ones
  const w = 13;
  const h = 12;
  const px = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const wood = x === 0 || y === 0 || x === w - 1 || y === h - 1 || x === 6 || y === 6;
      px.set([...(wood ? [0x59, 0x3c, 0x2d] : x % 3 ? [0x1e, 0x1e, 0x21] : [0x2b, 0x23, 0x21]), 255], (y * w + x) * 4);
    }
  }
  const g = paneGlow(px, w, h);
  it('keeps the wood as bars and lights the glass between them', () => {
    for (const [x, y] of [[0, 0], [6, 3], [3, 6], [12, 11]] as const) expect(at(g, x, y).slice(0, 3)).toEqual(PANE_GLOW.bar.map((c) => Math.round(c * 1)));
    for (const [x, y] of [[2, 2], [9, 9], [3, 3]] as const) expect(luma(at(g, x, y))).toBeGreaterThan(luma([...PANE_GLOW.bar]));
  });
});

describe("the land's windows, from its pieces' openings", () => {
  const openings = {
    aaaaaaaaaaaa: [
      { kind: 'door', box: [0, 40, 20, 80] as const },
      { kind: 'window', box: [20, 20, 32, 32] as const },
    ],
    bbbbbbbbbbbb: [{ kind: 'window', box: [4, 8, 12, 16] as const }],
  };
  const pieces: Record<number, string> = { 3: 'aaaaaaaaaaaa', 5: 'bbbbbbbbbbbb' };
  const objects = [
    { i: 3, x0: 100, y0: 200, fy: 290 },
    { i: 4, x0: 0, y0: 0, fy: 10 },
    { i: 5, x0: 400, y0: 40, fy: 60 },
  ];

  it("lists every window, a window with no pane place included, each its piece's house, doors left out", () => {
    const list = paintedWindows(openings, (i) => pieces[i], objects, [16, 32]);
    expect(list.map((w) => [w.house, w.obj])).toEqual([
      ['aaaaaaaaaaaa', 0],
      ['bbbbbbbbbbbb', 2],
    ]);
    // the first: glass middle at scene (126, 226), foot row 290, the pool a quarter tile ahead
    expect(list[0]!.lamp).toEqual({ x: 16 + 126 / 4, y: 32 + 290 / 4 + 4, head: 32 + 290 / 4 + 4 - (32 + 226 / 4) });
    expect(list[0]!.lamp.head).toBeGreaterThan(0);
  });

  it('has none without the openings file', () => {
    expect(paintedWindows(undefined, (i) => pieces[i], objects, [0, 0])).toEqual([]);
  });
});

