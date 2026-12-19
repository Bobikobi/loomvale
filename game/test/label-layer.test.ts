import { describe, expect, test } from 'vitest';
import { LabelLayer, layerShift, pageScale, placeIn, type LabelEl, type LayerEl } from '../src/label-layer';
import { worldToPage } from '../src/view';

const el = (): LabelEl & { removed: boolean } => {
  const e = { style: { transform: '' }, removed: false, remove() { e.removed = true; } };
  return e;
};
const layer = (): LayerEl<LabelEl> & { style: { transform: string } } => ({ style: { transform: '' }, remove() {}, append() {} });

describe('the label layer', () => {
  test('a label sits within one page pixel of where its own rounding put it, at any scroll', () => {
    for (const k of [0.75, 1, 1.5, 2.25]) {
      for (let vx = 0; vx < 400; vx += 13.37) {
        for (const wx of [0, 17.3, 250.5, 399.9]) {
          const old = Math.round(worldToPage({ x: vx, y: 0 }, k, 1, wx, 0).x);
          const now = placeIn(wx, 0, k).x + layerShift({ x: vx, y: 0 }, k).x;
          expect(Math.abs(now - old)).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  test('two labels keep their distance exactly while the camera scrolls', () => {
    const k = 1.37;
    const gap = (vx: number): number => placeIn(300.3, 0, k).x + layerShift({ x: vx, y: 0 }, k).x - (placeIn(100.1, 0, k).x + layerShift({ x: vx, y: 0 }, k).x);
    expect(new Set([0, 1.1, 77.7, 123.4].map(gap)).size).toBe(1);
  });

  test('scrolling writes the layer once and no label', () => {
    const l = new LabelLayer(layer());
    const labels = [el(), el(), el()];
    l.place({ x: 0, y: 0 }, 2);
    labels.forEach((e, i) => l.add(e, i * 50, 10));
    const w0 = l.writes;
    for (let f = 1; f <= 60; f++) l.place({ x: f * 3.3, y: f }, 2);
    expect(l.writes - w0).toBe(60);
    expect(labels[1]!.style.transform).toBe('translate(100px, 20px)');
    expect(l.el.style.transform).toBe(`translate(${Math.round(-60 * 3.3 * 2)}px, ${-120}px)`);
  });

  test('a view that did not move writes nothing', () => {
    const l = new LabelLayer(layer());
    l.place({ x: 5, y: 5 }, 1);
    const w = l.writes;
    for (let i = 0; i < 10; i++) l.place({ x: 5, y: 5 }, 1);
    expect(l.writes).toBe(w);
  });

  test('a new scale places every label again', () => {
    const l = new LabelLayer(layer());
    const a = el();
    l.place({ x: 0, y: 0 }, 1);
    l.add(a, 40, 20);
    expect(a.style.transform).toBe('translate(40px, 20px)');
    l.place({ x: 0, y: 0 }, 2);
    expect(a.style.transform).toBe('translate(80px, 40px)');
  });

  test('pageOf adds the layer shift to the label\'s place, and a removed label is gone', () => {
    const l = new LabelLayer(layer());
    const a = el();
    l.add(a, 40, 20);
    expect(l.pageOf(a, { x: 10, y: 5 }, 2)).toEqual({ x: 80 - 20, y: 40 - 10 });
    l.remove(a);
    expect(a.removed).toBe(true);
    expect(l.pageOf(a, { x: 0, y: 0 }, 1)).toBeUndefined();
  });

  test('the scale is the zoom over the canvas pixels per CSS pixel', () => {
    expect(pageScale(3, 1.5)).toBe(2);
  });
});
