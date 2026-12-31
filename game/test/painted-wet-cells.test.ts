/** The wet ground worked out once an art pixel: what of the view is worked out and laid, and when a frame takes the shader at every screen pixel instead. */
import { describe, expect, test, vi } from 'vitest';
import { WetCells, type WetPart } from '../src/painted-wet-cells';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

const quad = () => {
  const q = { visible: false, at: [0, 0], size: [0, 0], setVisible: (v: boolean) => ((q.visible = v), q), setPosition: (x: number, y: number) => ((q.at = [x, y]), q), setSize: (w: number, h: number) => ((q.size = [w, h]), q), setTextures: () => q };
  return q;
};
const part = (x: number, box?: WetPart['box']) => ({ unit: { x, y: 0, w: 1280, h: 896 }, box, part: [], crop: [], heavy: quad(), blit: quad() });

function rig(parts: Record<string, ReturnType<typeof part>>) {
  const camera = { scrollX: 100, scrollY: 50, width: 1920, height: 1080, zoom: 12, visible: true, alpha: 1, useBounds: false, shakeEffect: { isRunning: false }, panEffect: { isRunning: false }, on: () => 0, off: () => 0 };
  const cameras = [camera];
  let draws = 0;
  const cells = { key: 'cells', width: 720, height: 440, clear: () => 0, draw: () => draws++, render: () => 0 };
  const targets = { cells, fitCells: ({ w, h }: { w: number; h: number }) => w > cells.width || h > cells.height };
  const scene = { cameras: { main: camera, cameras }, events: { on: () => 0, off: () => 0 }, renderer: { contextLost: false, getMaxTextureSize: () => 8192 } };
  const layer = new WetCells(scene as never, [0, 0], targets as never, new Map(Object.entries(parts)) as never);
  return { layer, camera, cameras, cells, frame: () => ((draws = 0), layer.route(), (layer as unknown as { still(): void }).still(), draws) };
}

describe("the wet ground's cells", () => {
  const whole = (x: number) => ({ x, y: 0, w: 1280, h: 896 });

  test('a dry view draws nothing', () => {
    const p = part(0);
    const { layer, frame } = rig({ p });
    expect(frame()).toBe(0);
    expect([layer.cells, p.blit.visible]).toEqual([0, false]);
  });

  test('wherever the camera stands, each quad lays on the land the art pixels its shader worked out, from the same place in the target', () => {
    const [a, b] = [part(0, whole(0)), part(1280, whole(1280))];
    const { camera, cells, frame } = rig({ a, b });
    // the line between the units, 320 world px, is in view of each
    for (const scroll of [-700, -633.37, -500.25]) {
      camera.scrollX = scroll;
      frame();
      for (const p of [a, b]) {
        if (!p.blit.visible) continue;
        const [px, py, w, h] = p.part as unknown as [number, number, number, number];
        const [cx, cy, cw, ch] = p.crop as unknown as [number, number, number, number];
        expect(p.blit.at).toEqual([(p.unit.x + px) / 4, (p.unit.y + py) / 4]);
        expect(p.blit.size).toEqual([w / 4, h / 4]);
        expect(p.heavy.size).toEqual([w, h]);
        expect([cx * cells.width, cy * cells.height].map((v) => Math.round(v * 1e6) / 1e6)).toEqual(p.heavy.at);
        expect([cw * cells.width, ch * cells.height].map(Math.round)).toEqual([w, h]);
        for (const v of [px, py, w, h, ...p.heavy.at]) expect(Number.isInteger(v)).toBe(true);
      }
    }
  });

  test('two units in view share no art pixel and leave none out, and a unit out of view is not drawn', () => {
    const [a, b, c] = [part(0, whole(0)), part(1280, whole(1280)), part(2560, whole(2560))];
    const { layer, camera, frame } = rig({ a, b, c });
    // the view's middle on the line at 320 world px
    camera.scrollX = 320 - 960;
    camera.scrollY = 112 - 540;
    expect(frame()).toBe(2);
    const [ax, , aw] = a.part as unknown as number[];
    expect(ax! + aw!).toBe(1280);
    expect((b.part as unknown as number[])[0]).toBe(0);
    expect(c.blit.visible).toBe(false);
    expect(layer.cells).toBe(642 * 362);
  });

  test('only where the wet reaches', () => {
    const a = part(0, { x: 600, y: 400, w: 112, h: 112 });
    const { layer, camera, frame } = rig({ a });
    camera.scrollX = 160 - 960;
    camera.scrollY = 112 - 540;
    expect(frame()).toBe(1);
    expect(layer.cells).toBe(112 * 112);
  });

  test('a camera under one screen pixel an art pixel, or a second one that shows, takes the shader at every screen pixel', () => {
    const { layer, camera, cameras, frame } = rig({ a: part(0, whole(0)) });
    expect(layer.route()).toBe(false);
    // the peek's camera is there before it shows
    cameras.push({ ...camera, zoom: 1, alpha: 0 });
    expect(layer.route()).toBe(true);
    expect(frame()).toBe(0);
    cameras[1] = { ...camera, alpha: 0 };
    expect(layer.route()).toBe(false);
    cameras[1] = { ...camera };
    expect(layer.route()).toBe(true);
  });
});
