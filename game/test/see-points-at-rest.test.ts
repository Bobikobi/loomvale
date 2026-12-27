/**
 * The see-through window's points are read from the figure's standing pose. The walking sheet's first pose is a stride: its head lies beside the one shown standing, so a crown over the whole face covered
 * half of the points and the window stayed shut. Here the scene's own `figScale` reads a sheet of three poses, the head on the left in the strides and in the middle in the last one, where a stride sheet stands.
 */
import { afterEach, expect, test, vi } from 'vitest';
import { PaintedMount } from '../src/painted';

// painted.ts extends Phaser classes at load; none of them runs here
vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});
afterEach(() => vi.unstubAllGlobals());

const SIZE = 30;
const FRAMES = 3;

/** The points `figScale` reads from the sheet, as [across, up]. */
function pointsOf(info: object): [number, number][] {
  const w = SIZE * FRAMES;
  const data = new Uint8ClampedArray(w * SIZE * 4);
  for (let f = 0; f < FRAMES; f++) {
    const left = f === FRAMES - 1 ? 12 : 0;
    for (let y = 0; y < SIZE; y++) for (let x = left; x < left + 6; x++) data[(y * w + f * SIZE + x) * 4 + 3] = 255;
  }
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ drawImage: () => undefined, getImageData: () => ({ data }) }) }) });
  const frame = (f: number) => ({ cutX: f * SIZE, cutY: 0, cutWidth: SIZE, cutHeight: SIZE });
  const texture = { key: 'walk', getFrameNames: () => ['0', '1', '2'], getSourceImage: () => ({ width: w, height: SIZE }), get: (n: string | number) => frame(Number(n)) };
  const self = Object.assign(Object.create(PaintedMount.prototype) as object, {
    figK: 0, figPts: [] as [number, number][], bundle: { races: {}, sprites: { walk: info } }, session: undefined, world: { textures: { exists: () => false } },
  }) as unknown as { figPts: [number, number][]; figScale(p: unknown): number };
  self.figScale({ texture });
  return self.figPts;
}

test('a stride sheet gives the points of its last pose, the one the figure stands in', () => {
  const across = pointsOf({ frames: FRAMES, stride: { travel: 1 } }).map(([x]) => x);
  expect(across.length).toBeGreaterThan(0);
  // the standing head is in the frame's middle: as far to the left as to the right
  expect(Math.min(...across) + Math.max(...across)).toBeCloseTo(0);
});

test('a sheet with no stride gives the points of its first pose', () => {
  expect(pointsOf({ frames: FRAMES }).every(([x]) => x < 0)).toBe(true);
});
