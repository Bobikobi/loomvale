import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';
import { houseRanks } from '../src/light';
import { PaintedWindows } from '../src/painted-windows';
import { paneGlow } from '../src/window-glow';
import { shadePass, shadePixels, SHADE_MS } from '../src/window-shade';

vi.mock('phaser', () => ({}));

// the engine's own way to a picture's draw: a stand-in that called renderWebGL passed while the game drew no shade
const RenderSteps = createRequire(import.meta.url)('../node_modules/phaser/src/gameobjects/components/RenderSteps.js') as
  { renderWebGLStep(renderer: unknown, image: unknown): void };

const day = 1_200_000;
const minuteMs = day / 1440;
const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
const ranks = houseRanks(ids, 42);
const night = Array.from({ length: 720 }, (_, i) => i + 1020);
const pass = (id: string, minute: number, light = 1, awake?: boolean) =>
  shadePass(id, ranks.get(id)!, minute, minuteMs, light, awake);

describe('someone passes behind the glass', () => {
  it('repeats the same pass for the same minute and house', () => {
    const minute = night.find((m) => pass('a', m))!;
    expect(pass('a', minute)).toBeTruthy();
    expect(pass('a', minute)).toEqual(pass('a', minute));
  });

  it('has no pass while dark, away from a known home, or asleep', () => {
    for (const minute of night) {
      expect(pass('a', minute, 0, true)).toBeUndefined();
      expect(pass('a', minute, 1, false)).toBeUndefined();
      expect(pass('a', minute, 0)).toBeUndefined();
    }
  });

  it('spaces passes by four real minutes per house and keeps six houses from overlapping', () => {
    let end = -Infinity;
    const previous = new Map<string, number>();
    for (const minute of Array.from({ length: 7 }, (_, d) => night.map((m) => m + d * 1440)).flat()) {
      for (const id of ids) {
        if (!pass(id, minute)) continue;
        const start = minute * minuteMs;
        expect(start).toBeGreaterThanOrEqual(end);
        expect(start - (previous.get(id) ?? -Infinity)).toBeGreaterThanOrEqual(240_000);
        previous.set(id, start);
        end = start + SHADE_MS;
      }
    }
    expect(previous.size).toBe(ids.length);
  });

  it('clips the approved shape to the glow mask, with its feet at the glass edge', () => {
    const w = 20;
    const h = 16;
    const painted = new Uint8ClampedArray(w * h * 4);
    for (let p = 0; p < w * h; p++) painted.set(p % w === 5 ? [85, 60, 25, 255] : [100, 100, 100, 255], p * 4);
    const glow = paneGlow(painted, w, h);
    const shaded = glow.data.slice();
    shadePixels(glow, shaded, 2);
    const at = (x: number, y: number) => (y * glow.w + x) * 4;
    const pixel = (data: Uint8ClampedArray, x: number, y: number) => [...data.slice(at(x, y), at(x, y) + 4)];
    expect(pixel(shaded, 6, 16)).toEqual(pixel(glow.data, 6, 16));
    expect(pixel(shaded, 4, 3)).toEqual(pixel(glow.data, 4, 3));
    expect(pixel(shaded, 3, 16)).toEqual(pixel(glow.data, 3, 16).map((c, i) => Math.round(c * [0.42, 0.42 * 0.93, 0.42 * 0.95, 1][i]!)));
    expect(pixel(shaded, 3, 17)).toEqual(pixel(glow.data, 3, 17));
  });

  it('glides: between two pixels the edges are shared, and the whole of it weighs the same', () => {
    const w = 20;
    const h = 16;
    const glow = { w: w + 2, h: h + 2, data: new Uint8ClampedArray((w + 2) * (h + 2) * 4).fill(200), bars: new Uint8Array(w * h) };
    const dark = (left: number) => { const out = glow.data.slice(); shadePixels(glow, out, left); return out.reduce((sum, v, i) => sum + glow.data[i]! - v, 0); };
    const whole = dark(4);
    for (const left of [4.25, 4.5, 4.75, 5]) expect(Math.abs(dark(left) - whole) / whole).toBeLessThan(0.01);
  });

  it('keeps the existing pane and light steady, and makes an atlas only when a pass begins', () => {
    const frame = { cutWidth: 12, cutHeight: 16, updateUVs: vi.fn() };
    const texture = {
      getContext: vi.fn(() => ({
        getImageData: () => ({ data: new Uint8ClampedArray(12 * 16 * 4) }),
        createImageData: () => ({ data: new Uint8ClampedArray(12 * 16 * 4) }),
        putImageData: vi.fn(),
      })),
      setSize: vi.fn(), add: vi.fn(() => ({})), refresh: vi.fn(),
    };
    const render = vi.fn((_renderer: unknown, image: { frame: unknown }) => image.frame);
    const img = Object.assign(Object.create(RenderSteps) as typeof RenderSteps, {
      _renderSteps: [render],
      frame, texture, visible: true, alpha: 0, setDepth: vi.fn(),
      setVisible(visible: boolean) { this.visible = visible; },
      setAlpha(alpha: number) { this.alpha = alpha; return this; },
    });
    const drawn = () => { img.renderWebGLStep(undefined, img); return render.mock.results.at(-1)!.value as unknown; };
    const spr = { depth: 10, visible: true, texture: { key: 'house' } };
    const win = { house: 'a', obj: 0, piece: 0, box: [0, 0, 10, 14] as const, lamp: { x: 0, y: 0, head: 0 } };
    const windows = new PaintedWindows({} as never, [win], [spr as never], 42, 330, undefined, minuteMs, 'a');
    Object.assign(windows.entries[0]!, { built: 'house', img, bars: new Uint8Array(10 * 14) });
    windows.follow('a', 1, 1260, true);
    windows.step(1260, true, 0, 0, 5999);
    expect(texture.getContext).not.toHaveBeenCalled();
    expect(img.alpha).toBe(1);
    windows.step(1260, true, 0, 0, 7350);
    expect(texture.getContext).toHaveBeenCalledTimes(1);
    expect(drawn()).not.toBe(frame);
    expect(img.frame).toBe(frame);
    expect(img.alpha).toBe(1);
    windows.step(1260, true, 0, 0, 8700);
    expect(drawn()).toBe(frame);
    expect(img.alpha).toBe(1);
    expect(windows.lamps()[0]?.own).toBe(1);
    windows.step(1260, true, 0, 0, 13500);
    expect(drawn()).not.toBe(frame);
    expect(texture.getContext).toHaveBeenCalledTimes(1);
    windows.step(1260);
    expect(drawn()).toBe(frame);
  });
});
